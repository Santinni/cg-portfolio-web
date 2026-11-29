import { createHash } from 'node:crypto'
import { lstat, open, opendir } from 'node:fs/promises'
import { homedir } from 'node:os'
import { dirname, join, resolve } from 'node:path'
import { parseArgs } from 'node:util'

const maxManifestBytes = 256 * 1024
const maxCoverBytes = 8 * 1024 * 1024
const safeSlug = /^[a-z0-9]+(?:-[a-z0-9]+)*$/
const usage = 'Usage: pnpm db:pull --bundle <local-directory> [--plan | --apply] or pnpm db:pull --stop <container> --daemon <local-endpoint>'

function requireFields(value, keys, label) {
	if (value === null || typeof value !== 'object' || Array.isArray(value))
		throw new Error(label + ': expected object')
	if (Object.keys(value).some((key) => !keys.includes(key)))
		throw new Error(label + ': unexpected field')
	if (keys.some((key) => !Object.hasOwn(value, key))) throw new Error(label + ': missing field')
}

function requireText(value, limit, label) {
	if (typeof value !== 'string' || !value.trim() || value.length > limit)
		throw new Error(label + ': invalid text')
}

function requireSlug(value, label) {
	requireText(value, 80, label)
	if (!safeSlug.test(value)) throw new Error(label + ': invalid slug')
}

async function readBounded(file, limit, label) {
	const stat = await lstat(file).catch(() => null)
	if (!stat?.isFile() || stat.size < 1 || stat.size > limit)
		throw new Error(label + ': missing, unsafe or oversized file')
	const handle = await open(file, 'r')
	try {
		const opened = await handle.stat()
		if (!opened.isFile() || opened.dev !== stat.dev || opened.ino !== stat.ino || opened.size !== stat.size)
			throw new Error(label + ': file changed before reading')
		const bytes = Buffer.allocUnsafe(limit + 1)
		let offset = 0
		while (offset < bytes.length) {
			const { bytesRead } = await handle.read(bytes, offset, bytes.length - offset, offset)
			if (!bytesRead) break
			offset += bytesRead
		}
		if (offset !== stat.size || offset > limit) throw new Error(label + ': file changed while reading')
		return bytes.subarray(0, offset)
	} finally {
		await handle.close()
	}
}

function validateManifest(manifest) {
	requireFields(manifest, ['version', 'sourceRevision', 'exportedAt', 'article', 'cover'], 'manifest')
	if (manifest.version !== 1) throw new Error('Unsupported bundle version')
	if (typeof manifest.sourceRevision !== 'string' || !/^[0-9a-f]{7,40}$/.test(manifest.sourceRevision))
		throw new Error('Invalid source revision')
	requireText(manifest.exportedAt, 24, 'Export date')
	const timestamp = new Date(manifest.exportedAt)
	if (!Number.isFinite(timestamp.valueOf()) || timestamp.toISOString() !== manifest.exportedAt)
		throw new Error('Invalid export date')

	const { article, cover } = manifest
	requireFields(article, ['slug', 'title', 'excerpt', 'paragraphs', 'author', 'topics'], 'article')
	requireSlug(article.slug, 'Article')
	requireText(article.title, 220, 'Article title')
	requireText(article.excerpt, 320, 'Article excerpt')
	if (!Array.isArray(article.paragraphs) || !article.paragraphs.length || article.paragraphs.length > 100)
		throw new Error('Article: invalid paragraphs')
	for (const paragraph of article.paragraphs) requireText(paragraph, 8_000, 'Paragraph')

	requireFields(article.author, ['name', 'role', 'biography'], 'author')
	requireText(article.author.name, 120, 'Author name')
	requireText(article.author.role, 120, 'Author role')
	requireText(article.author.biography, 2_000, 'Author biography')
	if (!Array.isArray(article.topics) || !article.topics.length || article.topics.length > 10)
		throw new Error('Article: invalid topics')
	const slugs = new Set()
	for (const topic of article.topics) {
		requireFields(topic, ['slug', 'label'], 'topic')
		requireSlug(topic.slug, 'Topic')
		requireText(topic.label, 120, 'Topic label')
		if (slugs.has(topic.slug)) throw new Error('Article: duplicate topic')
		slugs.add(topic.slug)
	}

	requireFields(cover, ['file', 'alt', 'bytes', 'sha256'], 'cover')
	if (typeof cover.file !== 'string' || !/^[a-z0-9][a-z0-9-]{0,60}\.png$/.test(cover.file) ||
		/^(?:con|prn|aux|nul|com[0-9]|lpt[0-9])\./i.test(cover.file))
		throw new Error('invalid cover file name')
	requireText(cover.alt, 300, 'Cover alternative text')
	if (!Number.isInteger(cover.bytes) || cover.bytes < 1 || cover.bytes > maxCoverBytes)
		throw new Error('Cover: invalid size')
	if (typeof cover.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(cover.sha256))
		throw new Error('Cover: invalid SHA-256')
}

