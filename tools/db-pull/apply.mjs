import { execFile, spawn } from 'node:child_process'
import { createHash, randomBytes } from 'node:crypto'
import { lstat, mkdir, mkdtemp, readFile, realpath, readdir, rmdir, unlink, writeFile } from 'node:fs/promises'
import { homedir } from 'node:os'
import { join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'
import { setTimeout as delay } from 'node:timers/promises'
import sharp from 'sharp'

const run = promisify(execFile)
const root = fileURLToPath(new URL('../..', import.meta.url))
const image = 'postgres:15'
const role = 'codeguy_bundle'

async function decodeCover(bytes) {
	try {
		const image = sharp(bytes, { limitInputPixels: 10_000_000, failOn: 'warning' })
		const info = await image.metadata()
		if (info.format !== 'png' || !info.width || !info.height || (info.pages ?? 1) !== 1)
			throw new Error('unexpected format')
		await image.raw().toBuffer()
	} catch {
		throw new Error('Cover PNG cannot be decoded within the local import limits')
	}
}

async function localDocker() {
	const env = { ...process.env }
	for (const key of Object.keys(env)) if (/^DOCKER_(HOST|CONTEXT|TLS|TLS_VERIFY|CERT_PATH)$/i.test(key)) delete env[key]
	const { stdout } = await run('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'], { env, timeout: 8_000 })
	const host = stdout.trim()
	if (!['npipe:////./pipe/dockerDesktopLinuxEngine', 'npipe:////./pipe/docker_engine', 'unix:///var/run/docker.sock'].includes(host))
		throw new Error('Apply requires a supported local Docker daemon')
	return async (args, extraEnv = {}) => (await run('docker', ['--host', host, ...args], {
		env: { ...env, ...extraEnv }, timeout: 20_000,
	})).stdout.trim()
}

async function safeParent(path) {
	await mkdir(path).catch((error) => { if (error.code !== 'EEXIST') throw error })
	const info = await lstat(path)
	if (!info.isDirectory() || info.isSymbolicLink() || resolve(await realpath(path)) !== resolve(path))
		throw new Error('Unsafe local import directory')
}

async function importWithPayload(input, env, signal) {
	const entry = fileURLToPath(new URL('./runner.mjs', import.meta.url))
	await new Promise((ok, fail) => {
		const child = spawn(process.execPath, [entry], {
			cwd: root, env, stdio: ['pipe', 'ignore', 'pipe'], timeout: 120_000, signal,
		})
		let stage = ''
		child.stderr.setEncoding('utf8')
		child.stderr.on('data', (chunk) => { stage = (stage + chunk).slice(-8192) })
		child.stdin.on('error', () => {})
		child.once('error', () => fail(new Error('Could not start the local Payload importer')))
		child.once('close', (code) => {
			const step = stage.match(/DB_PULL_STAGE:([a-z-]+)/)?.[1]
			if (code === 0) ok()
			else fail(new Error('Local Payload migration or import failed' + (step ? ' at ' + step : '')))
		})
		child.stdin.end(JSON.stringify(input))
	})
}

