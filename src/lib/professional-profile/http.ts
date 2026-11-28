import { ProfileError } from './errors'

export const privateHeaders = {
	'Cache-Control': 'private, no-store',
	'X-Robots-Tag': 'noindex, nofollow',
	'X-Content-Type-Options': 'nosniff',
}

export function assertCommandOrigin(request: Request) {
	const origin = request.headers.get('origin')
	// Standalone Next constructs request.url with its listening hostname. The
	// browser's Host remains the authority through the SSH tunnel and Caddy;
	// request.url supplies the transport protocol (including Next's proxy handling).
	// Do not expand trust with a client-supplied X-Forwarded-Host.
	const url = new URL(request.url)
	const host = request.headers.get('host') ?? url.host
	let expectedOrigin = ''
	try {
		if (!/[\/\\?#@\s,]/.test(host)) expectedOrigin = new URL(`${url.protocol}//${host}`).origin
	} catch {
		/* malformed authority remains forbidden */
	}
	if (
		!origin ||
		origin !== expectedOrigin ||
		['cross-site', 'same-site'].includes(request.headers.get('sec-fetch-site') ?? '')
	)
		throw new ProfileError('forbidden', 403)
	if (!request.headers.get('content-type')?.startsWith('application/json'))
		throw new ProfileError('invalid-request', 415)
}

export async function readCommand(request: Request): Promise<unknown> {
	assertCommandOrigin(request)
	const reader = request.body?.getReader()
	if (!reader) throw new ProfileError('invalid-request')
	const chunks: Uint8Array[] = []
	let length = 0
	try {
		while (true) {
			const { value, done } = await reader.read()
			if (done) break
			length += value.byteLength
			if (length > 512 * 1024) {
				await reader.cancel()
				throw new ProfileError('request-too-large', 413)
			}
			chunks.push(value)
		}
		return JSON.parse(Buffer.concat(chunks).toString('utf8'))
	} catch (error) {
		if (error instanceof ProfileError) throw error
		throw new ProfileError('invalid-request')
	} finally {
		reader.releaseLock()
	}
}

export function pdfResponse(bytes: Buffer, locale: 'en' | 'cs', head = false, privateFile = false) {
	return new Response(head ? null : new Uint8Array(bytes), {
		headers: {
			'Content-Type': 'application/pdf',
			'Content-Disposition': `attachment; filename="CV_Karel_Kutchan${locale === 'cs' ? '_CS' : ''}.pdf"`,
			'Content-Length': String(bytes.length),
			'Cache-Control': privateFile ? 'private, no-store' : 'no-store',
			'X-Content-Type-Options': 'nosniff',
			...(privateFile ? { 'X-Robots-Tag': 'noindex, nofollow' } : {}),
		},
	})
}

export function profileErrorResponse(error: unknown) {
	if (!(error instanceof ProfileError)) {
		// Driver/Payload messages may contain a query and private editorial input.
		// Log bounded classifications only; never serialize the original exception.
		const classify = (value: unknown) => {
			const item = value as { name?: unknown; status?: unknown; code?: unknown } | null
			return {
				name:
					typeof item?.name === 'string' && /^[\w.-]{1,64}$/.test(item.name)
						? item.name
						: 'UnknownError',
				status: typeof item?.status === 'number' ? item.status : undefined,
				code:
					typeof item?.code === 'string' && /^[A-Z0-9_]{1,32}$/.test(item.code)
						? item.code
						: undefined,
			}
		}
		console.error('Professional profile request failed', {
			error: classify(error),
			cause: classify((error as { cause?: unknown } | null)?.cause),
		})
	}
	return Response.json(
		{ error: error instanceof ProfileError ? error.code : 'temporarily-unavailable' },
		{ status: error instanceof ProfileError ? error.status : 503, headers: privateHeaders },
	)
}
