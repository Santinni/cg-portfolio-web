import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test'

// Each isolated scenario represents a separate client. Both page and request fixtures
// inherit this header, so health checks and other projects do not share its rate budget.
const test = base.extend({
	extraHTTPHeaders: async ({ extraHTTPHeaders }, provideHeaders, testInfo) => {
		const project = ['chromium', 'firefox', 'webkit', 'mobile-chrome'].indexOf(
			testInfo.project.name,
		)
		const scenario = testInfo.title.startsWith('anonymous')
			? 0
			: testInfo.title.startsWith('admin editor')
				? 1
				: testInfo.title.startsWith('owner saves')
					? 2
					: 3
		await provideHeaders({
			...extraHTTPHeaders,
			'X-Forwarded-For': `192.0.2.${1 + Math.max(project, 0) * 32 + testInfo.retry * 8 + scenario}`,
		})
	},
})

test.skip(process.env.PROFILE_E2E !== 'true', 'Requires isolated CMS profile/worker fixture')
test.describe.configure({ mode: 'serial' })
const endpoint = '/api/professional-profile'
const password = 'Profile-fixture-only-2026!'

async function login(request: APIRequestContext, role: string) {
	const response = await request.post('/api/users/login', {
		data: { email: `profile-${role}@example.invalid`, password },
	})
	expect(response.ok()).toBeTruthy()
}

async function keyboardCommand(page: Page, action: string, buttonName: string) {
	const response = page.waitForResponse(
		(response) =>
			response.url().endsWith(endpoint) &&
			response.request().method() === 'POST' &&
			response.request().postDataJSON().action === action,
	)
	await page.getByRole('button', { name: buttonName, exact: true }).focus()
	await page.keyboard.press('Enter')
	const result = await response
	expect(result.status()).toBe(200)
	return (await result.json()).result
}

test('anonymous and editorial roles cannot read or write professional content', async ({
	request,
	baseURL,
}) => {
	expect((await request.get(endpoint)).status()).toBe(401)
	for (const collection of ['professional-profiles', 'profile-releases', 'cv-variants'])
		expect((await request.get(`/api/${collection}`)).status()).toBe(403)
	const graphql = await request.post('/api/graphql', {
		data: { query: '{ ProfessionalProfiles { docs { id content } } }' },
	})
	const graphqlBody = await graphql.json()
	// This application mounts Payload REST only. The REST catch-all rejects the
	// unmounted GraphQL endpoint; it does not return GraphQL's errors envelope.
	expect(graphql.status()).toBe(404)
	expect(graphqlBody).toEqual({ message: expect.any(String) })
	expect(graphqlBody).not.toHaveProperty('data')
	for (const role of ['publisher', 'author']) {
		await login(request, role)
		expect((await request.get(endpoint)).status()).toBe(403)
		expect((await request.get('/api/professional-profiles/versions')).status()).toBe(403)
		expect(
			(
				await request.post(endpoint, { headers: { Origin: baseURL! }, data: { action: 'seed' } })
			).status(),
		).toBe(403)
		await request.post('/api/users/logout')
	}
})

test('admin editor separates draft saving, private export and reviewed publication', async ({
	page,
	request,
	baseURL,
}) => {
	await login(request, 'admin')
	const state = await (await request.get(endpoint)).json()
	const cookies = await request.storageState()
	await page.context().addCookies(cookies.cookies)
	await page.goto('/admin/professional-profile')
	await expect(
		page.getByRole('heading', {
			name: /Professional profile|Profesní profil/,
			exact: true,
			level: 1,
		}),
	).toBeVisible()
	await expect(
		page.getByRole('button', { name: /Save draft|Uložit koncept/, exact: true }),
	).toBeVisible()
	// No write can be initiated cross-origin even with a valid admin session.
	expect(
		(
			await request.post(endpoint, {
				headers: { Origin: 'https://untrusted.example' },
				data: { action: 'seed' },
			})
		).status(),
	).toBe(403)
	const exported = await request.post(endpoint, {
		headers: { Origin: baseURL! },
		data: {
			action: 'prepare',
			kind: 'private',
			source: 'draft',
			locale: 'cs',
			commandKey: crypto.randomUUID(),
			expectedToken: state.draft.editToken,
		},
	})
	expect(exported.ok()).toBeTruthy()
	const operation = (await exported.json()).result
	await expect
		.poll(
			async () => {
				const latest = await (await request.get(endpoint)).json()
				return latest.operations.find((entry: { id: string }) => entry.id === operation.id)?.status
			},
			{ timeout: 120000, intervals: [5000] },
		)
		.toBe('ready')
	const pdf = await request.get(`${endpoint}/download?id=${operation.id}&locale=cs`)
	expect(pdf.headers()['content-type']).toBe('application/pdf')
	expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-')
	expect((await (await request.get(endpoint)).json()).active).toEqual(state.active)
	await request.post('/api/users/logout')
	expect((await request.get(`${endpoint}/download?id=${operation.id}&locale=cs`)).status()).toBe(
		401,
	)
	expect(
		(await request.get(`/curriculum-vitae/CV_Karel_Kutchan_CS.pdf?r=${operation.id}`)).status(),
	).toBe(404)
})

