// @vitest-environment node
import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'

import { describe, expect, it } from 'vitest'

import { curriculumVitaeExperience, curriculumVitaePdfByLocale } from '@/content/curriculum-vitae'
import { loadFacts, loadMessages } from '../../../tools/cv-pdf/data.mjs'
import {
	findLayoutProblems,
	formatFill,
	MAX_EMPTY_SHARE_BEFORE_LAST_PAGE,
	measureFill,
	measureLayout,
	MIN_FILL_SHARE_LAST_PAGE,
	parsePageMargins,
	readPageBaselines,
} from '../../../tools/cv-pdf/layout-guard.mjs'
import { renderCv } from '../../../tools/cv-pdf/render.mjs'
import { loadLightTokens, tokensToCss } from '../../../tools/cv-pdf/tokens.mjs'

const toolDir = resolve(process.cwd(), 'tools/cv-pdf')
const POINTS_PER_MM = 72 / 25.4

async function renderDocument(locale: string) {
	const [facts, messages, tokens, printCss] = await Promise.all([
		loadFacts(),
		loadMessages(locale),
		loadLightTokens(),
		readFile(resolve(toolDir, 'cv-print.css'), 'utf8'),
	])

	return renderCv({
		facts,
		messages,
		variant: null,
		locale,
		tokensCss: tokensToCss(tokens),
		// Fonts and QR are excluded: base64 blobs would dominate the snapshot
		// without saying anything about layout.
		fontCss: '/* fonts omitted in snapshot */',
		printCss,
		qrSvg: '<!-- qr omitted in snapshot -->',
	})
}

/**
 * The approved look is the 2026 React CV. Colour binding is covered by
 * cv-pdf-tokens.test.ts; this file guards the *layout*, which previously had
 * nothing holding it in place — the stylesheet could be rewritten wholesale and
 * every test would still pass.
 */
