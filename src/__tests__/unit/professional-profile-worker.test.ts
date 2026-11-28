// @vitest-environment node
import { createHash } from 'node:crypto'
import { describe, expect, it, vi } from 'vitest'
import type { CvRenderInput, CvPdfResult, RenderOptions } from '../../../tools/cv-pdf/engine.mjs'
import { createSeedProfile } from '@/lib/professional-profile/seed'
import {
	createSnapshot,
	validateProfile,
	type ProfileSnapshot,
} from '@/lib/professional-profile/schema'
import {
	processOne,
	workerRenderInput,
	type WorkerRenderer,
} from '@/lib/professional-profile/worker'
import type { ProfileOperation } from '@/lib/professional-profile/repository'

const rendererHash = 'a'.repeat(64)
function snapshot() {
	return createSnapshot(createSeedProfile(), {
		sourceId: 'worker-proof',
		rendererHash,
		issuedAt: '2026-11-10',
	})
}
function repository(source: ProfileSnapshot, kind: 'public' | 'private' = 'public') {
	const operation: ProfileOperation = {
		id: 'operation',
		kind,
		locale: kind === 'private' ? 'cs' : null,
		status: 'running',
		attempts: 1,
		lease_token: 'lease',
		failure: null,
		ever_public: false,
		withdrawn: false,
		variant: null,
		created_at: '2026-11-10',
		updated_at: '2026-11-10',
	}
	return {
		claim: vi.fn().mockResolvedValue(operation),
		snapshot: vi.fn().mockResolvedValue(source),
		complete: vi.fn().mockResolvedValue(operation),
		fail: vi.fn().mockResolvedValue(undefined),
	}
}
const output = (input: CvRenderInput): CvPdfResult => {
	const bytes = Buffer.from(`%PDF-${input.locale}`)
	return {
		bytes,
		sha256: createHash('sha256').update(bytes).digest('hex'),
		rendererDigest: rendererHash,
		locale: input.locale,
		issuedAt: input.issuedAt,
		durationMs: 1,
	}
}
function engine() {
	return {
		getRendererManifest: vi.fn().mockResolvedValue({ digest: rendererHash }),
		verifyGeneralCvLayout: vi.fn().mockResolvedValue(undefined),
		renderCvPdf: vi.fn(async (input: CvRenderInput, options: RenderOptions) => {
			expect(options.expectedRendererDigest).toBe(rendererHash)
			return output(input)
		}),
	} satisfies WorkerRenderer
}

