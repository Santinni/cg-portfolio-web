import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Kept separate from data.mjs so modules needing only paths do not pull in
 * esbuild — it cannot initialise inside the jsdom test environment.
 */
export const toolDir = dirname(fileURLToPath(import.meta.url))
export const repoRoot = resolve(toolDir, '../..')

/** Everything under this folder is served once the site is deployed. */
export const publicDir = resolve(repoRoot, 'public')

/** True when the path lies in this repository's served `public/` tree. */
export function isInsidePublic(path, cwd = process.cwd()) {
	const fromPublic = relative(publicDir, resolve(cwd, path))
	return fromPublic !== '..' && !fromPublic.startsWith(`..${sep}`) && !isAbsolute(fromPublic)
}

/**
 * A tailored application document — a variant CV or a cover letter — is
 * private (CV-14 in docs/decisions/curriculum-vitae.md). It is never written
 * where the site would serve it, whatever `--out` says.
 */
export function assertPrivateOutput(outPath, document, cwd = process.cwd()) {
	if (outPath && isInsidePublic(outPath, cwd)) {
		throw new Error(
			`Refusing to write ${document} to "${outPath}": that path is inside public/, which is served once deployed.\n` +
				'Tailored application documents stay private. Write them outside this repository, ' +
				'or leave --out unset to use the gitignored tools/cv-pdf/out/.',
		)
	}
}
