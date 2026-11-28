import { requireProfileAdmin } from '@/lib/professional-profile/auth'
import { ProfileError } from '@/lib/professional-profile/errors'
import { privateHeaders, profileErrorResponse } from '@/lib/professional-profile/http'
import { ProfileRepository } from '@/lib/professional-profile/repository'

export const dynamic = 'force-dynamic'
const surfaces = new Set([
	'/',
	'/about',
	'/experience',
	'/contact',
	'/contact/book',
	'/work',
	'/insights',
	'/curriculum-vitae',
])

export async function GET(request: Request) {
	try {
		const { payload } = await requireProfileAdmin(request.headers)
		const url = new URL(request.url)
		const candidate = url.searchParams.get('candidate')
		const locale = url.searchParams.get('locale')
		const route = url.searchParams.get('route') ?? '/curriculum-vitae'
		if (
			!candidate ||
			!/^[a-f0-9-]{36}$/.test(candidate) ||
			!surfaces.has(route) ||
			(locale !== 'en' && locale !== 'cs')
		)
			throw new ProfileError('not-found', 404)
		const operation = await new ProfileRepository(payload).operation(candidate)
		if (operation.kind !== 'public' || operation.status !== 'ready' || operation.withdrawn)
			throw new ProfileError('not-ready', 409)
		const target = new URL(
			`${locale === 'cs' ? '/cs' : ''}${route === '/' && locale === 'cs' ? '' : route}`,
			url.origin,
		)
		target.searchParams.set('profilePreview', candidate)
		return new Response(null, {
			status: 307,
			// Keep the browser's tunnel/proxy authority and its authentication cookie.
			headers: { ...privateHeaders, Location: `${target.pathname}${target.search}` },
		})
	} catch (error) {
		return profileErrorResponse(error)
	}
}
