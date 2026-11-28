import { requireProfileAdmin } from '@/lib/professional-profile/auth'
import { ProfileError } from '@/lib/professional-profile/errors'
import { pdfResponse, profileErrorResponse } from '@/lib/professional-profile/http'
import { ProfileRepository } from '@/lib/professional-profile/repository'

export const dynamic = 'force-dynamic'
async function download(request: Request, head: boolean) {
	try {
		const { payload } = await requireProfileAdmin(request.headers)
		const search = new URL(request.url).searchParams
		const id = search.get('id')
		const locale = search.get('locale')
		if (!id || !/^[a-f0-9-]{36}$/.test(id) || (locale !== 'en' && locale !== 'cs'))
			throw new ProfileError('not-found', 404)
		const repository = new ProfileRepository(payload)
		if ((await repository.operation(id)).status !== 'ready')
			throw new ProfileError('not-ready', 409)
		return pdfResponse(await repository.artifact(id, locale), locale, head, true)
	} catch (error) {
		return profileErrorResponse(error)
	}
}
export const GET = (request: Request) => download(request, false)
export const HEAD = (request: Request) => download(request, true)
