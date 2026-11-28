#!/usr/bin/env node
import { readFile } from 'node:fs/promises'
import { dirname, relative, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { build } from 'esbuild'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '..')
for (const name of ['profile-worker', 'profile-ops']) {
const outfile = resolve(root, `tools/${name}.bundle.mjs`)
await build({
	entryPoints: [resolve(root, name === 'profile-worker' ? 'tools/profile-worker-entry.ts' : 'tools/profile-ops.ts')],
	outfile,
	bundle: true,
	platform: 'node',
	format: 'esm',
	packages: 'external',
	alias: { '@': resolve(root, 'src') },
	plugins: [{
		name: 'worker-package-paths',
		setup(api) {
			api.onResolve({ filter: /tools[\\/]cv-pdf[\\/]engine\.mjs$/ }, () => ({ path: './cv-pdf/engine.mjs', external: true }))
			// Preserve the two source-relative filesystem contracts when bundling.
			api.onLoad({ filter: /(?:payload\.config|collections[\\/]Media)\.ts$/ }, async ({ path }) => ({
				contents: (await readFile(path, 'utf8')).replaceAll('import.meta.url', `new URL(${JSON.stringify(relative(dirname(outfile), path).replaceAll('\\', '/'))}, import.meta.url).href`),
				loader: 'ts',
			}))
		},
	}],
})
}
