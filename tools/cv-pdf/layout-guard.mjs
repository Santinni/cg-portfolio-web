/**
 * Layout guard for the generated CV.
 *
 * A CV that prints with a third of a page empty, or with four orphaned lines
 * on a last page, reads as careless — and nothing in the template can see it,
 * because pagination only exists once Chromium has printed the document. So
 * the build measures the PDF it has just produced and refuses a layout that
 * breaks one of three rules (CV-12 in docs/decisions/curriculum-vitae.md):
 *
 *   (a) both languages close on the same number of pages;
 *   (b) no page before the last leaves more than
 *       MAX_EMPTY_SHARE_BEFORE_LAST_PAGE of its text area empty;
 *   (c) the last page of a multi-page document is filled to at least
 *       MIN_FILL_SHARE_LAST_PAGE.
 *
 * How it measures. The text area of a page is the page minus the `@page`
 * margins of cv-print.css. A page is filled down to its lowest text baseline
 * inside that area, so the running footer in the bottom margin does not count.
 * The baselines are read from the PDF itself with the small reader below: the
 * generator controls the producer (Chromium, through Playwright), whose files
 * are plain enough to read with zlib alone — a classic cross-reference table,
 * Flate-compressed page streams and one text matrix per run. The reader does
 * not guess: it throws on anything it does not understand, so a change in the
 * producer fails the build instead of passing a layout nobody measured.
 */
import { inflateSync } from 'node:zlib'

/** A page before the last may leave at most this share of its text area empty. */
export const MAX_EMPTY_SHARE_BEFORE_LAST_PAGE = 0.15

/** The last page of a multi-page document must be filled at least this far. */
export const MIN_FILL_SHARE_LAST_PAGE = 0.15

const POINTS_PER_UNIT = { pt: 1, mm: 72 / 25.4, cm: 72 / 2.54, in: 72, px: 0.75 }

/**
 * Reads the top and bottom page margins, in points, from the `@page` rule.
 * The stylesheet stays the single source of page geometry; the guard does not
 * restate it.
 */
export function parsePageMargins(css) {
	const page = /@page\s*\{([^}]*)\}/.exec(css)
	const margin = page && /(?:^|[;\s])margin\s*:\s*([^;]+);/.exec(page[1])
	if (!margin) throw new Error('Layout guard: no @page margin found in the print stylesheet.')

	const values = margin[1]
		.trim()
		.split(/\s+/)
		.map((value) => {
			const parsed = /^(\d*\.?\d+)(pt|mm|cm|in|px)$/.exec(value)
			if (!parsed) throw new Error(`Layout guard: cannot read the @page margin "${value}".`)
			return Number(parsed[1]) * POINTS_PER_UNIT[parsed[2]]
		})
	if (values.length < 1 || values.length > 4) {
		throw new Error(`Layout guard: cannot read the @page margin "${margin[1].trim()}".`)
	}

	// CSS shorthand: one value for all sides, or top, right, bottom, left.
	const [top, right = top, bottom = top, left = right] = values
	return { top, right, bottom, left }
}

// PDF matrices are [a b c d e f]; a point is a row vector, so "m then n" is m × n.
const IDENTITY = [1, 0, 0, 1, 0, 0]
const multiply = (m, n) => [
	m[0] * n[0] + m[1] * n[2],
	m[0] * n[1] + m[1] * n[3],
	m[2] * n[0] + m[3] * n[2],
	m[2] * n[1] + m[3] * n[3],
	m[4] * n[0] + m[5] * n[2] + n[4],
	m[4] * n[1] + m[5] * n[3] + n[5],
]

/**
 * Indexes the indirect objects of the file. Stream bodies are stepped over by
 * their declared length, so compressed bytes are never mistaken for syntax.
 */
