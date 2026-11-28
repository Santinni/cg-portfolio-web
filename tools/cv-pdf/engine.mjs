/** Input-driven, offline PDF engine. Catalog loading belongs to the CLI/seed adapter. */
import { createHash } from 'node:crypto'
import { mkdtemp, readFile, readdir, rm } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { fork, spawn } from 'node:child_process'
import { dirname, resolve } from 'node:path'
import { tmpdir } from 'node:os'
import { fileURLToPath } from 'node:url'

import { findLayoutProblems, measureLayout } from './layout-guard.mjs'
import { repoRoot, toolDir } from './paths.mjs'
import { escapeHtml, renderCv } from './render.mjs'
import { parseLightTokens, resolveToken, tokensToCss } from './tokens.mjs'
import { validateVariant } from './variant.mjs'

export const RENDERER_VERSION = 1
export const MAX_PDF_BYTES = 2 * 1024 * 1024
export const MAX_INPUT_BYTES = 512 * 1024
export const PDF_TIMEOUT_MS = 120_000

const sourceFiles = [
	'engine.mjs',
	'browser-runner.mjs',
	'render.mjs',
	'variant.mjs',
	'tokens.mjs',
	'paths.mjs',
	'layout-guard.mjs',
	'cv-print.css',
	'inter.css',
	'fonts/inter-latin.woff2',
	'fonts/inter-latin-ext.woff2',
	'qr-codeguy.svg',
]
const tokenFile = 'src/app/(frontend)/styles/variables.css'
const sha256 = (bytes) => createHash('sha256').update(bytes).digest('hex')
let packagedInputs
let queue = Promise.resolve()

