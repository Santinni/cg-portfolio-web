'use client'

import { useProfileTranslations } from './translations'

import { PROFESSIONAL_FIELDS } from '@/lib/professional-profile/validation'
import type { ProfileContent, ProfileFacts, ProfileLocale } from '@/lib/professional-profile/schema'

export const families = [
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
type Family = (typeof families)[number]
type Entry = Record<string, unknown> & { id: string }

const translationFields: Record<Family, Record<string, unknown>> = {
	experience: { title: '', summary: '', descriptions: [] },
	earlierExperience: { title: '', summary: '' },
	highlights: { title: '', description: '' },
	skills: { title: '', description: '' },
	projects: { title: '', description: '' },
	education: { degree: '' },
	languages: { name: '', level: '' },
	progression: { role: '', description: '' },
	profileParagraphs: { text: '' },
}

function completeTranslations(source: ProfileContent) {
	const next = structuredClone(source)
	for (const family of families)
		for (const locale of ['en', 'cs'] as const) {
			const list = next.translations[locale][family] as Entry[]
			for (const fact of next.facts[family])
				if (!list.some((entry) => entry.id === fact.id))
					list.push({ id: fact.id, ...structuredClone(translationFields[family]) })
			list.sort(
				(a, b) =>
					next.facts[family].findIndex((entry) => entry.id === a.id) -
					next.facts[family].findIndex((entry) => entry.id === b.id),
			)
		}
	return next
}

export function changeEntry(
	content: ProfileContent,
	family: Family,
	index: number,
	action: 'remove' | 'up' | 'down' | 'add',
): ProfileContent {
	const next = structuredClone(content)
	const lists = [
		next.facts[family],
		next.translations.en[family],
		next.translations.cs[family],
	] as Entry[][]
	if (action === 'add') {
		const id = `${family}-${crypto.randomUUID().slice(0, 8)}`
		const fact: Entry = { id }
		if (family === 'experience')
			Object.assign(fact, {
				company: '',
				roleId: 'role',
				start: '',
				end: null,
				stack: [],
				bulletIds: [],
			})
		if (family === 'earlierExperience') Object.assign(fact, { company: '', start: '', end: '' })
		if (family === 'education') Object.assign(fact, { institution: '', start: '', end: null })
		if (family === 'languages') Object.assign(fact, { levelId: 'level' })
		if (family === 'projects')
			Object.assign(fact, { experienceId: next.facts.experience[0]?.id ?? '' })
		const translated: Entry = { id }

		Object.assign(translated, translationFields[family])
		lists[0].push(fact)
		lists[1].push(structuredClone(translated))
		lists[2].push(structuredClone(translated))
	} else {
		const ids = lists[0].map((entry) => entry.id)
		const selected = ids[index]
		if (action === 'remove') ids.splice(index, 1)
		else {
			const target = index + (action === 'up' ? -1 : 1)
			if (target < 0 || target >= ids.length) return content
			;[ids[index], ids[target]] = [ids[target], ids[index]]
		}
		for (const list of lists) {
			const ordered = ids.flatMap((id) => list.filter((entry) => entry.id === id))
			list.splice(0, list.length, ...ordered)
		}
		if (
			action === 'remove' &&
			family === 'experience' &&
			next.facts.currentExperienceId === selected
		)
			next.facts.currentExperienceId = ''
	}
	return next
}

export function ObjectFields({
	value,
	onChange,
	path = '',
	references = {},
}: {
	value: Record<string, unknown>
	onChange: (value: Record<string, unknown>) => void
	path?: string
	references?: Record<string, { value: string; label: string }[]>
}) {
	const t = useProfileTranslations()
	return (
		<>
			{Object.entries(value).map(([key, item]) => {
				if (key === 'id' || key === 'bulletIds' || key === 'descriptions') return null
				const label = t.has(`fields.${key}`)
					? t(`fields.${key}`)
					: t(`editorial.${key.replaceAll('.', '_')}`)
				if (references[key])
					return (
						<label key={key}>
							{label}
							<select
								value={String(item ?? '')}
								onChange={(event) => onChange({ ...value, [key]: event.target.value })}
							>
								<option value="">{t('selectReference')}</option>
								{references[key].map((option) => (
									<option key={option.value} value={option.value}>
										{option.label}
									</option>
								))}
							</select>
						</label>
					)
				if (item !== null && typeof item === 'object' && !Array.isArray(item))
					return (
						<fieldset key={key}>
							<legend>{label}</legend>
							<ObjectFields
								value={item as Record<string, unknown>}
								references={references}
								path={`${path}.${key}`}
								onChange={(updated) => onChange({ ...value, [key]: updated })}
							/>
						</fieldset>
					)
				if (Array.isArray(item) && item.some((entry) => typeof entry === 'object'))
					return (
						<fieldset key={key}>
							<legend>{label}</legend>
							{(item as Entry[]).map((entry, index) => (
								<ObjectFields
									key={entry.id}
									value={entry}
									path={`${path}.${key}.${index}`}
									onChange={(updated) =>
										onChange({
											...value,
											[key]: item.map((old, at) => (at === index ? updated : old)),
										})
									}
								/>
							))}
						</fieldset>
					)
				if (Array.isArray(item) && key === 'descriptions') return null
				if (key === 'experienceQualifier')
					return (
						<p key={key}>
							{label}: {t('moreThan')}
						</p>
					)
				if (key === 'engagement')
					return (
						<label key={key}>
							{label}
							<select
								value={String(item ?? '')}
								onChange={(event) => onChange({ ...value, [key]: event.target.value })}
							>
								<option value="contract">{t('contract')}</option>
								<option value="employee">{t('employee')}</option>
							</select>
						</label>
					)
				return (
					<label key={key}>
						{label}
						{typeof item === 'number' ? (
							<input
								type="number"
								value={item}
								onChange={(event) => onChange({ ...value, [key]: Number(event.target.value) })}
							/>
						) : (
							<textarea
								rows={Array.isArray(item) ? 2 : 3}
								value={Array.isArray(item) ? item.join('\n') : String(item ?? '')}
								onChange={(event) =>
									onChange({
										...value,
										[key]: Array.isArray(item)
											? event.target.value.split('\n').filter(Boolean)
											: event.target.value === '' && key === 'end'
												? null
												: event.target.value,
									})
								}
							/>
						)}
					</label>
				)
			})}
		</>
	)
}

export default function ProfileEditor({
	content: savedContent,
	onChange,
}: {
	content: ProfileContent
	onChange: (content: ProfileContent) => void
}) {
	const content = completeTranslations(savedContent)
	const t = useProfileTranslations()
	const experienceOptions = content.facts.experience.map((entry) => ({
		value: entry.id,
		label: `${entry.company} — ${content.translations.en.experience.find((item) => item.id === entry.id)?.title ?? entry.roleId}`,
	}))
	const updateFacts = (value: Record<string, unknown>) =>
		onChange({ ...content, facts: { ...content.facts, ...value } as ProfileFacts })
	return (
		<>
			<details>
				<summary>{t('sharedFacts')}</summary>
				<p>{t('phonePrivate')}</p>
				<ObjectFields
					references={{
						currentExperienceId: experienceOptions.filter(
							(option) =>
								content.facts.experience.find((entry) => entry.id === option.value)?.end === null,
						),
					}}
					value={Object.fromEntries(
						Object.entries(content.facts).filter(([key]) => !families.includes(key as Family)),
					)}
					onChange={updateFacts}
				/>
			</details>
			<details>
				<summary>{t('editorialFields')}</summary>
				<div className="pp-paired">
					{(['en', 'cs'] as ProfileLocale[]).map((locale) => (
						<fieldset lang={locale} key={locale}>
							<legend>{t(locale)}</legend>
							<ObjectFields
								value={Object.fromEntries(
									PROFESSIONAL_FIELDS.map((key) => [
										key,
										content.translations[locale].fields[key] ?? '',
									]),
								)}
								onChange={(fields) =>
									onChange({
										...content,
										translations: {
											...content.translations,
											[locale]: { ...content.translations[locale], fields },
										},
									})
								}
							/>
						</fieldset>
					))}
				</div>
			</details>
			{families.map((family) => (
				<details key={family}>
					<summary>{t(`fields.${family}`)}</summary>
					{content.facts[family].map((fact, index) => (
						<fieldset key={fact.id}>
							<legend>{t('entry', { number: index + 1 })}</legend>
							<details>
								<summary>{t('stableId')}</summary>
								<code>{fact.id}</code>
							</details>
							<div className="pp-actions">
								{(['up', 'down', 'remove'] as const).map((action) => (
									<button
										type="button"
										key={action}
										disabled={
											(action === 'up' && index === 0) ||
											(action === 'down' && index === content.facts[family].length - 1)
										}
										onClick={() => onChange(changeEntry(content, family, index, action))}
									>
										{t(action)}
									</button>
								))}
							</div>
							<ObjectFields
								value={fact}
								references={{ experienceId: experienceOptions }}
								onChange={(updated) => {
									const next = structuredClone(content)
									Object.assign(next.facts[family][index], updated)
									onChange(next)
								}}
							/>
							<div className="pp-paired">
								{(['en', 'cs'] as const).map((locale) => {
									const translated = content.translations[locale][family].find(
										(entry) => entry.id === fact.id,
									)
									return (
										<fieldset lang={locale} key={locale}>
											<legend>{t(locale)}</legend>
											{translated && (
												<ObjectFields
													value={translated}
													onChange={(updated) => {
														const next = structuredClone(content)
														Object.assign(
															next.translations[locale][family].find(
																(entry) => entry.id === fact.id,
															)!,
															updated,
														)
														onChange(next)
													}}
												/>
											)}
										</fieldset>
									)
								})}
							</div>
							{family === 'experience' && (
								<div>
									<h4>{t('fields.descriptions')}</h4>
									{content.facts.experience[index].bulletIds.map((id, at) => (
										<div key={id}>
											<div className="pp-paired">
												{(['en', 'cs'] as const).map((locale) => (
													<label key={locale}>
														{t(locale)}
														<textarea
															value={
																content.translations[locale].experience
																	.find((entry) => entry.id === fact.id)
																	?.descriptions.find((entry) => entry.id === id)?.text ?? ''
															}
															onChange={(event) => {
																const next = structuredClone(content)
																const target = next.translations[locale].experience.find(
																	(entry) => entry.id === fact.id,
																)!
																const bullet = target.descriptions.find((entry) => entry.id === id)
																if (bullet) bullet.text = event.target.value
																else target.descriptions.push({ id, text: event.target.value })
																onChange(next)
															}}
														/>
													</label>
												))}
											</div>
											{(['up', 'down', 'remove'] as const).map((action) => (
												<button
													type="button"
													key={action}
													disabled={
														(action === 'up' && at === 0) ||
														(action === 'down' &&
															at === content.facts.experience[index].bulletIds.length - 1)
													}
													onClick={() => {
														const next = structuredClone(content)
														const ids = next.facts.experience[index].bulletIds
														if (action === 'remove') ids.splice(at, 1)
														else {
															const target = at + (action === 'up' ? -1 : 1)
															;[ids[at], ids[target]] = [ids[target], ids[at]]
														}
														for (const locale of ['en', 'cs'] as const) {
															const entry = next.translations[locale].experience.find(
																(entry) => entry.id === fact.id,
															)!
															entry.descriptions = ids.flatMap((id) =>
																entry.descriptions.filter((item) => item.id === id),
															)
														}
														onChange(next)
													}}
												>
													{t(action)}
												</button>
											))}
										</div>
									))}
									<button
										type="button"
										onClick={() => {
											const next = structuredClone(content)
											const id = `bullet-${crypto.randomUUID().slice(0, 8)}`
											next.facts.experience[index].bulletIds.push(id)
											for (const locale of ['en', 'cs'] as const)
												next.translations[locale].experience
													.find((entry) => entry.id === fact.id)!
													.descriptions.push({ id, text: '' })
											onChange(next)
										}}
									>
										{t('addBullet')}
									</button>
								</div>
							)}
						</fieldset>
					))}
					<button type="button" onClick={() => onChange(changeEntry(content, family, 0, 'add'))}>
						{t('addEntry')}
					</button>
				</details>
			))}
		</>
	)
}