function indexObjects(bytes, text) {
	const objects = new Map()
	const header = /(\d+) \d+ obj\b/g
	let match
	while ((match = header.exec(text))) {
		const start = match.index + match[0].length
		const end = text.indexOf('endobj', start)
		if (end === -1) throw new Error('Layout guard: PDF object without endobj.')

		const stream = /^([\s\S]*?>>)\s*stream\r?\n/.exec(text.slice(start, end))
		if (!stream) {
			objects.set(Number(match[1]), { dictionary: text.slice(start, end), data: null })
			header.lastIndex = end
			continue
		}

		const dictionary = stream[1]
		const length = /\/Length (\d+)\b(?!\s+\d+\s+R)/.exec(dictionary)
		if (!length) throw new Error('Layout guard: PDF stream without a direct /Length.')
		const dataStart = start + stream[0].length
		const dataEnd = dataStart + Number(length[1])
		objects.set(Number(match[1]), { dictionary, data: bytes.subarray(dataStart, dataEnd) })
		header.lastIndex = dataEnd
	}
	return objects
}

function requireObject(objects, id) {
	const object = objects.get(id)
	if (!object) throw new Error(`Layout guard: PDF object ${id} is missing.`)
	return object
}

function decodeStream(object) {
	if (!object.data) throw new Error('Layout guard: expected a PDF stream.')
	const filter = /\/Filter\s*(\[[^\]]*\]|\/\w+)/.exec(object.dictionary)?.[1]
	if (!filter) return object.data.toString('latin1')
	if (filter.replace(/[[\]\s]/g, '') !== '/FlateDecode') {
		throw new Error(`Layout guard: unsupported PDF stream filter ${filter}.`)
	}
	return inflateSync(object.data).toString('latin1')
}

/** Walks the page tree in reading order, carrying an inherited MediaBox down. */
function collectPages(objects, id, inheritedBox, pages) {
	const { dictionary } = requireObject(objects, id)
	const box = /\/MediaBox\s*\[([^\]]+)\]/.exec(dictionary)?.[1].trim().split(/\s+/).map(Number)
	const mediaBox = box ?? inheritedBox

	if (/\/Type\s*\/Pages\b/.test(dictionary)) {
		const kids = /\/Kids\s*\[([^\]]*)\]/.exec(dictionary)
		if (!kids) throw new Error('Layout guard: PDF page tree node without /Kids.')
		for (const kid of kids[1].matchAll(/(\d+) \d+ R/g)) {
			collectPages(objects, Number(kid[1]), mediaBox, pages)
		}
		return
	}

	if (!mediaBox || mediaBox.length !== 4) throw new Error('Layout guard: PDF page without a MediaBox.')
	if (/\/Rotate\s+(?!0\b)-?\d+/.test(dictionary)) {
		throw new Error('Layout guard: rotated PDF pages are not supported.')
	}
	const contents = /\/Contents\s*(\[[^\]]*\]|\d+ \d+ R)/.exec(dictionary)
	if (!contents) throw new Error('Layout guard: PDF page without /Contents.')

	const content = [...contents[1].matchAll(/(\d+) \d+ R/g)]
		.map((reference) => decodeStream(requireObject(objects, Number(reference[1]))))
		.join('\n')
	pages.push({ mediaBox, content, dictionary })
}

const WHITESPACE = new Set(['\0', '\t', '\n', '\f', '\r', ' '])
const DELIMITERS = new Set(['(', ')', '<', '>', '[', ']', '{', '}', '/', '%'])

/** Splits a content stream into operands and operators. Strings come back opaque. */
function* tokenize(content) {
	let index = 0
	while (index < content.length) {
		const char = content[index]
		if (WHITESPACE.has(char)) {
			index += 1
		} else if (char === '%') {
			while (index < content.length && content[index] !== '\n' && content[index] !== '\r') index += 1
		} else if (char === '(') {
			// Literal string: parentheses nest, a backslash escapes the next byte.
			let depth = 1
			index += 1
			while (index < content.length && depth > 0) {
				if (content[index] === '\\') index += 1
				else if (content[index] === '(') depth += 1
				else if (content[index] === ')') depth -= 1
				index += 1
			}
			yield '()'
		} else if (char === '<' && content[index + 1] !== '<') {
			const end = content.indexOf('>', index)
			if (end === -1) throw new Error('Layout guard: unterminated hex string in a page stream.')
			index = end + 1
			yield '()'
		} else if (char === '<' || char === '>') {
			index += 2
			yield char + char
		} else if (char === '[' || char === ']' || char === '{' || char === '}') {
			index += 1
			yield char
		} else {
			let end = index + 1
			while (end < content.length && !WHITESPACE.has(content[end]) && !DELIMITERS.has(content[end])) {
				end += 1
			}
			yield content.slice(index, end)
			index = end
		}
	}
}

