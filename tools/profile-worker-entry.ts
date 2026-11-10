import { setTimeout } from 'node:timers/promises'
import { getPayload } from 'payload'
import config from '../src/payload.config'
import { ProfileRepository } from '../src/lib/professional-profile/repository'
import { processOne } from '../src/lib/professional-profile/worker'

// This entrypoint is invoked by the supervisor only; web modules never import it.
const shutdown = new AbortController()
for (const event of ['SIGINT', 'SIGTERM'] as const) process.once(event, () => shutdown.abort())

const payload = await getPayload({ config, cron: false })
try {
	const repository = new ProfileRepository(payload)
	while (!shutdown.signal.aborted) {
		const result = await processOne(repository, shutdown.signal)
		if (result.status !== 'idle') console.log(JSON.stringify({ worker: 'professional-profile', ...result }))
		if (result.status === 'idle') await setTimeout(1_500, undefined, { signal: shutdown.signal }).catch(() => {})
	}
} catch {
	console.error('Professional profile worker failed; supervisor restart required.')
	process.exitCode = 1
} finally {
	await payload.destroy()
}
// Payload/plugin telemetry may retain timers after destroy(). All claimed work
// and database cleanup have completed before the supervisor process exits.
process.exit(process.exitCode ?? 0)
