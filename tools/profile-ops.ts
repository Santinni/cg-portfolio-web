import { getPayload } from 'payload'
import { verifyActivePublication, verifyProfileRecovery } from '../src/lib/professional-profile/recovery'
import { ProfileError } from '../src/lib/professional-profile/errors'

const action = process.argv[2]
if (action === '--help') {
	console.log('Profile operations: seed | seed-dry-run | verify | preflight | migrate')
	process.exit(0)
}
if (!['seed', 'seed-dry-run', 'verify', 'preflight', 'migrate'].includes(action)) throw new Error('Expected seed, seed-dry-run, verify, preflight or migrate')
// Set before the dynamic config import, including when invoked through Payload run.
if (action === 'preflight' || action === 'verify') process.env.PROFILE_PREFLIGHT_READ_ONLY = 'true'
if (action === 'migrate') {
	if (process.env.PROFILE_PREFLIGHT_READ_ONLY === 'true') throw new Error('Read-only mode cannot migrate')
	process.env.PROFILE_EXPLICIT_MIGRATIONS = 'true'
}
if (process.env.PAYLOAD_DROP_DATABASE === 'true') throw new Error('Database deletion is forbidden for profile operations')
let payload: Awaited<ReturnType<typeof getPayload>> | undefined
try {
	const { default: config } = await import('../src/payload.config')
	payload = await getPayload({ config, cron: false })
	if (action === 'seed' || action === 'seed-dry-run') {
		const { ProfileCommands } = await import('../src/lib/professional-profile/commands')
		const result = await new ProfileCommands(payload).seed(action === 'seed-dry-run')
		console.log(JSON.stringify('validation' in result ? result : { draftCreatedOrPreserved: true, publicChanges: false }))
	} else if (action === 'migrate') {
		const { migrations } = await import('../src/migrations')
		const { sql } = await import('@payloadcms/db-postgres')
		const table = await payload.db.drizzle.execute(sql`SELECT to_regclass('public.payload_migrations') AS name`)
		if (table.rows[0]?.name) {
			const pushed = await payload.db.drizzle.execute(sql`SELECT 1 FROM payload_migrations WHERE batch = -1 LIMIT 1`)
			if (pushed.rows.length) throw new ProfileError('migration-requires-reconciliation')
		}
		// Payload 3.86's public Migration type uses unknown arguments although the
		// Postgres runtime supplies MigrateUpArgs/MigrateDownArgs.
		await payload.db.migrate({ migrations: migrations.map(({ name, up, down }) => ({
			name,
			up: (args: unknown) => up(args as Parameters<typeof up>[0]),
			down: (args: unknown) => down(args as Parameters<typeof down>[0]),
		})) })
		console.log(JSON.stringify({ migrationsApplied: true }))
	} else if (action === 'preflight') {
		const { sql } = await import('@payloadcms/db-postgres')
		const result = await payload.db.drizzle.execute(sql`SHOW default_transaction_read_only`)
		if ((result.rows[0] as { default_transaction_read_only?: string })?.default_transaction_read_only !== 'on')
			throw new ProfileError('preflight-requires-read-only-connection')
		console.log(JSON.stringify(await verifyActivePublication(payload)))
	} else {
		console.log(JSON.stringify(await verifyProfileRecovery(payload)))
	}
} catch (error) {
	console.error(JSON.stringify({ error: error instanceof ProfileError ? error.code : 'profile-operation-failed' }))
	process.exitCode = 1
} finally { await payload?.destroy() }
// This is a one-shot CLI. Payload 3.86 destroy clears adapter metadata but does
// not close its retained reconnect connection; do not leave a deploy waiting.
process.exit(process.exitCode ?? 0)
