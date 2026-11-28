import { assertLocalSeedTarget } from './local-seed-target.mjs'

// Payload run has loaded the local environment; verify it before importing the DB config.
assertLocalSeedTarget(process.env.DATABASE_URI, process.env.NODE_ENV)
if (process.argv[2] !== 'migrate') throw new Error('Expected the guarded local migrate operation.')

await import('./profile-ops')
