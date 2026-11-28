import 'server-only'
import { profilePayload } from './auth'
import { ProfileError } from './errors'
import { pdfResponse, profileErrorResponse } from './http'
import { ProfileRepository } from './repository'
import type { ProfileLocale } from './schema'

export async function publicPdf(request: Request, locale: ProfileLocale, head = false) {
	try {
		const releaseKey = new URL(request.url).searchParams.get('r')
		if (releaseKey && !/^[a-f0-9-]{36}$/.test(releaseKey)) throw new ProfileError('not-found', 404)
		const repository = new ProfileRepository(await profilePayload())
		return pdfResponse(await repository.publicArtifact(releaseKey, locale), locale, head)
	} catch (error) {
		return profileErrorResponse(error)
	}
}