async function loadPackagedInputs() {
	const entries = await Promise.all(
		sourceFiles.map(async (name) => [name, await readFile(resolve(toolDir, name))]),
	)
	const files = new Map(entries)
	const tokenBytes = await readFile(resolve(repoRoot, tokenFile))
	const tokens = parseLightTokens(tokenBytes.toString('utf8'))
	const accent = resolveToken(tokens, '--action-primary')?.toLowerCase()
	if (accent !== '#0a6e80') throw new Error('Print accent must resolve to canonical #0a6e80.')
	let fontCss = files.get('inter.css').toString('utf8')
	for (const match of [...fontCss.matchAll(/url\('\.\/fonts\/([^']+)'\)/g)]) {
		const bytes = files.get(`fonts/${match[1]}`)
		if (!bytes) throw new Error('Font is not packaged in the renderer manifest.')
		fontCss = fontCss.replace(match[0], `url('data:font/woff2;base64,${bytes.toString('base64')}')`)
	}
	const require = createRequire(import.meta.url)
	const playwrightVersion = require('@playwright/test/package.json').version
	if (playwrightVersion !== '1.62.0') throw new Error('Renderer requires pinned Playwright 1.62.0.')
	const playwrightRequire = createRequire(
		createRequire(require.resolve('@playwright/test/package.json')).resolve(
			'playwright/package.json',
		),
	)
	const corePackage = playwrightRequire.resolve('playwright-core/package.json')
	const browsers = JSON.parse(
		await readFile(resolve(dirname(corePackage), 'browsers.json'), 'utf8'),
	)
	const chromium = browsers.browsers.find((browser) => browser.name === 'chromium')
	const runtime = {
		playwrightVersion,
		chromiumRevision: chromium.revision,
		nodeVersion: process.versions.node,
		icuVersion: process.versions.icu,
		platform: process.platform,
		arch: process.arch,
	}
	const assets = Object.fromEntries(
		entries.map(([name, bytes]) => [`tools/cv-pdf/${name}`, sha256(bytes)]),
	)
	assets[tokenFile] = sha256(tokenBytes)
	// Code-owned labels are merged by the worker. Hash their complete packaged
	// catalogs once at startup; their editorial values never supply render data.
	for (const locale of ['en', 'cs']) {
		const path = `messages/${locale}.json`
		assets[path] = sha256(await readFile(resolve(repoRoot, path)))
	}
	for (const path of [
		'src/lib/professional-profile/worker.ts',
		'src/lib/professional-profile/projection.ts',
		'src/lib/professional-profile/schema.ts',
		'src/lib/professional-profile/validation.ts',
	]) assets[path] = sha256(await readFile(resolve(repoRoot, path)))
	const identity = { version: RENDERER_VERSION, runtime, assets }
	const manifest = Object.freeze({
		...identity,
		runtime: Object.freeze(runtime),
		assets: Object.freeze(assets),
		digest: sha256(JSON.stringify(identity)),
	})
	return {
		manifest,
		tokensCss: tokensToCss(tokens),
		fontCss,
		printCss: files.get('cv-print.css').toString('utf8'),
		qrSvg: files.get('qr-codeguy.svg').toString('utf8'),
		footerColor: resolveToken(tokens, '--text-secondary'),
	}
}

function getPackagedInputs() {
	packagedInputs ??= loadPackagedInputs()
	return packagedInputs
}

/** Includes template-owned labels, fonts, raw token input and exact browser revision. */
export async function getRendererManifest() {
	return (await getPackagedInputs()).manifest
}

/** CV-12: both general locales must independently fit two well-filled pages. */
export async function verifyGeneralCvLayout(bytes) {
	const { printCss } = await getPackagedInputs()
	const problems = findLayoutProblems(
		[{ label: 'CV', fills: measureLayout(bytes, printCss) }],
		{ expectedPageCount: 2 },
	)
	if (problems.length) throw new Error('General CV PDF does not meet CV-12.')
}

function freezeJson(value, depth = 0) {
	if (depth > 20) throw new Error('PDF input nesting is too deep.')
	if (value === null || typeof value === 'boolean') return value
	if (typeof value === 'string') {
		if (value.length > 32_000) throw new Error('PDF input string exceeds the limit.')
		return value
	}
	if (typeof value === 'number' && Number.isFinite(value)) return value
	if (!value || typeof value !== 'object')
		throw new Error('PDF input must contain JSON values only.')
	if (Array.isArray(value)) {
		if (value.length > 300) throw new Error('PDF input list exceeds the limit.')
		return Object.freeze(value.map((child) => freezeJson(child, depth + 1)))
	}
	const entries = Object.entries(value)
	if (entries.length > 500) throw new Error('PDF input object exceeds the limit.')
	return Object.freeze(
		Object.fromEntries(
			entries.map(([key, child]) => {
				if (['__proto__', 'constructor', 'prototype'].includes(key))
					throw new Error('Unsafe PDF input key.')
				return [key, freezeJson(child, depth + 1)]
			}),
		),
	)
}

function snapshotInput(input) {
	if (!input || typeof input !== 'object' || Array.isArray(input))
		throw new Error('PDF input must be an object.')
	if (
		Object.keys(input).some(
			(key) => !['facts', 'messages', 'locale', 'variant', 'issuedAt'].includes(key),
		)
	)
		throw new Error('Unknown PDF input field.')
	const snapshot = freezeJson(
		Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)),
	)
	if (Buffer.byteLength(JSON.stringify(snapshot)) > MAX_INPUT_BYTES)
		throw new Error('PDF input exceeds the byte limit.')
	if (!['en', 'cs'].includes(snapshot.locale)) throw new Error('PDF locale must be en or cs.')
	if (
		typeof snapshot.issuedAt !== 'string' ||
		!/^\d{4}-\d{2}-\d{2}(?:T\d{2}:\d{2}:\d{2}(?:\.\d{3})?Z)?$/.test(snapshot.issuedAt)
	)
		throw new Error('PDF issuedAt must be a frozen UTC ISO date.')
	const issued = new Date(snapshot.issuedAt)
	if (
		!Number.isFinite(issued.getTime()) ||
		issued.toISOString().slice(0, 10) !== snapshot.issuedAt.slice(0, 10)
	)
		throw new Error('Invalid PDF issue date.')
	const cv = snapshot.facts?.curriculumVitae
	if (!cv?.person?.name || !cv.contact || !snapshot.messages?.hero?.role)
		throw new Error('PDF facts and messages are incomplete.')
	for (const key of ['emailHref', 'linkedin', 'github', 'website']) {
		let url
		try {
			url = new URL(cv.contact[key])
		} catch {
			throw new Error(`Invalid PDF contact URL: ${key}.`)
		}
		if (
			url.protocol !== (key === 'emailHref' ? 'mailto:' : 'https:') ||
			url.username ||
			url.password ||
			/[\r\n]/.test(cv.contact[key])
		)
			throw new Error(`Unsafe PDF contact URL: ${key}.`)
	}
	if (snapshot.variant) {
		validateVariant(snapshot.variant)
		if (snapshot.variant.locale && snapshot.variant.locale !== snapshot.locale)
			throw new Error('PDF variant locale differs from the selected locale.')
	}
	return snapshot
}

