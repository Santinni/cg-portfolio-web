import { createHash, randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, request as api, test, type APIResponse } from '@playwright/test'
import type { ProfileContent } from '@/lib/professional-profile/schema'
import { findLayoutProblems, measureLayout } from '../../../tools/cv-pdf/layout-guard.mjs'

test.skip(process.env.PROFILE_E2E_FIRST_ACTIVATION !== 'true', 'Requires a fresh empty-profile stack')

const endpoint = '/api/professional-profile'
const locales = ['en', 'cs'] as const
const pdfPath = (locale: (typeof locales)[number]) =>
	`/curriculum-vitae/CV_Karel_Kutchan${locale === 'cs' ? '_CS' : ''}.pdf`

async function pdf(response: APIResponse) {
	expect(response.status()).toBe(200)
	expect(response.headers()['content-type']).toBe('application/pdf')
	expect(response.headers()['cache-control']).toContain('no-store')
	const bytes = await response.body()
	expect(bytes.subarray(0, 5).toString()).toBe('%PDF-')
	return bytes
}
const checksum = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex')

test('the first reviewed bilingual release is private until explicitly approved', async ({
	request,
	baseURL,
}) => {
	test.setTimeout(240_000)
	if (!baseURL) throw new Error('Isolated application URL is required')
	const anonymous = await api.newContext({ baseURL })
	try {
		expect((await anonymous.get(endpoint)).status()).toBe(401)
		const login = await request.post('/api/users/login', {
			data: { email: 'profile-admin@example.invalid', password: 'Profile-fixture-only-2026!' },
		})
		expect(login.status()).toBe(200)
		const post = (data: Record<string, unknown>) =>
			request.post(endpoint, { headers: { origin: baseURL }, data })
		const state = async () => {
			const response = await request.get(endpoint)
			expect(response.status()).toBe(200)
			return (await response.json()) as {
				draft: { content: ProfileContent; editToken: string } | null
				active: { generation: number; releaseKey: string | null }
				operations: unknown[]
			}
		}
		const empty = await state()
		expect(empty.draft).toBeNull()
		expect(empty.active).toEqual({ generation: 0, releaseKey: null })
		expect(empty.operations).toHaveLength(0)
		for (const locale of locales) expect((await anonymous.get(pdfPath(locale))).status()).toBe(404)

		expect((await post({ action: 'seed' })).status()).toBe(200)
		const draft = (await state()).draft
		if (!draft) throw new Error('First draft was not seeded')
		const name = 'First Activation Fixture'
		draft.content.facts.person.name = name
		Object.assign(draft.content.facts.contact, {
			email: 'activation@example.invalid',
			linkedin: 'https://example.invalid/in/activation',
			github: 'https://example.invalid/activation',
			website: 'https://example.invalid',
			websiteLabel: 'example.invalid',
			phone: '+1 202 555 0100',
			phoneHref: 'tel:+12025550100',
		})
		for (const locale of locales) {
			draft.content.translations[locale].fields.personNameGenitive = name
			draft.content.translations[locale].fields.personNameInstrumental = name
		}
		expect(
			(await post({ action: 'save', content: draft.content, expectedToken: draft.editToken }))
				.status(),
		).toBe(200)
		const saved = (await state()).draft
		if (!saved) throw new Error('First draft was not saved')
		const prepare = await post({
			action: 'prepare',
			kind: 'public',
			source: 'draft',
			commandKey: randomUUID(),
			expectedToken: saved.editToken,
		})
		expect(prepare.status()).toBe(200)
		const id = (await prepare.json()).result.id as string
		const candidate = async () => {
			const result = await request.get(`${endpoint}?candidate=${id}`)
			expect(result.status()).toBe(200)
			return result.json() as Promise<{
				operation: { status: string }
				snapshot: { contentHash: string }
			}>
		}
		await expect.poll(async () => (await candidate()).operation.status, {
			timeout: 150_000,
			intervals: [1_500, 3_000],
		}).toBe('ready')
		const printCss = readFileSync('tools/cv-pdf/cv-print.css', 'utf8')
		const reviewed: Array<{ locale: (typeof locales)[number]; bytes: Buffer }> = []
		for (const locale of locales) {
			reviewed.push({
				locale,
				bytes: await pdf(await request.get(`${endpoint}/download?id=${id}&locale=${locale}`)),
			})
			expect((await anonymous.get(pdfPath(locale))).status()).toBe(404)
			expect((await anonymous.get(`${pdfPath(locale)}?r=${id}`)).status()).toBe(404)
		}
		expect(
			findLayoutProblems(
				reviewed.map(({ locale, bytes }) => ({ label: locale, fills: measureLayout(bytes, printCss) })),
				{ expectedPageCount: 2 },
			),
		).toEqual([])

		const activate = {
			action: 'activate',
			releaseKey: id,
			expectedGeneration: 0,
			operationKey: randomUUID(),
			confirmationHash: (await candidate()).snapshot.contentHash,
			mode: 'publish',
		}
		expect((await post({ ...activate, confirmed: false })).status()).toBe(400)
		expect((await state()).active).toEqual({ generation: 0, releaseKey: null })
		for (const { locale } of reviewed) {
			const path = locale === 'cs' ? '/cs/curriculum-vitae' : '/curriculum-vitae'
			const unavailable = await anonymous.get(path)
			expect((await unavailable.text()).includes(`data-profile-release="${id}"`)).toBe(false)
			expect((await anonymous.get(pdfPath(locale))).status()).toBe(404)
		}

		expect((await post({ ...activate, confirmed: true })).status()).toBe(200)
		expect((await state()).active).toEqual({ generation: 1, releaseKey: id })
		for (const { locale, bytes } of reviewed) {
			const path = locale === 'cs' ? '/cs/curriculum-vitae' : '/curriculum-vitae'
			const page = await anonymous.get(path)
			expect(page.status()).toBe(200)
			const html = await page.text()
			expect(html.includes(name)).toBe(true)
			expect(html.includes(`data-profile-release="${id}"`)).toBe(true)
			for (const url of [pdfPath(locale), `${pdfPath(locale)}?r=${id}`]) {
				expect(checksum(await pdf(await anonymous.get(url)))).toBe(checksum(bytes))
			}
			const head = await anonymous.head(`${pdfPath(locale)}?r=${id}`)
			expect(head.status()).toBe(200)
			expect(head.headers()['content-length']).toBe(String(bytes.length))
		}
	} finally {
		await anonymous.dispose()
	}
})
