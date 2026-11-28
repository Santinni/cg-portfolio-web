export const PROFILE_SCHEMA_VERSION = 1 as const
export const PROFILE_LOCALES = ['en', 'cs'] as const
export type ProfileLocale = (typeof PROFILE_LOCALES)[number]
export type ValidationMode = 'draft' | 'private' | 'public'

/** Only editorial professional content may enter the profile, never entire catalogs. */
export const PROFESSIONAL_FIELDS = [
	'home.hero.eyebrow',
	'home.hero.paragraphs.experience',
	'home.hero.paragraphsCompact.experience',
	'home.experience.description',
	'about.hero.intro',
	'experience.hero.title',
	'experience.hero.intro',
	'experience.capabilities.list',
	'curriculumVitae.hero.role',
	'curriculumVitae.hero.intro',
	'curriculumVitae.highlights.title',
	'curriculumVitae.experience.intro',
	'footer.role',
	'contact.methods.location.value',
	'home.metadata.description',
	'about.metadata.description',
	'experience.metadata.description',
	'contact.metadata.description',
	'curriculumVitae.metadata.description',
	'availability',
	'personNameGenitive',
	'personNameInstrumental',
] as const
export type ProfessionalField = (typeof PROFESSIONAL_FIELDS)[number]
export type Identified = { id: string }
export type TitledDescription = Identified & { title: string; description: string }
export type ProfileFacts = {
	person: { name: string; locationId: string }
	contact: {
		email: string
		linkedin: string
		github: string
		website: string
		websiteLabel: string
		phone: string
		phoneHref: string
	}
	positioning: {
		roleId: string
		minimumYearsInWeb: number
		experienceQualifier: 'moreThan'
	}
	currentExperienceId: string
	experience: (Identified & {
		stack: string[]
		company: string
		roleId: string
		start: string
		end: string | null
		engagement?: 'contract' | 'employee'
		bulletIds: string[]
	})[]
	earlierExperience: (Identified & { company: string; start: string; end: string })[]
	highlights: Identified[]
	skills: Identified[]
	projects: (Identified & { experienceId: string })[]
	education: (Identified & { institution: string; start: string; end: string | null })[]
	languages: (Identified & { levelId: string })[]
	progression: Identified[]
	profileParagraphs: Identified[]
}
export type ProfileTranslation = {
	fields: Partial<Record<ProfessionalField, string>>
	experience: (Identified & {
		title: string
		summary: string
		descriptions: (Identified & { text: string })[]
	})[]
	earlierExperience: (Identified & { title: string; summary: string })[]
	highlights: TitledDescription[]
	skills: TitledDescription[]
	projects: TitledDescription[]
	education: (Identified & { degree: string })[]
	languages: (Identified & { name: string; level: string })[]
	progression: (Identified & { role: string; description: string })[]
	profileParagraphs: (Identified & { text: string })[]
}
export type ProfileContent = {
	facts: ProfileFacts
	translations: Record<ProfileLocale, ProfileTranslation>
}
export type ProfileSnapshot = {
	schemaVersion: typeof PROFILE_SCHEMA_VERSION
	sourceId: string
	contentHash: string
	rendererHash: string
	issuedAt: string
	content: ProfileContent
}
export type ValidationIssue = { path: string; message: string }
export type ValidationResult = { valid: boolean; issues: ValidationIssue[] }

// Plain text only. Rich text, markup, control characters and unbounded renderer input
// are deliberately not part of this version of the contract.
type Rule = (value: unknown, path: string, issues: ValidationIssue[]) => void
const fail = (issues: ValidationIssue[], path: string, message: string) => {
	issues.push({ path, message })
}
const text =
	(max = 4000, required = true): Rule =>
	(value, path, issues) => {
		if (
			typeof value !== 'string' ||
			value.length > max ||
			(required && !value.trim()) ||
			/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F<>]/u.test(value)
		) {
			fail(
				issues,
				path,
				`Expected plain text${required ? ' (non-empty)' : ''}, at most ${max} characters`,
			)
		}
	}
