// @vitest-environment node
import { spawnSync } from 'node:child_process'
import { existsSync } from 'node:fs'
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

import { afterAll, beforeAll, describe, expect, it } from 'vitest'

import { loadFacts, loadMessages, validateVariant } from '../../../tools/cv-pdf/data.mjs'
import { formatFooterMonth, formatLetterDate } from '../../../tools/cv-pdf/dates.mjs'
import { renderLetter, validateLetter } from '../../../tools/cv-pdf/letter.mjs'
import { assertPrivateOutput, isInsidePublic, repoRoot } from '../../../tools/cv-pdf/paths.mjs'
import {
	displayAddress,
	renderCv,
	resolveEntryBody,
	resolveSkills,
} from '../../../tools/cv-pdf/render.mjs'
import { loadLightTokens, tokensToCss } from '../../../tools/cv-pdf/tokens.mjs'

const toolDir = resolve(process.cwd(), 'tools/cv-pdf')

async function renderWith(variant: Record<string, unknown> | null, locale = 'en') {
	const [facts, messages, tokens, printCss] = await Promise.all([
		loadFacts(),
		loadMessages(locale),
		loadLightTokens(),
		readFile(resolve(toolDir, 'cv-print.css'), 'utf8'),
	])
	return renderCv({
		facts,
		messages,
		variant,
		locale,
		tokensCss: tokensToCss(tokens),
		fontCss: '',
		printCss,
		qrSvg: '',
	})
}

/**
 * A variant is an overlay, never a copy. It may rewrite prose and change
 * emphasis; the facts (titles, companies, periods, stack, education) always
 * come from curriculum-vitae.ts. These tests hold that line.
 */
