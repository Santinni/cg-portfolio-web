import 'server-only'
import { getPayload } from 'payload'
import { asEditorialUser, isAdmin } from '../auth/roles'
import { ProfileError } from './errors'

export async function profilePayload() {
	const config = (await import('../../payload.config')).default
	return getPayload({ config })
}

export async function requireProfileAdmin(headers: Headers) {
	const payload = await profilePayload()
	const { user } = await payload.auth({ headers })
	if (!isAdmin(asEditorialUser(user))) throw new ProfileError('forbidden', user ? 403 : 401)
	return { payload, user: user! }
}
