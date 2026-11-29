const fs = require('node:fs')
const path = require('node:path')
const sharp = require('sharp')

const sourcePath = 'src/assets/icons/codeguy-logo.svg'
const background = '#0a6e80'
const faviconSizes = [16, 32, 48]

function tile(markup, maskable = false) {
	const radius = maskable ? '' : ' rx="4"'
	return Buffer.from(
		'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" width="32" height="32">\n' +
		'  <rect width="32" height="32"' + radius + ' fill="' + background + '"/>\n' +
		'  <g color="#ffffff" fill="#ffffff" transform="translate(16 16) scale(0.92) translate(-16 -16)">\n' +
		markup + '\n  </g>\n</svg>\n',
	)
}

function encodeIco(frames) {
	const header = Buffer.alloc(6 + frames.length * 16)
	header.writeUInt16LE(1, 2)
	header.writeUInt16LE(frames.length, 4)
	let offset = header.length
	for (const [index, { size, png }] of frames.entries()) {
		const pos = 6 + index * 16
		header[pos] = header[pos + 1] = size
		header.writeUInt16LE(1, pos + 4)
		header.writeUInt16LE(32, pos + 6)
		header.writeUInt32LE(png.length, pos + 8)
		header.writeUInt32LE(offset, pos + 12)
		offset += png.length
	}
	return Buffer.concat([header, ...frames.map(({ png }) => png)])
}

function renderPng(svg, size) {
	// Set input density before rasterization; do not enlarge an already rasterized 32 px icon.
	return sharp(svg, { density: Math.ceil(size * 72 / 32) })
		.resize(size, size)
		.png()
		.toBuffer()
}

async function prepareBrandIcons(root) {
	const source = path.join(root, sourcePath)
	const dir = path.dirname(source)
	if (!fs.existsSync(dir) || !fs.readdirSync(dir).includes(path.basename(source)) ||
		!fs.lstatSync(source).isFile()) {
		throw new Error('Missing canonical brand SVG: ' + sourcePath)
	}
	const svg = fs.readFileSync(source, 'utf8').trim()
	const match = /^<svg\b([^>]*)>([\s\S]+)<\/svg>$/.exec(svg)
	if (!match || !/\bviewBox="0 0 32 32"/.test(match[1])) {
		throw new Error('Expected a 0 0 32 32 SVG viewBox in ' + sourcePath)
	}
	const rounded = tile(match[2].trimEnd().replace(/^\n/, ''))
	const maskable = tile(match[2].trimEnd().replace(/^\n/, ''), true)
	const files = new Map([['icon.svg', rounded]])
	const frames = await Promise.all(faviconSizes.map(async (size) => ({ size, png: await renderPng(rounded, size) })))
	files.set('favicon.ico', encodeIco(frames))
	files.set('apple-icon.png', await renderPng(rounded, 180))
	for (const size of [192, 512]) {
		files.set('web-app-manifest-' + size + 'x' + size + '.png', await renderPng(rounded, size))
		files.set('web-app-manifest-maskable-' + size + 'x' + size + '.png', await renderPng(maskable, size))
	}
	return files
}

function assertBrandOutputsWritable(root, files) {
	const dir = path.join(root, 'public')
	if (!fs.lstatSync(dir).isDirectory()) throw new Error('Expected a real public output directory')
	for (const name of files.keys()) {
		const target = fs.lstatSync(path.join(dir, name), { throwIfNoEntry: false })
		if (target && !target.isFile()) throw new Error('Refusing non-file brand output: ' + name)
	}
}

function writeBrandIcons(root, files) {
	for (const [name, data] of files) fs.writeFileSync(path.join(root, 'public', name), data)
}

module.exports = { assertBrandOutputsWritable, prepareBrandIcons, writeBrandIcons }