const id: Rule = (value, path, issues) => {
	if (
		typeof value !== 'string' ||
		!/^[a-zA-Z][a-zA-Z0-9_-]{0,79}$/.test(value) ||
		value === 'prototype' ||
		Object.hasOwn(Object.prototype, value)
	) {
		fail(issues, path, 'Invalid stable identifier')
	}
}
const object =
	(shape: Record<string, Rule>, optional: string[] = []): Rule =>
	(value, path, issues) => {
		if (!value || typeof value !== 'object' || Array.isArray(value)) {
			fail(issues, path, 'Expected an object')
			return
		}
		const record = value as Record<string, unknown>
		for (const key of Object.keys(record)) {
			if (!Object.hasOwn(shape, key)) fail(issues, `${path}.${key}`, 'Unexpected field')
		}
		for (const [key, rule] of Object.entries(shape)) {
			if (record[key] !== undefined || !optional.includes(key))
				rule(record[key], `${path}.${key}`, issues)
		}
	}
const array =
	(rule: Rule, max = 100): Rule =>
	(value, path, issues) => {
		if (!Array.isArray(value) || value.length > max) {
			fail(issues, path, `Expected an array of at most ${max} entries`)
			return
		}
		value.forEach((entry, index) => rule(entry, `${path}.${index}`, issues))
	}
const enumeration =
	(values: readonly string[]): Rule =>
	(value, path, issues) => {
		if (!values.includes(value as string))
			fail(issues, path, `Expected one of ${values.join(', ')}`)
	}
const date: Rule = (value, path, issues) => {
	if (typeof value !== 'string' || !/^\d{4}(-(?:0[1-9]|1[0-2]))?$/.test(value)) {
		fail(issues, path, 'Expected year or year-month')
	}
}
const nullable =
	(rule: Rule): Rule =>
	(value, path, issues) => {
		if (value !== null) rule(value, path, issues)
	}
const https: Rule = (value, path, issues) => {
	try {
		if (typeof value !== 'string' || value.length > 2048 || /[\s\\]/u.test(value)) throw new Error()
		const url = new URL(value)
		if (url.protocol !== 'https:' || !url.hostname || url.username || url.password)
			throw new Error()
	} catch {
		fail(issues, path, 'Expected an absolute HTTPS URL without credentials or whitespace')
	}
}
const factsRule = object({
	person: object({ name: text(160), locationId: id }),
	contact: object({
		email: (value, path, issues) => {
			if (
				typeof value !== 'string' ||
				value.length > 254 ||
				!/^[\w.+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}$/.test(value)
			)
				fail(issues, path, 'Invalid email address')
		},
		linkedin: https,
		github: https,
		website: https,
		websiteLabel: text(160),
		phone: (value, path, issues) => {
			if (typeof value !== 'string' || !/^\+?[0-9 ()-]{6,32}$/.test(value))
				fail(issues, path, 'Invalid phone number')
		},
		phoneHref: (value, path, issues) => {
			if (typeof value !== 'string' || !/^tel:\+[0-9]{6,15}$/.test(value))
				fail(issues, path, 'Invalid telephone destination')
		},
	}),
	positioning: object({
		roleId: id,
		minimumYearsInWeb: (value, path, issues) => {
			if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 80)
				fail(issues, path, 'Expected years between 0 and 80')
		},
		experienceQualifier: enumeration(['moreThan']),
	}),
	currentExperienceId: id,
	experience: array(
		object(
			{
				id,
				company: text(200),
				roleId: id,
				start: date,
				end: nullable(date),
				engagement: enumeration(['contract', 'employee']),
				stack: array(text(120), 40),
				bulletIds: array(id, 20),
			},
			['engagement'],
		),
		40,
	),
	earlierExperience: array(object({ id, company: text(200), start: date, end: date }), 20),
	highlights: array(object({ id }), 20),
	skills: array(object({ id }), 30),
	projects: array(object({ id, experienceId: id }), 30),
	education: array(object({ id, institution: text(200), start: date, end: nullable(date) }), 20),
	languages: array(object({ id, levelId: id }), 20),
	progression: array(object({ id }), 20),
	profileParagraphs: array(object({ id }), 20),
})

