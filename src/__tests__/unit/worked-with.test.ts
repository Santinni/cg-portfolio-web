import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { describe, expect, it } from 'vitest'

import { workedWith } from '@/content/workedWith'

describe('worked with row content (HP-04)', () => {
	it('has a usable ratio and a name for every mark', () => {
		for (const company of workedWith) {
			expect(company.width, company.key).toBeGreaterThan(0)
			expect(company.height, company.key).toBeGreaterThan(0)
			expect(company.name.trim(), company.key).not.toBe('')
			// Optical correction stays inside the approved clamp (HP-04, 2026-09-23).
			expect(company.scale, company.key).toBeGreaterThanOrEqual(0.72)
			expect(company.scale, company.key).toBeLessThanOrEqual(1.35)
		}
	})

	it('renders a decorative SVG for each company, with its approved aspect ratio', () => {
		for (const company of workedWith) {
			const svg = renderToStaticMarkup(createElement(company.Logo))
			const viewBox =
				svg
					.match(/viewBox="([^"]+)"/)?.[1]
					?.split(/\s+/)
					.map(Number) ?? []
			expect(viewBox, company.key).toHaveLength(4)
			expect(Number(viewBox[2]) / Number(viewBox[3]), company.key).toBeCloseTo(
				company.width / company.height,
				2,
			)
			expect(svg, company.key).toContain('aria-hidden="true"')
			expect(svg, company.key).not.toMatch(/<title(?:\s|>)/i)
			const paints = [...svg.matchAll(/\b(?:fill|stroke)="([^"]+)"/g)].map((match) => match[1])
			expect(paints, company.key).toContain('currentColor')
			expect(
				paints.every((paint) => paint === 'currentColor' || paint === 'none'),
				company.key,
			).toBe(true)
		}
	})

	it('keeps keys unique and the current client first', () => {
		const keys = workedWith.map(({ key }) => key)
		expect(new Set(keys).size).toBe(keys.length)
		expect(keys[0]).toBe('nkp')
		expect(keys).toHaveLength(7)
	})
})

it('gives each copy of the library logo its own clip paths', () => {
	const brand = workedWith[0].Logo
	const svg = renderToStaticMarkup([
		createElement(brand, { key: 'one' }),
		createElement(brand, { key: 'two' }),
	])
	const ids = [...svg.matchAll(/\bid="([^"]+)"/g)].map((match) => match[1])
	expect(ids).toHaveLength(4)
	expect(new Set(ids).size).toBe(4)
	for (const id of ids) expect(svg).toContain('url(#' + id + ')')
})
