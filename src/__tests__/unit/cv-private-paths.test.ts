// @vitest-environment node
import { mkdtempSync, rmSync, symlinkSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'

import { expect, it } from 'vitest'

import {
	assertPrivateOutput,
	htmlCompanionPath,
	publicDir,
	repoRoot,
} from '../../../tools/cv-pdf/paths.mjs'

it('refuses private exports in a versionable project directory', () => {
	expect(() => assertPrivateOutput('docs/application.pdf', 'a variant CV', repoRoot)).toThrow(
		/Refusing to write/,
	)
})

it('refuses a linked output directory that resolves to the public site', () => {
	const temp = mkdtempSync(join(tmpdir(), 'codeguy-cv-paths-'))
	try {
		const alias = join(temp, 'linked-output')
		symlinkSync(publicDir, alias, process.platform === 'win32' ? 'junction' : 'dir')
		expect(() => assertPrivateOutput(join(alias, 'application.pdf'), 'a cover letter')).toThrow(
			/inside public\//,
		)
		expect(() => assertPrivateOutput(join(temp, 'application.pdf'), 'a cover letter')).not.toThrow()
	} finally {
		rmSync(temp, { recursive: true, force: true })
	}
})

it.each([
	['application.pdf', 'application.html'],
	['application.PDF', 'application.html'],
	['application', 'application.html'],
])('keeps the HTML companion distinct from %s', (pdf, html) => {
	expect(htmlCompanionPath(pdf)).toBe(html)
	expect(htmlCompanionPath(pdf)).not.toBe(pdf)
})
