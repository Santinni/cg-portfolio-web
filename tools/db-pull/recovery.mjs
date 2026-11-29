import { lstat, realpath, readdir, rmdir, unlink } from 'node:fs/promises'
import { join, resolve } from 'node:path'
import { stopOwnedDocker } from './docker-local.mjs'

async function stillExists(path, fs) {
	try {
		return await fs.lstat(path)
	} catch (error) {
		if (error.code === 'ENOENT') return null
		throw error
	}
}

async function removeOwnedOutput(output, fs) {
	if (!(await stillExists(output, fs))) return
	if (resolve(await fs.realpath(output)) !== resolve(output)) throw new Error('Unsafe import directory')
	let settingsFailed = false
	try {
		const settings = join(output, 'connection.env')
		const settingsInfo = await stillExists(settings, fs)
		if (settingsInfo) {
			if (!settingsInfo.isFile()) throw new Error('Unexpected import settings entry')
			await fs.unlink(settings)
		}
	} catch {
		settingsFailed = true
	}
	const media = join(output, 'media')
	const mediaInfo = await stillExists(media, fs)
	if (mediaInfo) {
		if (!mediaInfo.isDirectory() || mediaInfo.isSymbolicLink() ||
			resolve(await fs.realpath(media)) !== resolve(media)) throw new Error('Unsafe import media directory')
		for (const entry of await fs.readdir(media, { withFileTypes: true })) {
			if (!entry.isFile()) throw new Error('Unexpected import media entry')
			await fs.unlink(join(media, entry.name))
		}
		await fs.rmdir(media)
	}
	if (settingsFailed) throw new Error('Could not remove local import settings')
	await fs.rmdir(output)
}

export async function cleanupFailedApply({ docker, name, daemon, output },
	fs = { lstat, realpath, readdir, rmdir, unlink }) {
	const issues = []
	try { await stopOwnedDocker(docker, name) }
	catch { issues.push('container not confirmed stopped') }
	try { await removeOwnedOutput(output, fs) }
	catch { issues.push('output directory not confirmed removed') }
	if (!issues.length) return null
	// Never include Docker stderr, settings content, URI or a raw error.
	return 'Cleanup incomplete (' + issues.join('; ') + '). Recovery: ' +
		JSON.stringify({ daemon, container: name, output })
}
