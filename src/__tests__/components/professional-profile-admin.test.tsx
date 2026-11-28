import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import Client from '@/components/admin/professional-profile/Client'
import { changeEntry } from '@/components/admin/professional-profile/ProfileEditor'
import type { AdminState, Candidate } from '@/components/admin/professional-profile/types'
import { createSeedProfile } from '@/lib/professional-profile/seed'
import { createSnapshot } from '@/lib/professional-profile/schema'
import en from '../../../messages/en.json'
import cs from '../../../messages/cs.json'

const releaseId = 'd81500da-19c0-49b0-8fc2-ecb12bb8f832'
let state: AdminState
let candidate: Candidate
let commands: Record<string, unknown>[]
let failSave = false
let candidateResponses: Record<string, Candidate>
const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
function show() {
	return render(
		<Client messages={{ en: en.professionalProfileAdmin, cs: cs.professionalProfileAdmin }} />,
	)
}
async function editName(value = 'Updated professional name') {
	await screen.findByText('Saved draft')
	const section = screen.getByText('Shared facts and contacts').closest('details')!
	const input = within(section).getByLabelText('Name', { exact: true })
	fireEvent.change(input, { target: { value } })
	return input
}
beforeEach(() => {
	const content = createSeedProfile()
	state = {
		draft: { content, editToken: 'd81500da-19c0-49b0-8fc2-ecb12bb8f833' },
		active: { releaseKey: null, generation: 0 },
		variants: [],
		operations: [],
		history: [],
		dependencies: [
			{
				id: 'home',
				route: '/',
				fields: ['person', 'home.hero.eyebrow'],
				protectedCopy: ['home.hero.title'],
			},
		],
	}
	candidate = {
		operation: {
			id: releaseId,
			kind: 'public',
			locale: null,
			status: 'ready',
			attempts: 1,
			failure: null,
			ever_public: false,
			withdrawn: false,
			created_at: '2026-11-09T12:00:00Z',
		},
		snapshot: createSnapshot(content, {
			sourceId: `draft:${state.draft!.editToken}`,
			rendererHash: '0'.repeat(64),
			issuedAt: '2026-11-09T12:00:00Z',
		}),
		dependencies: state.dependencies,
	}
	commands = []
	failSave = false
	candidateResponses = {}
	vi.stubGlobal(
		'fetch',
		vi.fn(async (url: string, options?: RequestInit) => {
			if (options?.method !== 'POST')
				return json(
					url.includes('?candidate=')
						? (candidateResponses[
								new URL(url, 'http://localhost').searchParams.get('candidate')!
							] ?? candidate)
						: state,
				)
			const command = JSON.parse(String(options.body)) as Record<string, unknown>
			commands.push(command)
			if (command.action === 'save') {
				if (failSave) return json({ error: 'stale-draft' }, 409)
				state.draft = {
					content: command.content as typeof content,
					editToken: 'd81500da-19c0-49b0-8fc2-ecb12bb8f834',
				}
				return json({ result: state.draft })
			}
			if (command.action === 'activate') {
				if (command.expectedGeneration !== state.active.generation)
					return json({ error: 'stale-publication' }, 409)
				state.active = {
					releaseKey: String(command.releaseKey),
					generation: state.active.generation + 1,
				}
				return json({ result: state.active })
			}
			return json({ result: candidate.operation })
		}),
	)
})
afterEach(() => {
	cleanup()
	vi.unstubAllGlobals()
})

