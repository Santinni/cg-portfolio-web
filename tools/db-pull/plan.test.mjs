import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { test } from 'node:test'
import sharp from 'sharp'
import { discoverLocalDocker, openLocalDocker, stopOwnedDocker } from './docker-local.mjs'
import { cleanupFailedApply } from './recovery.mjs'

const cli = fileURLToPath(new URL('./plan.mjs', import.meta.url))
const png = await sharp({ create: { width: 640, height: 360, channels: 3, background: '#1b5570' } }).png().toBuffer()

function syntheticBundle(t) {
	const directory = mkdtempSync(join(tmpdir(), 'codeguy-db-pull-test-'))
	const home = mkdtempSync(join(tmpdir(), 'codeguy-db-pull-home-'))
	t.after(async () => {
		const { rm } = await import('node:fs/promises')
		await rm(directory, { recursive: true, force: true })
		await rm(home, { recursive: true, force: true })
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
	const output = () => {
		try { return readdirSync(join(home, '.codeguy', 'db-pull')).sort() }
		catch (error) { if (error.code === 'ENOENT') return []; throw error }
	}
	const run = (...args) => spawnSync(process.execPath, [cli, '--bundle', directory, ...args], {
		encoding: 'utf8', timeout: 180_000,
		env: { ...process.env, HOME: home, USERPROFILE: home, DATABASE_URI: 'postgres://example.invalid/never-use', PAYLOAD_DROP_DATABASE: 'true', PROFILE_PREFLIGHT_READ_ONLY: 'true' },
	})
	return { directory, document, save, run, output }
}

test('the importer starts through the ESM loader and rejects an invalid target', () => {
	const runner = new URL('./runner.mjs', import.meta.url)
	const result = spawnSync(process.execPath, [fileURLToPath(runner)], {
		input: '{}',
		encoding: 'utf8',
		timeout: 10_000,
		env: { ...process.env, DATABASE_URI: '', NODE_ENV: 'development' },
	})
	assert.equal(result.status, 1, result.error?.message ?? result.stderr)
	assert.equal(result.stderr.trim(), 'DB_PULL_STAGE:target')
})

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
	const { directory, document, save, run, output } = syntheticBundle(t)
	const before = output()
	const broken = png.subarray(0, 24)
	writeFileSync(join(directory, 'cover.png'), broken)
	document.cover.bytes = broken.length
	document.cover.sha256 = createHash('sha256').update(broken).digest('hex')
	save()
	assert.equal(run('--plan').status, 0)
	const result = run('--apply')
	assert.equal(result.status, 1)
	assert.match(result.stderr, /Cover PNG cannot be decoded/)
	assert.deepEqual(output(), before)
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
		const stop = () => spawnSync(process.execPath, [cli, '--stop', report.container, '--daemon', report.daemon], {
			encoding: 'utf8', timeout: 20_000,
			env: { ...process.env, DOCKER_HOST: 'tcp://example.invalid:2375', DOCKER_CONTEXT: 'nonexistent' },
		})
		const first = stop()
		assert.equal(first.status, 0, first.stderr)
		assert.equal(JSON.parse(first.stdout).stopped, true)
		const second = stop()
		assert.equal(second.status, 0, second.stderr)
		assert.equal(JSON.parse(second.stdout).stopped, false)
	})
	assert.equal(report.mode, 'apply')
	assert.notEqual(report.port, 55432)
	assert.doesNotMatch(result.stdout, /postgres:\/\/|PAYLOAD_SECRET|example\.invalid/)
	const { run: docker } = openLocalDocker(report.daemon)
	const query = (sql) => docker(['exec', report.container, 'psql', '-XAtq',
		'-U', 'codeguy_bundle', '-d', report.database, '-c', sql])
	const post = await query("SELECT slug || '|' || _status FROM posts WHERE slug = 'local-article'")
	assert.equal(post, 'local-article|published')
	const related = await query("SELECT count(*) FROM posts p JOIN authors a ON p.author_id=a.id JOIN media m ON p.featured_image_id=m.id JOIN posts_rels r ON r.parent_id=p.id JOIN topics t ON r.topics_id=t.id WHERE p.slug='local-article' AND a.name='Example author' AND m.filename='cover.png' AND t.slug='architecture'")
	assert.equal(related, '1')
	assert.deepEqual(readFileSync(join(report.media, 'cover.png')), png)
	assert.ok(readdirSync(report.media).length > 1, 'Payload generated cover variants')
	assert.deepEqual(snapshot(), before, 'ordinary media stayed byte-for-byte unchanged')
})