describe('cv pdf variant contract', () => {
	it('refuses a variant that restates hard facts', () => {
		expect(() => validateVariant({ experience: [] })).toThrow(/hard facts/)
		expect(() => validateVariant({ person: { name: 'X' } })).toThrow(/hard facts/)
		expect(() => validateVariant({ education: [] })).toThrow(/hard facts/)
	})

	it('refuses unknown keys so a typo cannot silently do nothing', () => {
		expect(() => validateVariant({ hilights: [] })).toThrow(/unknown keys: hilights/)
	})

	it('lets a role overlay rewrite prose but not the head line', () => {
		expect(() => validateVariant({ experienceCopy: { nkp: { title: 'CTO' } } })).toThrow(
			/experienceCopy\.nkp sets title/,
		)
		expect(() => validateVariant({ experienceCopy: { nkp: { stack: ['Kafka'] } } })).toThrow(
			/experienceCopy\.nkp sets stack/,
		)
		expect(() => validateVariant({ experienceCopy: { nkp: { bullets: [] } } })).toThrow(
			/non-empty array/,
		)
		expect(validateVariant({ experienceCopy: { nkp: { bullets: ['One line.'] } } })).toBeTruthy()
	})

	it('validates skills rows as catalog ids or complete new rows', () => {
		expect(() => validateVariant({ skills: [] })).toThrow(/non-empty/)
		expect(() => validateVariant({ skills: [{ title: 'Only a title' }] })).toThrow(/skills\[0\]/)
		expect(
			validateVariant({ skills: ['frontendEngineering', { title: 'A', description: 'B' }] }),
		).toBeTruthy()
	})

	it('resolves skills from the catalog, with overrides and new rows', async () => {
		const [facts, messages] = await Promise.all([loadFacts(), loadMessages('en')])
		const canonical = resolveSkills(facts.curriculumVitaeSkills, messages, null)
		expect(canonical.map((row: { id: string | null }) => row.id)).toEqual(
			facts.curriculumVitaeSkills.map((row: { id: string }) => row.id),
		)

		const emphasised = resolveSkills(facts.curriculumVitaeSkills, messages, {
			emphasizeSkills: ['qualityAndTooling'],
		})
		expect(emphasised[0].id).toBe('qualityAndTooling')
		expect(emphasised).toHaveLength(canonical.length)

		const replaced = resolveSkills(facts.curriculumVitaeSkills, messages, {
			skills: [
				{ id: 'analysis', title: 'Analysis', description: 'Requirements' },
				{ id: 'frontendEngineering', title: 'Frontend' },
				'stateAndData',
			],
		})
		expect(replaced.map((row: { title: string }) => row.title)).toEqual([
			'Analysis',
			'Frontend',
			messages.skills.entries.stateAndData.title,
		])
		expect(replaced[1].description).toBe(messages.skills.entries.frontendEngineering.description)
	})

	it('uses overlay bullets verbatim and falls back to catalog prose', () => {
		const copy = { summary: 'S', descriptions: { a: 'A', b: 'B' } }
		expect(resolveEntryBody(copy, null)).toEqual(['A', 'B'])
		expect(resolveEntryBody(copy, { bullets: ['Only one'] })).toEqual(['Only one'])
		expect(resolveEntryBody({ summary: 'S', descriptions: { a: 'A' } }, null)).toEqual(['S'])
	})

	it('lets a summary-only overlay replace the body of a role with several bullets', () => {
		// The overlay used to change only what the catalog bullets were compared with, so on a
		// role with more than one bullet it was dropped without a word.
		const copy = { summary: 'S', descriptions: { a: 'A', b: 'B', c: 'C' } }
		expect(resolveEntryBody(copy, { summary: 'Rewritten' })).toEqual(['Rewritten'])
		// Bullets define the list; a summary next to them is not printed.
		expect(resolveEntryBody(copy, { summary: 'Rewritten', bullets: ['X', 'Y'] })).toEqual([
			'X',
			'Y',
		])
		// A blank summary is not an override.
		expect(resolveEntryBody(copy, { summary: '   ' })).toEqual(['A', 'B', 'C'])
	})

	it('prints a summary-only overlay for a real multi-bullet role', async () => {
		const messages = await loadMessages('en')
		const canonical = Object.values<string>(messages.experience.entries.blueghost.descriptions)
		expect(canonical.length).toBeGreaterThan(1)

		const html = await renderWith({
			experienceCopy: { blueghost: { summary: 'REPLACEMENT SUMMARY' } },
		})
		expect(html).toContain('<li>REPLACEMENT SUMMARY</li>')
		for (const bullet of canonical) expect(html).not.toContain(bullet.slice(0, 60))
		// The head line is still built from facts.
		expect(html).toContain('BlueGhost')
		expect(html).toContain('03/2025')
	})

	it('refuses a role summary that could only print an empty role', () => {
		expect(() => validateVariant({ experienceCopy: { nkp: { summary: 42 } } })).toThrow(
			/experienceCopy\.nkp\.summary must be a non-empty string/,
		)
		expect(() => validateVariant({ experienceCopy: { nkp: { summary: ' ' } } })).toThrow(
			/experienceCopy\.nkp\.summary must be a non-empty string/,
		)
		expect(validateVariant({ experienceCopy: { nkp: { summary: 'One line.' } } })).toBeTruthy()
	})

	it('renders overlay prose without touching the head line or the stack', async () => {
		const html = await renderWith({
			headline: 'Technical Analyst',
			taglineKeywords: ['Requirements'],
			summary: ['First paragraph.', 'Second paragraph.'],
			highlights: [{ title: 'Fit', body: 'Evidence.' }],
			skills: [{ title: 'Analysis', description: 'Requirements and design' }],
			experienceCopy: { nkp: { bullets: ['Overlay bullet for Seeder.'] } },
			earlierExperienceCopy: { austroBohemia: { summary: 'Overlay earlier summary.' } },
			hideExperience: ['foxconn'],
		})

		expect(html).toContain('Technical Analyst')
		expect(html).toContain('Requirements')
		expect((html.match(/class="summary"/g) ?? []).length).toBe(2)
		expect(html).toContain('Overlay bullet for Seeder.')
		expect(html).toContain('Overlay earlier summary.')
		expect(html).toContain('Analysis')
		expect(html).not.toContain('Foxconn DRC')
		// Facts survive the overlay.
		expect(html).toContain('Národní knihovna ČR')
		expect(html).toContain('02/2026')
		expect(html).toContain('PostgreSQL')
		expect(html).toContain('42 Prague')
	})

	it('escapes variant prose', async () => {
		const html = await renderWith({ headline: 'A <b>bold</b> & claim' })
		expect(html).toContain('A &lt;b&gt;bold&lt;/b&gt; &amp; claim')
		expect(html).not.toContain('<b>bold</b>')
	})
})

