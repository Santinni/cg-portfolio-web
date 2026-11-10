/** Migration fixture only. Production readers never import this module. */
import en from '../../../messages/en.json'
import cs from '../../../messages/cs.json'
import { curriculumVitae } from '@/content/curriculum-vitae'
import { experienceEntryKeys } from '@/content/experience'
import {
	PROFESSIONAL_FIELDS,
	type ProfileContent,
	type ProfileLocale,
	type ProfileTranslation,
} from './schema'

type Catalog = Record<string, unknown>
function at(record: Catalog, path: string): string {
	let value: unknown = record
	for (const segment of path.split('.')) value = (value as Catalog)[segment]
	if (typeof value !== 'string') throw new Error(`Missing seed text: ${path}`)
	return value
}

export function createSeedProfile(): ProfileContent {
	const { contact } = curriculumVitae
	const facts = structuredClone({
		person: curriculumVitae.person,
		positioning: curriculumVitae.positioning,
		currentExperienceId: curriculumVitae.currentExperienceId,
		experience: curriculumVitae.experience,
		earlierExperience: curriculumVitae.earlierExperience,
		highlights: curriculumVitae.highlights,
		skills: curriculumVitae.skills,
		projects: curriculumVitae.projects,
		education: curriculumVitae.education,
		languages: curriculumVitae.languages,
	})
	const translations = {} as Record<ProfileLocale, ProfileTranslation>
	for (const locale of ['en', 'cs'] as const) {
		const catalog = locale === 'en' ? en : cs
		const cv = catalog.curriculumVitae
		const fields: ProfileTranslation['fields'] = {}
		for (const path of PROFESSIONAL_FIELDS) {
			if (path === 'availability') fields[path] = catalog.home.hero.availability
			else if (path === 'personNameGenitive')
				fields[path] = locale === 'cs' ? 'Karla Kutchana' : facts.person.name
			else if (path === 'personNameInstrumental')
				fields[path] = locale === 'cs' ? 'Karlem Kutchanem' : facts.person.name
			else fields[path] = at(catalog, path)
		}
		const entries = <T extends { id: string }>(items: readonly T[], path: string) =>
			items.map((item) => ({
				id: item.id,
				title: at(catalog, `${path}.${item.id}.title`),
				description: at(catalog, `${path}.${item.id}.description`),
			}))
		translations[locale] = {
			fields,
			experience: facts.experience.map((item) => {
				const copy = cv.experience.entries[item.id]
				return {
					id: item.id,
					title: copy.title,
					summary: copy.summary,
					descriptions: Object.entries(copy.descriptions).map(([id, text]) => ({ id, text })),
				}
			}),
			earlierExperience: facts.earlierExperience.map((item) => ({
				id: item.id,
				...cv.experience.earlierExperience.entries[item.id],
			})),
			highlights: entries(facts.highlights, 'curriculumVitae.highlights.entries'),
			skills: entries(facts.skills, 'curriculumVitae.skills.entries'),
			projects: entries(facts.projects, 'curriculumVitae.projects.entries'),
			education: facts.education.map((item) => ({ id: item.id, ...cv.education.entries[item.id] })),
			languages: facts.languages.map((item) => ({
				id: item.id,
				...cv.education.languages[item.id],
			})),
			progression: experienceEntryKeys.map((id) => ({
				id,
				...catalog.experience.progression.entries[id],
			})),
			profileParagraphs: Object.entries(cv.profile.paragraphs).map(([id, text]) => ({ id, text })),
		}
	}
	return {
		facts: {
			...facts,
			positioning: { ...facts.positioning },
			contact: {
				email: contact.email,
				linkedin: contact.linkedin,
				github: contact.github,
				website: contact.website,
				websiteLabel: contact.websiteLabel,
				phone: contact.phone,
				phoneHref: contact.phoneHref,
			},
			experience: facts.experience.map((item) => ({
				...item,
				stack: [...item.stack],
				bulletIds: Object.keys(en.curriculumVitae.experience.entries[item.id].descriptions),
			})),
			earlierExperience: [...facts.earlierExperience],
			highlights: [...facts.highlights],
			skills: [...facts.skills],
			projects: [...facts.projects],
			education: [...facts.education],
			languages: [...facts.languages],
			progression: experienceEntryKeys.map((id) => ({ id })),
			profileParagraphs: Object.keys(en.curriculumVitae.profile.paragraphs).map((id) => ({ id })),
		},
		translations,
	}
}
