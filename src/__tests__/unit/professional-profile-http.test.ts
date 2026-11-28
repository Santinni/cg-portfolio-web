import { describe, expect, it, vi } from 'vitest'
import {
	assertCommandOrigin,
	pdfResponse,
	profileErrorResponse,
	readCommand,
} from '@/lib/professional-profile/http'

describe('professional command HTTP boundary', () => {
	const command = (origin?: string, body = '{}') =>
		new Request('https://codeguy.cz/api/professional-profile', {
			method: 'POST',
			headers: { 'content-type': 'application/json', ...(origin ? { origin } : {}) },
			body,
		})
	it('requires a same-origin JSON command even when a browser has an admin cookie', async () => {
		expect(() => assertCommandOrigin(command())).toThrow('forbidden')
		expect(() => assertCommandOrigin(command('https://untrusted.example'))).toThrow('forbidden')
		await expect(readCommand(command('https://codeguy.cz', '{"action":"seed"}'))).resolves.toEqual({
			action: 'seed',
		})
	})
	it('bounds a streamed body without trusting Content-Length', async () => {
		await expect(
			readCommand(command('https://codeguy.cz', ' '.repeat(512 * 1024 + 1))),
		).rejects.toMatchObject({ status: 413 })
		await expect(readCommand(command('https://codeguy.cz', '{'))).rejects.toMatchObject({
			code: 'invalid-request',
		})
	})
	it('uses the browser Host through standalone and proxy routing without trusting forwarded hosts', () => {
		const tunneled = new Request('http://localhost:3000/api/professional-profile', {
			method: 'POST',
			headers: {
				host: '127.0.0.1:3100',
				origin: 'http://127.0.0.1:3100',
				'content-type': 'application/json',
				'sec-fetch-site': 'same-origin',
			},
		})
		expect(() => assertCommandOrigin(tunneled)).not.toThrow()
		const proxied = new Request('https://0.0.0.0:3000/api/professional-profile', {
			method: 'POST',
			headers: {
				host: 'codeguy.cz',
				origin: 'https://codeguy.cz',
				'content-type': 'application/json',
			},
		})
		expect(() => assertCommandOrigin(proxied)).not.toThrow()
		const rejectedHeaders: Record<string, string>[] = [
			{
				host: 'codeguy.cz',
				origin: 'https://untrusted.example',
				'x-forwarded-host': 'untrusted.example',
			},
			{ host: 'codeguy.cz', origin: 'http://codeguy.cz' },
			{ host: 'codeguy.cz', origin: 'https://codeguy.cz', 'sec-fetch-site': 'same-site' },
			{ host: 'codeguy.cz@untrusted.example', origin: 'https://untrusted.example' },
		]
		for (const headers of rejectedHeaders) {
			expect(() =>
				assertCommandOrigin(
					new Request(proxied.url, {
						method: 'POST',
						headers: { 'content-type': 'application/json', ...headers },
					}),
				),
			).toThrow('forbidden')
		}
	})
	it('HEAD uses the real authorized byte length without a body; private files cannot be cached', async () => {
		const bytes = Buffer.from('%PDF-1.7\nfixture')
		const response = pdfResponse(bytes, 'cs', true, true)
		expect(await response.text()).toBe('')
		expect(response.headers.get('Content-Length')).toBe(String(bytes.length))
		expect(response.headers.get('Content-Disposition')).toContain('CV_Karel_Kutchan_CS.pdf')
		expect(response.headers.get('Cache-Control')).toBe('private, no-store')
		expect(response.headers.get('X-Robots-Tag')).toContain('noindex')
	})
	it('keeps private query values out of error responses and server diagnostics', async () => {
		const diagnostic = vi.spyOn(console, 'error').mockImplementation(() => {})
		try {
			const error = Object.assign(new Error('private editorial query value'), {
				cause: Object.assign(new Error('private database parameter'), { code: '23505' }),
			})
			const response = profileErrorResponse(error)
			expect(response.status).toBe(503)
			expect(await response.json()).toEqual({ error: 'temporarily-unavailable' })
			expect(JSON.stringify(diagnostic.mock.calls)).not.toContain('private')
			expect(JSON.stringify(diagnostic.mock.calls)).toContain('23505')
		} finally {
			diagnostic.mockRestore()
		}
	})
})
