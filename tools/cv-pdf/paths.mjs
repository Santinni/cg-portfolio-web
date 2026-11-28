import { lstatSync, realpathSync } from 'node:fs'
import { basename, dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { fileURLToPath } from 'node:url'

/**
 * Kept separate from data.mjs so modules needing only paths do not pull in
 * esbuild — it cannot initialise inside the jsdom test environment.
 */
export const toolDir = dirname(fileURLToPath(import.meta.url))
export const repoRoot = resolve(toolDir, '../..')

/** Everything under this folder is served once the site is deployed. */
export const publicDir = resolve(repoRoot, 'public')

/** Avoid ever targeting the requested PDF with its optional debug HTML. */
export function htmlCompanionPath(outPath) {
	return /\.pdf$/i.test(outPath) ? outPath.slice(0, -4) + '.html' : outPath + '.html'
}

/** True when the path lies in this repository's served `public/` tree. */
function isWithin(parent, path) {
	const remainder = relative(parent, path)
	return remainder !== '..' && !remainder.startsWith('..' + sep) && !isAbsolute(remainder)
}

export function isInsidePublic(path, cwd = process.cwd()) {
	return isWithin(publicDir, resolve(cwd, path))
}

// Resolve links in all existing ancestors, including an existing output file.
function physicalPath(path) {
	const missing = []
	let existing = path
	while (true) {
		try {
			lstatSync(existing)
			break
		} catch (error) {
			if (error.code !== 'ENOENT' || dirname(existing) === existing) throw error
			missing.unshift(basename(existing))
			existing = dirname(existing)
		}
	}
	return resolve(realpathSync(existing), ...missing)
}

/**
 * A tailored application document — a variant CV or a cover letter — is
 * private (CV-14 in docs/decisions/curriculum-vitae.md). It is never written
 * where the site would serve it, whatever `--out` says.
 */
export function assertPrivateOutput(outPath, document, cwd = process.cwd()) {
	const privateDir = resolve(toolDir, 'out')
	const requested = resolve(cwd, outPath ?? resolve(privateDir, '__private-output__.pdf'))
	const physical = physicalPath(requested)
	const physicalRepo = realpathSync(repoRoot)
	const physicalPublic = physicalPath(publicDir)
	const physicalPrivate = resolve(physicalRepo, relative(repoRoot, privateDir))

	let reason
	if (isInsidePublic(requested) || isWithin(physicalPublic, physical)) {
		reason = 'that path is inside public/, which is served once deployed'
	} else if (
		(isWithin(repoRoot, requested) && !isWithin(privateDir, requested)) ||
		(isWithin(physicalRepo, physical) && !isWithin(physicalPrivate, physical))
	) {
		reason = 'that path is in a versionable part of the repository'
	}
	if (reason) {
		throw new Error(
			`Refusing to write ${document} to "${requested}": ${reason}.\n` +
				'Tailored application documents stay private. Write them outside this repository, ' +
				'or leave --out unset to use the gitignored tools/cv-pdf/out/.',
		)
	}
}
