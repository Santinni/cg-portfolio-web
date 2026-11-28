import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { getPayload, type Payload } from 'payload'
import { sql } from '@payloadcms/db-postgres'
import { ProfileCommands } from '../src/lib/professional-profile/commands'
import { ProfileRepository, digest } from '../src/lib/professional-profile/repository'
import { createSnapshot, type ProfileContent } from '../src/lib/professional-profile/schema'
import { createSeedProfile } from '../src/lib/professional-profile/seed'
import { verifyActivePublication } from '../src/lib/professional-profile/recovery'

// Refuse arbitrary targets, including a developer/production URI inherited from .env.
const uri = process.env.PROFILE_TEST_DATABASE_URI ?? 'postgres://profile_test:profile_test@127.0.0.1:55439/profile_test'
const target = new URL(uri)
if (!['127.0.0.1', 'localhost'].includes(target.hostname) || target.port !== '55439' || target.pathname !== '/profile_test') throw new Error('Use the isolated compose.profile-test.yaml database only')
process.env.DATABASE_URI = uri
process.env.PAYLOAD_SECRET = 'isolated-profile-integration-fixture-secret'

let payload: Payload
let commands: ProfileCommands
let repository: ProfileRepository
const rendererHash = 'a'.repeat(64)
const snapshot = () => createSnapshot(createSeedProfile(), { sourceId: 'integration', rendererHash, issuedAt: '2026-11-10T00:00:00.000Z' })

beforeAll(async () => {
	const config = (await import('../src/payload.config')).default
	payload = await getPayload({ config })
	await payload.db.migrate()
	await payload.db.drizzle.execute(sql`TRUNCATE profile_history, profile_active, profile_artifacts, profile_operations, profile_edit_locks, profile_releases, cv_variants, professional_profiles, _professional_profiles_v CASCADE`)
	commands = new ProfileCommands(payload)
	repository = commands.repository
})
afterAll(async () => { if (payload) await payload.destroy() })

async function ready() {
	const op = await repository.enqueue({ key: randomUUID(), snapshot: snapshot(), kind: 'public' })
	const claimed = await repository.claim()
	expect(claimed?.id).toBe(op.id)
	const bytes = Buffer.from('%PDF-1.7\ntransaction fixture\n%%EOF')
	await repository.complete(op.id, claimed!.lease_token!, ['en', 'cs'].map((locale) => ({ locale: locale as 'en' | 'cs', bytes, contentHash: snapshot().contentHash, rendererHash, sha256: digest(bytes) })))
	return op.id
}

