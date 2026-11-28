import { randomUUID } from 'node:crypto'
import { getPayload } from 'payload'
import sharp from 'sharp'
import config from '../src/payload.config'
import { ProfileCommands } from '../src/lib/professional-profile/commands'
import { createSnapshot } from '../src/lib/professional-profile/schema'
import { createSeedProfile } from '../src/lib/professional-profile/seed'
import { processOne } from '../src/lib/professional-profile/worker'
import { getRendererManifest } from './cv-pdf/engine.mjs'

const database = new URL(process.env.DATABASE_URI ?? '')
const localSmoke = process.env.PROFILE_LOCAL_SMOKE === '1'
if (localSmoke) {
	if (process.env.PROFILE_E2E_FIXTURE === '1') throw new Error('Choose either the local smoke or E2E fixture mode')
	const { assertLocalSeedTarget } = await import('./local-seed-target.mjs')
	assertLocalSeedTarget(process.env.DATABASE_URI, process.env.NODE_ENV)
	if (process.env.PROFILE_E2E_START_EMPTY === '1' || process.env.PAYLOAD_DROP_DATABASE === 'true')
		throw new Error('Local smoke fixture cannot start empty or drop a database')
} else if (process.env.PROFILE_E2E_FIXTURE !== '1' || !['/codeguy_e2e', '/profile_test'].includes(database.pathname)) {
	throw new Error('Fixture is restricted to disposable test databases')
}
const startEmpty = process.env.PROFILE_E2E_START_EMPTY === '1'
if (startEmpty && (database.hostname !== 'database' || database.pathname !== '/codeguy_e2e'))
	throw new Error('Empty-profile fixture requires the isolated Compose database')
const payload = await getPayload({ config, cron: false })
async function publishProfile(commands: ProfileCommands) {
	await commands.seed()
	const current = await commands.repository.active()
	if (!current.releaseKey) {
		const rendererHash = (await getRendererManifest()).digest
		const snapshot = createSnapshot(createSeedProfile(), { sourceId: 'browser-fixture', rendererHash, issuedAt: '2026-11-10T00:00:00.000Z' })
		const operation = await commands.repository.enqueue({ key: 'browser-fixture-public-v1', kind: 'public', snapshot })
		while ((await commands.repository.operation(operation.id)).status === 'queued') await processOne(commands.repository)
		if ((await commands.repository.operation(operation.id)).status !== 'ready') throw new Error('Fixture PDF rendering failed')
		await commands.repository.activate({ releaseKey: operation.id, expectedGeneration: current.generation, operationKey: randomUUID(), actor: 'browser-fixture', confirmationHash: snapshot.contentHash, rendererHash })
	}
}

try {
	const commands = new ProfileCommands(payload)
	if (localSmoke) {
		await publishProfile(commands)
		console.log('Published profile ready for the local Insights smoke test.')
	}
	if (!localSmoke) for (const role of ['admin', 'publisher', 'author'] as const) {
		const email = `profile-${role}@example.invalid`
		const existing = await payload.find({ collection: 'users', where: { email: { equals: email } }, limit: 1 })
		if (!existing.totalDocs) await payload.create({ collection: 'users', data: { email, password: 'Profile-fixture-only-2026!', displayName: `Profile ${role}`, role }, overrideAccess: true })
	}
	if (!localSmoke && startEmpty) {
		const active = await commands.repository.active()
		if (active.releaseKey || active.generation !== 0)
			throw new Error('First-activation fixture refuses an existing active release')
		console.log('First-activation test accounts ready; no draft or active profile was created.')
	} else if (!localSmoke) {
		// Synthetic editorial data supports real nested Insights navigation without production content.
		const articleSlug = 'profile-navigation-fixture'
		const existingArticle = await payload.find({ collection: 'posts', where: { slug: { equals: articleSlug } }, limit: 1, depth: 0, overrideAccess: true })
		if (!existingArticle.totalDocs) {
			const authors = await payload.find({ collection: 'authors', where: { name: { equals: 'Profile Fixture Author' } }, limit: 1, depth: 0, overrideAccess: true })
			const author = authors.docs[0] ?? await payload.create({ collection: 'authors', data: { name: 'Profile Fixture Author', role: 'Synthetic test author', biography: 'Synthetic author for isolated publication navigation checks.' }, overrideAccess: true })
			const topics = await payload.find({ collection: 'topics', where: { slug: { equals: 'profile-fixture' } }, limit: 1, depth: 0, overrideAccess: true })
			const topic = topics.docs[0] ?? await payload.create({ collection: 'topics', data: { label: 'Profile fixture', slug: 'profile-fixture', description: 'Synthetic navigation fixture.', order: 999 }, overrideAccess: true })
			const images = await payload.find({ collection: 'media', where: { filename: { equals: 'profile-navigation-fixture.png' } }, limit: 1, depth: 0, overrideAccess: true })
			const imageBytes = await sharp({ create: { width: 4, height: 4, channels: 3, background: { r: 128, g: 128, b: 128 } } }).png().toBuffer()
			const image = images.docs[0] ?? await payload.create({ collection: 'media', data: { alt: 'Synthetic neutral navigation fixture', decorative: false }, file: { data: imageBytes, mimetype: 'image/png', name: 'profile-navigation-fixture.png', size: imageBytes.length }, overrideAccess: true })
			await payload.create({ collection: 'posts', draft: false, overrideAccess: true, data: {
				title: 'Profile navigation fixture', slug: articleSlug,
				excerpt: 'Synthetic published article for isolated nested navigation and professional publication checks.',
				content: { root: { type: 'root', version: 1, direction: 'ltr', format: '', indent: 0, children: [{ type: 'paragraph', version: 1, direction: 'ltr', format: '', indent: 0, textFormat: 0, textStyle: '', children: [{ type: 'text', version: 1, text: 'This synthetic article exists only in the isolated test database to verify nested article navigation.', format: 0, detail: 0, mode: 'normal', style: '' }] }] } },
				featuredImage: image.id, topics: [topic.id], author: author.id, _status: 'published', publishedAt: '2026-11-10T00:00:00.000Z', noIndex: true,
			} })
		}
		await publishProfile(commands)
		console.log('Professional profile browser fixture ready; synthetic article: /insights/profile-navigation-fixture')
	}
} finally { await payload.destroy() }