function translationRule(complete: boolean): Rule {
	const copy = text(4000, complete)
	const short = text(300, complete)
	const titled = object({ id, title: short, description: copy })
	const fieldRules = Object.fromEntries(
		PROFESSIONAL_FIELDS.map((key) => [
			key,
			key === 'home.hero.eyebrow'
				? (value: unknown, path: string, issues: ValidationIssue[]) => {
						// This exact next-intl rich-text marker is the only permitted markup.
						copy(
							typeof value === 'string'
								? value.replace('<identity>{name}</identity>', '{name}')
								: value,
							path,
							issues,
						)
					}
				: copy,
		]),
	)
	return object({
		fields: object(fieldRules, complete ? [] : [...PROFESSIONAL_FIELDS]),
		experience: array(
			object({
				id,
				title: short,
				summary: copy,
				descriptions: array(object({ id, text: copy }), 20),
			}),
			40,
		),
		earlierExperience: array(object({ id, title: short, summary: copy }), 20),
		highlights: array(titled, 20),
		skills: array(titled, 30),
		projects: array(titled, 30),
		education: array(object({ id, degree: copy }), 20),
		languages: array(object({ id, name: short, level: short }), 20),
		progression: array(object({ id, role: short, description: copy }), 20),
		profileParagraphs: array(object({ id, text: copy }), 20),
	})
}

const families = [
	'experience',
	'earlierExperience',
	'highlights',
	'skills',
	'projects',
	'education',
	'languages',
	'progression',
	'profileParagraphs',
] as const
function checkIds(
	expected: string[],
	actual: string[],
	complete: boolean,
	path: string,
	issues: ValidationIssue[],
) {
	if (new Set(actual).size !== actual.length) fail(issues, path, 'Duplicate stable identifiers')
	if (actual.some((value) => !expected.includes(value)))
		fail(issues, path, 'Unknown stable identifier')
	const inOrder = expected.filter((value) => actual.includes(value))
	if (JSON.stringify(inOrder) !== JSON.stringify(actual))
		fail(issues, path, 'Identifiers must follow canonical order')
	if (complete && JSON.stringify(expected) !== JSON.stringify(actual))
		fail(issues, path, 'Missing translated counterpart')
}