describe('professional profile admin workflow', () => {
	it('saves changes without preparing or publishing', async () => {
		show()
		await editName()
		expect(
			screen.getByText(
				'Phone details are excluded from website pages but included in generated CV PDFs, including the public downloads.',
			),
		).toBeInTheDocument()
		fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
		await screen.findByText('Draft saved. Public content did not change.')
		expect(commands.map((command) => command.action)).toEqual(['save'])
		expect(state.draft?.content.facts.person.name).toBe('Updated professional name')
		expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled()
	})
	it('retains local input after a stale save and a status refresh', async () => {
		failSave = true
		show()
		const input = await editName()
		fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
		await screen.findByRole('alert')
		expect(input).toHaveValue('Updated professional name')
		fireEvent.click(screen.getByRole('button', { name: 'Refresh saved status' }))
		await screen.findByText('Saved status refreshed. Unsaved edits were preserved.')
		expect(input).toHaveValue('Updated professional name')
		expect(screen.getByText('Unsaved local changes')).toBeInTheDocument()
	})
	it('keeps a confirmed save successful when the follow-up status read fails', async () => {
		show()
		await editName()
		const saved = structuredClone(state.draft!)
		saved.content.facts.person.name = 'Updated professional name'
		saved.editToken = 'd81500da-19c0-49b0-8fc2-ecb12bb8f834'
		vi.mocked(fetch)
			.mockResolvedValueOnce(json({ result: saved }))
			.mockRejectedValueOnce(new TypeError('network'))
		fireEvent.click(screen.getByRole('button', { name: 'Save draft' }))
		await screen.findByText('Draft saved. Public content did not change.')
		expect(screen.getByRole('alert')).toHaveTextContent('The saved state could not be loaded.')
		expect(
			screen.queryByRole('button', { name: 'Retry the same operation' }),
		).not.toBeInTheDocument()
		expect(screen.getByRole('button', { name: 'Save draft' })).toBeDisabled()
	})
	it('allows selected-language private export while the other language is incomplete', async () => {
		state.draft!.content.translations.cs.fields['about.hero.intro'] = ''
		show()
		await screen.findByText('Saved draft')
		expect(screen.getByRole('button', { name: 'Prepare bilingual publication' })).toBeDisabled()
		expect(screen.getByRole('button', { name: 'Generate private PDF' })).toBeEnabled()
		fireEvent.click(screen.getByRole('button', { name: 'Generate private PDF' }))
		await waitFor(() => expect(commands).toHaveLength(1))
		expect(commands[0]).toMatchObject({
			action: 'prepare',
			kind: 'private',
			locale: 'en',
			source: 'draft',
		})
		expect(commands[0]).not.toHaveProperty('confirmed')
	})
	it('preserves edits when switching the interface language', async () => {
		show()
		await editName()
		fireEvent.change(screen.getByLabelText('Interface language'), { target: { value: 'cs' } })
		expect(screen.getByDisplayValue('Updated professional name')).toBeInTheDocument()
		expect(screen.getByText('Neuložené místní úpravy')).toBeInTheDocument()
	})
	it('requires one explicit confirmation for the complete ready candidate', async () => {
		state.operations = [candidate.operation]
		show()
		await screen.findByText('Saved draft')
		fireEvent.click(screen.getByRole('button', { name: 'Review publication' }))
		await screen.findByRole('heading', { name: 'Review publication' })
		fireEvent.click(screen.getByRole('button', { name: 'Publish this candidate' }))
		expect(commands).toHaveLength(0)
		expect(screen.getAllByRole('button', { name: 'Confirm' })).toHaveLength(1)
		fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
		await screen.findByText('Publication committed successfully.')
		expect(commands).toHaveLength(1)
		expect(commands[0]).toMatchObject({
			action: 'activate',
			releaseKey: releaseId,
			expectedGeneration: 0,
			confirmationHash: candidate.snapshot.contentHash,
			confirmed: true,
			mode: 'publish',
		})
	})
	it('never offers public publication of a private export', async () => {
		state.operations = [{ ...candidate.operation, kind: 'private', locale: 'en' }]
		show()
		await screen.findByText('Saved draft')
		expect(screen.queryByRole('button', { name: 'Review publication' })).not.toBeInTheDocument()
		expect(screen.queryByRole('button', { name: 'Publish this candidate' })).not.toBeInTheDocument()
	})
	it('retains the private preparation command key after HTTP 503', async () => {
		show()
		await screen.findByText('Saved draft')
		vi.mocked(fetch)
			.mockImplementationOnce(async (_url, options) => {
				commands.push(JSON.parse(String(options?.body)))
				return json({ error: 'temporarily-unavailable' }, 503)
			})
			.mockImplementationOnce(async (_url, options) => {
				commands.push(JSON.parse(String(options?.body)))
				return json({ result: candidate.operation })
			})
		fireEvent.click(screen.getByRole('button', { name: 'Generate private PDF' }))
		await screen.findByRole('button', { name: 'Retry the same operation' })
		fireEvent.click(screen.getByRole('button', { name: 'Retry the same operation' }))
		await screen.findByText('Operation completed.')
		expect(commands).toHaveLength(2)
		expect(commands[0]).toMatchObject({
			action: 'prepare',
			kind: 'private',
			commandKey: expect.any(String),
		})
		expect(commands[1]).toEqual(commands[0])
	})
	it('retains the confirmed activation operation key after HTTP 503', async () => {
		state.operations = [candidate.operation]
		show()
		await screen.findByText('Saved draft')
		fireEvent.click(screen.getByRole('button', { name: 'Review publication' }))
		await screen.findByRole('heading', { name: 'Review publication' })
		fireEvent.click(screen.getByRole('button', { name: 'Publish this candidate' }))
		vi.mocked(fetch)
			.mockImplementationOnce(async (_url, options) => {
				commands.push(JSON.parse(String(options?.body)))
				return json({ error: 'temporarily-unavailable' }, 503)
			})
			.mockImplementationOnce(async (_url, options) => {
				commands.push(JSON.parse(String(options?.body)))
				return json({ result: { releaseKey: releaseId, generation: 1 } })
			})
		fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
		await screen.findByRole('button', { name: 'Retry the same operation' })
		fireEvent.click(screen.getByRole('button', { name: 'Retry the same operation' }))
		await screen.findByText('Operation completed.')
		expect(commands).toHaveLength(2)
		expect(commands[0]).toMatchObject({
			action: 'activate',
			releaseKey: releaseId,
			operationKey: expect.any(String),
			confirmed: true,
		})
		expect(commands[1]).toEqual(commands[0])
	}, 15000)

	it('blocks a ready candidate with invalid bilingual content', async () => {
		candidate.snapshot.content.translations.cs.fields['about.hero.intro'] = ''
		state.operations = [candidate.operation]
		show()
		await screen.findByText('Saved draft')
		fireEvent.click(screen.getByRole('button', { name: 'Review publication' }))
		await screen.findByRole('heading', { name: 'Review publication' })
		expect(screen.getByRole('button', { name: 'Publish this candidate' })).toBeDisabled()
		expect(commands).toHaveLength(0)
	})

	it('restores an existing publication without regenerating PDFs', async () => {
		candidate.operation.ever_public = true
		state.operations = [candidate.operation]
		state.active = { releaseKey: 'd81500da-19c0-49b0-8fc2-ecb12bb8f838', generation: 4 }
		show()
		await screen.findByText('Saved draft')
		fireEvent.click(screen.getByRole('button', { name: 'Review publication' }))
		await screen.findByRole('heading', { name: 'Review publication' })
		fireEvent.click(screen.getByRole('button', { name: 'Restore this publication' }))
		fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
		await screen.findByText('Previous publication restored.')
		expect(commands).toHaveLength(1)
		expect(commands[0]).toMatchObject({
			action: 'activate',
			mode: 'restore',
			releaseKey: releaseId,
			expectedGeneration: 4,
		})
	})

	it('requires reviewing a ready replacement before withdrawing the active publication', async () => {
		const replacementId = 'd81500da-19c0-49b0-8fc2-ecb12bb8f839'
		candidate.operation.ever_public = true
		const replacement = structuredClone(candidate)
		replacement.operation = { ...replacement.operation, id: replacementId, ever_public: false }
		candidateResponses[replacementId] = replacement
		state.operations = [candidate.operation, replacement.operation]
		state.active = { releaseKey: releaseId, generation: 2 }
		show()
		await screen.findByText('Saved draft')
		fireEvent.click(screen.getAllByRole('button', { name: 'Review publication' })[0])
		await screen.findByRole('heading', { name: 'Review publication' })
		fireEvent.click(screen.getByRole('button', { name: 'Withdraw this publication' }))
		expect(screen.getByRole('button', { name: 'Confirm' })).toBeDisabled()
		fireEvent.change(screen.getByLabelText('Replacement publication'), {
			target: { value: replacementId },
		})
		fireEvent.click(screen.getByRole('button', { name: 'Review replacement' }))
		await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled())
		expect(commands).toHaveLength(0)
		fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
		await screen.findByText('Publication withdrawn.')
		expect(commands).toHaveLength(1)
		expect(commands[0]).toMatchObject({
			action: 'activate',
			mode: 'publish',
			releaseKey: replacementId,
			withdrawKey: releaseId,
			expectedGeneration: 2,
			confirmed: true,
		})
	}, 15000)

	it('changes canonical entry selection and order in both languages together', () => {
		const original = createSeedProfile()
		const added = changeEntry(original, 'skills', 0, 'add')
		const reordered = changeEntry(added, 'skills', added.facts.skills.length - 1, 'up')
		const removed = changeEntry(reordered, 'skills', 0, 'remove')
		for (const locale of ['en', 'cs'] as const)
			expect(removed.translations[locale].skills.map((item) => item.id)).toEqual(
				removed.facts.skills.map((item) => item.id),
			)
		expect(original.facts.skills).toHaveLength(added.facts.skills.length - 1)
	})
	it('keeps the original withdrawal intent when polling observes a concurrent publication', async () => {
		const replacementId = 'd81500da-19c0-49b0-8fc2-ecb12bb8f839'
		const concurrentId = 'd81500da-19c0-49b0-8fc2-ecb12bb8f840'
		candidate.operation.ever_public = true
		const replacement = structuredClone(candidate)
		replacement.operation = { ...replacement.operation, id: replacementId, ever_public: false }
		candidateResponses[replacementId] = replacement
		state.operations = [
			candidate.operation,
			replacement.operation,
			{ ...candidate.operation, id: concurrentId },
			{
				...candidate.operation,
				id: 'd81500da-19c0-49b0-8fc2-ecb12bb8f841',
				status: 'queued',
				kind: 'private',
				locale: 'en',
			},
		]
		state.active = { releaseKey: releaseId, generation: 2 }
		show()
		await screen.findByText('Saved draft')
		fireEvent.click(screen.getAllByRole('button', { name: 'Review publication' })[0])
		await screen.findByRole('heading', { name: 'Review publication' })
		fireEvent.click(screen.getByRole('button', { name: 'Withdraw this publication' }))
		fireEvent.change(screen.getByLabelText('Replacement publication'), {
			target: { value: replacementId },
		})
		fireEvent.click(screen.getByRole('button', { name: 'Review replacement' }))
		await waitFor(() => expect(screen.getByRole('button', { name: 'Confirm' })).toBeEnabled())
		const originalActiveRow = screen.getByRole('listitem', { current: true })
		state.active = { releaseKey: concurrentId, generation: 3 }
		await waitFor(
			() => expect(screen.getByRole('listitem', { current: true })).not.toBe(originalActiveRow),
			{ timeout: 6000 },
		)
		fireEvent.click(screen.getByRole('button', { name: 'Confirm' }))
		await screen.findByRole('alert')
		expect(commands).toHaveLength(1)
		expect(commands[0]).toMatchObject({
			action: 'activate',
			mode: 'publish',
			releaseKey: replacementId,
			withdrawKey: releaseId,
			expectedGeneration: 2,
		})
		expect(commands[0].action).not.toBe('withdraw')
		expect(state.active).toEqual({ releaseKey: concurrentId, generation: 3 })
	}, 20000)
})
