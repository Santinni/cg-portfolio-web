import {
	PROFILE_SCHEMA_VERSION,
	profileContentHash,
	validateProfile,
	validateVariant,
	type ProfileContent,
	type ProfileFacts,
	type ProfileLocale,
	type ProfileSnapshot,
	type ProfileVariant,
	type ProfileTranslation,
} from './schema'

export type MessagePatch = { [key: string]: string | MessagePatch }
export type PublicProfileFacts = Omit<ProfileFacts, 'contact'> & {
	contact: Omit<ProfileFacts['contact'], 'phone' | 'phoneHref'>
}

const pdfByLocale = {
	en: { href: '/curriculum-vitae/CV_Karel_Kutchan.pdf', language: 'en' },
	cs: { href: '/curriculum-vitae/CV_Karel_Kutchan_CS.pdf', language: 'cs' },
} as const

function compatibleFacts<T extends ProfileFacts | PublicProfileFacts>(facts: T) {
	return {
		...structuredClone(facts),
		contact: { ...facts.contact, emailHref: `mailto:${facts.contact.email}` },
		pdfByLocale,
	}
}

function set(patch: MessagePatch, path: string, value: string | MessagePatch) {
	const parts = path.split('.')
	if (parts.some((part) => ['__proto__', 'constructor', 'prototype'].includes(part)))
		throw new Error('Unsafe professional message path')
	let parent = patch
	for (const part of parts.slice(0, -1)) {
		if (!Object.hasOwn(parent, part)) parent[part] = {}
		parent = parent[part] as MessagePatch
	}
	parent[parts[parts.length - 1]] = value
}

/** Patches only professional copy. Merge these with code-owned UI messages. */
export function toProfessionalMessages(
	content: ProfileContent,
	locale: ProfileLocale,
): MessagePatch {
	const translation = content.translations[locale]
	const patch: MessagePatch = {}
	for (const [path, value] of Object.entries(translation.fields)) {
		if (value === undefined || !path.includes('.')) continue
		set(patch, path, value)
	}
	const availability = translation.fields.availability
	if (availability !== undefined) {
		set(patch, 'home.hero.availability', availability)
		set(patch, 'contact.hero.availability', availability)
	}
	set(patch, 'home.hero.identity.name', content.facts.person.name)
	const role = translation.fields['curriculumVitae.hero.role']
	if (role) {
		set(patch, 'curriculumVitae.download.roleLabel', role)
	}
	for (const family of ['highlights', 'skills', 'projects'] as const) {
		set(patch, `curriculumVitae.${family}.entries`, {})
		for (const entry of translation[family]) {
			set(patch, `curriculumVitae.${family}.entries.${entry.id}.title`, entry.title)
			set(patch, `curriculumVitae.${family}.entries.${entry.id}.description`, entry.description)
		}
	}
	set(patch, 'curriculumVitae.experience.entries', {})
	for (const entry of translation.experience) {
		set(patch, `curriculumVitae.experience.entries.${entry.id}.title`, entry.title)
		set(patch, `curriculumVitae.experience.entries.${entry.id}.summary`, entry.summary)
		set(patch, `curriculumVitae.experience.entries.${entry.id}.descriptions`, {})
		for (const bullet of entry.descriptions)
			set(
				patch,
				`curriculumVitae.experience.entries.${entry.id}.descriptions.${bullet.id}`,
				bullet.text,
			)
	}
	set(patch, 'curriculumVitae.experience.earlierExperience.entries', {})
	for (const entry of translation.earlierExperience) {
		set(
			patch,
			`curriculumVitae.experience.earlierExperience.entries.${entry.id}.title`,
			entry.title,
		)
		set(
			patch,
			`curriculumVitae.experience.earlierExperience.entries.${entry.id}.summary`,
			entry.summary,
		)
	}
	set(patch, 'curriculumVitae.education.entries', {})
	for (const entry of translation.education)
		set(patch, `curriculumVitae.education.entries.${entry.id}.degree`, entry.degree)
	set(patch, 'curriculumVitae.education.languages', {})
	for (const entry of translation.languages) {
		set(patch, `curriculumVitae.education.languages.${entry.id}.name`, entry.name)
		set(patch, `curriculumVitae.education.languages.${entry.id}.level`, entry.level)
	}
	set(patch, 'experience.progression.entries', {})
	for (const entry of translation.progression) {
		set(patch, `experience.progression.entries.${entry.id}.role`, entry.role)
		set(patch, `experience.progression.entries.${entry.id}.description`, entry.description)
	}
	set(patch, 'curriculumVitae.profile.paragraphs', {})
	for (const entry of translation.profileParagraphs)
		set(patch, `curriculumVitae.profile.paragraphs.${entry.id}`, entry.text)
	return patch
}

