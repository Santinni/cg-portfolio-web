// @vitest-environment node
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { tmpdir } from 'node:os'
import { dirname, join } from 'node:path'

import { expect, it } from 'vitest'

const require = createRequire(import.meta.url)
const IconConverter = require('../../../scripts/iconConverter/icon-converter.cjs')
const sample = '<svg viewBox="0 0 24 24"><path d="M0 0h10v10H0z" /></svg>'

function fixture(run: (root: string, write: (name: string, text: string) => void) => void) {
	const root = mkdtempSync(join(tmpdir(), 'codeguy-icon-test-'))
	try {
		run(root, (name, text) => {
			const file = join(root, name)
			mkdirSync(dirname(file), { recursive: true })
			writeFileSync(file, text)
		})
	} finally {
		rmSync(root, { recursive: true, force: true })
	}
}

it('generates nested paths deterministically, removes stale generated files and preserves handwritten files', () => {
	fixture((root, write) => {
		const input = 'src/assets/icons/social/demo-mark.svg'
		const output = join(root, 'src/components/icons/social/DemoMarkIconSvg.tsx')
		const index = join(root, 'src/components/icons/index.ts')
		const handwritten = 'src/components/icons/social/Manual.tsx'
		write(input, sample)
		write(handwritten, '// handwritten')
		const converter = new IconConverter({ root })
		converter.run()
		const generated = readFileSync(output, 'utf8')
		const exports = readFileSync(index, 'utf8')
		expect(generated).toContain('export default DemoMarkIconSvg')
		expect(exports).toContain("'./social/DemoMarkIconSvg'")
		converter.run()
		expect(readFileSync(output, 'utf8')).toBe(generated)
		expect(readFileSync(index, 'utf8')).toBe(exports)
		rmSync(join(root, input))
		converter.run()
		expect(existsSync(output)).toBe(false)
		expect(readFileSync(index, 'utf8')).not.toContain('DemoMarkIconSvg')
		expect(readFileSync(join(root, handwritten), 'utf8')).toBe('// handwritten')
	})
}, 20_000)

it('rejects colliding component names before overwriting prior outputs', () => {
	fixture((root, write) => {
		write('src/assets/icons/first/demo-mark.svg', sample)
		const converter = new IconConverter({ root })
		converter.run()
		const index = join(root, 'src/components/icons/index.ts')
		const before = readFileSync(index, 'utf8')
		write('src/assets/icons/second/demo_mark.svg', sample)
		expect(() => converter.run()).toThrow(/Duplicate component name/)
		expect(readFileSync(index, 'utf8')).toBe(before)
		expect(existsSync(join(root, 'src/components/icons/second/DemoMarkIconSvg.tsx'))).toBe(false)
	})
})

it('does not change already generated files when a later conversion fails', () => {
	fixture((root, write) => {
		const input = 'src/assets/icons/a.svg'
		const index = join(root, 'src/components/icons/index.ts')
		const previous = join(root, 'src/components/icons/AIconSvg.tsx')
		write(input, sample)
		const converter = new IconConverter({
			root,
			convert: (file: string) => {
				if (file.endsWith('z.svg')) throw new Error('Invalid input fixture')
				return readFileSync(file, 'utf8')
			},
		})
		converter.run()
		const original = readFileSync(previous, 'utf8')
		const exports = readFileSync(index, 'utf8')
		write(input, '<svg />')
		write('src/assets/icons/z.svg', 'invalid')
		expect(() => converter.run()).toThrow('Invalid input fixture')
		expect(readFileSync(previous, 'utf8')).toBe(original)
		expect(readFileSync(index, 'utf8')).toBe(exports)
	})
})

it('generates wide logos without square dimensions and keeps their source viewBox', () => {
	fixture((root, write) => {
		write(
			'src/assets/logos/brand/wide-mark.svg',
			'<svg viewBox="0 0 80 20"><path fill="currentColor" d="M0 0h80v20H0z" /></svg>',
		)
		new IconConverter({ root }).run()
		const output = readFileSync(
			join(root, 'src/components/logos/brand/WideMarkLogoSvg.tsx'),
			'utf8',
		)
		expect(output).toContain('viewBox="0 0 80 20"')
		expect(output).not.toMatch(/\b(width|height)=/)
		expect(output).toContain('currentColor')
		expect(output).toContain('aria-hidden')
	})
}, 20_000)