describe('cv pdf layout contract', () => {
	it('keeps the masthead centred with the name in caps', async () => {
		const css = await readFile(resolve(toolDir, 'cv-print.css'), 'utf8')

		expect(css).toMatch(/\.header\s*\{[^}]*text-align:\s*center/)
		expect(css).toMatch(/\.name\s*\{[^}]*text-transform:\s*uppercase/)
		expect(css).toMatch(/\.name\s*\{[^}]*color:\s*var\(--action-primary\)/)
	})

	it('keeps the tinted label column in core skills', async () => {
		const css = await readFile(resolve(toolDir, 'cv-print.css'), 'utf8')

		// The band behind the labels is what makes this read as a table
		// without rules, as in the approved document.
		expect(css).toMatch(/\.skills dt\s*\{[^}]*background:\s*var\(--surface-subtle\)/)
		expect(css).toMatch(/\.skills\s*\{[^}]*grid-template-columns/)
	})

	it('sets skill labels against their descriptions so extraction stays row-wise', async () => {
		const css = await readFile(resolve(toolDir, 'cv-print.css'), 'utf8')

		// Left-aligned labels in a fixed column leave a wide gutter after every short label.
		// An extractor that works from glyph positions, as pdftotext does, reads such a gutter
		// as a column boundary and returns all labels, then all descriptions (measured
		// 2026-11-13: with a 15pt gutter it did, with the 9pt one below it does not). Labels
		// set against the descriptions, in a column as wide as the longest label, keep one
		// narrow gutter in every row; a label that wrapped would interleave with its
		// description instead.
		expect(css).toMatch(/\.skills\s*\{[^}]*grid-template-columns:\s*max-content 1fr/)
		expect(css).toMatch(/\.skills dt\s*\{[^}]*text-align:\s*end/)
		expect(css).toMatch(/\.skills dt\s*\{[^}]*white-space:\s*nowrap/)
		// The gutter is the label's end padding plus the description's start padding.
		expect(css).toMatch(
			/\.skills dt\s*\{[^}]*padding:\s*var\(--space-4\) var\(--space-4\) var\(--space-4\) var\(--space-8\)/,
		)
		expect(css).toMatch(
			/\.skills dd\s*\{[^}]*padding:\s*var\(--space-4\) 0 var\(--space-4\) var\(--space-8\)/,
		)
	})

	it('constrains the QR code so it cannot overflow the masthead', async () => {
		const css = await readFile(resolve(toolDir, 'cv-print.css'), 'utf8')

		// The generated SVG carries its own width/height in millimetres. Without
		// an explicit override it ignores its box and paints over the section
		// below — which it did.
		expect(css).toMatch(/\.qr svg\s*\{[^}]*inline-size:\s*100%/)
		expect(css).toMatch(/\.qr svg\s*\{[^}]*block-size:\s*100%/)
	})

	it('prints A4 with the page geometry in @page', async () => {
		const css = await readFile(resolve(toolDir, 'cv-print.css'), 'utf8')

		expect(css).toMatch(/@page\s*\{[^}]*size:\s*A4/)
		expect(css).toMatch(/@page\s*\{[^}]*margin:/)
	})

	it('lets a role continue on the next page, between two bullets only', async () => {
		const css = await readFile(resolve(toolDir, 'cv-print.css'), 'utf8')

		// A whole role kept together was the cause of the empty page ends (measured 2026-11-13):
		// the second role was 171pt tall with 167pt left on page one, so it moved as a block and
		// left more than a fifth of the page blank. The rule that must hold is narrower.
		expect(css).not.toMatch(/\.entry\s*\{[^}]*break-inside:\s*avoid/)
		// A head line and a stack row never end a page…
		expect(css).toMatch(/\.entryHead\s*\{[^}]*break-after:\s*avoid/)
		expect(css).toMatch(/\.entryStack\s*\{[^}]*break-after:\s*avoid/)
		// …and one bullet is never cut in half.
		expect(css).toMatch(/\.entryBullets li\s*\{[^}]*break-inside:\s*avoid/)
		expect(css).toMatch(/\.sectionTitle\s*\{[^}]*break-after:\s*avoid/)
	})

	it('does not fit the page by shrinking the body type or the margins', async () => {
		const css = await readFile(resolve(toolDir, 'cv-print.css'), 'utf8')

		// CV-12: body size and page margins are not the lever for reaching two pages. Changing
		// either is a decision for the record, not a quiet edit — so they are pinned here.
		expect(css).toMatch(/--print-body:\s*9pt;/)
		expect(css).toMatch(/@page\s*\{[^}]*margin:\s*11mm 13mm 13mm;/)
	})

	it('renders every role with company, period and stack', async () => {
		const html = await renderDocument('en')

		// Role | Company | Period on one line, then the stack row.
		expect(html).toContain('class="entryHead"')
		expect(html).toContain('class="entryCompany"')
		expect(html).toContain('class="entryPeriod"')

		const stackRows = html.match(/class="entryStack"/g) ?? []
		const entries = html.match(/class="entry"/g) ?? []
		expect(entries.length).toBeGreaterThanOrEqual(10)
		expect(stackRows.length).toBe(entries.length)
		// Every selected experience entry reaches the document by company name, so a new entry
		// (2026-09-13: Národní knihovna ČR) cannot be dropped by the generator unnoticed.
		for (const { company } of curriculumVitaeExperience) expect(html).toContain(company)
	})

	it('leads with the professional summary, not a one-line intro', async () => {
		const html = await renderDocument('en')
		const summaries = html.match(/class="summary"/g) ?? []

		// Multi-paragraph, as in the approved document — the single-sentence
		// hero intro is not a professional summary.
		expect(summaries.length).toBeGreaterThanOrEqual(2)
		expect(html).toContain('42 Prague')
		expect(html).toContain('codeguy.cz')
	})

	it('matches the approved document structure', async () => {
		const html = await renderDocument('en')

		// Structure only: tags and class names, with text content dropped so
		// ordinary copy edits do not churn the snapshot.
		const skeleton = html
			.replace(/<style>[\s\S]*?<\/style>/g, '<style/>')
			.replace(/>[^<]+</g, '><')
			.replace(/\s+/g, ' ')
			.trim()

		await expect(skeleton).toMatchFileSnapshot('./__snapshots__/cv-pdf-structure.txt')
	})
})

/** Builds a one-page PDF around a page stream, shaped like the producer's files. */
function pdfWithPage(content: string, extraObjects = '', pageEntries = '') {
	return Buffer.from(
		[
			'%PDF-1.4',
			'1 0 obj\n<</Type /Catalog /Pages 2 0 R>>\nendobj',
			// The MediaBox is inherited from the page tree node, as the format allows.
			'2 0 obj\n<</Type /Pages /Count 1 /Kids [3 0 R] /MediaBox [0 0 600 800]>>\nendobj',
			`3 0 obj\n<</Type /Page /Parent 2 0 R /Contents 4 0 R${pageEntries}>>\nendobj`,
			`4 0 obj\n<</Length ${content.length}>> stream\n${content}\nendstream\nendobj`,
			extraObjects,
			'%%EOF',
		].join('\n'),
		'latin1',
	)
}

