import { describe, expect, it, vi } from 'vitest'
import { createPublicProfileReader, readProfilePreview } from '@/lib/professional-profile/reader'
import { createSeedProfile } from '@/lib/professional-profile/seed'
import { createSnapshot } from '@/lib/professional-profile/schema'
import { toPublicProfile } from '@/lib/professional-profile/projection'
import {
	getProfessionalTranslations,
	mergeProfessionalMessages,
} from '@/lib/professional-profile/messages'
import en from '../../../messages/en.json'
import { publicMessages } from '@/i18n/public-messages'
import { profileContactMethods } from '@/lib/professional-profile/contact'
import { withProfessionalMetadata } from '@/lib/professional-profile/messages'

vi.mock('server-only', () => ({}))
vi.mock('next/server', () => ({ connection: vi.fn() }))
vi.mock('next/headers', () => ({ headers: vi.fn() }))
vi.mock('next-intl/server', async () => {
	const [{ default: en }, { default: cs }] = await Promise.all([
		import('../../../messages/en.json'),
		import('../../../messages/cs.json'),
	])
	return {
		getMessages: async ({ locale }: { locale: 'en' | 'cs' }) =>
			structuredClone(locale === 'cs' ? cs : en),
	}
})

const snapshot = () =>
	createSnapshot(createSeedProfile(), {
		sourceId: 'draft',
		rendererHash: 'f'.repeat(64),
		issuedAt: '2026-11-09T00:00:00Z',
	})
function setup(mode = 'cms') {
	const frozen = snapshot()
	const repository = {
		active: vi.fn().mockResolvedValue({ releaseKey: 'release-1', generation: 4 }),
		operation: vi
			.fn()
			.mockResolvedValue({ kind: 'public', status: 'ready', ever_public: true, withdrawn: false }),
		snapshot: vi.fn().mockResolvedValue(frozen),
	}
	const dependencies = {
		mode: () => mode,
		connect: vi.fn().mockResolvedValue(undefined),
		repository: vi.fn().mockResolvedValue(repository),
		legacy: vi.fn().mockResolvedValue(toPublicProfile(frozen)),
	}
	return { repository, dependencies, read: createPublicProfileReader(dependencies) }
}

