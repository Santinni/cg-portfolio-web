export type PdfLocale = 'en' | 'cs'
export interface CvRenderInput {
	facts: Record<string, unknown>
	messages: Record<string, unknown>
	locale: PdfLocale
	variant?: Record<string, unknown> | null
	issuedAt: string
}
export interface RendererManifest {
	readonly version: number
	readonly digest: string
	readonly assets: Readonly<Record<string, string>>
	readonly runtime: Readonly<{
		playwrightVersion: string
		chromiumRevision: string
		nodeVersion: string
		icuVersion: string
		platform: string
		arch: string
	}>
}
export interface RenderOptions {
	expectedRendererDigest: string
	signal?: AbortSignal
	/** At most 120000, including Chromium startup; starts when the sequential slot opens. */
	timeoutMs?: number
}
export interface CvHtmlResult {
	html: string
	footerTemplate: string
	issuedAt: string
	locale: PdfLocale
	rendererDigest: string
}
export interface CvPdfResult extends Omit<CvHtmlResult, 'html' | 'footerTemplate'> {
	bytes: Buffer
	sha256: string
	durationMs: number
}
export const RENDERER_VERSION: number
export const MAX_PDF_BYTES: number
export const MAX_INPUT_BYTES: number
export const PDF_TIMEOUT_MS: number
export function verifyGeneralCvLayout(bytes: Buffer): Promise<void>
export function getRendererManifest(): Promise<RendererManifest>
export function renderCvHtml(
	input: CvRenderInput,
	options: Pick<RenderOptions, 'expectedRendererDigest'>,
): Promise<CvHtmlResult>
export function renderCvPdf(input: CvRenderInput, options: RenderOptions): Promise<CvPdfResult>