function assertSnapshot(snapshot: ProfileSnapshot) {
	if (
		snapshot.schemaVersion !== PROFILE_SCHEMA_VERSION ||
		snapshot.contentHash !== profileContentHash(snapshot.content)
	)
		throw new Error('Unsupported or corrupted profile snapshot')
}

export type PublicProfile = ReturnType<typeof toPublicProfile>
export function toPublicProfile(snapshot: ProfileSnapshot) {
	assertSnapshot(snapshot)
	const validation = validateProfile(snapshot.content, 'public')
	if (!validation.valid) throw new Error('Profile is not complete in both languages')
	const source = snapshot.content.facts
	// Whitelist contact fields: never clone the full contact object to a public DTO.
	const facts: PublicProfileFacts = {
		person: structuredClone(source.person),
		contact: {
			email: source.contact.email,
			linkedin: source.contact.linkedin,
			github: source.contact.github,
			website: source.contact.website,
			websiteLabel: source.contact.websiteLabel,
		},
		positioning: structuredClone(source.positioning),
		currentExperienceId: source.currentExperienceId,
		experience: structuredClone(source.experience),
		earlierExperience: structuredClone(source.earlierExperience),
		highlights: structuredClone(source.highlights),
		skills: structuredClone(source.skills),
		projects: structuredClone(source.projects),
		education: structuredClone(source.education),
		languages: structuredClone(source.languages),
		progression: structuredClone(source.progression),
		profileParagraphs: structuredClone(source.profileParagraphs),
	}
	const cv = compatibleFacts(facts)
	return {
		schemaVersion: snapshot.schemaVersion,
		issuedAt: snapshot.issuedAt,
		nameForms: {
			en: {
				genitive: snapshot.content.translations.en.fields.personNameGenitive!,
				instrumental: snapshot.content.translations.en.fields.personNameInstrumental!,
			},
			cs: {
				genitive: snapshot.content.translations.cs.fields.personNameGenitive!,
				instrumental: snapshot.content.translations.cs.fields.personNameInstrumental!,
			},
		},
		facts,
		messages: {
			en: toProfessionalMessages(snapshot.content, 'en'),
			cs: toProfessionalMessages(snapshot.content, 'cs'),
		},
		curriculumVitae: cv,
		curriculumVitaeExperience: cv.experience,
		curriculumVitaeEarlierExperience: cv.earlierExperience,
		curriculumVitaeHighlights: cv.highlights,
		curriculumVitaeSkills: cv.skills,
		curriculumVitaeProjects: cv.projects,
		curriculumVitaeEducation: cv.education,
		curriculumVitaeLanguages: cv.languages,
	}
}

/** Server/worker-only input. Includes the deliberate PDF phone field. */
export function toRendererInput(
	snapshot: ProfileSnapshot,
	locale: ProfileLocale,
	variant?: ProfileVariant,
) {
	assertSnapshot(snapshot)
	const validation = validateProfile(snapshot.content, 'private', locale)
	if (!validation.valid) throw new Error('Profile is incomplete for the selected language')
	if (variant && !validateVariant(variant, snapshot.content).valid)
		throw new Error('Invalid private variant')
	const content = structuredClone(snapshot.content)
	if (variant) {
		const translation: ProfileTranslation = content.translations[locale]
		const introduction = variant.introductions?.[locale]
		if (introduction) translation.fields['curriculumVitae.hero.intro'] = introduction
		const highlights = variant.highlights?.[locale]
		if (highlights) {
			translation.highlights = structuredClone(highlights)
			content.facts.highlights = highlights.map(({ id }) => ({ id }))
		}
		if (variant.experienceIds)
			content.facts.experience = variant.experienceIds.map(
				(id) => content.facts.experience.find((entry) => entry.id === id)!,
			)
	}
	return {
		facts: compatibleFacts(content.facts),
		messages: toProfessionalMessages(content, locale),
		locale,
		issuedAt: snapshot.issuedAt,
		...(variant ? { variant: structuredClone(variant) } : {}),
	}
}