/** Names of the XObjects a page may draw, mapped to their object ids. */
function xObjectIds(objects, pageDictionary) {
	const resourcesReference = /\/Resources\s+(\d+) \d+ R/.exec(pageDictionary)
	const resources = resourcesReference
		? requireObject(objects, Number(resourcesReference[1])).dictionary
		: pageDictionary
	const entry = /\/XObject\s*(<<[^>]*>>|\d+ \d+ R)/.exec(resources)?.[1]
	if (!entry) return new Map()

	const dictionary = entry.startsWith('<<')
		? entry
		: requireObject(objects, Number(/^(\d+)/.exec(entry)[1])).dictionary
	return new Map(
		[...dictionary.matchAll(/\/([^\s/<>[\]()]+)\s+(\d+) \d+ R/g)].map((pair) => [
			pair[1],
			Number(pair[2]),
		]),
	)
}

/**
 * Returns the device-space y of every text baseline a page stream draws.
 * Only the operators that move text are interpreted; everything else passes.
 */
function textBaselines(objects, page) {
	const xObjects = xObjectIds(objects, page.dictionary)
	const baselines = []
	const stack = []
	let ctm = IDENTITY
	let textMatrix = IDENTITY
	let lineMatrix = IDENTITY
	let leading = 0
	let numbers = []
	let name = null

	const nextLine = () => {
		lineMatrix = multiply([1, 0, 0, 1, 0, -leading], lineMatrix)
		textMatrix = lineMatrix
	}
	const show = () => baselines.push(multiply(textMatrix, ctm)[5])

	for (const token of tokenize(page.content)) {
		if (token === '()' || token === '[' || token === ']' || token === '<<' || token === '>>') continue
		if (token.startsWith('/')) {
			name = token.slice(1)
			continue
		}
		if (/^[-+]?(?:\d+\.?\d*|\.\d+)$/.test(token)) {
			numbers.push(Number(token))
			continue
		}

		switch (token) {
			case 'q':
				stack.push(ctm)
				break
			case 'Q':
				ctm = stack.pop() ?? ctm
				break
			case 'cm':
				ctm = multiply(numbers.slice(-6), ctm)
				break
			case 'BT':
				textMatrix = lineMatrix = IDENTITY
				break
			case 'Tm':
				textMatrix = lineMatrix = numbers.slice(-6)
				break
			case 'TD':
				leading = -numbers.at(-1)
			// falls through
			case 'Td':
				lineMatrix = multiply([1, 0, 0, 1, ...numbers.slice(-2)], lineMatrix)
				textMatrix = lineMatrix
				break
			case 'TL':
				leading = numbers.at(-1)
				break
			case 'T*':
				nextLine()
				break
			case 'Tj':
			case 'TJ':
				show()
				break
			case "'":
			case '"':
				nextLine()
				show()
				break
			case 'Do': {
				// An image carries no text. A form could, and this reader does not
				// follow forms — refuse rather than under-measure the page.
				const target = xObjects.get(name)
				if (!target || !/\/Subtype\s*\/Image\b/.test(requireObject(objects, target).dictionary)) {
					throw new Error(
						`Layout guard: the page draws the XObject "${name}", which is not an image. ` +
							'Text inside form XObjects is not measured; extend the reader before trusting this layout.',
					)
				}
				break
			}
			case 'BI':
				throw new Error('Layout guard: inline images in a page stream are not supported.')
			default:
				break
		}
		numbers = []
		name = null
	}
	return baselines
}

/**
 * Reads every page of a Chromium-generated PDF.
 * Returns, per page, its height and the text baselines measured from the top
 * edge, both in points.
 */
