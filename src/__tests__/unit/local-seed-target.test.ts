// @vitest-environment node
import { expect, it } from 'vitest'

import { assertLocalSeedTarget } from '../../../tools/local-seed-target.mjs'

const local = 'postgresql://codeguy_local:codeguy_local@127.0.0.1:55432/codeguy_local'

it('accepts the dedicated loopback seed target', () => {
	expect(() => assertLocalSeedTarget(local, 'development')).not.toThrow()
})

it.each([
	undefined,
	'not-a-uri',
	local.replace('127.0.0.1', 'database.example'),
	local.replace('55432', '5432'),
	local.replace('/codeguy_local', '/other_database'),
	local + '?host=database.example',
])('rejects a missing or unexpected database target (%s)', (target) => {
	expect(() => assertLocalSeedTarget(target, 'development')).toThrow(
		/isolated development database/,
	)
})

it('rejects a production process even with the local URI', () => {
	expect(() => assertLocalSeedTarget(local, 'production')).toThrow(/isolated development database/)
})