export async function applyBundle(manifest, bytes) {
	if (process.env.NODE_ENV === 'production') throw new Error('Apply is local only')
	await decodeCover(bytes)
	let docker
	try {
		docker = await localDocker()
		await docker(['image', 'inspect', '--format', '{{.Id}}', image])
	} catch (error) {
		if (!error.code) throw error
		throw new Error('Apply needs a running local Docker daemon and cached postgres:15 image')
	}

	const parent = join(homedir(), '.codeguy')
	const home = join(parent, 'db-pull')
	await safeParent(parent)
	await safeParent(home)
	const output = await mkdtemp(join(home, 'import-'))
	const media = join(output, 'media')
	const id = randomBytes(12).toString('hex')
	const name = 'cg-db-pull-' + id
	const database = 'bundle_' + id
	const password = randomBytes(24).toString('hex')
	const interrupt = new AbortController()
	const cancel = () => interrupt.abort(new Error('Local import cancelled'))
	process.once('SIGINT', cancel)
	process.once('SIGTERM', cancel)
	try {
		await mkdir(media)
		interrupt.signal.throwIfAborted()
		const container = await docker(['run', '--rm', '-d', '--pull=never', '--name', name,
			'--label', 'cz.codeguy.db-pull=' + id, '--publish', '127.0.0.1::5432',
			'-e', 'POSTGRES_USER=' + role, '-e', 'POSTGRES_DB=' + database, '-e', 'POSTGRES_PASSWORD', image],
		{ POSTGRES_PASSWORD: password })
		if (!/^[0-9a-f]{64}$/.test(container)) throw new Error('Could not identify the new PostgreSQL container')
		const port = /^127\.0\.0\.1:(\d+)$/.exec(await docker(['port', container, '5432/tcp']))?.[1]
		if (!port || port === '55432') throw new Error('Refusing a non-isolated database port')
		const uri = 'postgres://' + role + ':' + password + '@127.0.0.1:' + port + '/' + database
		for (let attempt = 0; ; attempt++) {
			interrupt.signal.throwIfAborted()
			try {
				const result = await docker(['exec', '-e', 'PGPASSWORD', container, 'psql', '-XAtq', '-h', '127.0.0.1', '-U', role, '-d', database,
					'-c', 'SELECT current_database() || current_user'], { PGPASSWORD: password })
				if (result === database + role) break
			} catch {}
			if (attempt === 30) throw new Error('Isolated PostgreSQL did not become ready')
			await delay(500, undefined, { signal: interrupt.signal })
		}
		const secret = randomBytes(32).toString('hex')
		const childEnv = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
			/^(PATH|SYSTEMROOT|WINDIR|TEMP|TMP|TMPDIR|HOME|USERPROFILE|HOMEDRIVE|HOMEPATH|LOCALAPPDATA|APPDATA)$/i.test(key)))
		await importWithPayload({ manifest, bytes: bytes.toString('base64'), database, role, port, media }, {
			...childEnv, NODE_ENV: 'development', DATABASE_URI: uri, PAYLOAD_SECRET: secret,
			PROFILE_EXPLICIT_MIGRATIONS: 'true', PROFILE_PREFLIGHT_READ_ONLY: 'false',
			PAYLOAD_DROP_DATABASE: 'false', PAYLOAD_MIGRATING: 'true', PAYLOAD_CLOUD: 'false', NEXT_TELEMETRY_DISABLED: '1',
		}, interrupt.signal)
		interrupt.signal.throwIfAborted()
		const coverPath = join(media, manifest.cover.file)
		const coverFile = await lstat(coverPath).catch(() => null)
		if (!coverFile?.isFile() || coverFile.size !== bytes.length ||
			createHash('sha256').update(await readFile(coverPath)).digest('hex') !== manifest.cover.sha256)
			throw new Error('Imported cover was not written to its isolated directory')
		await writeFile(join(output, 'connection.env'), 'DATABASE_URI=' + uri + '\nPAYLOAD_SECRET=' + secret + '\n', { flag: 'wx', mode: 0o600 })
		interrupt.signal.throwIfAborted()
		return { mode: 'apply', slug: manifest.article.slug, media, database, port: Number(port), container: name,
			connectionFile: join(output, 'connection.env'), cleanup: 'docker stop ' + name }
	} catch (error) {
		const owned = await docker(['inspect', '--format', '{{index .Config.Labels "cz.codeguy.db-pull"}}', name]).catch(() => null)
		if (owned === id) await docker(['stop', '--time', '2', name]).catch(() => {})
		for (const entry of await readdir(media, { withFileTypes: true }).catch(() => []))
			if (entry.isFile()) await unlink(join(media, entry.name)).catch(() => {})
		await unlink(join(output, 'connection.env')).catch(() => {})
		await rmdir(media).catch(() => {})
		await rmdir(output).catch(() => {})
		throw interrupt.signal.aborted ? interrupt.signal.reason : error
	} finally {
		process.off('SIGINT', cancel)
		process.off('SIGTERM', cancel)
	}
}
