import { describe, expect, it } from 'vitest'
import { createSeedProfile } from '@/lib/professional-profile/seed'
import {
	createSnapshot,
	profileContentHash,
	validateProfile,
	validateVariant,
} from '@/lib/professional-profile/schema'
import {
	toPublicProfile,
	toRendererInput,
	toProfessionalMessages,
} from '@/lib/professional-profile/projection'

const options = {
	sourceId: 'saved-draft-1',
	rendererHash: 'a'.repeat(64),
	issuedAt: '2026-11-09T12:00:00.000Z',
}

describe('professional profile contract', () => {
	it('rejects inherited-property identifiers and prevents prototype traversal in projection', () => {
		for (const id of ['constructor', 'prototype', 'toString', 'valueOf']) {
			const content = createSeedProfile()
			content.facts.skills[0].id = id
			content.translations.en.skills[0].id = id
			content.translations.cs.skills[0].id = id
			expect(validateProfile(content, 'public').valid).toBe(false)
			if (id === 'constructor' || id === 'prototype')
				expect(() => toProfessionalMessages(content, 'en')).toThrow(
					'Unsafe professional message path',
				)
		}
		expect(Object.hasOwn(Object, 'title')).toBe(false)
	})
	it('migrates a structurally complete bilingual fixture without the retired PDF profile split', () => {
		const content = createSeedProfile()
		expect(validateProfile(content, 'public')).toEqual({ valid: true, issues: [] })
		expect(content.facts.positioning.roleId).toBe('seniorSoftwareEngineer')
		expect(content.translations.en.fields['curriculumVitae.hero.role']).toBe(
			'Senior Software Engineer',
		)
		expect(content.translations.cs.fields['curriculumVitae.hero.role']).toBe(
			'Senior software engineer',
		)
		expect(content.facts.currentExperienceId).toBe('nkp')
		expect('pdfByLocale' in content.facts).toBe(false)
	})

	it('permits incomplete other-language copy only for drafts and selected-language private exports', () => {
		const content = createSeedProfile()
		content.translations.cs.fields = {}
		content.translations.cs.experience = []
		expect(validateProfile(content, 'draft').valid).toBe(true)
		expect(validateProfile(content, 'private', 'en').valid).toBe(true)
		expect(validateProfile(content, 'private', 'cs').valid).toBe(false)
		expect(validateProfile(content, 'private').valid).toBe(false)
		expect(validateProfile(content, 'public').valid).toBe(false)
		expect(() => toRendererInput(createSnapshot(content, options), 'cs')).toThrow('incomplete')
	})

	it('rejects independently reordered entities, unknown IDs and mismatched narrative bullet IDs', () => {
		const content = createSeedProfile()
		content.translations.cs.skills.reverse()
		expect(
			validateProfile(content, 'public').issues.some((issue) => issue.message.includes('order')),
		).toBe(true)
		content.translations.cs.skills.reverse()
		content.translations.cs.experience[0].descriptions[0].id = 'different'
		expect(validateProfile(content, 'draft').valid).toBe(false)
		content.translations.cs.experience[0].descriptions[0].id =
			content.facts.experience[0].bulletIds[0]
		content.facts.projects[0].experienceId = 'missing'
		expect(validateProfile(content, 'draft').valid).toBe(false)
	})

	it.each([
		'javascript:alert(1)',
		'http://example.com',
		'https://user:pass@example.com',
		'https://example.com\\evil',
		'https://example.com\r\nx-header: bad',
	])('rejects unsafe contact destination %s', (url) => {
		const content = createSeedProfile()
		content.facts.contact.linkedin = url
		expect(validateProfile(content, 'draft').valid).toBe(false)
	})

	it('rejects markup, oversized prose and unowned catalog fields even in drafts', () => {
		const content = createSeedProfile()
		content.translations.en.fields['about.hero.intro'] = '<script>alert(1)</script>'
		expect(validateProfile(content, 'draft').valid).toBe(false)
		content.translations.en.fields['about.hero.intro'] = 'a'.repeat(4001)
		expect(validateProfile(content, 'draft').valid).toBe(false)
		content.translations.en.fields['about.hero.intro'] = 'Valid prose'
		Object.assign(content.translations.en.fields, { 'home.hero.title': 'Brand replacement' })
		expect(validateProfile(content, 'draft').valid).toBe(false)
	})

	it('validates only the bounded private overlay and keeps facts immutable', () => {
		const content = createSeedProfile()
		expect(
			validateVariant(
				{
					name: 'Partner',
					experienceIds: ['blueghost', 'nkp'],
					emphasizedSkillIds: ['frontendEngineering'],
					introductions: { en: 'A tailored introduction.' },
				},
				content,
			).valid,
		).toBe(true)
		expect(validateVariant({ name: 'Partner', experienceIds: ['missing'] }, content).valid).toBe(
			false,
		)
		expect(validateVariant({ name: 'Partner', experienceIds: ['nkp', 'nkp'] }, content).valid).toBe(
			false,
		)
		expect(validateVariant({ name: 'Partner', contact: { phone: '123456' } }, content).valid).toBe(
			false,
		)
		expect(
			validateVariant({ name: 'Partner', experience: [{ id: 'nkp', company: 'Other' }] }, content)
				.valid,
		).toBe(false)
		const snapshot = createSnapshot(content, options)
		const input = toRendererInput(snapshot, 'en', {
			name: 'Partner',
			experienceIds: ['blueghost', 'nkp'],
			introductions: { en: 'A tailored introduction.' },
		})
		expect(input.facts.experience.map((entry) => entry.id)).toEqual(['blueghost', 'nkp'])
		expect(snapshot.content.facts.experience[0].id).toBe('nkp')
		expect(input.facts.contact.phone).toBe(content.facts.contact.phone)
	})

	it('hashes content deterministically, preserves array ordering and copies frozen sources', () => {
		const content = createSeedProfile()
		const reorderedKeys = { translations: content.translations, facts: content.facts }
		expect(profileContentHash(content)).toBe(profileContentHash(reorderedKeys))
		content.facts.experience[1].engagement = undefined
		expect(profileContentHash(content)).toBe(
			profileContentHash(JSON.parse(JSON.stringify(content))),
		)
		const snapshot = createSnapshot(content, options)
		content.facts.skills.reverse()
		expect(snapshot.contentHash).not.toBe(profileContentHash(content))
		expect(snapshot.content.facts.skills[0].id).toBe('frontendEngineering')
		expect(snapshot.schemaVersion).toBe(1)
	})

	it('whitelists public contact data, retains bilingual patches and rejects tampered snapshots', () => {
		const content = createSeedProfile()
		const snapshot = createSnapshot(content, { ...options, sourceId: 'draft:private-edit-token' })
		const profile = toPublicProfile(snapshot)
		expect(profile).not.toHaveProperty('sourceId')
		expect(profile).not.toHaveProperty('contentHash')
		expect(JSON.stringify(profile)).not.toContain('private-edit-token')
		expect(JSON.stringify(profile)).not.toContain(content.facts.contact.phone)
		expect(JSON.stringify(profile)).not.toContain(content.facts.contact.phoneHref)
		expect(JSON.stringify(profile)).not.toContain('"phone"')
		expect(profile.curriculumVitae.contact.emailHref).toBe(`mailto:${content.facts.contact.email}`)
		expect(profile.curriculumVitae.pdfByLocale.en.href).toBe(
			'/curriculum-vitae/CV_Karel_Kutchan.pdf',
		)
		expect(profile.messages.en.home).toHaveProperty(
			'hero.availability',
			content.translations.en.fields.availability,
		)
		expect(profile.messages.cs.contact).toHaveProperty(
			'hero.availability',
			content.translations.cs.fields.availability,
		)
		expect(profile.messages.en.home).not.toHaveProperty('hero.title')
		expect(profile.messages.en.home).not.toHaveProperty('metadata.title')
		snapshot.content.facts.person.name = 'Changed'
		expect(() => toPublicProfile(snapshot)).toThrow('corrupted')
	})
})
