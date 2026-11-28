import 'server-only'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { profilePayload } from './auth'
import { ProfileError } from './errors'
import { pdfResponse, profileErrorResponse } from './http'
import { ProfileRepository } from './repository'
import type { ProfileLocale } from './schema'

export async function publicPdf(request: Request, locale: ProfileLocale, head = false) {
	try {
		const releaseKey = new URL(request.url).searchParams.get('r')
		const mode = process.env.PROFILE_CONTENT_SOURCE ?? 'legacy'
		if (mode === 'legacy') {
			if (releaseKey) throw new ProfileError('not-found', 404)
			const file = locale === 'cs' ? 'CV_Karel_Kutchan_CS.pdf' : 'CV_Karel_Kutchan.pdf'
			return pdfResponse(
				await readFile(path.join(process.cwd(), 'tools/cv-pdf/legacy', file)),
				locale,
				head,
			)
		}
		if (mode !== 'cms') throw new ProfileError('temporarily-unavailable', 503)
		if (releaseKey && !/^[a-f0-9-]{36}$/.test(releaseKey)) throw new ProfileError('not-found', 404)
		const repository = new ProfileRepository(await profilePayload())
		return pdfResponse(await repository.publicArtifact(releaseKey, locale), locale, head)
	} catch (error) {
		return profileErrorResponse(error)
	}
}
