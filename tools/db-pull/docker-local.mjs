import { execFile } from 'node:child_process'
import { promisify } from 'node:util'

const exec = promisify(execFile)
const localDaemons = [
	'npipe:////./pipe/dockerDesktopLinuxEngine',
	'npipe:////./pipe/docker_engine',
	'unix:///var/run/docker.sock',
]
const ownedName = /^cg-db-pull-([a-f0-9]{24})$/

function localEnv() {
	const env = { ...process.env }
	for (const key of Object.keys(env)) {
		if (/^DOCKER_(HOST|CONTEXT|TLS|TLS_VERIFY|CERT_PATH)$/i.test(key)) delete env[key]
	}
	return env
}

export function openLocalDocker(daemon, execute = exec) {
	if (!localDaemons.includes(daemon)) throw new Error('Expected a supported local Docker daemon')
	const env = localEnv()
	const run = async (args, extraEnv = {}) => (await execute('docker', ['--host', daemon, ...args], {
		env: { ...env, ...extraEnv }, timeout: 20_000,
	})).stdout.trim()
	return { daemon, run }
}

export async function discoverLocalDocker(execute = exec) {
	const { stdout } = await execute('docker', ['context', 'inspect', '--format', '{{.Endpoints.docker.Host}}'], {
		env: localEnv(), timeout: 8_000,
	})
	return openLocalDocker(stdout.trim(), execute)
}

export async function stopOwnedDocker(docker, name) {
	const key = ownedName.exec(name)?.[1]
	if (!key) throw new Error('Expected the exact db:pull container name')
	const id = await docker(['container', 'ls', '-a', '--no-trunc', '--filter', 'name=^/' + name + '$', '--format', '{{.ID}}'])
	if (!id) return false
	if (!/^[0-9a-f]{64}$/.test(id)) throw new Error('Could not identify the db:pull container')
	const owner = await docker(['inspect', '--format', '{{index .Config.Labels "cz.codeguy.db-pull"}}', id])
	if (owner !== key) throw new Error('Refusing to stop a container not owned by db:pull')
	// Stop by immutable ID after checking ownership; never resolve the mutable name again.
	await docker(['stop', '--time', '2', id])
	return true
}

export async function stopFromReport(daemon, name) {
	const { run } = openLocalDocker(daemon)
	try {
		return { mode: 'stop', daemon, container: name, stopped: await stopOwnedDocker(run, name) }
	} catch {
		throw new Error('Could not confirm db:pull container cleanup on the selected local daemon')
	}
}
