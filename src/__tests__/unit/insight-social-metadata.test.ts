import { expect, it, vi } from 'vitest'

import { generateMetadata } from '@/app/[locale]/(frontend)/(pages)/insights/[slug]/page'

vi.mock('@/i18n/navigation', () => ({}))

vi.mock('next-intl/server', () => ({ getTranslations: async () => (key: string) => key }))

vi.mock('@/lib/content/posts.server', () => ({
	getPublishedPostBySlug: async () => ({
		slug: 'fixture-article',
		title: 'Fixture article',
		excerpt: 'Fixture excerpt.',
		featuredImage: { url: '/api/media/file/fixture-cover.png', alt: 'Fixture cover' },
	}),
}))

it('keeps the published article cover instead of the generic share image', async () => {
	const metadata = await generateMetadata({
		params: Promise.resolve({ locale: 'en', slug: 'fixture-article' }),
	})

	expect(metadata.openGraph).toMatchObject({
		type: 'article',
		images: [{ url: '/api/media/file/fixture-cover.png', alt: 'Fixture cover' }],
	})
	expect(metadata.twitter).toMatchObject({
		title: 'Fixture article',
		images: ['/api/media/file/fixture-cover.png'],
	})
})
