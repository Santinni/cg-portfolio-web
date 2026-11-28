import { createHash, randomUUID } from 'node:crypto'
import { sql, type PostgresAdapter } from '@payloadcms/db-postgres'
import type { Payload, PayloadRequest } from 'payload'
import { ProfileError, MAX_PDF_BYTES, supportedProfileSchemaVersions } from './errors'
import { PROFILE_WRITE } from './internal'
import {
	canonicalJson,
	profileContentHash,
	type ProfileLocale,
	type ProfileSnapshot,
} from './schema'

type DB = Pick<PostgresAdapter['drizzle'], 'execute'>
type Row = Record<string, unknown>
export type ActivePublication = { releaseKey: string | null; generation: number }
export type ProfileOperation = {
	id: string
	kind: 'public' | 'private'
	locale: ProfileLocale | null
	status: 'queued' | 'running' | 'ready' | 'failed'
	attempts: number
	lease_token: string | null
	failure: string | null
	ever_public: boolean
	withdrawn: boolean
	variant: unknown
	created_at: string
	updated_at: string
}
export type StoredArtifact = {
	locale: ProfileLocale
	bytes: Buffer
	contentHash: string
	rendererHash: string
	sha256: string
}
export const digest = (value: Buffer | string) => createHash('sha256').update(value).digest('hex')
const records = <T>(result: unknown): T[] => (result as { rows: T[] }).rows

export async function transaction<T>(
	payload: Payload,
	fn: (req: Partial<PayloadRequest>, db: DB) => Promise<T>,
): Promise<T> {
	const transactionID = await payload.db.beginTransaction()
	if (transactionID === null) throw new ProfileError('transaction-unavailable', 503)
	const req = { transactionID, context: { profileWrite: PROFILE_WRITE } }
	try {
		const db = payload.db.sessions?.[transactionID]?.db as DB | undefined
		if (!db) throw new ProfileError('transaction-unavailable', 503)
		const result = await fn(req, db)
		await payload.db.commitTransaction(transactionID)
		return result
	} catch (error) {
		await payload.db.rollbackTransaction(transactionID)
		throw error
	}
}

export async function lockEdit(db: DB, id: string, expected: string) {
	const [row] = records<{ token: string }>(
		await db.execute(sql`SELECT token FROM profile_edit_locks WHERE id = ${id} FOR UPDATE`),
	)
	if (!row || row.token !== expected) throw new ProfileError('stale-draft', 409)
	const token = randomUUID()
	await db.execute(sql`UPDATE profile_edit_locks SET token = ${token} WHERE id = ${id}`)
	return token
}

export class ProfileRepository {
	constructor(readonly payload: Payload) {}
	get db(): DB {
		return this.payload.db.drizzle
	}

	async active(db: DB = this.db): Promise<ActivePublication> {
		const [row] = records<{ release_key: string | null; generation: number }>(
			await db.execute(sql`SELECT release_key, generation FROM profile_active WHERE id = 1`),
		)
		return { releaseKey: row?.release_key ?? null, generation: row?.generation ?? 0 }
	}

	async snapshot(id: string, db: DB = this.db): Promise<ProfileSnapshot> {
		const [row] = records<{ snapshot: ProfileSnapshot }>(
			await db.execute(sql`SELECT snapshot FROM profile_releases WHERE id = ${id}`),
		)
		if (!row) throw new ProfileError('not-found', 404)
		const snapshot = row.snapshot
		if (
			!supportedProfileSchemaVersions.includes(snapshot.schemaVersion) ||
			profileContentHash(snapshot.content) !== snapshot.contentHash
		)
			throw new ProfileError('incompatible-snapshot', 409)
		return snapshot
	}

	async operation(id: string, db: DB = this.db): Promise<ProfileOperation> {
		const [row] = records<ProfileOperation>(
			await db.execute(
				sql`SELECT id, kind, locale, status, attempts, lease_token, failure, ever_public, withdrawn, variant, created_at, updated_at FROM profile_operations WHERE id = ${id}`,
			),
		)
		if (!row) throw new ProfileError('not-found', 404)
		return row
	}

	async list() {
		return records<ProfileOperation>(
			await this.db.execute(
				sql`SELECT id, kind, locale, status, attempts, failure, ever_public, withdrawn, created_at, updated_at FROM profile_operations ORDER BY created_at DESC LIMIT 100`,
			),
		)
	}

