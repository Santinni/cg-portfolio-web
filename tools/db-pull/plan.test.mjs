import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'

const cli = fileURLToPath(new URL('./plan.mjs', import.meta.url))
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+aKP0AAAAASUVORK5CYII=', 'base64')

function syntheticBundle(t) {
	const directory = mkdtempSync(join(tmpdir(), 'codeguy-db-pull-test-'))
	t.after(async () => {
		const { rm } = await import('node:fs/promises')
		await rm(directory, { recursive: true, force: true })
	})
	const document = {
		version: 1,
		sourceRevision: '7b2e78f',
		exportedAt: '2026-11-28T20:00:00.000Z',
		article: {
			slug: 'local-article',
			title: 'Local fixture',
			excerpt: 'An entirely synthetic article.',
			paragraphs: ['Example body text'],
			author: { name: 'Example author', role: 'Writer', biography: 'Fictional biography.' },
			topics: [{ slug: 'architecture', label: 'Architecture' }],
		},
		cover: {
			file: 'cover.png',
			alt: 'Synthetic cover',
			bytes: png.length,
			sha256: createHash('sha256').update(png).digest('hex'),
		},
	}
	writeFileSync(join(directory, 'cover.png'), png)
	const save = () => writeFileSync(join(directory, 'manifest.json'), JSON.stringify(document))
	save()
	const run = (...args) => spawnSync(process.execPath, [cli, '--bundle', directory, ...args], {
		encoding: 'utf8',
		env: { ...process.env, DATABASE_URI: 'postgres://example.invalid/never-use' },
	})
	return { directory, document, save, run }
}

test('plan is the default and validates the bundle without changing files', (t) => {
	const { directory, run } = syntheticBundle(t)
	const snapshot = () => readdirSync(directory).sort().map((name) => [name, readFileSync(join(directory, name))])
	const before = snapshot()
	const result = run()
	assert.equal(result.status, 0, result.stderr)
	const report = JSON.parse(result.stdout)
	assert.equal(report.mode, 'plan')
	assert.equal(report.slug, 'local-article')
	assert.deepEqual(report.media, ['cover.png'])
	assert.doesNotMatch(result.stdout, /Example body text|example\.invalid/)
	assert.deepEqual(snapshot(), before)
})

test('rejects an unexpected field instead of ignoring potentially private data', (t) => {
	const { document, save, run } = syntheticBundle(t)
	document.article.draft = true
	save()
	const result = run('--plan')
	assert.equal(result.status, 1)
	assert.match(result.stderr, /unexpected field/)
})

test('rejects changed media even when the size is unchanged', (t) => {
	const { directory, run } = syntheticBundle(t)
	const changed = Buffer.from(png)
	changed[changed.length - 1] ^= 1
	writeFileSync(join(directory, 'cover.png'), changed)
	const result = run('--plan')
	assert.equal(result.status, 1)
	assert.match(result.stderr, /checksum mismatch/)
})

test('rejects missing media, unexpected bundle contents and file names outside the bundle', async (t) => {
	const { unlink } = await import('node:fs/promises')
	const { directory, document, save, run } = syntheticBundle(t)
	writeFileSync(join(directory, 'extra.txt'), '')
	assert.match(run().stderr, /unexpected bundle entry/)
	await unlink(join(directory, 'extra.txt'))
	await unlink(join(directory, 'cover.png'))
	assert.match(run().stderr, /cover\.png/)
	document.cover.file = '../cover.png'
	save()
	assert.match(run().stderr, /invalid cover file name/)
})

test('does not implement apply or accept a network source', (t) => {
	const { run } = syntheticBundle(t)
	assert.match(run('--apply').stderr, /Only offline planning/)
	assert.match(run('--source', 'https://example.invalid').stderr, /Only offline planning/)
})