export function validateProfile(
	content: unknown,
	mode: ValidationMode,
	locale?: ProfileLocale,
): ValidationResult {
	const issues: ValidationIssue[] = []
	if (mode === 'private' && !PROFILE_LOCALES.includes(locale as ProfileLocale))
		fail(issues, 'locale', 'Private export requires a selected locale')
	object({
		facts: factsRule,
		translations: object({
			en: translationRule(mode === 'public' || (mode === 'private' && locale === 'en')),
			cs: translationRule(mode === 'public' || (mode === 'private' && locale === 'cs')),
		}),
	})(content, 'profile', issues)
	if (issues.length) return { valid: false, issues }
	const { facts, translations } = content as ProfileContent
	for (const family of families) {
		const expected = facts[family].map((entry) => entry.id)
		if (!expected.length)
			fail(issues, `facts.${family}`, 'At least one canonical entry is required')
		if (new Set(expected).size !== expected.length)
			fail(issues, `facts.${family}`, 'Duplicate stable identifiers')
		for (const language of PROFILE_LOCALES)
			checkIds(
				expected,
				translations[language][family].map((entry) => entry.id),
				mode === 'public' || (mode === 'private' && locale === language),
				`translations.${language}.${family}`,
				issues,
			)
	}
	for (const entry of facts.experience) {
		if (entry.end && entry.end < entry.start)
			fail(issues, `facts.experience.${entry.id}`, 'End precedes start')
		if (new Set(entry.bulletIds).size !== entry.bulletIds.length)
			fail(issues, `facts.experience.${entry.id}.bulletIds`, 'Duplicate stable identifiers')
		for (const language of PROFILE_LOCALES) {
			const translated = translations[language].experience.find((item) => item.id === entry.id)
			if (translated)
				checkIds(
					entry.bulletIds,
					translated.descriptions.map((item) => item.id),
					mode === 'public' || (mode === 'private' && locale === language),
					`translations.${language}.experience.${entry.id}.descriptions`,
					issues,
				)
		}
	}
	for (const family of ['earlierExperience', 'education'] as const) {
		for (const entry of facts[family]) {
			if (entry.end && entry.end < entry.start)
				fail(issues, `facts.${family}.${entry.id}`, 'End precedes start')
		}
	}
	const current = facts.experience.find((entry) => entry.id === facts.currentExperienceId)
	if (!current || current.end !== null)
		fail(issues, 'facts.currentExperienceId', 'Current role must reference one ongoing engagement')
	for (const project of facts.projects)
		if (!facts.experience.some((entry) => entry.id === project.experienceId))
			fail(issues, `facts.projects.${project.id}.experienceId`, 'Unknown experience reference')
	if (`tel:${facts.contact.phone.replace(/[ ()-]/g, '')}` !== facts.contact.phoneHref)
		fail(issues, 'facts.contact.phoneHref', 'Phone destination must match phone number')
	return { valid: issues.length === 0, issues }
}

export type ProfileVariant = {
	name: string
	introductions?: Partial<Record<ProfileLocale, string>>
	highlights?: Partial<Record<ProfileLocale, TitledDescription[]>>
	emphasizedSkillIds?: string[]
	emphasizedExperienceIds?: string[]
	experienceIds?: string[]
}

export function validateVariant(variant: unknown, content: ProfileContent): ValidationResult {
	const issues: ValidationIssue[] = []
	const localized = (rule: Rule) => object({ en: rule, cs: rule }, ['en', 'cs'])
	object(
		{
			name: text(160),
			introductions: localized(text()),
			highlights: localized(array(object({ id, title: text(300), description: text() }), 20)),
			emphasizedSkillIds: array(id, 30),
			emphasizedExperienceIds: array(id, 40),
			experienceIds: array(id, 40),
		},
		[
			'introductions',
			'highlights',
			'emphasizedSkillIds',
			'emphasizedExperienceIds',
			'experienceIds',
		],
	)(variant, 'variant', issues)
	if (issues.length) return { valid: false, issues }
	const overlay = variant as ProfileVariant
	for (const [key, allowed] of [
		['emphasizedSkillIds', content.facts.skills],
		['emphasizedExperienceIds', content.facts.experience],
		['experienceIds', content.facts.experience],
	] as const) {
		const values = overlay[key]
		if (
			values &&
			(new Set(values).size !== values.length ||
				values.some((value) => !allowed.some((entry) => entry.id === value)))
		)
			fail(issues, `variant.${key}`, 'Duplicate or unknown reference')
	}
	if (overlay.experienceIds?.length === 0)
		fail(issues, 'variant.experienceIds', 'Select at least one experience')
	for (const language of PROFILE_LOCALES) {
		const highlights = overlay.highlights?.[language]
		if (
			highlights &&
			(new Set(highlights.map((entry) => entry.id)).size !== highlights.length ||
				highlights.some((entry) => !content.facts.highlights.some((fact) => fact.id === entry.id)))
		)
			fail(issues, `variant.highlights.${language}`, 'Duplicate or unknown highlight reference')
	}
	return { valid: issues.length === 0, issues }
}