describe.sequential('professional publication on real Postgres', () => {
	it('preserves custom tables and keeps seed idempotent and unpublished', async () => {
		expect(payload.db.push).toBe(false)
		const first = await commands.seed()
		const second = await commands.seed()
		expect(second).toMatchObject({ id: (first as { id: string }).id })
		expect(await repository.active()).toEqual({ releaseKey: null, generation: 0 })
	})

	it('permits one concurrent draft save and keeps the losing edit out of versions', async () => {
		const draft = await commands.draft()
		const content = structuredClone(draft.content) as ProfileContent
		content.facts.person.name = 'Integration profile'
		const result = await Promise.allSettled([commands.save(content, draft.editToken), commands.save(content, draft.editToken)])
		expect(result.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
		expect(result.find((r) => r.status === 'rejected')).toMatchObject({ reason: { code: 'stale-draft' } })
		expect((await commands.draft()).content).toEqual(content)
	})

	it('denies generic anonymous reads and writes even for known IDs', async () => {
		for (const collection of ['professional-profiles', 'profile-releases', 'cv-variants'] as const) {
			await expect(payload.find({ collection, overrideAccess: false, user: null })).rejects.toMatchObject({ status: 403 })
		}
		await expect(payload.update({ collection: 'professional-profiles', id: 'canonical', data: { title: 'bypass' }, overrideAccess: true })).rejects.toMatchObject({ status: 403 })
		for (const role of ['author', 'publisher'] as const) {
			await expect(payload.findVersions({ collection: 'professional-profiles', overrideAccess: false, user: { id: 9999, role, email: 'fixture@example.invalid', displayName: 'Fixture', updatedAt: '', createdAt: '' } })).rejects.toMatchObject({ status: 403 })
		}
	})

	it('freezes duplicate preparation and prevents partial/corrupt output', async () => {
		const key = randomUUID()
		const request = { key, snapshot: snapshot(), kind: 'public' as const }
		const [one, two] = await Promise.all([repository.enqueue(request), repository.enqueue(request)])
		expect(one.id).toBe(two.id)
		const job = await repository.claim()
		expect(await repository.claim()).toBeNull()
		await expect(repository.complete(one.id, job!.lease_token!, [])).rejects.toMatchObject({ code: 'incomplete-artifacts' })
		expect((await repository.operation(one.id)).status).toBe('running')
		await repository.fail(one.id, job!.lease_token!, 'fixture-failure')
	})

	it('has one activation winner, one conflict, and an idempotent retry', async () => {
		const first = await ready()
		const second = await ready()
		const inputs = [first, second].map((releaseKey) => ({ releaseKey, expectedGeneration: 0, operationKey: randomUUID(), actor: 'integration-admin', rendererHash, confirmationHash: snapshot().contentHash }))
		const outcomes = await Promise.allSettled(inputs.map((input) => repository.activate(input)))
		expect(outcomes.filter((r) => r.status === 'fulfilled')).toHaveLength(1)
		expect(outcomes.find((r) => r.status === 'rejected')).toMatchObject({ reason: { code: 'publication-conflict' } })
		const winner = outcomes.findIndex((r) => r.status === 'fulfilled')
		expect(await repository.activate(inputs[winner])).toEqual((outcomes[winner] as PromiseFulfilledResult<unknown>).value)
		expect(await repository.history()).toHaveLength(1)
		await expect(repository.activate({ ...inputs[winner], confirmationHash: 'b'.repeat(64) })).rejects.toMatchObject({ code: 'idempotency-conflict' })
	})

	it('pins public downloads, restores without rendering, and withdraws with 410', async () => {
		const previous = (await repository.active()).releaseKey!
		const next = await ready()
		await repository.activate({ releaseKey: next, expectedGeneration: 1, operationKey: randomUUID(), actor: 'integration-admin', rendererHash, confirmationHash: snapshot().contentHash })
		expect((await repository.publicArtifact(previous, 'cs')).subarray(0, 5).toString()).toBe('%PDF-')
		await repository.activate({ releaseKey: previous, expectedGeneration: 2, operationKey: randomUUID(), actor: 'integration-admin', rendererHash, confirmationHash: snapshot().contentHash, action: 'restore' })
		await expect(repository.withdraw(previous, 'admin', randomUUID())).rejects.toMatchObject({ code: 'replacement-required' })
		await repository.withdraw(next, 'admin', randomUUID())
		await expect(repository.publicArtifact(next, 'en')).rejects.toMatchObject({ status: 410 })
		await expect(repository.activate({ releaseKey: next, expectedGeneration: 3, operationKey: randomUUID(), actor: 'admin', rendererHash, confirmationHash: snapshot().contentHash, action: 'restore' })).rejects.toMatchObject({ code: 'release-not-ready' })
		await expect(repository.publicArtifact(randomUUID(), 'en')).rejects.toMatchObject({ status: 404 })
	})

	it('leaves the active publication untouched when review, renderer or artifact verification fails', async () => {
		const before = await repository.active()
		const candidate = await ready()
		const input = { releaseKey: candidate, expectedGeneration: before.generation, actor: 'integration-admin', rendererHash, confirmationHash: snapshot().contentHash }
		await expect(repository.activate({ ...input, operationKey: randomUUID(), rendererHash: 'b'.repeat(64) })).rejects.toMatchObject({ code: 'renderer-changed' })
		await expect(repository.activate({ ...input, operationKey: randomUUID(), confirmationHash: 'b'.repeat(64) })).rejects.toMatchObject({ code: 'review-required' })
		const original = await repository.artifact(candidate, 'en')
		const corrupt = Buffer.from(original)
		corrupt[10] ^= 1
		await payload.db.drizzle.execute(sql`UPDATE profile_artifacts SET bytes = ${corrupt} WHERE release_key = ${candidate} AND locale = 'en'`)
		await expect(repository.activate({ ...input, operationKey: randomUUID() })).rejects.toMatchObject({ code: 'corrupt-artifact' })
		expect(await repository.active()).toEqual(before)
		await payload.db.drizzle.execute(sql`UPDATE profile_artifacts SET bytes = ${original} WHERE release_key = ${candidate} AND locale = 'en'`)
	})

	it('recovers an expired worker lease and rejects late completion and a fourth attempt', async () => {
		const operation = await repository.enqueue({ key: randomUUID(), snapshot: snapshot(), kind: 'public' })
		const first = await repository.claim()
		expect(first?.id).toBe(operation.id)
		await payload.db.drizzle.execute(sql`UPDATE profile_operations SET lease_until = now() - interval '1 second' WHERE id = ${operation.id}`)
		const second = await repository.claim()
		expect(second).toMatchObject({ id: operation.id, attempts: 2 })
		expect(second?.lease_token).not.toBe(first?.lease_token)
		await expect(repository.complete(operation.id, first!.lease_token!, [])).rejects.toMatchObject({ code: 'expired-lease' })
		await repository.fail(operation.id, first!.lease_token!, 'late-worker')
		expect((await repository.operation(operation.id)).status).toBe('running')
		await repository.fail(operation.id, second!.lease_token!, 'retryable-fixture')
		await repository.retry(operation.id)
		const third = await repository.claim()
		expect(third).toMatchObject({ id: operation.id, attempts: 3 })
		await payload.db.drizzle.execute(sql`UPDATE profile_operations SET lease_until = now() - interval '1 second' WHERE id = ${operation.id}`)
		expect(await repository.claim()).toBeNull()
		expect(await repository.operation(operation.id)).toMatchObject({ status: 'failed', failure: 'attempts-exhausted', attempts: 3 })
		await expect(repository.retry(operation.id)).rejects.toMatchObject({ code: 'cannot-retry' })
		expect((await payload.db.drizzle.execute(sql`SELECT id FROM profile_artifacts WHERE release_key = ${operation.id}`)).rows).toHaveLength(0)
	})

	it('reconciles preparation after a lost response even when another tab edits the draft', async () => {
		const draft = await commands.draft()
		const input = { kind: 'public' as const, source: 'draft' as const, commandKey: randomUUID(), expectedToken: draft.editToken, rendererHash }
		const first = await commands.prepare(input)
		const content = structuredClone(draft.content) as ProfileContent
		content.translations.en.fields.availability = 'Changed after preparation'
		await commands.save(content, draft.editToken)
		expect((await commands.prepare({ ...input, rendererHash: 'b'.repeat(64) })).id).toBe(first.id)
		await expect(commands.prepare({ ...input, kind: 'private', locale: 'cs' })).rejects.toMatchObject({ code: 'idempotency-conflict' })
	})

	it('checks active compatibility without letting unpublished future snapshots block rollback', async () => {
		const active = await repository.active()
		const queued = await repository.enqueue({ key: randomUUID(), snapshot: snapshot(), kind: 'public' })
		await payload.db.drizzle.execute(sql`UPDATE profile_releases SET snapshot = jsonb_set(snapshot, '{schemaVersion}', '999'::jsonb) WHERE id = ${queued.id}`)
		await expect(verifyActivePublication(payload)).resolves.toMatchObject({ activeGeneration: active.generation, compatible: true })
		await payload.db.drizzle.execute(sql`UPDATE profile_releases SET snapshot = jsonb_set(snapshot, '{schemaVersion}', '1'::jsonb) WHERE id = ${queued.id}`)
		const original = await repository.artifact(active.releaseKey!, 'cs')
		const corrupt = Buffer.from(original)
		corrupt[0] = 0
		await payload.db.drizzle.execute(sql`UPDATE profile_artifacts SET bytes = ${corrupt}, sha256 = ${digest(corrupt)} WHERE release_key = ${active.releaseKey} AND locale = 'cs'`)
		await expect(verifyActivePublication(payload)).rejects.toMatchObject({ code: 'corrupt-artifact' })
		await payload.db.drizzle.execute(sql`UPDATE profile_artifacts SET bytes = ${original}, sha256 = ${digest(original)} WHERE release_key = ${active.releaseKey} AND locale = 'cs'`)
	})
})