export function readPageBaselines(pdf) {
	const bytes = Buffer.from(pdf)
	const text = bytes.toString('latin1')
	if (!text.startsWith('%PDF-')) throw new Error('Layout guard: the file is not a PDF.')

	const objects = indexObjects(bytes, text)
	const catalog = [...objects.values()].find(({ dictionary }) => /\/Type\s*\/Catalog\b/.test(dictionary))
	const root = catalog && /\/Pages\s+(\d+) \d+ R/.exec(catalog.dictionary)
	if (!root) throw new Error('Layout guard: PDF catalog or page tree not found.')

	const pages = []
	collectPages(objects, Number(root[1]), null, pages)
	if (pages.length === 0) throw new Error('Layout guard: the PDF has no pages.')

	return pages.map((page) => {
		const [, bottomEdge, , topEdge] = page.mediaBox
		return {
			height: topEdge - bottomEdge,
			baselines: textBaselines(objects, page).map((y) => topEdge - y),
		}
	})
}

/**
 * How far down its text area each page is filled, as a share between 0 and 1.
 * `margins` are the top and bottom page margins in points.
 */
export function measureFill(pages, margins) {
	return pages.map(({ height, baselines }) => {
		const top = margins.top
		const bottom = height - margins.bottom
		if (bottom <= top) throw new Error('Layout guard: the page margins leave no text area.')

		// Text in the margins is the running header or footer, not content.
		const lowest = baselines.reduce(
			(lowestSoFar, y) => (y > top && y <= bottom && y > lowestSoFar ? y : lowestSoFar),
			top,
		)
		return (lowest - top) / (bottom - top)
	})
}

/** Measures a generated PDF against the page margins of the print stylesheet. */
export function measureLayout(pdf, printCss) {
	const pages = readPageBaselines(pdf)

	// Every generated page carries the running footer. A page on which no text
	// is found at all means the reader no longer sees what the producer draws,
	// and a fill of zero would be a guess.
	const unread = pages.findIndex(({ baselines }) => baselines.length === 0)
	if (unread !== -1) {
		throw new Error(
			`Layout guard: no text found on page ${unread + 1}, not even the running footer. ` +
				'The PDF producer may have changed how it writes text; the layout was not measured.',
		)
	}

	return measureFill(pages, parsePageMargins(printCss))
}

const percent = (share) => `${Math.round(share * 100)} %`

/** "99 % | 94 %" — one figure per page, for the build log. */
export function formatFill(fills) {
	return fills.map(percent).join(' | ')
}

/**
 * Checks measured documents against the three layout rules.
 *
 * `documents` holds one `{ label, fills }` per rendered language, where `fills`
 * is the result of measureFill(). Returns the problems found, in plain words;
 * an empty list means the layout holds.
 */
export function findLayoutProblems(documents, { expectedPageCount } = {}) {
	const problems = []

	const pageCounts = new Set(documents.map(({ fills }) => fills.length))
	if (pageCounts.size > 1) {
		problems.push(
			`Page counts differ: ${documents
				.map(({ label, fills }) => `${label} has ${fills.length}`)
				.join(', ')}. Both languages must close on the same number of pages.`,
		)
	}

	if (expectedPageCount !== undefined) {
		for (const { label, fills } of documents) {
			if (fills.length !== expectedPageCount) {
				problems.push(label + ': expected exactly ' + expectedPageCount + ' pages, got ' + fills.length + '.')
			}
		}
	}
	const minFillBeforeLastPage = 1 - MAX_EMPTY_SHARE_BEFORE_LAST_PAGE
	for (const { label, fills } of documents) {
		fills.slice(0, -1).forEach((fill, index) => {
			if (fill < minFillBeforeLastPage) {
				problems.push(
					`${label}: page ${index + 1} of ${fills.length} leaves ${percent(1 - fill)} of its text area empty ` +
						`(limit ${percent(MAX_EMPTY_SHARE_BEFORE_LAST_PAGE)}).`,
				)
			}
		})

		if (fills.length > 1 && fills.at(-1) < MIN_FILL_SHARE_LAST_PAGE) {
			problems.push(
				`${label}: the last page (${fills.length}) is only ${percent(fills.at(-1))} full ` +
					`(minimum ${percent(MIN_FILL_SHARE_LAST_PAGE)}); the document spills onto a nearly empty page.`,
			)
		}
	}

	return problems
}
