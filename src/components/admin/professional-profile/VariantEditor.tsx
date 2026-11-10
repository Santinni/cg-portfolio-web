'use client'

import { useProfileTranslations } from './translations'

import type { ProfileVariant } from '@/lib/professional-profile/schema'
import type { Variant } from './types'

export default function VariantEditor({
	variant,
	onChange,
}: {
	variant: Variant
	onChange: (overlay: ProfileVariant) => void
}) {
	const t = useProfileTranslations()
	const overlay = variant.overlay
	const facts = variant.sourceSnapshot.content.facts
	return (
		<fieldset>
			<legend>{t('editVariant')}</legend>
			<label>
				{t('variantName')}
				<input
					value={overlay.name}
					onChange={(event) => onChange({ ...overlay, name: event.target.value })}
				/>
			</label>
			<div className="pp-paired">
				{(['en', 'cs'] as const).map((locale) => (
					<fieldset key={locale} lang={locale}>
						<legend>{t(locale)}</legend>
						<label>
							{t('variantIntroduction')}
							<textarea
								rows={4}
								value={overlay.introductions?.[locale] ?? ''}
								onChange={(event) => {
									const introductions = { ...overlay.introductions }
									if (event.target.value) introductions[locale] = event.target.value
									else delete introductions[locale]
									onChange({ ...overlay, introductions })
								}}
							/>
						</label>
						<h4>{t('variantHighlights')}</h4>
						{facts.highlights.map((fact) => {
							const item = overlay.highlights?.[locale]?.find((item) => item.id === fact.id)
							const canonical = variant.sourceSnapshot.content.translations[locale].highlights.find(
								(item) => item.id === fact.id,
							)
							return (
								<div key={fact.id}>
									<label>
										<input
											type="checkbox"
											checked={Boolean(item)}
											onChange={(event) => {
												const list = overlay.highlights?.[locale] ?? []
												onChange({
													...overlay,
													highlights: {
														...overlay.highlights,
														[locale]: event.target.checked
															? [
																	...list,
																	{
																		id: fact.id,
																		title: canonical?.title ?? '',
																		description: canonical?.description ?? '',
																	},
																]
															: list.filter((entry) => entry.id !== fact.id),
													},
												})
											}}
										/>
										{canonical?.title ?? fact.id}
									</label>
									{item && (
										<>
											<label>
												{t('fields.title')}
												<input
													value={item.title}
													onChange={(event) =>
														onChange({
															...overlay,
															highlights: {
																...overlay.highlights,
																[locale]: overlay.highlights![locale]!.map((entry) =>
																	entry.id === fact.id
																		? { ...entry, title: event.target.value }
																		: entry,
																),
															},
														})
													}
												/>
											</label>
											<label>
												{t('fields.description')}
												<textarea
													value={item.description}
													onChange={(event) =>
														onChange({
															...overlay,
															highlights: {
																...overlay.highlights,
																[locale]: overlay.highlights![locale]!.map((entry) =>
																	entry.id === fact.id
																		? { ...entry, description: event.target.value }
																		: entry,
																),
															},
														})
													}
												/>
											</label>
										</>
									)}
								</div>
							)
						})}
					</fieldset>
				))}
			</div>
			{(['experienceIds', 'emphasizedExperienceIds', 'emphasizedSkillIds'] as const).map((key) => {
				const family = key === 'emphasizedSkillIds' ? 'skills' : 'experience'
				const selected = overlay[key]
				const canonical = variant.sourceSnapshot.content.translations.en[family]
				return (
					<fieldset key={key}>
						<legend>{t(key)}</legend>
						{facts[family].map((entry) => (
							<label key={entry.id}>
								<input
									type="checkbox"
									checked={selected ? selected.includes(entry.id) : key === 'experienceIds'}
									onChange={(event) => {
										const current =
											selected ??
											(key === 'experienceIds' ? facts.experience.map((entry) => entry.id) : [])
										onChange({
											...overlay,
											[key]: event.target.checked
												? [...current, entry.id]
												: current.filter((id) => id !== entry.id),
										})
									}}
								/>
								{canonical.find((item) => item.id === entry.id)?.title ?? entry.id}
							</label>
						))}
						{selected &&
							selected.map((id, index) => (
								<div key={id}>
									{canonical.find((entry) => entry.id === id)?.title ?? id}
									{(['up', 'down'] as const).map((direction) => (
										<button
											type="button"
											key={direction}
											disabled={direction === 'up' ? index === 0 : index === selected.length - 1}
											onClick={() => {
												const next = [...selected]
												const target = index + (direction === 'up' ? -1 : 1)
												;[next[index], next[target]] = [next[target], next[index]]
												onChange({ ...overlay, [key]: next })
											}}
										>
											{t(direction)}
										</button>
									))}
								</div>
							))}
						<button
							type="button"
							onClick={() => {
								const next = { ...overlay }
								delete next[key]
								onChange(next)
							}}
						>
							{t('useCanonical')}
						</button>
					</fieldset>
				)
			})}
		</fieldset>
	)
}
