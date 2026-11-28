import { randomUUID } from 'node:crypto'
import { sql } from '@payloadcms/db-postgres'
import type { Payload } from 'payload'
import { ProfileError } from './errors'
import { ProfileRepository, digest, lockEdit, transaction } from './repository'
import {
	canonicalJson,
	createSnapshot,
	validateProfile,
	validateVariant,
	type ProfileContent,
	type ProfileLocale,
	type ProfileSnapshot,
	type ProfileVariant,
} from './schema'
import { createSeedProfile } from './seed'

export const PROFILE_ID = 'canonical'
const assertContent = (
	content: unknown,
	mode: 'draft' | 'private' | 'public',
	locale?: ProfileLocale,
): ProfileContent => {
	if (!validateProfile(content, mode, locale).valid) throw new ProfileError('invalid-profile')
	return content as ProfileContent
}

export class ProfileCommands {
	readonly repository: ProfileRepository
	constructor(readonly payload: Payload) {
		this.repository = new ProfileRepository(payload)
	}

	async draft() {
		return this.payload.findByID({
			collection: 'professional-profiles',
			id: PROFILE_ID,
			draft: true,
			overrideAccess: true,
			depth: 0,
		})
	}

	async seed(dryRun = false) {
		const content = createSeedProfile()
		const validation = validateProfile(content, 'public')
		if (dryRun)
			return {
				validation,
				contentHash: digest(canonicalJson(content)),
				requiresBilingualReview: true,
			}
		if (!validation.valid) throw new ProfileError('invalid-seed')
		return transaction(this.payload, async (req, db) => {
			await db.execute(sql`SELECT pg_advisory_xact_lock(17844220)`)
			const found = await this.payload.find({
				collection: 'professional-profiles',
				where: { id: { equals: PROFILE_ID } },
				draft: true,
				overrideAccess: true,
				req,
				limit: 1,
			})
			if (found.docs[0]) return found.docs[0]
			const editToken = randomUUID()
			const draft = await this.payload.create({
				collection: 'professional-profiles',
				data: {
					id: PROFILE_ID,
					title: content.facts.person.name,
					content,
					editToken,
					_status: 'draft',
				},
				draft: true,
				overrideAccess: true,
				req,
			})
			await db.execute(
				sql`INSERT INTO profile_edit_locks (id, token) VALUES (${PROFILE_ID}, ${editToken})`,
			)
			return draft
		})
	}

	async save(content: unknown, expectedToken: string) {
		const valid = assertContent(content, 'draft')
		return transaction(this.payload, async (req, db) => {
			const editToken = await lockEdit(db, PROFILE_ID, expectedToken)
			return this.payload.update({
				collection: 'professional-profiles',
				id: PROFILE_ID,
				data: { title: valid.facts.person.name, content: valid, editToken, _status: 'draft' },
				draft: true,
				overrideAccess: true,
				req,
			})
		})
	}

	async savedSource(source: 'draft' | 'published', rendererHash: string): Promise<ProfileSnapshot> {
		if (source === 'published') {
			const active = await this.repository.active()
			if (!active.releaseKey) throw new ProfileError('no-publication', 409)
			const snapshot = await this.repository.snapshot(active.releaseKey)
			return createSnapshot(snapshot.content, {
				sourceId: `published:${active.releaseKey}`,
				rendererHash,
				issuedAt: new Date().toISOString(),
			})
		}
		const draft = await this.draft()
		return createSnapshot(assertContent(draft.content, 'draft'), {
			sourceId: `draft:${draft.editToken}`,
			rendererHash,
			issuedAt: new Date().toISOString(),
		})
	}

	async createVariant(input: {
		source: 'draft' | 'published'
		overlay: unknown
		rendererHash: string
	}) {
		const snapshot = await this.savedSource(input.source, input.rendererHash)
		if (!validateVariant(input.overlay, snapshot.content).valid)
			throw new ProfileError('invalid-variant')
		const overlay = input.overlay as ProfileVariant
		return transaction(this.payload, async (req, db) => {
			const id = randomUUID()
			const editToken = randomUUID()
			const variant = await this.payload.create({
				collection: 'cv-variants',
				data: { id, title: overlay.name, sourceSnapshot: snapshot, overlay, editToken },
				overrideAccess: true,
				req,
			})
			await db.execute(
				sql`INSERT INTO profile_edit_locks (id, token) VALUES (${`variant:${id}`}, ${editToken})`,
			)
			return variant
		})
	}

	async updateVariant(input: {
		id: string
		expectedToken: string
		overlay: unknown
		refreshSource?: 'draft' | 'published'
		rendererHash: string
	}) {
		return transaction(this.payload, async (req, db) => {
			const editToken = await lockEdit(db, `variant:${input.id}`, input.expectedToken)
			const variant = await this.payload.findByID({
				collection: 'cv-variants',
				id: input.id,
				req,
				overrideAccess: true,
			})
			const snapshot = input.refreshSource
				? await this.savedSource(input.refreshSource, input.rendererHash)
				: (variant.sourceSnapshot as unknown as ProfileSnapshot)
			if (!validateVariant(input.overlay, snapshot.content).valid)
				throw new ProfileError('variant-references-changed', 409)
			const overlay = input.overlay as ProfileVariant
			return this.payload.update({
				collection: 'cv-variants',
				id: input.id,
				data: { title: overlay.name, sourceSnapshot: snapshot, overlay, editToken },
				req,
				overrideAccess: true,
			})
		})
	}

	async prepare(input: {
		source: 'draft' | 'published'
		kind: 'public' | 'private'
		locale?: ProfileLocale
		variantId?: string
		rendererHash: string
		commandKey: string
		expectedToken?: string
	}) {
		if (input.kind === 'public' && (input.variantId || input.source !== 'draft'))
			throw new ProfileError('canonical-publication-required')
		const key = digest(`prepare:${input.commandKey}`)
		const requestHash = digest(canonicalJson({ ...input, rendererHash: undefined }))
		// Reconcile an acknowledged-or-not committed command before consulting a
		// mutable draft or a newer deployment's renderer manifest.
		const replay = await this.repository.preparedCommand(key, requestHash)
		if (replay) return replay
		let snapshot = await this.savedSource(input.source, input.rendererHash)
		let overlay: ProfileVariant | undefined
		if (input.expectedToken && snapshot.sourceId !== `draft:${input.expectedToken}`)
			throw new ProfileError('stale-draft', 409)
		if (input.variantId) {
			const variant = await this.payload.findByID({
				collection: 'cv-variants',
				id: input.variantId,
				overrideAccess: true,
			})
			const source = variant.sourceSnapshot as unknown as ProfileSnapshot
			snapshot = createSnapshot(source.content, {
				sourceId: `variant:${variant.id}:${variant.editToken}`,
				rendererHash: input.rendererHash,
				issuedAt: new Date().toISOString(),
			})
			overlay = variant.overlay as ProfileVariant
			if (!validateVariant(overlay, snapshot.content).valid)
				throw new ProfileError('invalid-variant')
		}
		if (input.kind === 'private' && !input.locale) throw new ProfileError('locale-required')
		assertContent(snapshot.content, input.kind, input.locale)
		// Command keys belong to one exact source/content/renderer/selection, never to timestamps.
		return this.repository.enqueue({
			key,
			requestHash,
			snapshot,
			kind: input.kind,
			locale: input.locale,
			variant: overlay,
		})
	}
}
