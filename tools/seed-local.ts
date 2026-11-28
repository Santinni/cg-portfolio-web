import { assertLocalSeedTarget } from './local-seed-target.mjs'

assertLocalSeedTarget(process.env.DATABASE_URI, process.env.NODE_ENV)
if (process.env.PAYLOAD_DROP_DATABASE === 'true') throw new Error('Local seed never deletes a database.')

const { getPayload } = await import('payload')
const { sql } = await import('@payloadcms/db-postgres')
const { default: sharp } = await import('sharp')
const { default: config } = await import('../src/payload.config')

const payload = await getPayload({ config })
const slug = 'codeguy-local-fixture-post'
const authorName = 'Example Editorial Team (local fixture)'
const coverName = 'codeguy-local-fixture-cover.png'

try {
	const schema = await payload.db.drizzle.execute(sql`SELECT to_regclass('public._posts_v') AS name`)
	if (!schema.rows[0]?.name) throw new Error('Local schema is missing. Run pnpm migrate:local first.')
	const existing = await payload.find({
		collection: 'posts',
		where: { slug: { equals: slug } },
		limit: 1,
		draft: true,
	})
	if (existing.docs.length) {
		console.log('Local Insights fixture already exists; no changes made.')
	} else {
		const topic = (await payload.find({
			collection: 'topics', where: { slug: { equals: 'architecture' } }, limit: 1,
		})).docs[0] ?? await payload.create({
			collection: 'topics', data: { label: 'Architecture', slug: 'architecture', order: 0 },
		})
		const author = (await payload.find({
			collection: 'authors', where: { name: { equals: authorName } }, limit: 1,
		})).docs[0] ?? await payload.create({
			collection: 'authors',
			data: { name: authorName, role: 'Fictional contributor', biography: 'Synthetic development fixture.' },
		})
		let media = (await payload.find({
			collection: 'media', where: { filename: { equals: coverName } }, limit: 1,
		})).docs[0]
		if (!media) {
			const data = await sharp({
				create: { width: 640, height: 360, channels: 3, background: '#1b5570' },
			}).png().toBuffer()
			media = await payload.create({
				collection: 'media',
				data: { alt: 'Solid blue illustration for the local fixture', decorative: false },
				file: { data, name: coverName, mimetype: 'image/png', size: data.byteLength },
			})
		}
		await payload.create({
			collection: 'posts',
			data: {
				slug,
				title: 'A sample Insights article for local testing',
				excerpt: 'A fictional entry for checking the list, topic filter, cover and detail.',
				content: {
					root: { type: 'root', direction: 'ltr', format: '', indent: 0, version: 1, children: [{
						type: 'paragraph', direction: 'ltr', format: '', indent: 0, version: 1,
						children: [{ type: 'text', text: 'This fictional article is for local development only.',
							detail: 0, format: 0, mode: 'normal', style: '', version: 1 }],
					}] },
				},
				featuredImage: media.id,
				author: author.id,
				topics: [topic.id],
				_status: 'published',
			},
		})
		console.log('Created the synthetic local Insights fixture.')
	}
} finally {
	await payload.destroy()
}
