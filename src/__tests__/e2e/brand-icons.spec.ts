import { expect, test } from '@playwright/test'

test('both locales advertise available browser icons and a valid PWA manifest', async ({
	page,
	request,
}) => {
	for (const route of ['/', '/cs']) {
		const response = await page.goto(route)
		expect(response?.status()).toBe(200)
		await expect(page.locator('link[rel="icon"][href="/icon.svg"]')).toHaveAttribute(
			'type',
			'image/svg+xml',
		)
		await expect(page.locator('link[rel="icon"][href="/favicon.ico"]')).toHaveAttribute(
			'sizes',
			'16x16 32x32 48x48',
		)
		await expect(
			page.locator('link[rel="apple-touch-icon"][href="/apple-icon.png"]'),
		).toHaveAttribute('sizes', '180x180')
		await expect(page.locator('link[rel="manifest"]')).toHaveAttribute('href', /^\//)
	}
	const manifestUrl = (await page.locator('link[rel="manifest"]').getAttribute('href'))!
	const response = await request.get(manifestUrl)
	expect(response.ok()).toBeTruthy()
	expect(response.headers()['content-type']).toMatch(/application\/(manifest\+json|json)/)
	const manifest = await response.json()
	expect(manifest.start_url).toBe('/')
	expect(manifest.scope).toBe('/')
	expect(manifest.display).toBe('standalone')
	expect(manifest.icons).toEqual(
		expect.arrayContaining([
			{ src: '/favicon.ico', sizes: '16x16 32x32 48x48', type: 'image/x-icon' },
			...([192, 512] as const).flatMap((size) => [
				{
					src: `/web-app-manifest-${size}x${size}.png`,
					sizes: `${size}x${size}`,
					type: 'image/png',
					purpose: 'any',
				},
				{
					src: `/web-app-manifest-maskable-${size}x${size}.png`,
					sizes: `${size}x${size}`,
					type: 'image/png',
					purpose: 'maskable',
				},
			]),
		]),
	)
	const assets = new Map<string, string>([
		['/icon.svg', 'image/svg+xml'],
		['/apple-icon.png', 'image/png'],
	])
	for (const icon of manifest.icons) assets.set(icon.src, icon.type)
	for (const [url, type] of assets) {
		const asset = await request.get(url, { maxRedirects: 0 })
		expect(asset.ok(), url).toBeTruthy()
		if (url === '/favicon.ico') {
			expect(asset.headers()['content-type']).toMatch(/^image\/(x-icon|vnd\.microsoft\.icon)\b/)
		} else {
			expect(asset.headers()['content-type']).toContain(type)
		}
		const size = await page.evaluate(async (src) => {
			const image = new Image()
			image.src = src
			await image.decode()
			return [image.naturalWidth, image.naturalHeight]
		}, url)
		const side = url === '/apple-icon.png' ? 180 : Number(url.match(/-(192|512)x/)?.[1])
		if (side) expect(size, url).toEqual([side, side])
		else expect(size[0], url).toBeGreaterThan(0)
	}
})
