#!/usr/bin/env node
/** Compatible CLI/seed adapter; production callers supply frozen inputs directly. */
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { basename, dirname, resolve } from 'node:path'
import { parseArgs } from 'node:util'

import { chromium } from '@playwright/test'

import { loadFacts, loadMessages, loadVariant } from './data.mjs'
import { formatFooterMonth } from './dates.mjs'
import { findLayoutProblems, formatFill, measureLayout } from './layout-guard.mjs'
import { assertPrivateOutput, htmlCompanionPath, toolDir } from './paths.mjs'
import { escapeHtml, renderCv } from './render.mjs'
import { loadLightTokens, resolveToken, tokensToCss } from './tokens.mjs'

const LOCALES = ['en', 'cs']

const { values } = parseArgs({
	options: {
		locale: { type: 'string', default: 'en' },
		variant: { type: 'string' },
		out: { type: 'string' },
		html: { type: 'boolean', default: false },
		'issued-at': { type: 'string' },
	},
})

if (!LOCALES.includes(values.locale)) {
	console.error(`Unknown locale "${values.locale}". Use en or cs.`)
	process.exit(1)
}

// A variant is one application to one company. It is private, so a served path
// is refused here, before anything is read, rendered or created on disk.
if (values.variant) {
	try {
		assertPrivateOutput(values.out, 'a variant CV')
	} catch (error) {
		console.error(error.message)
		process.exit(1)
	}
}