describe('professional profile server reader', () => {
	it('caches only immutable public DTOs while reading pointer and withdrawal state afresh', async () => {
		const { read, repository } = setup()
		const first = await read()
		const second = await read()
		expect(second.profile).toBe(first.profile)
		expect(repository.active).toHaveBeenCalledTimes(2)
		expect(repository.operation).toHaveBeenCalledTimes(2)
		expect(repository.snapshot).toHaveBeenCalledOnce()
		expect(Object.isFrozen(first.profile.facts.contact)).toBe(true)
		expect(JSON.stringify(first.profile)).not.toContain(createSeedProfile().facts.contact.phone)
		repository.operation.mockResolvedValue({
			kind: 'public',
			status: 'ready',
			ever_public: true,
			withdrawn: true,
		})
		await expect(read()).rejects.toMatchObject({ status: 503 })
		repository.active.mockRejectedValue(new Error('Unavailable database'))
		await expect(read()).rejects.toMatchObject({ status: 503 })
	})

	it('bounds the immutable cache and evicts the least recently used release', async () => {
		const { dependencies, repository } = setup()
		const read = createPublicProfileReader(dependencies, 2)
		for (const id of ['a', 'b', 'a', 'c']) {
			repository.active.mockResolvedValue({ releaseKey: id, generation: 1 })
			await read()
		}
		expect(repository.snapshot.mock.calls).toEqual([['a'], ['b'], ['c']])
		repository.active.mockResolvedValue({ releaseKey: 'b', generation: 2 })
		await read()
		expect(repository.snapshot.mock.calls).toEqual([['a'], ['b'], ['c'], ['b']])
	})
	it('excludes admin labels from public providers while preserving server catalogs', () => {
		expect(publicMessages(en)).not.toHaveProperty('professionalProfileAdmin')
		expect(publicMessages(en)).toHaveProperty('navigation')
		expect(en).toHaveProperty('professionalProfileAdmin')
		expect(publicMessages(en)).not.toHaveProperty('curriculumVitae')
		expect(publicMessages(en)).not.toHaveProperty('home')
		expect(publicMessages(en)).toHaveProperty('article.code')
	})

	it('derives every public contact destination and leaf metadata identity from the supplied publication', async () => {
		const content = createSeedProfile()
		content.facts.person.name = 'Canonical Test Person'
		content.facts.contact.email = 'updated@example.com'
		content.facts.contact.github = 'https://github.com/updated-profile'
		content.translations.en.fields['curriculumVitae.hero.role'] = 'Principal Software Engineer'
		const publication = {
			profile: toPublicProfile(
				createSnapshot(content, {
					sourceId: 'draft',
					rendererHash: 'f'.repeat(64),
					issuedAt: '2026-11-09T00:00:00Z',
				}),
			),
			releaseKey: 'release',
			generation: 1,
			mode: 'cms' as const,
		}
		const contacts = profileContactMethods(publication.profile)
		expect(contacts.find((method) => method.key === 'email')).toMatchObject({
			href: 'mailto:updated@example.com',
			value: 'updated@example.com',
		})
		expect(contacts.find((method) => method.key === 'github')).toMatchObject({
			href: 'https://github.com/updated-profile',
			value: 'updated-profile',
		})
		expect(contacts.find((method) => method.key === 'location')?.href).toBeUndefined()
		expect(JSON.stringify(contacts)).not.toContain(content.facts.contact.phone)
		const metadata = await withProfessionalMetadata(
			'en',
			{ title: 'Independent work page' },
			publication,
		)
		expect(metadata.authors).toEqual([
			{ name: 'Canonical Test Person', url: content.facts.contact.website },
		])
		expect(metadata.creator).toBe('Canonical Test Person')
		expect(metadata.keywords).toContain('Principal Software Engineer')
		expect(metadata.keywords).toContain('Python')
	})
	it('replaces editorial entity maps so removed bullets and paragraphs cannot survive from seed catalogs', async () => {
		const content = createSeedProfile()
		const deletedBullet = content.facts.experience[0].bulletIds.shift()!
		const deletedParagraph = content.facts.profileParagraphs.pop()!.id
		for (const locale of ['en', 'cs'] as const) {
			content.translations[locale].experience[0].descriptions = content.translations[
				locale
			].experience[0].descriptions.filter((entry) => entry.id !== deletedBullet)
			content.translations[locale].profileParagraphs = content.translations[
				locale
			].profileParagraphs.filter((entry) => entry.id !== deletedParagraph)
		}
		const publication = {
			profile: toPublicProfile(
				createSnapshot(content, {
					sourceId: 'draft',
					rendererHash: 'f'.repeat(64),
					issuedAt: '2026-11-09T00:00:00Z',
				}),
			),
			releaseKey: 'release',
			generation: 1,
			mode: 'cms' as const,
		}
		const t = await getProfessionalTranslations({
			locale: 'en',
			namespace: 'curriculumVitae',
			publication,
		})
		expect(t.raw('experience.entries.nkp.descriptions')).not.toHaveProperty(deletedBullet)
		expect(t.raw('profile.paragraphs')).not.toHaveProperty(deletedParagraph)
		expect(t('experience.presentLabel')).toBe(en.curriculumVitae.experience.presentLabel)
	})
	it('authorizes preview requests before any candidate lookup and never falls back on denial', async () => {
		const { repository } = setup()
		const denied = vi.fn().mockRejectedValue(new Error('Unauthorized'))
		await expect(readProfilePreview('candidate', denied)).rejects.toThrow('Unauthorized')
		expect(repository.operation).not.toHaveBeenCalled()
		expect(repository.snapshot).not.toHaveBeenCalled()
		const authorize = vi.fn().mockResolvedValue(repository)
		expect(await readProfilePreview('candidate', authorize)).toMatchObject({
			mode: 'preview',
			releaseKey: 'candidate',
			generation: 0,
		})
		expect(authorize.mock.invocationCallOrder[0]).toBeLessThan(
			repository.operation.mock.invocationCallOrder[0],
		)
		expect(repository.operation.mock.invocationCallOrder[0]).toBeLessThan(
			repository.snapshot.mock.invocationCallOrder[0],
		)
	})

	it('does not preview private or unfinished candidates', async () => {
		const { repository } = setup()
		repository.operation.mockResolvedValue({ kind: 'private', status: 'ready', withdrawn: false })
		await expect(readProfilePreview('candidate', async () => repository)).rejects.toMatchObject({
			status: 409,
		})
		expect(repository.snapshot).not.toHaveBeenCalled()
	})
	it('does not initialize Payload or connect to a database in explicit legacy mode', async () => {
		const { read, dependencies } = setup('legacy')
		expect(await read()).toMatchObject({ releaseKey: null, generation: 0, mode: 'legacy' })
		expect(dependencies.connect).not.toHaveBeenCalled()
		expect(dependencies.repository).not.toHaveBeenCalled()
	})

	it('awaits the request connection before even initializing its repository', async () => {
		const { dependencies } = setup()
		let completeConnection!: () => void
		dependencies.connect.mockImplementation(
			() =>
				new Promise<void>((resolve) => {
					completeConnection = resolve
				}),
		)
		const pending = createPublicProfileReader(dependencies)()
		expect(dependencies.repository).not.toHaveBeenCalled()
		completeConnection()
		expect(await pending).toMatchObject({ releaseKey: 'release-1', generation: 4, mode: 'cms' })
		expect(dependencies.repository).toHaveBeenCalledOnce()
	})

	it('selects one immutable snapshot and does not persist a mutable pointer between reads', async () => {
		const { read, repository } = setup()
		await read()
		repository.active.mockResolvedValue({ releaseKey: 'release-2', generation: 5 })
		expect(await read()).toMatchObject({ releaseKey: 'release-2', generation: 5 })
		expect(repository.snapshot.mock.calls).toEqual([['release-1'], ['release-2']])
	})

	it.each([
		{ kind: 'private', status: 'ready', ever_public: true, withdrawn: false },
		{ kind: 'public', status: 'running', ever_public: true, withdrawn: false },
		{ kind: 'public', status: 'ready', ever_public: false, withdrawn: false },
		{ kind: 'public', status: 'ready', ever_public: true, withdrawn: true },
	])('fails closed for inaccessible publication state %o', async (operation) => {
		const { read, repository, dependencies } = setup()
		repository.operation.mockResolvedValue(operation)
		await expect(read()).rejects.toMatchObject({ code: 'profile-unavailable', status: 503 })
		expect(repository.snapshot).not.toHaveBeenCalled()
		expect(dependencies.legacy).not.toHaveBeenCalled()
	})

	it('never substitutes legacy content for an empty pointer or failed database read', async () => {
		const { read, repository, dependencies } = setup()
		repository.active.mockResolvedValue({ releaseKey: null, generation: 0 })
		await expect(read()).rejects.toMatchObject({ status: 503 })
		repository.active.mockRejectedValue(new Error('Sensitive database details'))
		await expect(read()).rejects.toMatchObject({ message: 'profile-unavailable', status: 503 })
		expect(dependencies.legacy).not.toHaveBeenCalled()
	})

	it('rejects an unknown source mode instead of silently choosing legacy', async () => {
		const { read, dependencies } = setup('typo')
		await expect(read()).rejects.toMatchObject({ code: 'invalid-profile-source', status: 503 })
		expect(dependencies.repository).not.toHaveBeenCalled()
		expect(dependencies.legacy).not.toHaveBeenCalled()
	})

	it('merges only professional patches and keeps static source messages untouched', () => {
		const profile = toPublicProfile(snapshot())
		const merged = mergeProfessionalMessages(en, profile.messages.en)
		expect(merged.home.hero.headline).toBe(en.home.hero.headline)
		expect(merged.curriculumVitae.hero.role).toBe('Senior Software Engineer')
		expect(merged).not.toBe(en)
		expect(JSON.stringify(merged)).not.toContain(createSeedProfile().facts.contact.phone)
		expect(() => mergeProfessionalMessages(en, JSON.parse('{"__proto__":{"x":"y"}}'))).toThrow(
			'Unsafe',
		)
	})

	it('preserves translator rich/raw APIs and binds canonical identity including Czech inflection', async () => {
		const source = snapshot()
		source.content.facts.person.name = 'Changed Person'
		source.content.translations.cs.fields.personNameGenitive = 'Změněné Osoby'
		source.content.translations.cs.fields.personNameInstrumental = 'Změněnou Osobou'
		const publication = {
			profile: toPublicProfile(createSnapshot(source.content, source)),
			releaseKey: 'release',
			generation: 1,
			mode: 'cms' as const,
		}
		const t = await getProfessionalTranslations({
			locale: 'en',
			namespace: 'curriculumVitae',
			publication,
		})
		expect(t('download.accessibilityLabel')).toBe('Download CV — Changed Person')
		expect(t.rich('hero.role')).toBe('Senior Software Engineer')
		expect(t.raw('hero.role')).toBe('Senior Software Engineer')
		const cs = await getProfessionalTranslations({
			locale: 'cs',
			namespace: 'curriculumVitae',
			publication,
		})
		expect(cs('download.accessibilityLabel')).toBe('Stáhnout životopis Změněné Osoby')
		const booking = await getProfessionalTranslations({
			locale: 'cs',
			namespace: 'booking.metadata',
			publication,
		})
		expect(booking('description')).toBe(
			'Domluvte si s Změněnou Osobou věcný úvodní rozhovor o roli, týmu, projektu nebo jiném tématu, které chcete probrat.',
		)
	})
})
