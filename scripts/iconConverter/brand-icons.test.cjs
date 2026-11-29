const assert = require('node:assert/strict')
const fs = require('node:fs/promises')
const os = require('node:os')
const path = require('node:path')
const { test } = require('node:test')
const sharp = require('sharp')
const { prepareBrandIcons } = require('./brand-icons.cjs')

const project = path.resolve(__dirname, '../..')
const source = 'src/assets/icons/codeguy-logo.svg'
const expectedPngs = new Map([
	['apple-icon.png', 180],
	['web-app-manifest-192x192.png', 192],
	['web-app-manifest-512x512.png', 512],
	['web-app-manifest-maskable-192x192.png', 192],
	['web-app-manifest-maskable-512x512.png', 512],
])

async function fixture(t) {
	const root = await fs.mkdtemp(path.join(os.tmpdir(), 'codeguy-brand-icons-'))
	t.after(() => fs.rm(root, { recursive: true, force: true }))
	await fs.mkdir(path.join(root, 'src/assets/icons'), { recursive: true })
	await fs.mkdir(path.join(root, 'src/assets/logos'), { recursive: true })
	return root
}

test('exact source controls all browser outputs and unrelated SVGs do not', async (t) => {
	const root = await fixture(t)
	const original = await fs.readFile(path.join(project, source), 'utf8')
	await fs.writeFile(path.join(root, 'src/assets/logos/codeguy-logo.svg'), original)
	await assert.rejects(prepareBrandIcons(root), /src\/assets\/icons\/codeguy-logo\.svg/)
	await fs.writeFile(path.join(root, source), original)
	const before = await prepareBrandIcons(root)
	assert.deepEqual([...before.keys()].sort(), ['favicon.ico', 'icon.svg', ...expectedPngs.keys()].sort())
	await fs.writeFile(path.join(root, 'src/assets/icons/heart.svg'), '<svg/>')
	assert.deepEqual(await prepareBrandIcons(root), before)
	await fs.writeFile(path.join(root, source), original.replace('h11v5', 'h6v5'))
	const after = await prepareBrandIcons(root)
	for (const [name, data] of before) assert.notDeepEqual(after.get(name), data, name)
})

test('ICO contains decodable 16, 32 and 48 px PNG frames; raster and maskable exports fit their contract', async () => {
	const files = await prepareBrandIcons(project)
	const ico = files.get('favicon.ico')
	assert.equal(ico.readUInt32LE(0), 0x10000)
	assert.equal(ico.readUInt16LE(4), 3)
	let offset = 54
	for (const [i, side] of [16, 32, 48].entries()) {
		const entry = 6 + 16 * i
		assert.equal(ico[entry], side)
		assert.equal(ico[entry + 1], side)
		assert.equal(ico.readUInt32LE(entry + 12), offset)
		const length = ico.readUInt32LE(entry + 8)
		const { info } = await sharp(ico.subarray(offset, offset + length)).raw().toBuffer({ resolveWithObject: true })
		assert.equal(info.width, side)
		assert.equal(info.height, side)
		offset += length
	}
	assert.equal(offset, ico.length)
	for (const [name, side] of expectedPngs) {
		const maskable = name.includes('maskable')
		const { data, info } = await sharp(files.get(name)).ensureAlpha().raw().toBuffer({ resolveWithObject: true })
		assert.equal(info.width, side, name)
		assert.equal(info.height, side, name)
		assert.equal(data[3], maskable ? 255 : 0, name)
		let white = 0
		for (let i = 0; i < data.length; i += 4) {
			if (maskable) assert.equal(data[i + 3], 255)
			if (data[i] > 100 && data[i + 3] === 255) {
				white++
				if (maskable) {
					const pixel = i / 4
					assert.ok(Math.hypot((pixel % side) + 0.5 - side / 2, Math.floor(pixel / side) + 0.5 - side / 2) <= side * 0.4)
				}
			}
		}
		assert.ok(white > 0, name)
	}
})
