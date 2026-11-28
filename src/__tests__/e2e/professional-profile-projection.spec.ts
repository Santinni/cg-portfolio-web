import { expect, test as base, type APIRequestContext, type Page } from '@playwright/test'
import type { ProfileContent, ProfileLocale } from '@/lib/professional-profile/validation'

// Separate documentation-range clients prevent this scenario's page/API traffic
// from sharing the admin workflow's rate budget. CMS CI runs one worker globally.
const test = base.extend({
	extraHTTPHeaders: async ({ extraHTTPHeaders }, provideHeaders, info) => {
		const project = ['chromium', 'firefox', 'webkit', 'mobile-chrome'].indexOf(info.project.name)
		await provideHeaders({
			...extraHTTPHeaders,
			'X-Forwarded-For': `198.51.100.${17 + Math.max(project, 0) * 32 + info.retry * 8}`,
		})
	},
})
test.skip(process.env.PROFILE_E2E !== 'true', 'Requires isolated CMS profile/worker fixture')
test.describe.configure({ mode: 'serial' })

const endpoint = '/api/professional-profile'
const articlePath = '/insights/profile-navigation-fixture'
type State = {
	draft: { content: ProfileContent; editToken: string }
	active: { releaseKey: string; generation: number }
	operations: { id: string; status: string }[]
}

async function state(request: APIRequestContext): Promise<State> {
	const response = await request.get(endpoint)
	expect(response.status()).toBe(200)
	return response.json()
}

async function command<T>(
	request: APIRequestContext,
	origin: string,
	data: Record<string, unknown>,
): Promise<T> {
	const response = await request.post(endpoint, { headers: { Origin: origin }, data })
	expect(response.status(), `Profile command ${data.action}`).toBe(200)
	return (await response.json()).result as T
}

async function publication(
	page: Page,
	locale: ProfileLocale,
	id: string,
	name: string,
	role: string,
	location: string,
	article = false,
) {
	await expect(page.locator('main[data-profile-release]')).toHaveAttribute(
		'data-profile-release',
		id,
	)
	await expect(page.getByRole('main')).toHaveCount(1)
	await expect(page.getByRole('contentinfo')).toHaveCount(1)
	await expect(page.locator('html')).toHaveAttribute('lang', locale)
	const footer = page.getByRole('contentinfo')
	await expect(footer).toHaveAttribute('data-profile-release', id)
	await expect(footer).toContainText(name)
	await expect(footer).toContainText(role)
	await expect(footer).toContainText(location)
	if (!article) {
		await expect(page.locator('meta[name="author"]')).toHaveAttribute('content', name)
		await expect(page.locator('meta[name="creator"]')).toHaveAttribute('content', name)
		await expect(page.locator('meta[name="keywords"]')).toHaveAttribute('content', new RegExp(role))
		await expect(page.locator('meta[name="keywords"]')).toHaveAttribute(
			'content',
			new RegExp(location),
		)
	}
}