	async history() {
		return records<Row>(
			await this.db.execute(
				sql`SELECT id, release_key, previous_key, generation, actor, action, created_at FROM profile_history ORDER BY id DESC LIMIT 100`,
			),
		)
	}

	async preparedCommand(key: string, requestHash: string, db: DB = this.db) {
		const [existing] = records<{ id: string; request_hash: string | null }>(
			await db.execute(
				sql`SELECT id, request_hash FROM profile_operations WHERE input_key = ${key}`,
			),
		)
		if (!existing) return null
		if (existing.request_hash !== requestHash) throw new ProfileError('idempotency-conflict', 409)
		return this.operation(existing.id, db)
	}

	async enqueue(input: {
		key: string
		requestHash?: string
		snapshot: ProfileSnapshot
		kind: 'public' | 'private'
		locale?: ProfileLocale
		variant?: unknown
	}) {
		return transaction(this.payload, async (req, db) => {
			// Serialize identical command retries, including a lost HTTP response.
			await db.execute(sql`SELECT pg_advisory_xact_lock(hashtextextended(${input.key}, 0))`)
			if (input.requestHash) {
				const replay = await this.preparedCommand(input.key, input.requestHash, db)
				if (replay) return replay
			}
			const [existing] = records<{ id: string }>(
				await db.execute(sql`SELECT id FROM profile_operations WHERE input_key = ${input.key}`),
			)
			if (existing) {
				const operation = await this.operation(existing.id, db)
				const saved = await this.snapshot(existing.id, db)
				if (
					saved.contentHash !== input.snapshot.contentHash ||
					saved.sourceId !== input.snapshot.sourceId ||
					saved.rendererHash !== input.snapshot.rendererHash ||
					operation.kind !== input.kind ||
					operation.locale !== (input.locale ?? null) ||
					canonicalJson(operation.variant) !== canonicalJson(input.variant ?? null)
				)
					throw new ProfileError('idempotency-conflict', 409)
				return operation
			}
			const id = randomUUID()
			await this.payload.create({
				collection: 'profile-releases',
				data: { id, purpose: input.kind, snapshot: input.snapshot },
				req,
				overrideAccess: true,
			})
			await db.execute(
				sql`INSERT INTO profile_operations (id, input_key, request_hash, kind, locale, variant) VALUES (${id}, ${input.key}, ${input.requestHash ?? null}, ${input.kind}, ${input.locale ?? null}, ${input.variant ? JSON.stringify(input.variant) : null}::jsonb)`,
			)
			return this.operation(id, db)
		})
	}

	/** The queue has one active lease globally. Expired work can be recovered safely. */
	async claim() {
		return transaction(this.payload, async (_req, db) => {
			await db.execute(sql`SELECT pg_advisory_xact_lock(17844219)`)
			await db.execute(
				sql`UPDATE profile_operations SET status = 'failed', failure = 'attempts-exhausted', lease_token = NULL, lease_until = NULL, updated_at = now() WHERE status = 'running' AND lease_until < now() AND attempts >= 3`,
			)
			const running = records<Row>(
				await db.execute(
					sql`SELECT id FROM profile_operations WHERE status = 'running' AND lease_until > now() LIMIT 1`,
				),
			)
			if (running.length) return null
			const [row] = records<{ id: string }>(
				await db.execute(
					sql`SELECT id FROM profile_operations WHERE attempts < 3 AND (status = 'queued' OR (status = 'running' AND lease_until < now())) ORDER BY created_at FOR UPDATE SKIP LOCKED LIMIT 1`,
				),
			)
			if (!row) return null
			const lease = randomUUID()
			await db.execute(
				sql`UPDATE profile_operations SET status = 'running', attempts = attempts + 1, lease_token = ${lease}, lease_until = now() + interval '5 minutes', failure = NULL, updated_at = now() WHERE id = ${row.id}`,
			)
			return this.operation(row.id, db)
		})
	}

	async fail(id: string, lease: string, code: string) {
		await this.db.execute(
			sql`UPDATE profile_operations SET status = 'failed', failure = ${code}, lease_token = NULL, lease_until = NULL, updated_at = now() WHERE id = ${id} AND lease_token = ${lease} AND status = 'running'`,
		)
	}