async function verifyBundle(directory) {
	// Check parents before descendants so a link cannot redirect a bundle read.
	const parents = [directory]
	for (let current = directory; dirname(current) !== current;) {
		current = dirname(current)
		parents.push(current)
	}
	for (const path of parents.reverse()) {
		if (!(await lstat(path)).isDirectory()) throw new Error('Bundle must be in a regular local directory')
	}

	const manifestBytes = await readBounded(join(directory, 'manifest.json'), maxManifestBytes, 'manifest.json')
	let manifest
	try {
		manifest = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(manifestBytes))
	} catch {
		throw new Error('manifest.json: invalid UTF-8 or JSON')
	}
	validateManifest(manifest)

	const expected = new Set(['manifest.json', manifest.cover.file])
	for await (const entry of await opendir(directory)) {
		if (!expected.has(entry.name) || !entry.isFile()) throw new Error('unexpected bundle entry')
	}
	const bytes = await readBounded(join(directory, manifest.cover.file), maxCoverBytes, 'cover.png')
	if (bytes.length !== manifest.cover.bytes) throw new Error('Cover size mismatch')
	if (createHash('sha256').update(bytes).digest('hex') !== manifest.cover.sha256)
		throw new Error('Cover checksum mismatch')
	if (!bytes.subarray(0, 8).equals(Buffer.from([137, 80, 78, 71, 13, 10, 26, 10])))
		throw new Error('Cover has an invalid PNG signature')

	return { manifest, bytes }
}

function planReport(manifest) {
	return {
		mode: 'plan',
		version: manifest.version,
		sourceRevision: manifest.sourceRevision,
		slug: manifest.article.slug,
		media: [manifest.cover.file],
		proposedRoot: join(homedir(), '.codeguy', 'db-pull'),
		createsResources: false,
	}
}

async function main() {
	let values
	try {
		;({ values } = parseArgs({
			options: { bundle: { type: 'string' }, plan: { type: 'boolean' }, apply: { type: 'boolean' }, stop: { type: 'string' }, daemon: { type: 'string' }, help: { type: 'boolean' } },
		}))
	} catch {
		throw new Error('Only local bundles are supported. ' + usage)
	}
	if (values.help) {
		console.log(usage)
		return
	}
	if (values.stop !== undefined || values.daemon !== undefined) {
		if (!values.stop || !values.daemon || values.bundle !== undefined || values.plan || values.apply)
			throw new Error('Supply --stop and --daemon from the import report without bundle options. ' + usage)
		const { stopFromReport } = await import('./docker-local.mjs')
		console.log(JSON.stringify(await stopFromReport(values.daemon, values.stop), null, 2))
		return
	}
	if (!values.bundle || /^[/\\]{2}|^[a-z][a-z0-9+.-]*:\/\//i.test(values.bundle))
		throw new Error('Supply a local bundle directory. ' + usage)
	const directory = resolve(values.bundle)
	if (/^[/\\]{2}/.test(directory)) throw new Error('Network bundle paths are not supported')
	if (values.plan && values.apply) throw new Error('Choose either --plan or --apply')
	const { manifest, bytes } = await verifyBundle(directory)
	const result = values.apply
		? await (await import('./apply.mjs')).applyBundle(manifest, bytes)
		: planReport(manifest)
	console.log(JSON.stringify(result, null, 2))
}

main().catch((error) => {
	console.error('db:pull: ' + (error.code ? 'Could not read the local bundle' : error.message))
	process.exitCode = 1
})
