import { statSync } from 'node:fs'
import { resolve, sep } from 'node:path'

/** Next 16 Proxy runs in Node. Resolve only actual public files, never arbitrary paths. */
export function isPublicAsset(
	pathname: string,
	publicRoot = resolve(process.cwd(), 'public'),
): boolean {
	try {
		const segments = pathname
			.split('/')
			.filter(Boolean)
			.map((segment) => decodeURIComponent(segment))
		if (
			!segments.length ||
			segments.some(
				(segment) =>
					segment === '.' || segment === '..' || /[/\\\u0000-\u001F\u007F]/u.test(segment),
			)
		)
			return false
		const target = resolve(publicRoot, ...segments)
		if (!target.startsWith(resolve(publicRoot) + sep)) return false
		return statSync(target).isFile()
	} catch {
		return false
	}
}