/**
 * A tailored application — a variant CV or a cover letter — is private (CV-14). Anything
 * under `public/` is served once deployed, so the generator refuses to write one there.
 */
describe('private application documents', () => {
	it('recognises paths inside the served public folder', () => {
		expect(isInsidePublic('public/acme/CV.pdf', repoRoot)).toBe(true)
		expect(isInsidePublic('./public/../public/acme/CV.pdf', repoRoot)).toBe(true)
		expect(isInsidePublic(resolve(repoRoot, 'public/curriculum-vitae/letter.pdf'), repoRoot)).toBe(
			true,
		)
		// A folder whose name merely starts with two dots is still inside.
		expect(isInsidePublic('public/..drafts/CV.pdf', repoRoot)).toBe(true)

		expect(isInsidePublic('tools/cv-pdf/out/CV.pdf', repoRoot)).toBe(false)
		expect(isInsidePublic('../new_job/cv/out/CV.pdf', repoRoot)).toBe(false)
		// A sibling that only shares the prefix is not the served folder.
		expect(isInsidePublic('public-drafts/CV.pdf', repoRoot)).toBe(false)
		expect(isInsidePublic('public/../CV.pdf', repoRoot)).toBe(false)
	})

	it('refuses a served output path and accepts the default one', () => {
		expect(() => assertPrivateOutput('public/acme/CV.pdf', 'a variant CV', repoRoot)).toThrow(
			/Refusing to write a variant CV .* inside public\//,
		)
		expect(() =>
			assertPrivateOutput('tools/cv-pdf/out/CV.pdf', 'a variant CV', repoRoot),
		).not.toThrow()
		// No --out: the build writes to its own gitignored folder.
		expect(() => assertPrivateOutput(undefined, 'a variant CV', repoRoot)).not.toThrow()
	})

	describe('on the command line', () => {
		let scratch: string
		const refused = resolve(repoRoot, 'public/__refused-by-test__')

		beforeAll(async () => {
			scratch = await mkdtemp(join(tmpdir(), 'cv-pdf-private-'))
			await writeFile(
				join(scratch, 'acme.en.json'),
				JSON.stringify({ slug: 'acme', locale: 'en', headline: 'Technical Analyst' }),
			)
			await writeFile(
				join(scratch, 'acme-letter.en.json'),
				JSON.stringify({
					slug: 'acme',
					locale: 'en',
					date: '2026-11-06',
					subject: 'Application',
					salutation: 'Dear team,',
					paragraphs: ['First.'],
					closing: 'Kind regards,',
				}),
			)
		})

		afterAll(async () => {
			await rm(scratch, { recursive: true, force: true })
			// Only exists if a build wrongly went ahead; never leave it in the served folder.
			await rm(refused, { recursive: true, force: true })
		})

		// The refusal comes before anything is loaded, so the process ends within a second.
		// The limits only keep a regression — a build that goes ahead and starts a browser —
		// from hanging the suite.
		const PROCESS_LIMIT_MS = 20_000
		const TEST_LIMIT_MS = 30_000

		const run = (script: string, args: string[]) =>
			spawnSync(process.execPath, [resolve(toolDir, script), ...args], {
				cwd: repoRoot,
				encoding: 'utf8',
				timeout: PROCESS_LIMIT_MS,
			})

		it(
			'stops a variant build before it writes under public/',
			() => {
				const result = run('build.mjs', [
					'--locale',
					'en',
					'--variant',
					join(scratch, 'acme.en.json'),
					'--out',
					'public/__refused-by-test__/CV.pdf',
				])
				expect(result.status).toBe(1)
				expect(result.stderr).toMatch(/Refusing to write a variant CV/)
				expect(existsSync(refused)).toBe(false)
			},
			TEST_LIMIT_MS,
		)

		it(
			'stops a cover-letter build before it writes under public/',
			() => {
				const result = run('build-letter.mjs', [
					'--locale',
					'en',
					'--letter',
					join(scratch, 'acme-letter.en.json'),
					'--out',
					'public/__refused-by-test__/letter.pdf',
				])
				expect(result.status).toBe(1)
				expect(result.stderr).toMatch(/Refusing to write a cover letter/)
				expect(existsSync(refused)).toBe(false)
			},
			TEST_LIMIT_MS,
		)
	})
})