test('one bilingual publication reaches every professional projection without exposing discarded editorial data', async ({
	page,
	request,
	baseURL,
}, info) => {
	test.setTimeout(420000)
	const login = await request.post('/api/users/login', {
		data: { email: 'profile-admin@example.invalid', password: 'Profile-fixture-only-2026!' },
	})
	expect(login.status()).toBe(200)
	const original = await state(request)
	expect(Boolean(original.active.releaseKey)).toBe(true)
	const originalRelease = (await (
		await request.get(`${endpoint}?candidate=${original.active.releaseKey}`)
	).json()) as { snapshot: { contentHash: string } }
	const content = structuredClone(original.draft.content)
	const token = `${info.project.name} ${info.retry}`
	const name = `Projection Fixture ${info.project.name}`
	const email = `projection-${info.project.name}@example.invalid`
	content.facts.person.name = name
	content.facts.person.locationId = 'brnoCzechRepublic'
	content.facts.positioning.roleId = 'principalSoftwareEngineer'
	content.facts.contact.email = email

	// Remove a real shared bullet/paragraph, rather than just replacing their text.
	// Neither server translation merging nor a client provider may resurrect them.
	expect(content.facts.experience[0].bulletIds.length).toBeGreaterThan(1)
	expect(content.facts.profileParagraphs.length).toBeGreaterThan(1)
	const removedBullet = content.facts.experience[0].bulletIds.pop()!
	const removedParagraph = content.facts.profileParagraphs.pop()!.id
	const obsolete = (['en', 'cs'] as const).flatMap((locale) => [
		original.draft.content.translations[locale].experience[0].descriptions.find(
			(entry) => entry.id === removedBullet,
		)!.text,
		original.draft.content.translations[locale].profileParagraphs.find(
			(entry) => entry.id === removedParagraph,
		)!.text,
	])
	const copy = {
		en: {
			role: 'Principal Software Engineer',
			location: 'Brno, Czechia',
			intro: `Runtime professional introduction ${token}.`,
			compact: `Runtime compact experience ${token}.`,
			snapshot: `Runtime experience snapshot ${token}.`,
			about: `Runtime About introduction ${token}.`,
			experience: `Runtime Experience narrative ${token}.`,
			capabilities: `Runtime engineering capabilities ${token}.`,
			availability: `Runtime availability statement ${token}.`,
			skill: `Runtime skill ${token}`,
			project: `Runtime project ${token}`,
			summary: `Runtime engagement summary ${token}.`,
		},
		cs: {
			role: 'Principal software engineer',
			location: 'Brno, Česká republika',
			intro: `Profesní úvod pro ověření ${token}.`,
			compact: `Stručná praxe pro ověření ${token}.`,
			snapshot: `Přehled praxe pro ověření ${token}.`,
			about: `Osobní úvod pro ověření ${token}.`,
			experience: `Profesní příběh pro ověření ${token}.`,
			capabilities: `Inženýrské schopnosti pro ověření ${token}.`,
			availability: `Dostupnost pro ověření ${token}.`,
			skill: `Dovednost pro ověření ${token}`,
			project: `Projekt pro ověření ${token}`,
			summary: `Shrnutí spolupráce pro ověření ${token}.`,
		},
	}
	for (const locale of ['en', 'cs'] as const) {
		const translation = content.translations[locale]
		const changed = copy[locale]
		Object.assign(translation.fields, {
			'home.hero.eyebrow': `<identity>{name}</identity> / ${changed.role.toUpperCase()} / BRNO`,
			'curriculumVitae.hero.role': changed.role,
			'contact.methods.location.value': changed.location,
			'footer.role': `${changed.role} · Brno`,
			'home.hero.paragraphs.experience': changed.intro,
			'home.hero.paragraphsCompact.experience': changed.compact,
			'home.experience.description': changed.snapshot,
			'about.hero.intro': changed.about,
			'experience.hero.intro': changed.experience,
			'experience.capabilities.list': changed.capabilities,
			'curriculumVitae.hero.intro': changed.intro,
			availability: changed.availability,
			personNameGenitive: name,
			personNameInstrumental: name,
		})
		for (const surface of ['home', 'about', 'experience', 'contact', 'curriculumVitae'] as const)
			translation.fields[`${surface}.metadata.description`] =
				`${name}. ${changed.role}. ${changed.location}. ${surface} ${token}.`
		translation.skills[0].title = changed.skill
		translation.projects[0].title = changed.project
		const locationHighlight = translation.highlights.find((entry) => entry.id === 'location')!
		locationHighlight.title = 'Brno'
		locationHighlight.description = `${changed.location}.`
		translation.experience[0].summary = changed.summary
		translation.progression[0].description = `${changed.experience} Progression.`
		translation.education[0].degree = `${translation.education[0].degree} (${token})`
		translation.languages[0].level = `${translation.languages[0].level} (${token})`
		translation.experience[0].descriptions = translation.experience[0].descriptions.filter(
			(entry) => entry.id !== removedBullet,
		)
		translation.profileParagraphs = translation.profileParagraphs.filter(
			(entry) => entry.id !== removedParagraph,
		)
	}

	// Article authorship remains article-editorial data, independent of the profile owner.
	await page.goto(articlePath)
	await expect(page.getByText('Profile Fixture Author', { exact: true }).first()).toBeVisible()
	const articleAuthors = await page
		.locator('meta[name="author"]')
		.evaluateAll((elements) => elements.map((element) => element.getAttribute('content')))
	const articleTitle = await page.title()
	try {
		const saved = await command<{ editToken: string }>(request, baseURL!, {
			action: 'save',
			content,
			expectedToken: original.draft.editToken,
		})
		const prepared = await command<{ id: string }>(request, baseURL!, {
			action: 'prepare',
			source: 'draft',
			kind: 'public',
			commandKey: crypto.randomUUID(),
			expectedToken: saved.editToken,
		})
		await expect
			.poll(
				async () => {
					const operation = (await state(request)).operations.find(
						(entry) => entry.id === prepared.id,
					)
					return operation?.status === 'ready' || operation?.status === 'failed'
				},
				{ timeout: 260000, intervals: [3000] },
			)
			.toBe(true)
		expect(
			(await state(request)).operations.find((entry) => entry.id === prepared.id)?.status,
		).toBe('ready')
		const candidate = (await (
			await request.get(`${endpoint}?candidate=${prepared.id}`)
		).json()) as { snapshot: { contentHash: string } }
		await command(request, baseURL!, {
			action: 'activate',
			releaseKey: prepared.id,
			expectedGeneration: (await state(request)).active.generation,
			operationKey: crypto.randomUUID(),
			confirmationHash: candidate.snapshot.contentHash,
			confirmed: true,
			mode: 'publish',
		})

		for (const locale of ['en', 'cs'] as const) {
			const changed = copy[locale]
			for (const route of [
				'',
				'/about',
				'/experience',
				'/contact',
				'/contact/book',
				'/curriculum-vitae',
				'/work',
				'/work/energy-customer-portal',
				'/insights',
			]) {
				const path = `${locale === 'cs' ? '/cs' : ''}${route}` || '/'
				const response = await page.goto(path)
				expect(response?.status()).toBe(200)
				await publication(page, locale, prepared.id, name, changed.role, changed.location)
				await expect(
					page.getByRole('contentinfo').locator('[data-contact-method="email"]'),
				).toHaveAttribute('href', `mailto:${email}`)
				const main = page.getByRole('main')
				if (!route) {
					await expect(main).toContainText(changed.intro)
					await expect(main).toContainText(changed.compact)
					await expect(main).toContainText(changed.snapshot)
					await expect(main).toContainText(changed.availability)
					await expect(main.locator('[aria-labelledby="hero-heading"]')).toContainText(name)
					await expect(main.locator('[aria-labelledby="hero-heading"]')).toContainText(
						changed.role.toUpperCase(),
					)
					await expect(page).toHaveTitle(new RegExp(name))
				}
				if (route === '/about') await expect(main).toContainText(changed.about)
				if (route === '/experience') {
					await expect(main).toContainText(changed.experience)
					await expect(main).toContainText(changed.capabilities)
					await expect(main).toContainText(content.translations[locale].progression[0].description)
				}
				if (route === '/contact') {
					await expect(main).toContainText(changed.availability)
					await expect(main.locator('[data-contact-method="email"]')).toHaveAttribute(
						'href',
						`mailto:${email}`,
					)
				}
				if (route === '/contact/book') {
					await expect(main.locator('[data-booking-email]')).toHaveAttribute(
						'href',
						`mailto:${email}`,
					)
					await expect(page.locator('meta[name="description"]')).toHaveAttribute(
						'content',
						new RegExp(name),
					)
				}
				if (route === '/curriculum-vitae') {
					for (const value of [
						name,
						changed.role,
						changed.intro,
						changed.skill,
						changed.project,
						changed.summary,
					])
						await expect(main).toContainText(value)
					await expect(main).toContainText(content.translations[locale].education[0].degree)
					await expect(main).toContainText(content.translations[locale].languages[0].level)
					await expect(main.locator('[data-contact-method="email"]')).toHaveAttribute(
						'href',
						`mailto:${email}`,
					)
				}
				if (route === '/experience' || route === '/curriculum-vitae') {
					const downloads = main.locator('a[download]')
					expect(await downloads.count()).toBeGreaterThan(0)
					for (const download of await downloads.all()) {
						await expect(download).toHaveAttribute('aria-label', new RegExp(name))
						await expect(download).toHaveAttribute(
							'href',
							`/curriculum-vitae/CV_Karel_Kutchan${locale === 'cs' ? '_CS' : ''}.pdf?r=${prepared.id}`,
						)
					}
				}
				const html = await page.content()
				const raw = await response!.text()
				// Boolean assertions deliberately keep source phone/editorial text out of diagnostics.
				for (const body of [html, raw]) {
					expect(
						body.includes(content.facts.contact.phone) ||
							body.includes(content.facts.contact.phoneHref),
					).toBe(false)
					expect(body.includes('phoneHref') || body.includes('professionalProfileAdmin')).toBe(
						false,
					)
					expect(obsolete.some((text) => body.includes(text))).toBe(false)
				}
			}
			const pdf = await request.get(
				`/curriculum-vitae/CV_Karel_Kutchan${locale === 'cs' ? '_CS' : ''}.pdf?r=${prepared.id}`,
			)
			expect(pdf.status()).toBe(200)
			expect(pdf.headers()['content-type']).toBe('application/pdf')
			expect((await pdf.body()).subarray(0, 5).toString()).toBe('%PDF-')
		}
		const articleResponse = await page.goto(articlePath)
		await publication(page, 'en', prepared.id, name, copy.en.role, copy.en.location, true)
		await expect(page.getByText('Profile Fixture Author', { exact: true }).first()).toBeVisible()
		await expect(
			page.getByRole('contentinfo').locator('[data-contact-method="email"]'),
		).toHaveAttribute('href', `mailto:${email}`)
		for (const body of [await page.content(), await articleResponse!.text()]) {
			expect(
				body.includes(content.facts.contact.phone) ||
					body.includes(content.facts.contact.phoneHref),
			).toBe(false)
			expect(obsolete.some((text) => body.includes(text))).toBe(false)
		}
		expect(await page.title()).toBe(articleTitle)
		expect(
			await page
				.locator('meta[name="author"]')
				.evaluateAll((elements) => elements.map((element) => element.getAttribute('content'))),
		).toEqual(articleAuthors)
		const redirect = await request.get(`/cs${articlePath}`, { maxRedirects: 0 })
		expect(redirect.status()).toBe(307)
		expect(redirect.headers().location).toBe(articlePath)
		expect(/hreflang="cs"/.test(redirect.headers().link ?? '')).toBe(false)

		// These leaves share one root layout: prove actual client navigation, prefetch and Back.
		await page.goto('/cs/work/energy-customer-portal')
		await publication(page, 'cs', prepared.id, name, copy.cs.role, copy.cs.location)
		await page.evaluate(() => {
			;(window as Window & { projectionNavigation?: string }).projectionNavigation = 'same-client'
		})
		const cv = page.locator('footer a[href="/cs/curriculum-vitae"]')
		await cv.scrollIntoViewIfNeeded()
		await cv.focus()
		await cv.click()
		await page.waitForURL('**/cs/curriculum-vitae')
		await publication(page, 'cs', prepared.id, name, copy.cs.role, copy.cs.location)
		expect(
			await page.evaluate(
				() => (window as Window & { projectionNavigation?: string }).projectionNavigation,
			),
		).toBe('same-client')
		await page.goBack()
		await publication(page, 'cs', prepared.id, name, copy.cs.role, copy.cs.location)
	} finally {
		// Restore through domain commands even after a browser assertion fails.
		const current = await state(request)
		if (current.active.releaseKey !== original.active.releaseKey)
			await command(request, baseURL!, {
				action: 'activate',
				releaseKey: original.active.releaseKey,
				expectedGeneration: current.active.generation,
				operationKey: crypto.randomUUID(),
				confirmationHash: originalRelease.snapshot.contentHash,
				confirmed: true,
				mode: 'restore',
			})
		const latest = await state(request)
		if (JSON.stringify(latest.draft.content) !== JSON.stringify(original.draft.content))
			await command(request, baseURL!, {
				action: 'save',
				content: original.draft.content,
				expectedToken: latest.draft.editToken,
			})
	}
})
