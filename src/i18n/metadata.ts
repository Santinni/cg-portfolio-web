import type { Metadata } from 'next'

import type { Locale } from 'next-intl'

import { siteConfig } from '@/content/site'

interface LocalizedMetadataInput {
	locale: Locale
	pathname: `/${string}`
	title: string
	description: string
	openGraphTitle?: string
	openGraphType?: 'article' | 'website'
}

/**
 * Site-wide share image. Every page must name it itself: Next.js merges
 * metadata per top-level key, so a page-level `openGraph` or `twitter` object
 * replaces the layout's instead of extending it.
 */
export const defaultSocialImage = {
	url: '/web-app-manifest-512x512.png',
	width: 512,
	height: 512,
} as const

export function getLocalizedPathname(locale: Locale, pathname: `/${string}`): string {
	if (locale === 'en') return pathname
	return pathname === '/' ? '/cs' : `/cs${pathname}`
}

export function createLocalizedMetadata({
	locale,
	pathname,
	title,
	description,
	openGraphTitle = title,
	openGraphType = 'website',
}: LocalizedMetadataInput): Metadata {
	const localizedPathname = getLocalizedPathname(locale, pathname)
	const czechPathname = getLocalizedPathname('cs', pathname)

	return {
		title,
		description,
		alternates: {
			canonical: localizedPathname,
			languages: {
				en: pathname,
				cs: czechPathname,
				'x-default': pathname,
			},
		},
		openGraph: {
			type: openGraphType,
			siteName: siteConfig.name,
			title: openGraphTitle,
			description,
			locale: locale === 'cs' ? 'cs_CZ' : 'en_US',
			url: localizedPathname,
			images: [{ ...defaultSocialImage, alt: openGraphTitle }],
		},
		twitter: {
			card: 'summary_large_image',
			title: openGraphTitle,
			description,
			images: [defaultSocialImage.url],
		},
	}
}
