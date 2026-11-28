export class ProfileError extends Error {
	constructor(
		public readonly code: string,
		public readonly status = 400,
	) {
		super(code)
		this.name = 'ProfileError'
	}
}

export const supportedProfileSchemaVersions = [1] as const
export const MAX_PDF_BYTES = 2 * 1024 * 1024