describe('cv pdf masthead and skills markup', () => {
	it('shortens a profile URL to the address a reader can type', () => {
		expect(displayAddress('https://www.linkedin.com/in/karelkutchan/')).toBe(
			'linkedin.com/in/karelkutchan',
		)
		expect(displayAddress('https://github.com/Santinni')).toBe('github.com/Santinni')
		expect(displayAddress('https://codeguy.cz')).toBe('codeguy.cz')
	})

	it.each(['en', 'cs'])('prints profile addresses, not platform names (%s)', async (locale) => {
		const [html, facts] = await Promise.all([renderWith(null, locale), loadFacts()])
		const { linkedin, github } = facts.curriculumVitae.contact
		const contact = /<p class="contact">([\s\S]*?)<\/p>/.exec(html)?.[1] ?? ''

		// The link keeps the full URL from the shared contact facts; only its text is short.
		expect(contact).toContain(`<a href="${linkedin}">${displayAddress(linkedin)}</a>`)
		expect(contact).toContain(`<a href="${github}">${displayAddress(github)}</a>`)
		expect(contact).not.toMatch(/>\s*(?:LinkedIn|GitHub)\s*</)
	})

	it.each(['en', 'cs'])('groups each skill label with its own description (%s)', async (locale) => {
		const [html, facts, messages] = await Promise.all([
			renderWith(null, locale),
			loadFacts(),
			loadMessages(locale),
		])
		const rows = [
			...html.matchAll(/<div class="skillsRow"><dt>([^<]*)<\/dt><dd>([^<]*)<\/dd><\/div>/g),
		].map(([, title, description]) => ({ title, description }))

		expect(rows).toEqual(
			facts.curriculumVitaeSkills.map(({ id }: { id: string }) => ({
				title: messages.skills.entries[id].title,
				description: messages.skills.entries[id].description,
			})),
		)
		expect(rows).toHaveLength(7)
		// Nothing in the list sits outside a row.
		const list = /<dl class="skills">([\s\S]*?)<\/dl>/.exec(html)?.[1] ?? ''
		expect(list.replace(/<div class="skillsRow">[\s\S]*?<\/div>/g, '')).toBe('')
	})
})