test('owner saves paired draft, reviews frozen previews, publishes once and restores by keyboard', async ({
	page,
	request,
	baseURL,
}) => {
	test.setTimeout(360000)
	await login(request, 'admin')
	const original = await (await request.get(endpoint)).json()
	expect(original.active.releaseKey).toBeTruthy()
	const originalRelease = await (
		await request.get(`${endpoint}?candidate=${original.active.releaseKey}`)
	).json()
	const originalPdf = await request.get(
		`/curriculum-vitae/CV_Karel_Kutchan.pdf?r=${original.active.releaseKey}`,
	)
	expect(originalPdf.status()).toBe(200)
	const originalPdfBytes = await originalPdf.body()
	await page.context().addCookies((await request.storageState()).cookies)
	const actions: string[] = []
	page.on('request', (request) => {
		if (request.method() === 'POST' && request.url().endsWith(endpoint))
			actions.push(request.postDataJSON().action)
	})
	const enIntro = `${original.draft.content.translations.en.fields['about.hero.intro']} Publication workflow fixture.`
	const csIntro = `${original.draft.content.translations.cs.fields['about.hero.intro']} Test publikačního postupu.`
	try {
		await page.goto('/admin/professional-profile')
		await expect(
			page.getByRole('heading', { name: 'Professional profile', exact: true, level: 1 }),
		).toBeVisible()
		await page.getByText('Page introductions and metadata', { exact: true }).focus()
		await page.keyboard.press('Enter')
		const editorial = page
			.locator('details')
			.filter({ has: page.getByText('Page introductions and metadata', { exact: true }) })
		const enField = editorial
			.locator('fieldset[lang="en"]')
			.getByRole('textbox', { name: 'About — introduction', exact: true })
		const csField = editorial
			.locator('fieldset[lang="cs"]')
			.getByRole('textbox', { name: 'About — introduction', exact: true })
		await enField.fill(enIntro)
		await csField.fill(csIntro)
		await expect(page.getByText('Unsaved local changes', { exact: true })).toBeVisible()
		await expect(
			page.getByRole('button', { name: 'Prepare bilingual publication', exact: true }),
		).toBeDisabled()
		expect(actions).toEqual([])
		await keyboardCommand(page, 'save', 'Save draft')
		await expect(
			page.getByText('Draft saved. Public content did not change.', { exact: true }),
		).toBeVisible()
		const saved = await (await request.get(endpoint)).json()
		expect(saved.active).toEqual(original.active)
		expect(saved.draft.content.translations.en.fields['about.hero.intro']).toBe(enIntro)
		expect(saved.draft.content.translations.cs.fields['about.hero.intro']).toBe(csIntro)
		const prepared = await keyboardCommand(page, 'prepare', 'Prepare bilingual publication')
		await enField.fill(`${enIntro} Unsaved edit excluded from publication.`)
		// The UI owns progress polling. Wait for the actual ready artifact link instead of adding a second poller.
		const enPdf = page.locator(`a[href="${endpoint}/download?id=${prepared.id}&locale=en"]`).first()
		await expect(enPdf).toBeVisible({ timeout: 260000 })
		const candidateRow = page.getByRole('listitem').filter({ has: enPdf })
		await candidateRow.getByRole('button', { name: 'Review publication', exact: true }).focus()
		await page.keyboard.press('Enter')
		await expect(
			page.getByRole('heading', { name: 'Review publication', exact: true }),
		).toBeVisible()
		await expect(
			page.getByText(
				'The saved or local draft has newer changes that are excluded from this frozen candidate.',
				{ exact: true },
			),
		).toBeVisible()
		for (const [locale, intro] of [
			['EN', enIntro],
			['CS', csIntro],
		] as const) {
			const previewRedirect = await request.get(
				`${endpoint}/preview?candidate=${prepared.id}&locale=${locale.toLowerCase()}&route=%2Fabout`,
				{ maxRedirects: 0 },
			)
			expect(previewRedirect.status()).toBe(307)
			expect(new URL(previewRedirect.headers().location, baseURL).origin).toBe(
				new URL(baseURL!).origin,
			)
			const previewEvent = page.context().waitForEvent('page')
			await page.getByRole('link', { name: `Preview About (${locale})`, exact: true }).focus()
			await page.keyboard.press('Enter')
			const preview = await previewEvent
			await expect(preview.getByText(intro, { exact: true })).toBeVisible()
			expect(new URL(preview.url()).origin).toBe(new URL(baseURL!).origin)
			await expect(preview.locator('html')).toHaveAttribute('lang', locale.toLowerCase())
			await preview.close()
			const pdf = await request.get(
				`${endpoint}/download?id=${prepared.id}&locale=${locale.toLowerCase()}`,
			)
			expect(pdf.headers()['content-type']).toBe('application/pdf')
			expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-')
		}
		expect(
			(await request.get(`/curriculum-vitae/CV_Karel_Kutchan.pdf?r=${prepared.id}`)).status(),
		).toBe(404)
		await page.getByRole('button', { name: 'Publish this candidate', exact: true }).focus()
		await page.keyboard.press('Enter')
		await expect(page.getByRole('button', { name: 'Confirm', exact: true })).toHaveCount(1)
		expect(actions).toEqual(['save', 'prepare'])
		expect((await (await request.get(endpoint)).json()).active).toEqual(original.active)
		await keyboardCommand(page, 'activate', 'Confirm')
		await expect(
			page.getByText('Publication committed successfully.', { exact: true }),
		).toBeVisible()
		const published = await (await request.get(endpoint)).json()
		expect(published.active).toEqual({
			releaseKey: prepared.id,
			generation: original.active.generation + 1,
		})
		for (const [route, intro] of [
			['/about', enIntro],
			['/cs/about', csIntro],
		] as const) {
			const publicResponse = await request.get(route)
			expect(publicResponse.status()).toBe(200)
			const html = await publicResponse.text()
			expect(html).toContain(
				intro.endsWith('Test publikačního postupu.')
					? 'Test publikačního postupu.'
					: 'Publication workflow fixture.',
			)
			expect(html).not.toContain('Unsaved edit excluded from publication.')
		}
		const oldPdf = page
			.locator(`a[href="${endpoint}/download?id=${original.active.releaseKey}&locale=en"]`)
			.first()
		const oldRow = page.getByRole('listitem').filter({ has: oldPdf })
		await oldRow.getByRole('button', { name: 'Review publication', exact: true }).focus()
		await page.keyboard.press('Enter')
		await page.getByRole('button', { name: 'Restore this publication', exact: true }).focus()
		await page.keyboard.press('Enter')
		await keyboardCommand(page, 'activate', 'Confirm')
		await expect(page.getByText('Previous publication restored.', { exact: true })).toBeVisible()
		const restored = await (await request.get(endpoint)).json()
		expect(restored.active).toEqual({
			releaseKey: original.active.releaseKey,
			generation: original.active.generation + 2,
		})
		expect(actions).toEqual(['save', 'prepare', 'activate', 'activate'])
		expect(restored.history[0]).toMatchObject({
			action: 'restore',
			release_key: original.active.releaseKey,
		})
		const restoredPdf = await request.get(
			`/curriculum-vitae/CV_Karel_Kutchan.pdf?r=${original.active.releaseKey}`,
		)
		expect(await restoredPdf.body()).toEqual(originalPdfBytes)
	} finally {
		// Every project leaves the shared isolated fixture's public content and draft unchanged.
		const current = await (await request.get(endpoint)).json()
		if (current.active.releaseKey !== original.active.releaseKey) {
			const restored = await request.post(endpoint, {
				headers: { Origin: baseURL! },
				data: {
					action: 'activate',
					releaseKey: original.active.releaseKey,
					expectedGeneration: current.active.generation,
					operationKey: crypto.randomUUID(),
					confirmationHash: originalRelease.snapshot.contentHash,
					confirmed: true,
					mode: 'restore',
				},
			})
			expect(restored.status()).toBe(200)
		}
		const latest = await (await request.get(endpoint)).json()
		if (JSON.stringify(latest.draft.content) !== JSON.stringify(original.draft.content)) {
			const saved = await request.post(endpoint, {
				headers: { Origin: baseURL! },
				data: {
					action: 'save',
					content: original.draft.content,
					expectedToken: latest.draft.editToken,
				},
			})
			expect(saved.status()).toBe(200)
		}
	}
})

test('public document, footer and PDF links stay pinned across navigation', async ({
	page,
	request,
}) => {
	for (const route of [
		'/curriculum-vitae',
		'/cs/curriculum-vitae',
		'/work',
		'/contact/book',
		'/insights',
	]) {
		await page.goto(route)
		await expect(page.locator('html')).toHaveAttribute(
			'lang',
			route.startsWith('/cs') ? 'cs' : 'en',
		)
		await expect(page.getByRole('main')).toHaveCount(1)
		await expect(page.getByRole('contentinfo')).toHaveCount(1)
		await expect(page.getByRole('contentinfo')).toContainText('Karel Kutchan')
		const html = await page.content()
		expect(html).not.toContain('phoneHref')
	}
	await page.goto('/cs/curriculum-vitae')
	const download = page.locator('a[href*="CV_Karel_Kutchan_CS.pdf?r="]').first()
	await expect(download).toBeVisible()
	const response = await request.get((await download.getAttribute('href'))!)
	expect(response.headers()['content-type']).toBe('application/pdf')
	expect(response.headers()['cache-control']).toBe('no-store')
	expect((await response.body()).subarray(0, 5).toString()).toBe('%PDF-')
})
