/** Private subprocess: process isolation makes launch/render cancellation killable. */
import { chromium } from '@playwright/test'

// Kept independent of engine.mjs to avoid loading the application or starting a queue.
const MAX_PDF_BYTES = 2 * 1024 * 1024

process.once('message', async ({ html, footerTemplate, timeoutMs }) => {
	let browser
	let server
	try {
		server = await chromium.launchServer({
			host: '127.0.0.1',
			timeout: timeoutMs,
			handleSIGINT: false,
			handleSIGTERM: false,
			handleSIGHUP: false,
		})
		process.send({ browserPid: server.process().pid })
		browser = await chromium.connect(server.wsEndpoint(), { timeout: timeoutMs })
		const context = await browser.newContext({
			offline: true,
			javaScriptEnabled: false,
			serviceWorkers: 'block',
			acceptDownloads: false,
			locale: 'en-US',
			timezoneId: 'UTC',
		})
		await context.route('**/*', (route) => route.abort('blockedbyclient'))
		const page = await context.newPage()
		page.setDefaultTimeout(timeoutMs)
		await page.setContent(html, { waitUntil: 'load', timeout: timeoutMs })
		await page.evaluate(() => document.fonts.ready)
		const bytes = await page.pdf({
			format: 'A4',
			printBackground: true,
			preferCSSPageSize: true,
			tagged: true,
			displayHeaderFooter: true,
			headerTemplate: '<span></span>',
			footerTemplate,
		})
		if (bytes.length > MAX_PDF_BYTES) throw new Error('oversized')
		await browser.close()
		browser = undefined
		await server.close()
		server = undefined
		process.send({ bytes }, () => process.disconnect())
	} catch {
		await browser?.close().catch(() => {})
		await server?.kill().catch(() => {})
		// Keep Chromium diagnostics and content out of application logs/IPC errors.
		process.send({ error: 'PDF browser rendering failed or exceeded its output limit.' }, () =>
			process.disconnect(),
		)
		process.exitCode = 1
	}
})