async function prepareDocument(input, expectedRendererDigest) {
	const assets = await getPackagedInputs()
	if (!expectedRendererDigest || expectedRendererDigest !== assets.manifest.digest)
		throw new Error('Incompatible renderer manifest; prepare the PDF again.')
	const issuedAt = new Date(input.issuedAt).toISOString()
	const issued = new Intl.DateTimeFormat(input.locale, {
		month: 'long',
		year: 'numeric',
		timeZone: 'UTC',
	}).format(new Date(issuedAt))
	const headline = input.variant?.headline ?? input.messages.hero.role
	const footerTemplate = `<div style="width:100%;padding:0 13mm;font-family:Inter,sans-serif;font-size:7pt;line-height:9pt;color:${escapeHtml(assets.footerColor)};display:flex;justify-content:space-between;"><span>${escapeHtml(input.facts.curriculumVitae.person.name)} — ${escapeHtml(headline)}</span><span>${escapeHtml(issued)}</span></div>`
	let html = renderCv({ ...input, ...assets })
	html = html.replace(
		'<meta charset="utf-8">',
		"<meta charset=\"utf-8\"><meta http-equiv=\"Content-Security-Policy\" content=\"default-src 'none'; font-src data:; img-src data:; style-src 'unsafe-inline'; base-uri 'none'; form-action 'none'\">",
	)
	return {
		html,
		footerTemplate,
		issuedAt,
		locale: input.locale,
		rendererDigest: assets.manifest.digest,
	}
}

/** Debug HTML is also self-contained; callers cannot supply HTML, CSS, assets or paths. */
export async function renderCvHtml(input, { expectedRendererDigest } = {}) {
	return prepareDocument(snapshotInput(input), expectedRendererDigest)
}

async function killProcessTree(child, browserPid) {
	if (!child || child.exitCode === 0) return
	const childRunning = child.exitCode === null && child.signalCode === null
	if (process.platform === 'win32') {
		const target = childRunning ? child.pid : browserPid
		if (!target) return
		await new Promise((done) => {
			const killer = spawn('taskkill', ['/pid', String(target), '/t', '/f'], {
				windowsHide: true,
				stdio: 'ignore',
				timeout: 5_000,
			})
			killer.once('error', done)
			killer.once('exit', done)
		})
		child.kill('SIGKILL')
	} else {
		const signal = (pid, name) => {
			try {
				process.kill(pid, name)
			} catch {}
		}
		// Playwright gives Chromium its own process group. Freeze descendants before
		// killing both groups, including a browser still starting before its PID IPC.
		const descendants = new Set(childRunning ? [child.pid] : [])
		if (childRunning) {
			signal(child.pid, 'SIGSTOP')
			for (;;) {
				let found = false
				for (const name of await readdir('/proc')) {
					if (!/^\d+$/.test(name) || descendants.has(Number(name))) continue
					try {
						const status = await readFile(`/proc/${name}/status`, 'utf8')
						const parent = Number(status.match(/^PPid:\s*(\d+)/m)?.[1])
						if (descendants.has(parent)) {
							const pid = Number(name)
							descendants.add(pid)
							signal(pid, 'SIGSTOP')
							found = true
						}
					} catch {
						/* Process exited during inspection. */
					}
				}
				if (!found) break
			}
		}
		if (browserPid) {
			signal(-browserPid, 'SIGKILL')
			signal(browserPid, 'SIGKILL')
		}
		for (const pid of [...descendants].reverse()) signal(pid, 'SIGKILL')
		if (childRunning) signal(-child.pid, 'SIGKILL')
	}
}