	async retry(id: string) {
		const rows = records<Row>(
			await this.db.execute(
				sql`UPDATE profile_operations SET status = 'queued', failure = NULL, updated_at = now() WHERE id = ${id} AND status = 'failed' AND attempts < 3 RETURNING id`,
			),
		)
		if (!rows.length) throw new ProfileError('cannot-retry', 409)
		return this.operation(id)
	}

	async complete(id: string, lease: string, artifacts: StoredArtifact[]) {
		return transaction(this.payload, async (_req, db) => {
			await db.execute(sql`SELECT id FROM profile_operations WHERE id = ${id} FOR UPDATE`)
			const operation = await this.operation(id, db)
			if (operation.status === 'ready') return operation
			if (operation.status !== 'running' || operation.lease_token !== lease)
				throw new ProfileError('expired-lease', 409)
			const snapshot = await this.snapshot(id, db)
			const wanted = operation.kind === 'public' ? ['cs', 'en'] : [operation.locale]
			if (canonicalJson(artifacts.map((a) => a.locale).sort()) !== canonicalJson(wanted))
				throw new ProfileError('incomplete-artifacts')
			for (const artifact of artifacts) {
				if (
					artifact.bytes.length === 0 ||
					artifact.bytes.length > MAX_PDF_BYTES ||
					artifact.bytes.subarray(0, 5).toString() !== '%PDF-' ||
					artifact.sha256 !== digest(artifact.bytes) ||
					artifact.contentHash !== snapshot.contentHash ||
					artifact.rendererHash !== snapshot.rendererHash
				)
					throw new ProfileError('invalid-artifact')
				await db.execute(
					sql`INSERT INTO profile_artifacts (id, release_key, locale, content_hash, renderer_hash, sha256, byte_length, bytes) VALUES (${randomUUID()}, ${id}, ${artifact.locale}, ${artifact.contentHash}, ${artifact.rendererHash}, ${artifact.sha256}, ${artifact.bytes.length}, ${artifact.bytes})`,
				)
			}
			await db.execute(
				sql`UPDATE profile_operations SET status = 'ready', lease_token = NULL, lease_until = NULL, updated_at = now() WHERE id = ${id}`,
			)
			return this.operation(id, db)
		})
	}

	private async assertReady(id: string, db: DB, restore = false) {
		const op = await this.operation(id, db)
		if (
			op.kind !== 'public' ||
			op.status !== 'ready' ||
			op.withdrawn ||
			(restore && !op.ever_public)
		)
			throw new ProfileError('release-not-ready', 409)
		const snapshot = await this.snapshot(id, db)
		const artifacts = records<{
			locale: string
			content_hash: string
			renderer_hash: string
			sha256: string
			bytes: Buffer
			byte_length: number
		}>(
			await db.execute(
				sql`SELECT locale, content_hash, renderer_hash, sha256, bytes, byte_length FROM profile_artifacts WHERE release_key = ${id} ORDER BY locale`,
			),
		)
		if (artifacts.length !== 2 || artifacts[0].locale !== 'cs' || artifacts[1].locale !== 'en')
			throw new ProfileError('incomplete-artifacts', 409)
		for (const a of artifacts)
			if (
				a.content_hash !== snapshot.contentHash ||
				a.renderer_hash !== snapshot.rendererHash ||
				a.byte_length !== a.bytes.length ||
				a.bytes.length > MAX_PDF_BYTES ||
				a.bytes.subarray(0, 5).toString() !== '%PDF-' ||
				a.sha256 !== digest(a.bytes)
			)
				throw new ProfileError('corrupt-artifact', 409)
		return snapshot
	}

