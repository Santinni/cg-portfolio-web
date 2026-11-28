import { createHash } from 'node:crypto'
import {
	PROFILE_SCHEMA_VERSION,
	validateProfile,
	type ProfileContent,
	type ProfileSnapshot,
} from './validation'
export * from './validation'

/** Object-key order does not affect content identity; entity-array order does. */
export function canonicalJson(value: unknown): string {
	if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`
	if (value !== null && typeof value === 'object')
		return `{${Object.keys(value)
			.filter((key) => (value as Record<string, unknown>)[key] !== undefined)
			.sort()
			.map(
				(key) => `${JSON.stringify(key)}:${canonicalJson((value as Record<string, unknown>)[key])}`,
			)
			.join(',')}}`
	return JSON.stringify(value)
}
export function profileContentHash(content: ProfileContent): string {
	return createHash('sha256').update(canonicalJson(content)).digest('hex')
}
export function createSnapshot(
	content: ProfileContent,
	options: { sourceId: string; rendererHash: string; issuedAt: string },
): ProfileSnapshot {
	const result = validateProfile(content, 'draft')
	if (!result.valid)
		throw new Error(`Invalid profile: ${result.issues.map((issue) => issue.path).join(', ')}`)
	if (
		!options.sourceId ||
		options.sourceId.length > 160 ||
		!/^[a-f0-9]{64}$/.test(options.rendererHash) ||
		!Number.isFinite(Date.parse(options.issuedAt))
	)
		throw new Error('Invalid snapshot identity, renderer hash or issue date')
	return {
		schemaVersion: PROFILE_SCHEMA_VERSION,
		...options,
		issuedAt: new Date(options.issuedAt).toISOString(),
		contentHash: profileContentHash(content),
		content: structuredClone(content),
	}
}