async function runPdf(input, options) {
	const started = performance.now()
	const timeoutMs = options.timeoutMs ?? PDF_TIMEOUT_MS
	if (!Number.isInteger(timeoutMs) || timeoutMs < 1 || timeoutMs > PDF_TIMEOUT_MS)
		throw new Error('PDF timeout must be between 1 and 120000 ms.')
	if (options.signal?.aborted) throw new Error('PDF render cancelled.')
	let child
	let browserPid
	let scratch
	let timer
	let onAbort
	let stopped = false
	let work
	try {
		const cancelled = new Promise((_, reject) => {
			timer = setTimeout(() => reject(new Error('PDF render deadline exceeded.')), timeoutMs)
			onAbort = () => reject(new Error('PDF render cancelled.'))
			options.signal?.addEventListener('abort', onAbort, { once: true })
		})
		work = (async () => {
			const document = await prepareDocument(input, options.expectedRendererDigest)
			if (stopped || options.signal?.aborted) throw new Error('PDF render cancelled.')
			if (performance.now() - started >= timeoutMs) throw new Error('PDF render deadline exceeded.')
			scratch = await mkdtemp(resolve(tmpdir(), 'cv-pdf-render-'))
			if (stopped || options.signal?.aborted) throw new Error('PDF render cancelled.')
			const bytes = await new Promise((resolveBytes, reject) => {
				child = fork(fileURLToPath(new URL('./browser-runner.mjs', import.meta.url)), [], {
					detached: process.platform !== 'win32',
					windowsHide: true,
					stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
					serialization: 'advanced',
					execArgv: [],
					env: { ...process.env, TMPDIR: scratch, TEMP: scratch, TMP: scratch },
				})
				child.once('error', reject)
				let output
				child.on('message', (message) => {
					if (Number.isInteger(message?.browserPid) && message.browserPid > 1)
						browserPid = message.browserPid
					else output = message
				})
				child.once('exit', (code) => {
					if (code !== 0 || !output?.bytes)
						return reject(new Error(output?.error ?? 'PDF renderer process failed.'))
					const buffer = Buffer.from(output.bytes)
					if (buffer.length > MAX_PDF_BYTES || !buffer.subarray(0, 5).equals(Buffer.from('%PDF-')))
						return reject(new Error('Invalid or oversized PDF output.'))
					resolveBytes(buffer)
				})
				child.send({
					html: document.html,
					footerTemplate: document.footerTemplate,
					timeoutMs: Math.max(1, timeoutMs - Math.ceil(performance.now() - started)),
				})
			})
			return {
				bytes,
				sha256: sha256(bytes),
				locale: document.locale,
				issuedAt: document.issuedAt,
				rendererDigest: document.rendererDigest,
				durationMs: Math.round(performance.now() - started),
			}
		})()
		return await Promise.race([work, cancelled])
	} finally {
		stopped = true
		clearTimeout(timer)
		options.signal?.removeEventListener('abort', onAbort)
		await killProcessTree(child, browserPid)
		await work?.catch(() => {})
		// Only the mkdtemp directory created by this operation is ever removed.
		if (scratch) await rm(scratch, { recursive: true, force: true, maxRetries: 3 })
	}
}

/** One render at a time, including failure cleanup. The deadline includes browser launch. */
export function renderCvPdf(input, options = {}) {
	// Copy before queueing, so later edits cannot change a pending render.
	const snapshot = snapshotInput(input)
	const frozenOptions = { ...options }
	const job = queue.then(() => runPdf(snapshot, frozenOptions))
	queue = job.catch(() => {})
	return job
}
