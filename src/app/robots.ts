import type { MetadataRoute } from 'next'

/**
 * Generates the `robots.txt` rules — allows all crawlers except admin/API routes.
 * Payload serves article cover images from `/api/media/file/`; they are the
 * articles' share images, so that prefix is allowed back in. Google and Bing
 * resolve the conflict by the longest matching path, not by rule order.
 */
export default function robots(): MetadataRoute.Robots {
	return {
		rules: {
			userAgent: '*',
			allow: ['/', '/api/media/file/'],
			disallow: ['/api/', '/admin/'],
		},
		sitemap: `${process.env.NEXT_PUBLIC_SERVER_URL || 'https://codeguy.cz'}/sitemap.xml`,
	}
}
