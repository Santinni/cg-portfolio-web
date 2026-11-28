import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { ProfileError, MAX_PDF_BYTES } from './errors'
import { ProfileRepository, digest } from './repository'
import { validateProfile, type ProfileLocale } from './schema'

/** Compatibility of the release that the new application will actually serve.
 * Unpublished/future historical snapshots must not prevent a compatible code rollback.
 */
export async function verifyActivePublication(payload: Payload) {
	const repository = new ProfileRepository(payload)
	const active = await repository.active()
	if (!active.releaseKey) throw new ProfileError('no-publication', 409)
	const operation = await repository.operation(active.releaseKey)
	if (
		operation.kind !== 'public' ||
		!operation.ever_public ||
		operation.withdrawn ||
		operation.status !== 'ready'
	)
		throw new ProfileError('invalid-active-publication')
	const snapshot = await repository.snapshot(active.releaseKey)
	if (!validateProfile(snapshot.content, 'public').valid)
		throw new ProfileError('invalid-restored-content')
	const rows = (
		await payload.db.drizzle.execute(
			sql`SELECT locale, content_hash, renderer_hash FROM profile_artifacts WHERE release_key = ${active.releaseKey} ORDER BY locale`,
		)
	).rows as { locale: ProfileLocale; content_hash: string; renderer_hash: string }[]
	if (rows.length !== 2 || rows[0].locale !== 'cs' || rows[1].locale !== 'en')
		throw new ProfileError('incomplete-artifacts')
	for (const row of rows) {
		if (row.content_hash !== snapshot.contentHash || row.renderer_hash !== snapshot.rendererHash)
			throw new ProfileError('corrupt-artifact')
		await repository.publicArtifact(active.releaseKey, row.locale)
	}
	const after = await repository.active()
	if (after.generation !== active.generation || after.releaseKey !== active.releaseKey)
		throw new ProfileError('publication-conflict', 409)
	return {
		activeGeneration: active.generation,
		schemaVersion: snapshot.schemaVersion,
		compatible: true,
	}
}

/** Read-only verification, intended to run against an isolated restored database. */
export async function verifyProfileRecovery(payload: Payload, requireActive = true) {
	const repository = new ProfileRepository(payload)
	const active = await repository.active()
	if (requireActive && !active.releaseKey) throw new ProfileError('no-publication', 409)
	const releases = (
		await payload.db.drizzle.execute(sql`SELECT id FROM profile_operations ORDER BY created_at`)
	).rows as { id: string }[]
	let artifacts = 0
	let bytes = 0
	for (const { id } of releases) {
		const operation = await repository.operation(id)
		const snapshot = await repository.snapshot(id)
		if (operation.status !== 'ready') continue
		if (!validateProfile(snapshot.content, operation.kind, operation.locale ?? undefined).valid)
			throw new ProfileError('invalid-restored-content')
		const rows = (
			await payload.db.drizzle.execute(
				sql`SELECT locale, content_hash, renderer_hash, bytes, sha256, byte_length FROM profile_artifacts WHERE release_key = ${id}`,
			)
		).rows as {
			locale: ProfileLocale
			content_hash: string
			renderer_hash: string
			bytes: Buffer
			sha256: string
			byte_length: number
		}[]
		if (rows.length !== (operation.kind === 'public' ? 2 : 1))
			throw new ProfileError('incomplete-artifacts')
		for (const row of rows) {
			if (
				row.bytes.subarray(0, 5).toString() !== '%PDF-' ||
				row.bytes.length !== row.byte_length ||
				row.bytes.length > MAX_PDF_BYTES ||
				digest(row.bytes) !== row.sha256 ||
				row.content_hash !== snapshot.contentHash ||
				row.renderer_hash !== snapshot.rendererHash
			)
				throw new ProfileError('corrupt-artifact')
			if (operation.kind === 'private' || !operation.ever_public || operation.withdrawn) {
				try {
					await repository.publicArtifact(id, row.locale)
					throw new Error('Artifact access unexpectedly allowed')
				} catch (error) {
					if (
						!(error instanceof ProfileError) ||
						error.status !== (operation.withdrawn && operation.ever_public ? 410 : 404)
					)
						throw error
				}
			}
			artifacts++
			bytes += row.bytes.length
		}
	}
	if (active.releaseKey) {
		await verifyActivePublication(payload)
	}
	for (const collection of ['professional-profiles', 'profile-releases', 'cv-variants'] as const) {
		try {
			await payload.find({ collection, overrideAccess: false, user: null })
			throw new Error('Private collection access unexpectedly allowed')
		} catch (error) {
			if ((error as { status?: number }).status !== 403) throw error
		}
	}
	const missingHistory = (
		await payload.db.drizzle.execute(
			sql`SELECT h.id FROM profile_history h LEFT JOIN profile_operations o ON o.id = h.release_key LEFT JOIN profile_operations p ON p.id = h.previous_key WHERE o.id IS NULL OR (h.previous_key IS NOT NULL AND p.id IS NULL)`,
		)
	).rows
	if (missingHistory.length) throw new ProfileError('broken-history-reference')
	return {
		releases: releases.length,
		artifacts,
		bytes,
		activeGeneration: active.generation,
		accessVerified: true,
	}
}
