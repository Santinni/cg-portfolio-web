import { resolve } from 'node:path'
import { defineConfig } from 'vitest/config'

export default defineConfig({
	resolve: { alias: { '@': resolve(__dirname, './src'), '@payload-config': resolve(__dirname, './src/payload.config.ts') } },
	test: {
		environment: 'node',
		include: ['tests/profile-integration.test.ts'],
		fileParallelism: false,
		testTimeout: 30000,
		hookTimeout: 120000,
	},
})
