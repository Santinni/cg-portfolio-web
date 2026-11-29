import { createHash } from 'node:crypto'
import { lstat, realpath } from 'node:fs/promises'
import { homedir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'

type Bundle = {
	article: {
		slug: string
		title: string
		excerpt: string
		paragraphs: string[]
		author: { name: string; role: string; biography: string }
		topics: { slug: string; label: string }[]
	}
	cover: { file: string; alt: string; bytes: number; sha256: string }
}

let stage = 'target'
let destroy: (() => Promise<void>) | undefined
try {
	let stdin = ''
	for await (const chunk of process.stdin.setEncoding('utf8')) {
		stdin += chunk
		if (stdin.length > 12 * 1024 * 1024) throw new Error('Oversized local importer input')
	}
	const { manifest, bytes: encoded, database, role, port, media } = JSON.parse(stdin) as {
		manifest: Bundle
		bytes: string
		database: string
		role: string
		port: string
		media: string
	}
	const uri = new URL(process.env.DATABASE_URI ?? '')
	const home = join(homedir(), '.codeguy', 'db-pull')
	if (process.env.NODE_ENV !== 'development' || uri.protocol !== 'postgres:' || uri.hostname !== '127.0.0.1' ||
		uri.port !== port || port === '55432' || !/^\d{1,5}$/.test(port) ||
		!/^bundle_[a-f0-9]{24}$/.test(database) || uri.pathname !== '/' + database ||
		role !== 'codeguy_bundle' || uri.username !== role || !/^[a-f0-9]{48}$/.test(uri.password) ||
		uri.search || uri.hash || process.env.PAYLOAD_DROP_DATABASE !== 'false' ||
		process.env.PROFILE_EXPLICIT_MIGRATIONS !== 'true' ||
		dirname(dirname(media)) !== home || !/^import-[A-Za-z0-9]+$/.test(basename(dirname(media))) ||
		basename(media) !== 'media' || !(await lstat(media)).isDirectory() || resolve(await realpath(media)) !== resolve(media))
		throw new Error('Expected an isolated import target')
	const file = Buffer.from(encoded, 'base64')
	if (file.length !== manifest.cover.bytes || createHash('sha256').update(file).digest('hex') !== manifest.cover.sha256)
		throw new Error('Verified PNG bytes changed')
	stage = 'configuration'
	const { Media } = await import('../../src/collections/Media')
	if (typeof Media.upload !== 'object') throw new Error('Expected a configured Media upload')
	Media.upload = { ...Media.upload, staticDir: media }
	const { getPayload } = await import('payload')
	const { sql } = await import('@payloadcms/db-postgres')
	const { default: config } = await import('../../src/payload.config')
	const { migrations } = await import('../../src/migrations')
	const payload = await getPayload({ config, cron: false })
	destroy = () => payload.destroy()
	stage = 'database-identity'
	const result = await payload.db.drizzle.execute(sql.raw("SELECT current_database() AS name, current_user AS role, to_regclass('public.payload_migrations') AS prior"))
	const identity = result.rows[0]
	if (identity?.name !== database || identity.role !== role || identity.prior !== null)
		throw new Error('Database is not a fresh isolated target')
	stage = 'migration'
	await payload.db.migrate({ migrations: migrations.map(({ name, up, down }) => ({
		name,
		up: (args: unknown) => up(args as Parameters<typeof up>[0]),
		down: (args: unknown) => down(args as Parameters<typeof down>[0]),
	})) })
	stage = 'article'
	const { article, cover } = manifest
	const author = await payload.create({ collection: 'authors', data: article.author })
	const topics = []
	for (const [order, topic] of article.topics.entries())
		topics.push((await payload.create({ collection: 'topics', data: { ...topic, order } })).id)
	const uploaded = await payload.create({
		collection: 'media',
		data: { alt: cover.alt, decorative: false },
		file: { data: file, name: cover.file, mimetype: 'image/png', size: file.length },
	})
	await payload.create({
		collection: 'posts',
		data: {
			slug: article.slug, title: article.title, excerpt: article.excerpt,
			content: {
				root: { type: 'root', direction: 'ltr', format: '', indent: 0, version: 1,
					children: article.paragraphs.map((text) => ({
						type: 'paragraph', direction: 'ltr', format: '', indent: 0, version: 1,
						children: [{ type: 'text', text, detail: 0, format: 0, mode: 'normal', style: '', version: 1 }],
					})) },
			},
			featuredImage: uploaded.id, author: author.id, topics, _status: 'published',
		},
	})
} catch {
	console.error('DB_PULL_STAGE:' + stage)
	process.exitCode = 1
} finally {
	await destroy?.()
}
process.exit(process.exitCode ?? 0)
