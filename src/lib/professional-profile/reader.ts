import 'server-only'
import { cache } from 'react'
import { connection } from 'next/server'
import { headers } from 'next/headers'
import { ProfileError, supportedProfileSchemaVersions } from './errors'
import { PROFILE_SCHEMA_VERSION } from './validation'
import { toPublicProfile, type PublicProfile } from './projection'
import type { ProfileRepository } from './repository'

export type PublicProfilePublication = {
	profile: PublicProfile
	releaseKey: string | null
	generation: number
	mode: 'legacy' | 'cms' | 'preview'
}
type ReaderDependencies = {
	mode: () => string
	connect: () => Promise<void>
	repository: () => Promise<Pick<ProfileRepository, 'active' | 'snapshot' | 'operation'>>
	legacy: () => Promise<PublicProfile>
}

/** Injectable I/O boundary; React request memoization is added only once below. */
export function createPublicProfileReader(dependencies: ReaderDependencies, cacheCapacity = 32) {
	if (!Number.isInteger(cacheCapacity) || cacheCapacity < 1 || cacheCapacity > 128)
		throw new Error('Invalid immutable profile cache capacity')
	const immutableProfiles = new Map<string, PublicProfile>()
	const freeze = <T>(value: T): T => {
		if (value !== null && typeof value === 'object') {
			for (const child of Object.values(value)) freeze(child)
			Object.freeze(value)
		}
		return value
	}
	return async (): Promise<PublicProfilePublication> => {
		const mode = dependencies.mode()
		if (mode === 'legacy')
			return { profile: await dependencies.legacy(), releaseKey: null, generation: 0, mode }
		if (mode !== 'cms') throw new ProfileError('invalid-profile-source', 503)
		// Even module initialization of Payload/config is deferred until a request exists.
		await dependencies.connect()
		try {
			const repository = await dependencies.repository()
			const active = await repository.active()
			if (!active.releaseKey) throw new ProfileError('profile-unavailable', 503)
			const operation = await repository.operation(active.releaseKey)
			if (
				operation.kind !== 'public' ||
				operation.status !== 'ready' ||
				!operation.ever_public ||
				operation.withdrawn
			)
				throw new ProfileError('profile-unavailable', 503)
			const key = `${supportedProfileSchemaVersions.join(',')}:${PROFILE_SCHEMA_VERSION}:${active.releaseKey}`
			let profile = immutableProfiles.get(key)
			if (profile) {
				immutableProfiles.delete(key)
				immutableProfiles.set(key, profile)
			} else {
				profile = freeze(toPublicProfile(await repository.snapshot(active.releaseKey)))
				immutableProfiles.set(key, profile)
				while (immutableProfiles.size > cacheCapacity)
					immutableProfiles.delete(immutableProfiles.keys().next().value!)
			}
			return {
				profile,
				releaseKey: active.releaseKey,
				generation: active.generation,
				mode,
			}
		} catch {
			// Missing/corrupt publication state and database outages are never page 404s.
			throw new ProfileError('profile-unavailable', 503)
		}
	}
}

type PreviewRepository = Pick<ProfileRepository, 'operation' | 'snapshot'>

/** The authorization callback must complete before the first candidate lookup. */
export async function readProfilePreview(
	id: string,
	authorize: () => Promise<PreviewRepository>,
): Promise<PublicProfilePublication> {
	const repository = await authorize()
	if (!/^[a-zA-Z0-9-]{1,160}$/.test(id)) throw new ProfileError('not-found', 404)
	const operation = await repository.operation(id)
	if (operation.kind !== 'public' || operation.status !== 'ready' || operation.withdrawn)
		throw new ProfileError('preview-not-ready', 409)
	return {
		profile: toPublicProfile(await repository.snapshot(id)),
		releaseKey: id,
		generation: 0,
		mode: 'preview',
	}
}

const readActive = createPublicProfileReader({
	mode: () => process.env.PROFILE_CONTENT_SOURCE ?? 'legacy',
	connect: connection,
	repository: async () => {
		const [{ getPayload }, { default: config }, { ProfileRepository }] = await Promise.all([
			import('payload'),
			import('@/payload.config'),
			import('./repository'),
		])
		return new ProfileRepository(await getPayload({ config }))
	},
	legacy: async () => {
		const [{ createSeedProfile }, { createSnapshot }] = await Promise.all([
			import('./seed'),
			import('./schema'),
		])
		return toPublicProfile(
			createSnapshot(createSeedProfile(), {
				sourceId: 'legacy-fixture',
				rendererHash: '0'.repeat(64),
				issuedAt: '2026-11-09T00:00:00.000Z',
			}),
		)
	},
})

export const getPublicProfile = cache(async (): Promise<PublicProfilePublication> => {
	await connection()
	const incoming = await headers()
	const previewId = incoming.get('x-profile-preview')
	if (previewId !== null) {
		return readProfilePreview(previewId, async () => {
			const [{ requireProfileAdmin }, { ProfileRepository }] = await Promise.all([
				import('./auth'),
				import('./repository'),
			])
			const { payload } = await requireProfileAdmin(new Headers(incoming))
			return new ProfileRepository(payload)
		})
	}
	return readActive()
})
