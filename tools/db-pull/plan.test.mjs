import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, rmdirSync, unlinkSync, writeFileSync } from 'node:fs'
import { homedir, tmpdir } from 'node:os'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import sharp from 'sharp'

const cli = fileURLToPath(new URL('./plan.mjs', import.meta.url))
const png = await sharp({ create: { width: 640, height: 360, channels: 3, background: '#1b5570' } }).png().toBuffer()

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
		encoding: 'utf8', timeout: 180_000,
		env: { ...process.env, DATABASE_URI: 'postgres://example.invalid/never-use', PAYLOAD_DROP_DATABASE: 'true', PROFILE_PREFLIGHT_READ_ONLY: 'true' },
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

test('does not accept network sources or both modes', (t) => {
	const { run } = syntheticBundle(t)
	assert.match(run('--plan', '--apply').stderr, /either --plan or --apply/)
	assert.match(run('--source', 'https://example.invalid').stderr, /Only local bundles/)
})

test('rejects a hash-valid but truncated PNG before allocating output', (t) => {
	const snapshots = () => {
		try { return readdirSync(join(homedir(), '.codeguy', 'db-pull')).sort() }
		catch (error) { if (error.code === 'ENOENT') return []; throw error }
	}
	const before = snapshots()
	const { directory, document, save, run } = syntheticBundle(t)
	const broken = png.subarray(0, 24)
	writeFileSync(join(directory, 'cover.png'), broken)
	document.cover.bytes = broken.length
	document.cover.sha256 = createHash('sha256').update(broken).digest('hex')
	save()
	assert.equal(run('--plan').status, 0)
	const result = run('--apply')
	assert.equal(result.status, 1)
	assert.match(result.stderr, /Cover PNG cannot be decoded/)
	assert.deepEqual(snapshots(), before)
})
test('applies one synthetic article and cover through Payload into a disposable database', {
	skip: process.env.DB_PULL_RUN_INTEGRATION !== '1',
}, async (t) => {
	const { run } = syntheticBundle(t)
	const ordinaryMedia = fileURLToPath(new URL('../../public/media', import.meta.url))
	const snapshot = () => {
		try { return readdirSync(ordinaryMedia, { withFileTypes: true })
		.filter((entry) => entry.isFile()).map(({ name }) =>
			[name, createHash('sha256').update(readFileSync(join(ordinaryMedia, name))).digest('hex')]).sort() }
		catch (error) { if (error.code === 'ENOENT') return []; throw error }
	}
	const before = snapshot()
	const result = run('--apply')
	assert.equal(result.status, 0, result.stderr)
	const report = JSON.parse(result.stdout)
	assert.match(report.container, /^cg-db-pull-[a-f0-9]{24}$/)
	t.after(() => {
		const stop = spawnSync('docker', ['stop', report.container], { encoding: 'utf8', timeout: 15_000 })
		assert.equal(stop.status, 0, stop.stderr)
		for (const name of readdirSync(report.media)) unlinkSync(join(report.media, name))
		rmdirSync(report.media)
		unlinkSync(report.connectionFile)
		rmdirSync(dirname(report.connectionFile))
	})
	assert.equal(report.mode, 'apply')
	assert.notEqual(report.port, 55432)
	assert.doesNotMatch(result.stdout, /postgres:\/\/|PAYLOAD_SECRET|example\.invalid/)
	const query = (sql) => spawnSync('docker', ['exec', report.container, 'psql', '-XAtq',
		'-U', 'codeguy_bundle', '-d', report.database, '-c', sql], { encoding: 'utf8', timeout: 10_000 })
	const post = query("SELECT slug || '|' || _status FROM posts WHERE slug = 'local-article'")
	assert.equal(post.status, 0, post.stderr)
	assert.equal(post.stdout.trim(), 'local-article|published')
	const related = query("SELECT count(*) FROM posts p JOIN authors a ON p.author_id=a.id JOIN media m ON p.featured_image_id=m.id JOIN posts_rels r ON r.parent_id=p.id JOIN topics t ON r.topics_id=t.id WHERE p.slug='local-article' AND a.name='Example author' AND m.filename='cover.png' AND t.slug='architecture'")
	assert.equal(related.status, 0, related.stderr)
	assert.equal(related.stdout.trim(), '1')
	assert.deepEqual(readFileSync(join(report.media, 'cover.png')), png)
	assert.ok(readdirSync(report.media).length > 1, 'Payload generated cover variants')
	assert.deepEqual(snapshot(), before, 'ordinary media stayed byte-for-byte unchanged')
})

test('cleans up its own database and output when Payload rejects the article', {
	skip: process.env.DB_PULL_RUN_INTEGRATION !== '1',
}, (t) => {
	const { document, save, run } = syntheticBundle(t)
	// PostgreSQL jsonb cannot store a NUL in an otherwise valid Lexical string.
	document.article.paragraphs = ['valid text with a \0 byte']
	save()
	const owned = () => {
		const result = spawnSync('docker', ['ps', '-aq', '--filter', 'label=cz.codeguy.db-pull'], {
			encoding: 'utf8', timeout: 10_000,
		})
		assert.equal(result.status, 0, result.stderr)
		return result.stdout.trim().split(/\s+/).sort()
	}
	const output = () => readdirSync(join(homedir(), '.codeguy', 'db-pull')).sort()
	const containers = owned()
	const folders = output()
	const result = run('--apply')
	assert.equal(result.status, 1, result.stdout)
	assert.match(result.stderr, /failed at article/)
	assert.deepEqual(owned(), containers)
	assert.deepEqual(output(), folders)
})
