import { describe, expect, it } from 'vitest'
import { caseStudies } from '@/content/work'
import {
	GLOBAL_NOT_FOUND_PATH,
	isOperationalPath,
	shouldUseGlobalNotFound,
} from '@/lib/routing/public-paths'
import { isPublicAsset } from '@/lib/routing/public-assets'
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

describe('finite public route preflight', () => {
	it('never rewrites its own unmatched destination again', () => {
		expect(shouldUseGlobalNotFound(GLOBAL_NOT_FOUND_PATH)).toBe(false)
	})
	it.each([
		'/',
		'/about',
		'/contact',
		'/contact/book',
		'/curriculum-vitae',
		'/experience',
		'/insights',
		'/work',
	])('keeps valid bilingual path %s', (path) => {
		expect(shouldUseGlobalNotFound(path)).toBe(false)
		expect(shouldUseGlobalNotFound(path === '/' ? '/cs' : `/cs${path}`)).toBe(false)
	})
	it('takes Work slug truth from the same finite registry as its page', () => {
		for (const { slug } of caseStudies) {
			expect(shouldUseGlobalNotFound(`/work/${slug}`)).toBe(false)
			expect(shouldUseGlobalNotFound(`/cs/work/${slug}`)).toBe(false)
		}
	})
	it.each([
		'/insights/newly-published',
		'/cs/insights/newly-published',
		'/en',
		'/en/work/not-real',
		'/robots.txt',
		'/curriculum-vitae/CV_Karel_Kutchan.pdf',
		'/curriculum-vitae/CV_Karel_Kutchan_CS.pdf',
		'/insights/natural.slug',
		'/_next/static/code.js',
		'/api',
		'/api/health',
		'/admin',
		'/admin/login',
	])('preserves dynamic, normalization or operational path %s', (path) => {
		expect(shouldUseGlobalNotFound(path)).toBe(false)
	})
	it.each([
		'/not-real',
		'/xx',
		'/xx/work',
		'/cs/not-real',
		'/work/not-real',
		'/cs/work/not-real',
		'/contact/extra',
		'/cs/contact/book/extra',
		'/apiary',
		'/administrator',
		'/work/%2Fbad',
		'/%63s%2Fabout',
		'/%zz',
		'/work/not.real',
		'/cs/work/not.real',
		'/work/not%2ereal',
		'/not-real.html',
		'/xx/not-real.html',
		'/work/%2e%2e',
	])('rejects unmatched path %s before a dynamic layout can consume it', (path) => {
		expect(shouldUseGlobalNotFound(path)).toBe(true)
	})
	it('preserves newly added real public files, including extensionless nested assets', () => {
		const root = mkdtempSync(join(tmpdir(), 'profile-public-assets-'))
		try {
			mkdirSync(join(root, 'custom'))
			writeFileSync(join(root, 'custom', 'developer-file'), 'public asset')
			writeFileSync(join(root, 'icon.svg'), '<svg/>')
			const exists = (path: string) => isPublicAsset(path, root)
			expect(shouldUseGlobalNotFound('/custom/developer-file', exists)).toBe(false)
			expect(shouldUseGlobalNotFound('/icon.svg', exists)).toBe(false)
			expect(shouldUseGlobalNotFound('/not-real.html', exists)).toBe(true)
			expect(shouldUseGlobalNotFound('/custom', exists)).toBe(true)
			expect(isPublicAsset('/%2e%2e/secret.pdf', root)).toBe(false)
			expect(isPublicAsset('/custom%2fdeveloper-file', root)).toBe(false)
		} finally {
			rmSync(root, { recursive: true, force: true })
		}
	})
	it('keeps API/admin matching on complete segment boundaries', () => {
		expect(isOperationalPath('/api')).toBe(true)
		expect(isOperationalPath('/admin/users')).toBe(true)
		expect(isOperationalPath('/apiary')).toBe(false)
		expect(isOperationalPath('/administrator')).toBe(false)
	})
})
