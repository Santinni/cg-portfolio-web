import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { ProfileError } from './errors'

/** Generated in the same pinned runtime as the worker; the web never imports Chromium. */
export async function rendererDigest(): Promise<string> {
	try {
		const manifest: unknown = JSON.parse(
			await readFile(path.join(process.cwd(), 'tools/cv-pdf/renderer-manifest.json'), 'utf8'),
		)
		if (
			!manifest ||
			typeof manifest !== 'object' ||
			!('digest' in manifest) ||
			typeof manifest.digest !== 'string' ||
			!/^[a-f0-9]{64}$/.test(manifest.digest)
		)
			throw new Error()
		return manifest.digest
	} catch {
		throw new ProfileError('renderer-unavailable', 503)
	}
}