test('cleans up its own database and output when Payload rejects the article', {
	skip: process.env.DB_PULL_RUN_INTEGRATION !== '1',
}, async (t) => {
	const { document, save, run, output } = syntheticBundle(t)
	// PostgreSQL jsonb cannot store a NUL in an otherwise valid Lexical string.
	document.article.paragraphs = ['valid text with a \0 byte']
	save()
	const { run: docker } = await discoverLocalDocker()
	const owned = async () => (await docker(['ps', '-aq', '--filter', 'label=cz.codeguy.db-pull'])).split(/\s+/).sort()
	const containers = await owned()
	const folders = output()
	const result = run('--apply')
	assert.equal(result.status, 1, result.stdout)
	assert.match(result.stderr, /failed at article/)
	assert.deepEqual(await owned(), containers)
	assert.deepEqual(output(), folders)
})

const daemon = 'unix:///var/run/docker.sock'
const label = '0123456789abcdef01234567'
const name = 'cg-db-pull-' + label
const id = 'b'.repeat(64)

test('Docker uses the selected local daemon explicitly and rejects remote ones', async () => {
	const observed = []
	const execute = async (bin, args, options) => {
		observed.push({ bin, args, options })
		return { stdout: daemon }
	}
	const { run: docker } = await discoverLocalDocker(execute)
	await docker(['version'])
	assert.deepEqual(observed[1].args, ['--host', daemon, 'version'])
	for (const call of observed) {
		assert.equal(call.bin, 'docker')
		assert.ok(Number.isFinite(call.options.timeout))
		assert.ok(!Object.keys(call.options.env).some((key) => /^DOCKER_(HOST|CONTEXT)$/i.test(key)))
	}
	assert.throws(() => openLocalDocker('tcp://example.invalid:2375', execute), /local Docker/)
	assert.equal(observed.length, 2)
})

test('stops only the immutable ID of a matching owned container', async () => {
	const calls = []
	const docker = async (args) => {
		calls.push(args)
		return ({ container: id, inspect: label, stop: '' })[args[0]]
	}
	assert.equal(await stopOwnedDocker(docker, name), true)
	assert.deepEqual(calls.at(-1), ['stop', '--time', '2', id])
	let prevented = false
	await assert.rejects(stopOwnedDocker(async (args) => {
		if (args[0] === 'container') return id
		if (args[0] === 'inspect') return 'not-ours'
		prevented = true
	}, name), /not owned/)
	assert.equal(prevented, false)
	assert.equal(await stopOwnedDocker(async () => '', name), false)
})

test('reports both uncertain cleanup outcomes without echoing underlying diagnostics', async () => {
	const output = join(tmpdir(), 'synthetic-dbpull-report')
	const message = await cleanupFailedApply({
		docker: async () => { throw new Error('password=internal-test-marker') },
		name, daemon, output,
	}, {
		lstat: async () => { throw Object.assign(new Error('private-test-marker'), { code: 'EACCES' }) },
	})
	assert.match(message, /container not confirmed stopped; output directory not confirmed removed/)
	assert.deepEqual(JSON.parse(message.split('Recovery: ')[1]), { daemon, container: name, output })
	assert.doesNotMatch(message, /internal-test-marker|private-test-marker/)
})

test('does not leave local settings behind merely because a media file is locked', async () => {
	const output = join(tmpdir(), 'synthetic-dbpull-report')
	const media = join(output, 'media')
	const settings = join(output, 'connection.env')
	const unlinked = []
	const problem = await cleanupFailedApply({
		docker: async () => '', name, daemon, output,
	}, {
		lstat: async (path) => ({
			isDirectory: () => path === media,
			isSymbolicLink: () => false,
			isFile: () => path === settings,
		}),
		realpath: async (path) => path,
		readdir: async () => [{ name: 'cover.png', isFile: () => true }],
		unlink: async (path) => {
			unlinked.push(path)
			if (path !== settings) throw new Error('locked')
		},
	})
	assert.deepEqual(unlinked, [settings, join(media, 'cover.png')])
	assert.match(problem, /output directory not confirmed removed/)
})
