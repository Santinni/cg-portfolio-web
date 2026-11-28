import 'server-only'
import {
	createTranslator,
	type Messages,
	type NamespaceKeys,
	type NestedKeyOf,
	type TranslationValues,
	type RichTranslationValues,
	type MarkupTranslationValues,
	type Formats,
} from 'next-intl'
import type { ReactNode } from 'react'
import type { Metadata } from 'next'
import { getMessages } from 'next-intl/server'
import { getPublicProfile, type PublicProfilePublication } from './reader'
import type { ProfileLocale } from './schema'
import type { MessagePatch } from './projection'

/** Both operands are trusted catalog/whitelisted DTO objects, never arbitrary JSON. */
export function mergeProfessionalMessages(base: Messages, patch: MessagePatch): Messages {
	const editorialMaps = new Set([
		'curriculumVitae.highlights.entries',
		'curriculumVitae.skills.entries',
		'curriculumVitae.projects.entries',
		'curriculumVitae.experience.entries',
		'curriculumVitae.experience.earlierExperience.entries',
		'curriculumVitae.education.entries',
		'curriculumVitae.education.languages',
		'curriculumVitae.profile.paragraphs',
		'experience.progression.entries',
	])
	const merge = (
		original: Record<string, unknown>,
		changes: MessagePatch,
		path = '',
	): Record<string, unknown> => {
		const result = { ...original }
		for (const [key, value] of Object.entries(changes)) {
			if (key === '__proto__' || key === 'constructor' || key === 'prototype')
				throw new Error('Unsafe message key')
			const childPath = path ? `${path}.${key}` : key
			const replacesEditorialMap =
				editorialMaps.has(childPath) ||
				/^curriculumVitae\.experience\.entries\.[^.]+\.descriptions$/.test(childPath)
			result[key] =
				typeof value === 'string'
					? value
					: merge(
							replacesEditorialMap ? {} : ((original[key] as Record<string, unknown>) ?? {}),
							value,
							childPath,
						)
		}
		return result
	}
	return merge(base, patch) as Messages
}

export async function getProfessionalMessages(
	locale: ProfileLocale,
	publication?: PublicProfilePublication,
) {
	const selected = publication ?? (await getPublicProfile())
	return mergeProfessionalMessages(await getMessages({ locale }), selected.profile.messages[locale])
}

/** Leaf identity metadata belongs to the same request-pinned publication as its footer. */
export async function withProfessionalMetadata(
	locale: ProfileLocale,
	metadata: Metadata,
	publication?: PublicProfilePublication,
): Promise<Metadata> {
	const selected = publication ?? (await getPublicProfile())
	const t = await getProfessionalTranslations({
		locale,
		namespace: 'curriculumVitae.hero',
		publication: selected,
	})
	const methods = await getProfessionalTranslations({
		locale,
		namespace: 'contact.methods',
		publication: selected,
	})
	return {
		...metadata,
		authors: [
			{ name: selected.profile.facts.person.name, url: selected.profile.facts.contact.website },
		],
		creator: selected.profile.facts.person.name,
		keywords: [
			...new Set([
				selected.profile.facts.person.name,
				t('role'),
				methods('location.value'),
				...selected.profile.facts.experience.flatMap((entry) => entry.stack),
			]),
		],
	}
}

function messageValue(patch: MessagePatch, path: string): string {
	let value: string | MessagePatch = patch
	for (const segment of path.split('.')) {
		if (typeof value === 'string') throw new Error('Invalid professional message path')
		value = value[segment]
	}
	if (typeof value !== 'string') throw new Error('Missing professional message')
	return value
}

// CMS entity IDs are validated stable IDs and may extend the seed catalog's keys.
type RuntimeTranslator = {
	(key: string, values?: TranslationValues, formats?: Formats): string
	rich: (key: string, values?: RichTranslationValues, formats?: Formats) => ReactNode
	markup: (key: string, values?: MarkupTranslationValues, formats?: Formats) => string
	raw: (key: string) => unknown
	has: (key: string) => boolean
}

export async function getProfessionalTranslations<
	NestedKey extends NamespaceKeys<Messages, NestedKeyOf<Messages>> = never,
>(options: {
	locale: ProfileLocale
	namespace?: NestedKey
	publication?: PublicProfilePublication
}) {
	const { locale, namespace } = options
	const publication = options.publication ?? (await getPublicProfile())
	const translator = createTranslator<Messages, NestedKey>({
		locale,
		messages: await getProfessionalMessages(locale, publication),
		namespace,
	})
	const runtime = translator as unknown as RuntimeTranslator
	const defaults = {
		name: publication.profile.facts.person.name,
		nameGenitive: publication.profile.nameForms[locale].genitive,
		nameInstrumental: publication.profile.nameForms[locale].instrumental,
		role: messageValue(publication.profile.messages[locale], 'curriculumVitae.hero.role'),
		location: messageValue(publication.profile.messages[locale], 'contact.methods.location.value'),
	}
	const bound = (key: string, values?: TranslationValues, formats?: Formats) =>
		runtime(key, { ...defaults, ...values }, formats)
	return Object.assign(bound, runtime, {
		rich: (key: string, values?: RichTranslationValues, formats?: Formats) =>
			runtime.rich(key, { ...defaults, ...values }, formats),
		markup: (key: string, values?: MarkupTranslationValues, formats?: Formats) =>
			runtime.markup(key, { ...defaults, ...values }, formats),
	}) as typeof translator & RuntimeTranslator
}