/** Inlines the woff2 files so the generated HTML is self-contained. */
async function loadFontCss() {
	let css = await readFile(resolve(toolDir, 'inter.css'), 'utf8')
	for (const match of [...css.matchAll(/url\('\.\/fonts\/([^']+)'\)/g)]) {
		const bytes = await readFile(resolve(toolDir, 'fonts', match[1]))
		css = css.replace(match[0], `url('data:font/woff2;base64,${bytes.toString('base64')}')`)
	}
	return css
}

const [facts, messages, variant, tokens, fontCss, printCss, qrSvg] = await Promise.all([
	loadFacts(),
	loadMessages(values.locale),
	loadVariant(values.variant),
	loadLightTokens(),
	loadFontCss(),
	readFile(resolve(toolDir, 'cv-print.css'), 'utf8'),
	readFile(resolve(toolDir, 'qr-codeguy.svg'), 'utf8').catch(() => ''),
])

// A variant carries prose in one language. Building it under the other locale
// would print Czech bullets under English headings.
if (variant?.locale && variant.locale !== values.locale) {
	console.error(
		`Variant "${values.variant}" is written for locale "${variant.locale}" but --locale is "${values.locale}".`,
	)
	process.exit(1)
}

// Fail loudly if the brand accent ever stops resolving to the canonical teal.
// Brand guidelines §10.2: print uses #0A6E80 and never the dark-mode cyan.
const accent = resolveToken(tokens, '--action-primary')?.toLowerCase()
if (accent !== '#0a6e80') {
	console.error(
		`Brand accent resolved to "${accent}", expected #0a6e80.\n` +
			'Print must use the canonical teal (brand guidelines §10.2).',
	)
	process.exit(1)
}

const tokensCss = tokensToCss(tokens)
const renderDocument = (locale, localeMessages) =>
	renderCv({
		facts,
		messages: localeMessages,
		variant,
		locale,
		tokensCss,
		fontCss,
		printCss,
		qrSvg,
	})

// Running footer, as in the approved layout. Chrome renders header/footer
// templates in an isolated context that ignores page CSS, so the styling is
// inline and the colour is interpolated from the resolved token.
const issuedAt = values['issued-at'] ? new Date(values['issued-at']) : new Date()
if (!Number.isFinite(issuedAt.getTime())) throw new Error('Invalid --issued-at date.')
const renderFooter = (locale, localeMessages) => {
	const headline = variant?.headline ?? localeMessages.hero.role
	return `<div style="width:100%;padding:0 13mm;font-family:Inter,sans-serif;font-size:7pt;line-height:9pt;color:${resolveToken(tokens, '--text-secondary')};display:flex;justify-content:space-between;">
		<span>${escapeHtml(facts.curriculumVitae.person.name)} — ${escapeHtml(headline)}</span>
		<span>${escapeHtml(formatFooterMonth(issuedAt, locale))}</span>
	</div>`
}

async function printPdf(browser, html, footer) {
	const page = await browser.newPage()
	try {
		await page.setContent(html, { waitUntil: 'load' })
		await page.evaluate(() => document.fonts.ready)
		return await page.pdf({
			format: 'A4',
			printBackground: true,
			// Margins live in the @page rule so the stylesheet stays the single
			// source of truth for page geometry.
			preferCSSPageSize: true,
			tagged: true,
			displayHeaderFooter: true,
			headerTemplate: '<span></span>',
			footerTemplate: footer,
		})
	} finally {
		await page.close()
	}
}

const html = renderDocument(values.locale, messages)

const slug = variant?.slug ? `-${variant.slug}` : ''
const outPath = resolve(
	process.cwd(),
	values.out ?? resolve(toolDir, `out/CV_Karel_Kutchan_${values.locale}${slug}.pdf`),
)

const htmlPath = values.html ? htmlCompanionPath(outPath) : null
if (variant) {
	assertPrivateOutput(outPath, 'a variant CV')
	if (htmlPath) assertPrivateOutput(htmlPath, 'variant CV HTML')
}

let pdf
const measured = []
const browser = await chromium.launch()
try {
	pdf = await printPdf(browser, html, renderFooter(values.locale, messages))
	measured.push({ label: values.locale, fills: measureLayout(pdf, printCss) })

	// The general CV is published in both languages and the two must close on
	// the same page count, so the other language is printed and measured in the
	// same run — it is not written. A variant is one application in one
	// language and is measured on its own.
	if (!variant) {
		for (const locale of LOCALES.filter((candidate) => candidate !== values.locale)) {
			const localeMessages = await loadMessages(locale)
			const sibling = await printPdf(
				browser,
				renderDocument(locale, localeMessages),
				renderFooter(locale, localeMessages),
			)
			measured.push({ label: locale, fills: measureLayout(sibling, printCss) })
		}
	}
} finally {
	await browser.close()
}

for (const { label, fills } of measured) {
	console.log(`layout  ${label}: ${fills.length} ${fills.length === 1 ? 'page' : 'pages'} (${formatFill(fills)})`)
}

const problems = findLayoutProblems(measured, variant ? {} : { expectedPageCount: 2 })
if (problems.length > 0) {
	// The requested file is left untouched; the rejected render is kept in the
	// gitignored output folder so the layout can be looked at.
	const rejectedPath = resolve(toolDir, `out/${basename(outPath, '.pdf')}.rejected.pdf`)
	assertPrivateOutput(rejectedPath, 'a rejected CV')
	await mkdir(dirname(rejectedPath), { recursive: true })
	await writeFile(rejectedPath, pdf)
	console.error(
		`Layout guard failed; ${basename(outPath)} was not written.\n` +
			problems.map((problem) => `  - ${problem}`).join('\n') +
			`\nRejected render kept for inspection: ${rejectedPath}`,
	)
	process.exit(1)
}

await mkdir(dirname(outPath), { recursive: true })
await writeFile(outPath, pdf)
if (htmlPath) {
	await writeFile(htmlPath, html, 'utf8')
	console.log('html    ' + basename(htmlPath))
}

console.log(`pdf     ${basename(outPath)}`)
console.log(`locale  ${values.locale}`)
console.log(`variant ${variant?.slug ?? '—'}`)
console.log(`accent  #0a6e80`)
console.log(`renderer ${result.rendererDigest}`)
