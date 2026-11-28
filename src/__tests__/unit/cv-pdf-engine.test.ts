// @vitest-environment node
import { readFile, readdir } from 'node:fs/promises'
import { tmpdir } from 'node:os'

import { beforeAll, describe, expect, it } from 'vitest'

import { loadFacts, loadMessages } from '../../../tools/cv-pdf/data.mjs'
import {
	getRendererManifest,
	MAX_PDF_BYTES,
	PDF_TIMEOUT_MS,
	renderCvHtml,
	renderCvPdf,
	verifyGeneralCvLayout,
	type CvRenderInput,
} from '../../../tools/cv-pdf/engine.mjs'

let input: CvRenderInput
let digest: string
const options = () => ({ expectedRendererDigest: digest })

beforeAll(async () => {
	input = {
		facts: { ...(await loadFacts()) },
		messages: await loadMessages('cs'),
		locale: 'cs',
		issuedAt: '2026-11-10T23:59:59.000Z',
	}
	digest = (await getRendererManifest()).digest
})

describe('frozen PDF rendering boundary', () => {
	it('identifies templates, template-owned labels, fonts, tokens and pinned browser', async () => {
		const manifest = await getRendererManifest()
		expect(manifest.digest).toMatch(/^[a-f0-9]{64}$/)
		expect(manifest.runtime.playwrightVersion).toBe('1.62.0')
		expect(manifest.runtime.chromiumRevision).toBe('1234')
		for (const file of [
			'tools/cv-pdf/engine.mjs',
			'tools/cv-pdf/browser-runner.mjs',
			'tools/cv-pdf/render.mjs',
			'tools/cv-pdf/cv-print.css',
			'tools/cv-pdf/layout-guard.mjs',
			'tools/cv-pdf/variant.mjs',
			'tools/cv-pdf/fonts/inter-latin.woff2',
			'tools/cv-pdf/fonts/inter-latin-ext.woff2',
			'src/app/(frontend)/styles/variables.css',
			'messages/en.json',
			'messages/cs.json',
			'src/lib/professional-profile/worker.ts',
			'src/lib/professional-profile/projection.ts',
			'src/lib/professional-profile/schema.ts',
			'src/lib/professional-profile/validation.ts',
		]) {
			expect(manifest.assets[file]).toMatch(/^[a-f0-9]{64}$/)
		}
		expect(Object.isFrozen(manifest.assets)).toBe(true)
		expect(MAX_PDF_BYTES).toBe(2_097_152)
		expect(PDF_TIMEOUT_MS).toBe(120_000)
	})

	it('accepts both known two-page PDFs and rejects unreadable page data', async () => {
		for (const filename of ['CV_Karel_Kutchan.pdf', 'CV_Karel_Kutchan_CS.pdf']) {
			const bytes = await readFile(new URL(`../../../tools/cv-pdf/legacy/${filename}`, import.meta.url))
			await expect(verifyGeneralCvLayout(bytes)).resolves.toBeUndefined()
		}
		await expect(verifyGeneralCvLayout(Buffer.from('%PDF-not-valid'))).rejects.toThrow()
	})

	it('rejects old renderer identities before launching a browser', async () => {
		await expect(renderCvPdf(input, { expectedRendererDigest: 'a'.repeat(64) })).rejects.toThrow(
			'Incompatible renderer',
		)
	})

	it('uses only explicit copy and a fixed UTC issue date, with self-contained assets', async () => {
		const document = await renderCvHtml(input, options())
		expect(document.html).toContain('<html lang="cs">')
		expect(document.html).toContain('data:font/woff2;base64,')
		expect(document.html).not.toContain("url('./fonts/")
		expect(document.html).toContain('Content-Security-Policy')
		expect(document.footerTemplate).toContain('listopad 2026')
		expect(document.issuedAt).toBe(input.issuedAt)
		expect(await renderCvHtml(input, options())).toEqual(document)
	})

	it('escapes prose and footer identity and ignores caller mutations after invocation', async () => {
		const candidate = structuredClone(input)
		candidate.facts.curriculumVitae = {
			...(candidate.facts.curriculumVitae as object),
			person: { name: '<img src="https://example.invalid/private">' },
		}
		candidate.variant = { locale: 'cs', headline: '<script>alert(1)</script>' }
		const pending = renderCvHtml(candidate, options())
		candidate.variant.headline = 'changed later'
		const document = await pending
		expect(document.html).not.toContain('<script>')
		expect(document.footerTemplate).not.toContain('<img')
		expect(document.footerTemplate).toContain('&lt;script&gt;alert(1)&lt;/script&gt;')
		expect(document.footerTemplate).not.toContain('changed later')
	})

	it('rejects script/file links, arbitrary renderer assets and mismatched overlays', async () => {
		for (const unsafe of ['javascript:alert(1)', 'file:///etc/passwd', 'data:text/html,secret']) {
			const candidate = structuredClone(input)
			const facts = candidate.facts.curriculumVitae as { contact: { website: string } }
			facts.contact.website = unsafe
			await expect(renderCvHtml(candidate, options())).rejects.toThrow('Unsafe PDF contact URL')
		}
		await expect(
			renderCvHtml({ ...input, printCss: 'body{}' } as CvRenderInput, options()),
		).rejects.toThrow('Unknown PDF input field')
		await expect(renderCvHtml({ ...input, variant: { locale: 'en' } }, options())).rejects.toThrow(
			'variant locale differs',
		)
		await expect(
			renderCvHtml({ ...input, variant: { person: { name: 'override' } } }, options()),
		).rejects.toThrow('hard facts')
	})

	it('rejects invalid dates, unbounded strings and non-JSON source values', async () => {
		for (const issuedAt of ['2026-02-30', 'yesterday', '2026-11-10T12:30:00+01:00']) {
			await expect(renderCvHtml({ ...input, issuedAt }, options())).rejects.toThrow()
		}
		await expect(
			renderCvHtml({ ...input, variant: { headline: 'x'.repeat(32_001) } }, options()),
		).rejects.toThrow('string exceeds')
		await expect(
			renderCvHtml({ ...input, variant: { headline: () => 'dynamic' } }, options()),
		).rejects.toThrow('JSON values')
	})

	it('cancels before launch and rejects a timeout above the hard ceiling', async () => {
		const controller = new AbortController()
		controller.abort()
		await expect(renderCvPdf(input, { ...options(), signal: controller.signal })).rejects.toThrow(
			'cancelled',
		)
		await expect(renderCvPdf(input, { ...options(), timeoutMs: 120_001 })).rejects.toThrow(
			'between 1 and 120000',
		)
	})

	it('kills a real isolated subprocess at its deadline and removes its scratch before the next render', async () => {
		const before = new Set(await readdir(tmpdir()))
		await expect(renderCvPdf(input, { ...options(), timeoutMs: 30 })).rejects.toThrow('deadline')
		const after = await readdir(tmpdir())
		expect(after.filter((name) => name.startsWith('cv-pdf-render-') && !before.has(name))).toEqual(
			[],
		)
		// A failed slot cannot poison the sequential queue.
		await expect(renderCvPdf(input, { expectedRendererDigest: 'b'.repeat(64) })).rejects.toThrow(
			'Incompatible renderer',
		)
	})
})