/**
 * The build measures the PDF it has just printed and refuses a layout that leaves a page
 * empty (CV-12). The rules are tested on measured fills; the reader is tested on a page
 * stream written by hand and on the published files, which are real output of the producer.
 */
describe('cv pdf layout guard', () => {
	it('names its thresholds', () => {
		expect(MAX_EMPTY_SHARE_BEFORE_LAST_PAGE).toBe(0.15)
		expect(MIN_FILL_SHARE_LAST_PAGE).toBe(0.15)
	})

	it('reads the page margins from the print stylesheet', async () => {
		const css = await readFile(resolve(toolDir, 'cv-print.css'), 'utf8')
		const margins = parsePageMargins(css)
		expect(margins.top).toBeCloseTo(11 * POINTS_PER_MM, 6)
		expect(margins.bottom).toBeCloseTo(13 * POINTS_PER_MM, 6)

		// The CSS shorthand, in the shapes it can take.
		expect(parsePageMargins('@page { margin: 36pt; }')).toEqual({
			top: 36,
			right: 36,
			bottom: 36,
			left: 36,
		})
		expect(parsePageMargins('@page { size: A4; margin: 1in 2in; }')).toEqual({
			top: 72,
			right: 144,
			bottom: 72,
			left: 144,
		})
		expect(parsePageMargins('@page { margin: 10pt 20pt 30pt 40pt; }')).toEqual({
			top: 10,
			right: 20,
			bottom: 30,
			left: 40,
		})
		expect(() => parsePageMargins('@page { size: A4; }')).toThrow(/no @page margin/)
		expect(() => parsePageMargins('@page { margin: 2em; }')).toThrow(/cannot read/)
	})

	it('measures how far down its text area each page is filled', () => {
		// An 800pt page with these margins has a text area from 30pt to 760pt.
		const fills = measureFill(
			[
				// 780 is the running footer in the bottom margin; it is not content.
				{ height: 800, baselines: [50, 395, 780] },
				// Header and footer only: an empty page.
				{ height: 800, baselines: [20, 780] },
				// A baseline on the last possible line.
				{ height: 800, baselines: [760] },
			],
			{ top: 30, bottom: 40 },
		)
		expect(fills[0]).toBeCloseTo(0.5, 6)
		expect(fills[1]).toBe(0)
		expect(fills[2]).toBe(1)
		expect(formatFill([0.994, 0.5, 0])).toBe('99 % | 50 % | 0 %')
	})

	it('accepts well-filled pages and a short single page', () => {
		expect(
			findLayoutProblems([
				{ label: 'en', fills: [0.99, 0.94] },
				{ label: 'cs', fills: [0.97, 0.96] },
			]),
		).toEqual([])
		// A one-page document is simply short; there is no page it spilled from.
		expect(findLayoutProblems([{ label: 'en', fills: [0.05] }])).toEqual([])
	})

	it('refuses languages that close on different page counts', () => {
		const problems = findLayoutProblems([
			{ label: 'en', fills: [0.98, 0.99] },
			{ label: 'cs', fills: [0.97, 0.99, 0.4] },
		])
		expect(problems).toEqual([
			'Page counts differ: en has 2, cs has 3. Both languages must close on the same number of pages.',
		])
	})

	it('refuses a page before the last that is left too empty', () => {
		// Exactly at the limit still passes.
		expect(
			findLayoutProblems([{ label: 'en', fills: [1 - MAX_EMPTY_SHARE_BEFORE_LAST_PAGE, 0.5] }]),
		).toEqual([])

		// The layout this guard was written for: page one 23 % empty after the first role.
		const problems = findLayoutProblems([{ label: 'en', fills: [0.77, 0.9, 0.43] }])
		expect(problems).toEqual(['en: page 1 of 3 leaves 23 % of its text area empty (limit 15 %).'])
	})

	it('refuses a nearly empty last page', () => {
		expect(findLayoutProblems([{ label: 'cs', fills: [0.98, MIN_FILL_SHARE_LAST_PAGE] }])).toEqual(
			[],
		)
		const problems = findLayoutProblems([{ label: 'cs', fills: [0.97, 0.99, 0.03] }])
		expect(problems).toHaveLength(1)
		expect(problems[0]).toMatch(/^cs: the last page \(3\) is only 3 % full \(minimum 15 %\)/)
	})

	it('follows the transformation matrices of a page stream to each text baseline', () => {
		// The producer flips the page so y grows downwards, then draws text in nested states.
		const pdf = pdfWithPage(
			[
				'1 0 0 -1 0 800 cm',
				'q 2 0 0 2 10 20 cm',
				'BT /F1 9 Tf 1 0 0 -1 5 100 Tm (a \\) b) Tj 0 -12 Td <0102> Tj ET',
				'Q',
				'/P <</MCID 0 >>BDC BT 1 0 0 -1 0 790 Tm [(x) -20 (y)] TJ ET EMC',
			].join('\n'),
		)
		const [page, ...others] = readPageBaselines(pdf)
		expect(others).toEqual([])
		expect(page.height).toBe(800)
		// 100 and 112 in a space scaled by two and shifted by 20; 790 after the state is restored.
		expect(page.baselines).toEqual([220, 244, 790])
		expect(measureFill([page], { top: 30, bottom: 40 })[0]).toBeCloseTo((244 - 30) / 730, 6)
	})

	it('refuses to measure what it cannot read', () => {
		expect(() => readPageBaselines(Buffer.from('not a pdf'))).toThrow(/not a PDF/)

		// Text inside a form XObject would be invisible to the reader; it must not pass as
		// an empty page.
		const form = '5 0 obj\n<</Type /XObject /Subtype /Form /Length 0>> stream\n\nendstream\nendobj'
		expect(() =>
			readPageBaselines(pdfWithPage('/Fm1 Do', form, ' /Resources <</XObject <</Fm1 5 0 R>>>>')),
		).toThrow(/XObject "Fm1", which is not an image/)

		// An image carries no text and is passed over.
		const image =
			'5 0 obj\n<</Type /XObject /Subtype /Image /Width 1 /Height 1 /Length 1>> stream\n0\nendstream\nendobj'
		const imageOnly = pdfWithPage('/Im1 Do', image, ' /Resources <</XObject <</Im1 5 0 R>>>>')
		expect(readPageBaselines(imageOnly)[0].baselines).toEqual([])

		// Every generated page carries the running footer, so a page with no text at all has
		// not been read. Reporting it as an empty page would be a guess.
		expect(() => measureLayout(imageOnly, '@page { margin: 36pt; }')).toThrow(
			/no text found on page 1/,
		)
	})

	it('holds for the published PDFs, which close on two pages in both languages', async () => {
		const css = await readFile(resolve(toolDir, 'cv-print.css'), 'utf8')
		const margins = parsePageMargins(css)

		// The files under public/ are generated, so they have to satisfy the guard of the build
		// that writes them. They are also real output of the PDF producer, which is what the
		// reader has to understand.
		const documents = await Promise.all(
			Object.entries(curriculumVitaePdfByLocale).map(async ([locale, { href }]) => {
				const pdf = await readFile(resolve(process.cwd(), 'public', href.replace(/^\//, '')))
				const pages = readPageBaselines(pdf)
				for (const page of pages) {
					// A4, with the running footer found in the bottom margin and left out.
					expect(page.height).toBeGreaterThan(841)
					expect(page.height).toBeLessThan(843)
					expect(page.baselines.some((y) => y > page.height - margins.bottom)).toBe(true)
				}
				return { label: locale, fills: measureLayout(pdf, css) }
			}),
		)

		const report = documents.map(({ label, fills }) => `${label}: ${formatFill(fills)}`).join('; ')
		expect(findLayoutProblems(documents), report).toEqual([])
		// CV-12: the general CV closes on two pages.
		for (const { fills } of documents) expect(fills, report).toHaveLength(2)
	})
})

it('rejects two equally overlong general CVs even when all their pages are full', () => {
	const documents = [
		{ label: 'en', fills: [0.95, 0.95, 0.95] },
		{ label: 'cs', fills: [0.95, 0.95, 0.95] },
	]
	expect(findLayoutProblems(documents, { expectedPageCount: 2 })).toEqual([
		'en: expected exactly 2 pages, got 3.',
		'cs: expected exactly 2 pages, got 3.',
	])
	expect(findLayoutProblems([{ label: 'en', fills: [0.95, 0.95, 0.95] }])).toEqual([])
})
