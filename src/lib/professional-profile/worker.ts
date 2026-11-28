import en from '../../../messages/en.json'
import cs from '../../../messages/cs.json'
import {
	getRendererManifest,
	renderCvPdf,
	verifyGeneralCvLayout,
	type CvRenderInput,
	type CvPdfResult,
	type RenderOptions,
} from '../../../tools/cv-pdf/engine.mjs'
import { ProfileError } from './errors'
import { toRendererInput, type MessagePatch } from './projection'
import type { ProfileRepository, StoredArtifact } from './repository'
import {
	validateProfile,
	validateVariant,
	type ProfileLocale,
	type ProfileSnapshot,
	type ProfileVariant,
} from './schema'

export type WorkerRepository = Pick<ProfileRepository, 'claim' | 'snapshot' | 'complete' | 'fail'>
export type WorkerRenderer = {
	getRendererManifest: () => Promise<{ digest: string }>
	renderCvPdf: (input: CvRenderInput, options: RenderOptions) => Promise<CvPdfResult>
	verifyGeneralCvLayout: (bytes: Buffer) => Promise<void>
}
const renderer: WorkerRenderer = { getRendererManifest, renderCvPdf, verifyGeneralCvLayout }

function object(value: unknown): Record<string, unknown> {
	if (!value || typeof value !== 'object' || Array.isArray(value)) return {}
	return value as Record<string, unknown>
}
function mergeLabels(base: Record<string, unknown>, patch: MessagePatch): Record<string, unknown> {
	const result = { ...base }
	for (const [key, value] of Object.entries(patch)) {
		if (['__proto__', 'prototype', 'constructor'].includes(key))
			throw new ProfileError('invalid-profile')
		result[key] = typeof value === 'string' ? value : mergeLabels(object(base[key]), value)
	}
	return result
}

/** Code-owned labels fill UI chrome only; editorial maps are replaced in full. */
export function workerRenderInput(
	snapshot: ProfileSnapshot,
	locale: ProfileLocale,
	variant?: ProfileVariant,
): CvRenderInput {
	const projected = toRendererInput(snapshot, locale, variant)
	const patch = object(projected.messages.curriculumVitae) as MessagePatch
	const messages = mergeLabels((locale === 'cs' ? cs : en).curriculumVitae, patch)
	for (const family of ['skills', 'highlights', 'projects', 'experience', 'education'] as const) {
		object(messages[family]).entries = object(object(patch[family]).entries)
	}
	object(messages.profile).paragraphs = object(object(patch.profile).paragraphs)
	object(object(messages.experience).earlierExperience).entries = object(
		object(object(patch.experience).earlierExperience).entries,
	)
	object(messages.education).languages = object(object(patch.education).languages)
	const location = object(object(object(projected.messages.contact).methods).location).value
	if (typeof location !== 'string') throw new ProfileError('invalid-profile')
	messages.contact = { location }
	const facts = projected.facts
	return {
		facts: {
			curriculumVitae: facts,
			curriculumVitaeExperience: facts.experience,
			curriculumVitaeEarlierExperience: facts.earlierExperience,
			curriculumVitaeSkills: facts.skills,
			curriculumVitaeEducation: facts.education,
			curriculumVitaeLanguages: facts.languages,
		},
		messages,
		locale,
		issuedAt: projected.issuedAt,
		...(variant
			? {
					variant: {
						locale,
						...(variant.introductions?.[locale] ? { summary: variant.introductions[locale] } : {}),
						...(variant.highlights?.[locale]
							? {
									highlights: variant.highlights[locale].map(({ title, description }) => ({
										title,
										body: description,
									})),
								}
							: {}),
						...(variant.emphasizedSkillIds ? { emphasizeSkills: variant.emphasizedSkillIds } : {}),
						...(variant.emphasizedExperienceIds
							? { emphasizeExperience: variant.emphasizedExperienceIds }
							: {}),
					},
				}
			: {}),
	}
}

export type WorkerResult = { status: 'idle' | 'ready' | 'failed'; code?: string }

/** Claims at most one operation. Rendering happens outside database transactions. */
export async function processOne(
	repository: WorkerRepository,
	signal?: AbortSignal,
	engine: WorkerRenderer = renderer,
): Promise<WorkerResult> {
	if (signal?.aborted) return { status: 'idle' }
	const operation = await repository.claim()
	if (!operation) return { status: 'idle' }
	if (!operation.lease_token) throw new ProfileError('invalid-worker-lease', 503)
	let failure = 'render-failed'
	try {
		const snapshot = await repository.snapshot(operation.id)
		const manifest = await engine.getRendererManifest()
		if (manifest.digest !== snapshot.rendererHash) {
			failure = 'renderer-changed'
			throw new ProfileError(failure)
		}
		if (!validateProfile(snapshot.content, operation.kind, operation.locale ?? undefined).valid) {
			failure = 'invalid-profile'
			throw new ProfileError(failure)
		}
		const variant = operation.variant ? (operation.variant as ProfileVariant) : undefined
		if (
			(operation.kind === 'public' && variant) ||
			(variant && !validateVariant(variant, snapshot.content).valid)
		) {
			failure = 'invalid-variant'
			throw new ProfileError(failure)
		}
		const locales: ProfileLocale[] =
			operation.kind === 'public' ? ['en', 'cs'] : operation.locale ? [operation.locale] : []
		if (!locales.length) {
			failure = 'invalid-profile'
			throw new ProfileError(failure)
		}
		const artifacts: StoredArtifact[] = []
		for (const locale of locales) {
			if (signal?.aborted) throw new ProfileError('worker-stopped')
			const output = await engine.renderCvPdf(workerRenderInput(snapshot, locale, variant), {
				expectedRendererDigest: snapshot.rendererHash,
				signal,
			})
			if (operation.kind === 'public') {
				failure = 'invalid-pdf-layout'
				await engine.verifyGeneralCvLayout(output.bytes)
				failure = 'render-failed'
			}
			artifacts.push({
				locale,
				bytes: output.bytes,
				contentHash: snapshot.contentHash,
				rendererHash: output.rendererDigest,
				sha256: output.sha256,
			})
		}
		if (signal?.aborted) throw new ProfileError('worker-stopped')
		failure = 'artifact-store-failed'
		await repository.complete(operation.id, operation.lease_token, artifacts)
		return { status: 'ready' }
	} catch {
		const code = signal?.aborted ? 'worker-stopped' : failure
		// If the DB is unavailable, leave the durable lease for expiration/recovery.
		await repository.fail(operation.id, operation.lease_token, code)
		return { status: 'failed', code }
	}
}
