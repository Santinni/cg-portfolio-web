import { caseStudies } from '@/content/work'

/** Finite public route shapes. Runtime article slugs intentionally stay open. */
const finitePaths = new Set([
	'',
	'about',
	'contact',
	'contact/book',
	'curriculum-vitae',
	'experience',
	'insights',
	'work',
])
const caseStudySlugs = new Set<string>(caseStudies.map(({ slug }) => slug))
const routeHandlers = new Set([
	'/robots.txt',
	'/sitemap.xml',
	'/manifest.json',
	'/curriculum-vitae/CV_Karel_Kutchan.pdf',
	'/curriculum-vitae/CV_Karel_Kutchan_CS.pdf',
])

export function isOperationalPath(pathname: string) {
	return ['/api', '/admin'].some(
		(prefix) => pathname === prefix || pathname.startsWith(`${prefix}/`),
	)
}

export function publicPathLocale(pathname: string): 'en' | 'cs' {
	try {
		return decodeURIComponent(pathname.split('/')[1] ?? '') === 'cs' ? 'cs' : 'en'
	} catch {
		return 'en'
	}
}

export function shouldUseGlobalNotFound(
	pathname: string,
	publicAssetExists: (pathname: string) => boolean = () => false,
): boolean {
	if (pathname === GLOBAL_NOT_FOUND_PATH) return false
	if (isOperationalPath(pathname) || pathname === '/_next' || pathname.startsWith('/_next/'))
		return false
	if (routeHandlers.has(pathname)) return false
	const raw = pathname
		.replace(/^\/+|\/+$/g, '')
		.split('/')
		.filter(Boolean)
	// The existing configured redirects normalize every explicit English URL first.
	if (raw[0] === 'en') return false
	let parts: string[]
	try {
		parts = raw.map((segment) => decodeURIComponent(segment))
	} catch {
		return true
	}
	if (
		parts.some(
			(segment) => segment === '.' || segment === '..' || /[/\\\u0000-\u001F\u007F]/u.test(segment),
		)
	)
		return true
	if (parts[0] === 'cs') parts = parts.slice(1)
	if (finitePaths.has(parts.join('/'))) return false
	if (parts.length === 2 && parts[0] === 'insights') return false
	if (parts.length === 2 && parts[0] === 'work' && caseStudySlugs.has(parts[1])) return false
	return !publicAssetExists(pathname)
}

/** No route has this depth/shape. The framework renders the existing global document. */
export const GLOBAL_NOT_FOUND_PATH = '/__global-not-found__/unmatched/public/request/path'
