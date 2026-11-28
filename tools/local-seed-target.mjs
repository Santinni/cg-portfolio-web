/** Restrict the seed to the exact disposable development service, before importing Payload. */
export function assertLocalSeedTarget(databaseUri, nodeEnv) {
	if (nodeEnv === 'production' || typeof databaseUri !== 'string') {
		throw new Error('Local seed requires the isolated development database. See docs/seed.md.')
	}
	let url
	try {
		url = new URL(databaseUri)
	} catch {
		throw new Error('Local seed requires the isolated development database. See docs/seed.md.')
	}
	if (
		!['postgres:', 'postgresql:'].includes(url.protocol) ||
		url.hostname !== '127.0.0.1' ||
		url.port !== '55432' ||
		url.pathname !== '/codeguy_local' ||
		url.username !== 'codeguy_local' ||
		url.password !== 'codeguy_local' ||
		url.search ||
		url.hash
	) {
		throw new Error('Local seed requires the isolated development database. See docs/seed.md.')
	}
}