describe('professional profile worker', () => {
	it('renders the public pair sequentially and stores it only as a complete set', async () => {
		const source = snapshot()
		const repo = repository(source)
		const renderer = engine()
		const order: string[] = []
		renderer.renderCvPdf.mockImplementation(async (input) => {
			expect(repo.complete).not.toHaveBeenCalled()
			order.push(input.locale)
			return output(input)
		})
		expect(await processOne(repo, undefined, renderer)).toEqual({ status: 'ready' })
		expect(order).toEqual(['en', 'cs'])
		expect(renderer.verifyGeneralCvLayout).toHaveBeenCalledTimes(2)
		expect(repo.complete).toHaveBeenCalledOnce()
		expect(
			repo.complete.mock.calls[0][2].map((artifact: { locale: string; contentHash: string }) => [
				artifact.locale,
				artifact.contentHash,
			]),
		).toEqual([
			['en', source.contentHash],
			['cs', source.contentHash],
		])
		expect(repo.fail).not.toHaveBeenCalled()
	})

	it('privately exports the selected locale when the other language is incomplete', async () => {
		const content = createSeedProfile()
		content.translations.en.profileParagraphs = []
		expect(validateProfile(content, 'public').valid).toBe(false)
		expect(validateProfile(content, 'private', 'cs').valid).toBe(true)
		const source = createSnapshot(content, {
			sourceId: 'incomplete',
			rendererHash,
			issuedAt: '2026-11-10',
		})
		const repo = repository(source, 'private')
		const renderer = engine()
		expect(await processOne(repo, undefined, renderer)).toEqual({ status: 'ready' })
		expect(renderer.renderCvPdf).toHaveBeenCalledOnce()
		expect(renderer.verifyGeneralCvLayout).not.toHaveBeenCalled()
		expect(renderer.renderCvPdf.mock.calls[0][0].locale).toBe('cs')
		expect(repo.complete.mock.calls[0][2]).toHaveLength(1)
	})

	it('rejects a changed renderer before rendering any artifact', async () => {
		const repo = repository(snapshot())
		const renderer = engine()
		renderer.getRendererManifest.mockResolvedValue({ digest: 'b'.repeat(64) })
		expect(await processOne(repo, undefined, renderer)).toEqual({
			status: 'failed',
			code: 'renderer-changed',
		})
		expect(renderer.renderCvPdf).not.toHaveBeenCalled()
		expect(repo.complete).not.toHaveBeenCalled()
		expect(repo.fail).toHaveBeenCalledWith('operation', 'lease', 'renderer-changed')
	})

	it('discards the first locale when the second fails and exposes only a stable code', async () => {
		const repo = repository(snapshot())
		const renderer = engine()
		renderer.renderCvPdf.mockImplementation(async (input) => {
			if (input.locale === 'cs') throw new Error('private renderer diagnostic')
			return output(input)
		})
		expect(await processOne(repo, undefined, renderer)).toEqual({
			status: 'failed',
			code: 'render-failed',
		})
		expect(repo.complete).not.toHaveBeenCalled()
		expect(repo.fail).toHaveBeenCalledWith('operation', 'lease', 'render-failed')
	})

	it('keeps the public pair out of storage when a locale fails the CV-12 gate', async () => {
		const repo = repository(snapshot())
		const renderer = engine()
		renderer.verifyGeneralCvLayout.mockResolvedValueOnce(undefined)
		renderer.verifyGeneralCvLayout.mockRejectedValueOnce(new Error('private PDF diagnostics'))
		expect(await processOne(repo, undefined, renderer)).toEqual({
			status: 'failed',
			code: 'invalid-pdf-layout',
		})
		expect(renderer.verifyGeneralCvLayout).toHaveBeenCalledTimes(2)
		expect(repo.complete).not.toHaveBeenCalled()
		expect(repo.fail).toHaveBeenCalledWith('operation', 'lease', 'invalid-pdf-layout')
	})

	it('passes shutdown cancellation to the renderer and does not store a partial pair', async () => {
		const repo = repository(snapshot())
		const renderer = engine()
		const shutdown = new AbortController()
		renderer.renderCvPdf.mockImplementation(async (input, options) => {
			expect(options.signal).toBe(shutdown.signal)
			shutdown.abort()
			return output(input)
		})
		expect(await processOne(repo, shutdown.signal, renderer)).toEqual({
			status: 'failed',
			code: 'worker-stopped',
		})
		expect(renderer.renderCvPdf).toHaveBeenCalledOnce()
		expect(repo.complete).not.toHaveBeenCalled()
		expect(repo.fail).toHaveBeenCalledWith('operation', 'lease', 'worker-stopped')
	})

	it('replaces edited paragraph and bullet maps without resurrecting catalog copy', () => {
		const content = createSeedProfile()
		const first = content.translations.cs.experience[0]
		const firstFacts = content.facts.experience.find((entry) => entry.id === first.id)!
		firstFacts.bulletIds = ['only']
		first.descriptions = [{ id: 'only', text: 'Pouze opravený text.' }]
		content.translations.en.experience.find((entry) => entry.id === first.id)!.descriptions = [
			{ id: 'only', text: 'Only corrected copy.' },
		]
		content.facts.profileParagraphs = [{ id: 'only' }]
		content.translations.cs.profileParagraphs = [{ id: 'only', text: 'Opravené profesní shrnutí.' }]
		content.translations.en.profileParagraphs = [
			{ id: 'only', text: 'Corrected professional summary.' },
		]
		// This is a selected-locale private source; its unselected role copy can be incomplete.
		const source = createSnapshot(content, {
			sourceId: 'edited',
			rendererHash,
			issuedAt: '2026-11-10',
		})
		const input = workerRenderInput(source, 'cs')
		const messages = input.messages as {
			profile: { paragraphs: Record<string, string> }
			experience: { entries: Record<string, { descriptions: Record<string, string> }> }
		}
		expect(messages.profile.paragraphs).toEqual({ only: 'Opravené profesní shrnutí.' })
		expect(messages.experience.entries[first.id].descriptions).toEqual({
			only: 'Pouze opravený text.',
		})
	})
})