describe('cover letter contract', () => {
	const letter = {
		slug: 'acme',
		locale: 'en',
		date: '2026-11-06',
		recipient: ['Acme', 'Hiring team'],
		subject: 'Application',
		salutation: 'Dear team,',
		paragraphs: ['First.', 'Second.'],
		closing: 'Kind regards,',
	}

	it('validates the letter shape', () => {
		expect(validateLetter(letter)).toBeTruthy()
		expect(() => validateLetter({ ...letter, date: '6.11.2026' })).toThrow(/YYYY-MM-DD/)
		expect(() => validateLetter({ ...letter, paragraphs: [] })).toThrow(/paragraphs/)
		expect(() => validateLetter({ ...letter, body: 'x' })).toThrow(/unknown keys: body/)
	})

	it('formats the date per locale', () => {
		expect(formatLetterDate('2026-11-06', 'cs')).toBe('6. listopadu 2026')
		expect(formatLetterDate('2026-11-06', 'en')).toBe('November 6, 2026')
	})

	describe('on a build machine west of UTC', () => {
		// A calendar date built at UTC midnight and formatted in the host timezone printed the
		// previous day — and, on the first of a month, the previous month in the footer. The zone
		// is switched inside the test so the property is proven however the suite is started; it
		// also holds when the whole run is started with TZ=America/Los_Angeles.
		const hostZone = Intl.DateTimeFormat().resolvedOptions().timeZone
		const hostTz = process.env.TZ

		beforeAll(() => {
			process.env.TZ = 'America/Los_Angeles'
		})

		afterAll(() => {
			// Deleting TZ does not move the clock back, so the original zone is set explicitly.
			process.env.TZ = hostZone
			if (hostTz === undefined) delete process.env.TZ
		})

		it('really runs eight hours behind UTC', () => {
			// Guards the test itself: without this the assertions below could pass in any zone.
			expect(Intl.DateTimeFormat().resolvedOptions().timeZone).toBe('America/Los_Angeles')
			expect(new Date(Date.UTC(2026, 10, 6)).getDate()).toBe(5)
		})

		it('prints the calendar day the letter file states', () => {
			expect(formatLetterDate('2026-11-06', 'en')).toBe('November 6, 2026')
			expect(formatLetterDate('2026-11-06', 'cs')).toBe('6. listopadu 2026')
			// First day of a month and of a year: the previous day is a different month or year.
			expect(formatLetterDate('2026-11-01', 'en')).toBe('November 1, 2026')
			expect(formatLetterDate('2027-01-01', 'cs')).toBe('1. ledna 2027')
		})

		it('prints the footer month of the letter date, not of the evening before', () => {
			expect(formatFooterMonth('2026-11-01', 'en')).toBe('November 2026')
			expect(formatFooterMonth('2026-11-01', 'cs')).toBe('listopad 2026')
		})

		it('prints the same footer month for one build instant on every machine', () => {
			// 03:00 UTC on 1 December is still 30 November in Los Angeles.
			const buildInstant = new Date('2026-12-01T03:00:00Z')
			expect(buildInstant.getMonth()).toBe(10)
			expect(formatFooterMonth(buildInstant, 'en')).toBe('December 2026')
			expect(formatFooterMonth(buildInstant, 'cs')).toBe('prosinec 2026')
		})
	})

	it('prints the shared identity layer with the letter body', async () => {
		const [facts, messages, tokens, printCss] = await Promise.all([
			loadFacts(),
			loadMessages('en'),
			loadLightTokens(),
			readFile(resolve(toolDir, 'cv-print.css'), 'utf8'),
		])
		const html = renderLetter({
			facts,
			messages,
			letter,
			locale: 'en',
			tokensCss: tokensToCss(tokens),
			fontCss: '',
			printCss,
		})
		expect(html).toContain(facts.curriculumVitae.person.name)
		expect(html).toContain(facts.curriculumVitae.contact.phone)
		// Same contact line as the CV: the profile prints as an address.
		expect(html).toContain(`>${displayAddress(facts.curriculumVitae.contact.linkedin)}</a>`)
		expect(html).toContain('class="letterRecipient"')
		expect(html).toContain('First.')
		expect(html).toContain('Kind regards,')
	})

	it('keeps the letter stylesheet token-only', async () => {
		const css = await readFile(resolve(toolDir, 'letter-print.css'), 'utf8')
		const withoutComments = css.replace(/\/\*[\s\S]*?\*\//g, '')
		expect(withoutComments).not.toMatch(/#[0-9a-f]{3,8}\b/i)
		expect(withoutComments).not.toMatch(/\b(rgb|hsl)a?\(/i)
		const tokens = await loadLightTokens()
		for (const match of css.matchAll(/var\((--space-\d+)\)/g)) {
			expect(tokens.has(match[1]), `${match[1]} is not defined in variables.css`).toBe(true)
		}
	})
})