	async activate(input: {
		releaseKey: string
		expectedGeneration: number
		operationKey: string
		actor: string
		confirmationHash: string
		rendererHash: string
		action?: 'publish' | 'restore'
		withdrawKey?: string
	}) {
		const action = input.action ?? 'publish'
		const requestHash = digest(canonicalJson({ ...input, rendererHash: undefined }))
		return transaction(this.payload, async (_req, db) => {
			await db.execute(
				sql`INSERT INTO profile_active (id, generation) VALUES (1, 0) ON CONFLICT (id) DO NOTHING`,
			)
			await db.execute(sql`SELECT id FROM profile_active WHERE id = 1 FOR UPDATE`)
			const [existing] = records<{ release_key: string; generation: number; request_hash: string }>(
				await db.execute(
					sql`SELECT release_key, generation, request_hash FROM profile_history WHERE operation_key = ${input.operationKey}`,
				),
			)
			if (existing) {
				if (existing.request_hash !== requestHash)
					throw new ProfileError('idempotency-conflict', 409)
				return { releaseKey: existing.release_key, generation: existing.generation }
			}
			const active = await this.active(db)
			if (active.generation !== input.expectedGeneration)
				throw new ProfileError('publication-conflict', 409)
			const snapshot = await this.assertReady(input.releaseKey, db, action === 'restore')
			// Restore reuses verified immutable bytes under a supported schema. A new
			// publication must have been prepared with the currently packaged renderer.
			if (action === 'publish' && snapshot.rendererHash !== input.rendererHash)
				throw new ProfileError('renderer-changed', 409)
			if (snapshot.contentHash !== input.confirmationHash)
				throw new ProfileError('review-required', 409)
			if (input.withdrawKey) {
				if (input.withdrawKey === input.releaseKey)
					throw new ProfileError('replacement-required', 409)
				const withdrawn = await this.operation(input.withdrawKey, db)
				if (!withdrawn.ever_public) throw new ProfileError('not-found', 404)
				await db.execute(
					sql`UPDATE profile_operations SET withdrawn = true WHERE id = ${input.withdrawKey}`,
				)
			}
			const generation = active.generation + 1
			await db.execute(
				sql`UPDATE profile_active SET release_key = ${input.releaseKey}, generation = ${generation} WHERE id = 1`,
			)
			await db.execute(
				sql`UPDATE profile_operations SET ever_public = true WHERE id = ${input.releaseKey}`,
			)
			await db.execute(
				sql`INSERT INTO profile_history (operation_key, release_key, previous_key, generation, actor, action, request_hash) VALUES (${input.operationKey}, ${input.releaseKey}, ${active.releaseKey}, ${generation}, ${input.actor}, ${input.withdrawKey ? 'withdraw-and-replace' : action}, ${requestHash})`,
			)
			return { releaseKey: input.releaseKey, generation }
		})
	}

	async withdraw(id: string, actor: string, operationKey: string) {
		return transaction(this.payload, async (_req, db) => {
			await db.execute(sql`SELECT id FROM profile_active WHERE id = 1 FOR UPDATE`)
			const active = await this.active(db)
			if (active.releaseKey === id) throw new ProfileError('replacement-required', 409)
			const op = await this.operation(id, db)
			if (!op.ever_public) throw new ProfileError('not-found', 404)
			if (op.withdrawn) return
			await db.execute(sql`UPDATE profile_operations SET withdrawn = true WHERE id = ${id}`)
			await db.execute(
				sql`INSERT INTO profile_history (operation_key, release_key, previous_key, generation, actor, action, request_hash) VALUES (${operationKey}, ${id}, ${active.releaseKey}, ${active.generation}, ${actor}, 'withdraw', ${digest(canonicalJson({ id, actor }))})`,
			)
		})
	}

	async publicArtifact(id: string | null, locale: ProfileLocale) {
		const key = id ?? (await this.active()).releaseKey
		if (!key) throw new ProfileError('not-found', 404)
		const operation = await this.operation(key)
		if (operation.kind !== 'public' || !operation.ever_public)
			throw new ProfileError('not-found', 404)
		if (operation.withdrawn) throw new ProfileError('withdrawn', 410)
		return this.artifact(key, locale)
	}

	async artifact(id: string, locale: ProfileLocale) {
		const [row] = records<{ bytes: Buffer; sha256: string; byte_length: number }>(
			await this.db.execute(
				sql`SELECT bytes, sha256, byte_length FROM profile_artifacts WHERE release_key = ${id} AND locale = ${locale}`,
			),
		)
		if (!row) throw new ProfileError('not-found', 404)
		if (
			row.bytes.length !== row.byte_length ||
			row.bytes.length > MAX_PDF_BYTES ||
			row.bytes.subarray(0, 5).toString() !== '%PDF-' ||
			digest(row.bytes) !== row.sha256
		)
			throw new ProfileError('corrupt-artifact', 503)
		return row.bytes
	}
}
