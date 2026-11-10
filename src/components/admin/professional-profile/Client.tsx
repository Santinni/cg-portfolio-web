'use client'

import { useProfileTranslations } from './translations'

import { NextIntlClientProvider, useFormatter } from 'next-intl'
import { useCallback, useEffect, useRef, useState } from 'react'
import {
	PROFESSIONAL_FIELDS,
	validateProfile,
	validateVariant,
} from '@/lib/professional-profile/validation'
import type { ProfileContent, ProfileLocale } from '@/lib/professional-profile/schema'
import ProfileEditor from './ProfileEditor'
import VariantEditor from './VariantEditor'
import { endpoint, type AdminState, type Candidate, type Draft, type Variant } from './types'
import './style.css'

type Messages = { en: Record<string, unknown>; cs: Record<string, unknown> }
type Command = Record<string, unknown>
type WithdrawalIntent = { id: string; generation: number; needsReplacement: boolean }
class CommandError extends Error {
	constructor(
		readonly code: string,
		readonly conflict: boolean,
	) {
		super(code)
	}
}
async function request(url: string, signal?: AbortSignal) {
	const response = await fetch(url, { credentials: 'same-origin', cache: 'no-store', signal })
	if (!response.ok) throw new CommandError('load', response.status === 409)
	return response.json()
}

export function ProfileWorkspace() {
	const t = useProfileTranslations()
	const formatter = useFormatter()
	const [state, setState] = useState<AdminState | null>(null)
	const [draft, setDraft] = useState<Draft | null>(null)
	const [dirty, setDirty] = useState(false)
	const dirtyRef = useRef(false)
	const refreshSequence = useRef(0)
	const [busy, setBusy] = useState(false)
	const [notice, setNotice] = useState('')
	const [error, setError] = useState('')
	const [source, setSource] = useState<'draft' | 'published'>('draft')
	const [exportLocale, setExportLocale] = useState<ProfileLocale>('en')
	const [selectedVariant, setSelectedVariant] = useState('')
	const [variantEdit, setVariantEdit] = useState<Variant | null>(null)
	const [variantDirty, setVariantDirty] = useState(false)
	const [review, setReview] = useState<{
		candidate: Candidate
		before: ProfileContent | null
		generation: number
		activeKey: string | null
	} | null>(null)
	const [confirmation, setConfirmation] = useState<'publish' | 'restore' | 'withdraw' | null>(null)
	const [withdrawIntent, setWithdrawIntent] = useState<WithdrawalIntent | null>(null)
	const [replacementId, setReplacementId] = useState('')
	const uncertain = useRef<Command | null>(null)
	const refresh = useCallback(async (signal?: AbortSignal) => {
		const sequence = ++refreshSequence.current
		const data = (await request(endpoint, signal)) as AdminState
		if (sequence !== refreshSequence.current || signal?.aborted) return data
		setState(data)
		if (!dirtyRef.current) setDraft(data.draft)
		return data
	}, [])
	useEffect(() => {
		const abort = new AbortController()
		const timer = setTimeout(() => {
			void refresh(abort.signal).catch((error: Error) => {
				if (error.name !== 'AbortError') setError('loadError')
			})
		}, 0)
		return () => {
			clearTimeout(timer)
			abort.abort()
		}
	}, [refresh])
	const pending = Boolean(
		state?.operations.some((operation) => ['queued', 'running'].includes(operation.status)),
	)
	useEffect(() => {
		if (!pending) return
		const abort = new AbortController()
		const timer = setInterval(() => {
			void refresh(abort.signal).catch((error: Error) => {
				if (error.name !== 'AbortError') setError('loadError')
			})
		}, 2500)
		return () => {
			clearInterval(timer)
			abort.abort()
		}
	}, [pending, refresh])
	useEffect(() => {
		const warn = (event: BeforeUnloadEvent) => {
			if (dirty || variantDirty) {
				event.preventDefault()
				event.returnValue = ''
			}
		}
		window.addEventListener('beforeunload', warn)
		return () => window.removeEventListener('beforeunload', warn)
	}, [dirty, variantDirty])
	async function command(input: Command, success: string): Promise<unknown> {
		if (uncertain.current && uncertain.current !== input) {
			setError('uncertain')
			return null
		}
		setBusy(true)
		setError('')
		setNotice('')
		// Keep the exact command key after a lost response so a retry cannot create another operation.
		uncertain.current = input
		try {
			const response = await fetch(endpoint, {
				method: 'POST',
				credentials: 'same-origin',
				headers: { 'Content-Type': 'application/json' },
				body: JSON.stringify(input),
			})
			const body = (await response.json()) as { result?: unknown; error?: string }
			if (!response.ok) {
				// A server failure may follow a committed write whose acknowledgement was lost.
				// Reuse this exact command rather than issuing a new operation identity.
				if (response.status >= 500) throw new Error('uncertain-command')
				uncertain.current = null
				throw new CommandError(body.error ?? 'command', response.status === 409)
			}
			uncertain.current = null
			if (input.action === 'save') {
				setDraft(body.result as Draft)
				dirtyRef.current = false
				setDirty(false)
			}
			if (input.action === 'variant-save' || input.action === 'variant-create') {
				setVariantEdit(body.result as Variant)
				setVariantDirty(false)
			}
			// A committed command remains successful even if its subsequent status read fails.
			await refresh().catch(() => setError('loadError'))
			setNotice(success)
			return body.result ?? true
		} catch (error) {
			setError(
				error instanceof CommandError
					? error.conflict
						? 'conflict'
						: ['invalid-profile', 'invalid-variant', 'variant-references-changed'].includes(
									error.code,
								)
							? 'validationError'
							: 'commandError'
					: 'uncertain',
			)
			return null
		} finally {
			setBusy(false)
		}
	}
	async function openReview(id: string, withdrawing?: WithdrawalIntent) {
		setBusy(true)
		setError('')
		setConfirmation(null)
		try {
			const fresh = await refresh()
			const [candidate, previous] = (await Promise.all([
				request(`${endpoint}?candidate=${encodeURIComponent(id)}`),
				fresh.active.releaseKey
					? request(`${endpoint}?candidate=${encodeURIComponent(fresh.active.releaseKey)}`)
					: Promise.resolve(null),
			])) as [Candidate, Candidate | null]
			setReview({
				candidate,
				before: previous?.snapshot.content ?? null,
				generation: withdrawing?.generation ?? fresh.active.generation,
				activeKey: fresh.active.releaseKey,
			})
			setWithdrawIntent(withdrawing ?? null)
			if (withdrawing) setConfirmation('withdraw')
		} catch {
			setError('loadError')
		} finally {
			setBusy(false)
		}
	}
	const validPublic = draft ? validateProfile(draft.content, 'public') : null
	const validDraft = draft ? validateProfile(draft.content, 'draft') : null
	const variant = state?.variants.find((item) => item.id === selectedVariant)
	const selectedContent =
		variant?.sourceSnapshot.content ?? (source === 'draft' ? draft?.content : null)
	const validPrivate = selectedContent
		? validateProfile(selectedContent, 'private', exportLocale).valid
		: source === 'published' && Boolean(state?.active.releaseKey)
	const savedSource =
		source === 'published' ? Boolean(state?.active.releaseKey) : Boolean(draft && !dirty)
	const candidate = review?.candidate
	const publishable =
		candidate?.operation.kind === 'public' &&
		candidate.operation.status === 'ready' &&
		!candidate.operation.withdrawn &&
		validateProfile(candidate.snapshot.content, 'public').valid
	const candidateIsOld =
		candidate && draft && (dirty || candidate.snapshot.sourceId !== `draft:${draft.editToken}`)
	function issueLabel(path: string) {
		const language = path.includes('translations.en')
			? t('en')
			: path.includes('translations.cs')
				? t('cs')
				: t('sharedFacts')
		const editorial = PROFESSIONAL_FIELDS.find((field) => path.endsWith(field))
		const label = editorial
			? t(`editorial.${editorial.replaceAll('.', '_')}`)
			: path
					.split('.')
					.filter((part) => t.has(`fields.${part}`))
					.map((part) => t(`fields.${part}`))
					.join(' / ')
		return `${language}: ${label || t('stableId')}`
	}
	const activeRelease = state?.active.releaseKey
	return (
		<div className="professional-profile-admin">
			<h1>{t('title')}</h1>
			<p>{t('intro')}</p>
			<nav aria-label={t('sections')} className="pp-actions">
				<a href="#profile">{t('profile')}</a>
				<a href="#variants">{t('variants')}</a>
				<a href="#publication-history">{t('history')}</a>
			</nav>
			<div role="status" aria-live="polite">
				{busy ? t('working') : notice ? t(notice) : ''}
			</div>
			{error && (
				<div role="alert">
					<p>{t(error)}</p>
					{error === 'uncertain' && (
						<button
							type="button"
							disabled={busy}
							onClick={() => {
								if (uncertain.current) void command(uncertain.current, 'completed')
							}}
						>
							{t('retrySame')}
						</button>
					)}
					<button
						type="button"
						disabled={busy}
						onClick={() =>
							void refresh()
								.then(() => setNotice('refreshed'))
								.catch(() => setError('loadError'))
						}
					>
						{t('refreshStatus')}
					</button>
					{error === 'conflict' && state?.draft && (
						<details>
							<summary>{t('latestSaved')}</summary>
							<div className="pp-paired">
								{(['en', 'cs'] as const).map((locale) => (
									<div key={locale} lang={locale}>
										<h3>{t(locale)}</h3>
										<ReviewContent content={state.draft!.content} fields={['*']} locale={locale} />
									</div>
								))}
							</div>
						</details>
					)}
				</div>
			)}
			{!state ? (
				<p>{t('loading')}</p>
			) : (
				<>
					<section id="profile">
						<h2>{t('profile')}</h2>
						{!draft ? (
							<>
								<p>{t('empty')}</p>
								<button
									type="button"
									disabled={busy}
									onClick={() => void command({ action: 'seed' }, 'seeded')}
								>
									{t('seed')}
								</button>
							</>
						) : (
							<form
								onSubmit={(event) => {
									event.preventDefault()
									void command(
										{ action: 'save', content: draft.content, expectedToken: draft.editToken },
										'saved',
									)
								}}
							>
								<p role="status">{dirty ? t('unsaved') : t('savedState')}</p>
								<p>{t('saveHelp')}</p>
								{!validPublic?.valid && (
									<details>
										<summary>{t('incomplete', { count: validPublic?.issues.length ?? 0 })}</summary>
										<ul>
											{validPublic?.issues.map((issue, index) => (
												<li key={index}>{t('invalidField', { field: issueLabel(issue.path) })}</li>
											))}
										</ul>
									</details>
								)}
								{!validDraft?.valid && (
									<ul aria-label={t('validation')} role="alert">
										{validDraft?.issues.map((issue, index) => (
											<li key={`${issue.path}-${index}`}>
												{t('invalidField', { field: issueLabel(issue.path) })}
											</li>
										))}
									</ul>
								)}
								<fieldset disabled={busy}>
									<ProfileEditor
										content={draft.content}
										onChange={(content) => {
											dirtyRef.current = true
											setDirty(true)
											setDraft({ ...draft, content })
											setNotice('')
										}}
									/>
								</fieldset>
								<div className="pp-actions">
									<button type="submit" disabled={busy || !dirty || !validDraft?.valid}>
										{t('save')}
									</button>
									<button
										type="button"
										disabled={busy || !dirty}
										onClick={() => {
											if (state.draft) {
												setDraft(state.draft)
												dirtyRef.current = false
												setDirty(false)
												setError('')
											}
										}}
									>
										{t('discard')}
									</button>
									<button
										type="button"
										disabled={busy || dirty || !validPublic?.valid}
										onClick={() =>
											void command(
												{
													action: 'prepare',
													kind: 'public',
													source: 'draft',
													expectedToken: draft.editToken,
													commandKey: crypto.randomUUID(),
												},
												'prepared',
											)
										}
									>
										{t('prepare')}
									</button>
								</div>
							</form>
						)}
					</section>
					<section>
						<h2>{t('privateExport')}</h2>
						<p>{t('privateHelp')}</p>
						<label>
							{t('source')}
							<select
								value={source}
								onChange={(event) => setSource(event.target.value as 'draft' | 'published')}
							>
								<option value="draft">{t('savedDraft')}</option>
								<option value="published" disabled={!activeRelease}>
									{t('published')}
								</option>
							</select>
						</label>
						<label>
							{t('exportLocale')}
							<select
								value={exportLocale}
								onChange={(event) => setExportLocale(event.target.value as ProfileLocale)}
							>
								<option value="en">{t('en')}</option>
								<option value="cs">{t('cs')}</option>
							</select>
						</label>
						<label>
							{t('variant')}
							<select
								value={selectedVariant}
								onChange={(event) => setSelectedVariant(event.target.value)}
							>
								<option value="">{t('canonical')}</option>
								{state.variants.map((item) => (
									<option key={item.id} value={item.id}>
										{item.title}
									</option>
								))}
							</select>
						</label>
						{variant && (
							<p>
								{t('variantSource', {
									date: formatter.dateTime(new Date(variant.sourceSnapshot.issuedAt), {
										dateStyle: 'medium',
										timeStyle: 'short',
									}),
								})}
							</p>
						)}
						<button
							type="button"
							disabled={busy || !(variant || savedSource) || !validPrivate}
							onClick={() =>
								void command(
									{
										action: 'prepare',
										kind: 'private',
										source,
										locale: exportLocale,
										...(selectedVariant
											? { variantId: selectedVariant }
											: source === 'draft'
												? { expectedToken: draft?.editToken }
												: {}),
										commandKey: crypto.randomUUID(),
									},
									'exportQueued',
								)
							}
						>
							{t('export')}
						</button>
					</section>
					<section id="variants">
						<h2>{t('variants')}</h2>
						<p>{t('variantHelp')}</p>
						<button
							type="button"
							disabled={busy || !savedSource || variantDirty}
							onClick={() =>
								void command(
									{ action: 'variant-create', source, overlay: { name: t('newVariant') } },
									'variantCreated',
								)
							}
						>
							{t('createVariant')}
						</button>
						<label>
							{t('editVariant')}
							<select
								value={variantEdit?.id ?? ''}
								disabled={variantDirty}
								onChange={(event) => {
									setVariantEdit(
										state.variants.find((item) => item.id === event.target.value) ?? null,
									)
									setVariantDirty(false)
								}}
							>
								<option value="">{t('selectVariant')}</option>
								{state.variants.map((item) => (
									<option key={item.id} value={item.id}>
										{item.title}
									</option>
								))}
							</select>
						</label>
						{variantEdit && (
							<>
								<fieldset disabled={busy}>
									<VariantEditor
										variant={variantEdit}
										onChange={(overlay) => {
											setVariantEdit({ ...variantEdit, overlay })
											setVariantDirty(true)
										}}
									/>
								</fieldset>
								<div className="pp-actions">
									<button
										type="button"
										disabled={
											busy ||
											!variantDirty ||
											!validateVariant(variantEdit.overlay, variantEdit.sourceSnapshot.content)
												.valid
										}
										onClick={() =>
											void command(
												{
													action: 'variant-save',
													id: variantEdit.id,
													expectedToken: variantEdit.editToken,
													overlay: variantEdit.overlay,
												},
												'variantSaved',
											)
										}
									>
										{t('saveVariant')}
									</button>
									<button
										type="button"
										disabled={busy || !savedSource}
										onClick={() =>
											void command(
												{
													action: 'variant-save',
													id: variantEdit.id,
													expectedToken: variantEdit.editToken,
													overlay: variantEdit.overlay,
													refreshSource: source,
												},
												'variantRefreshed',
											)
										}
									>
										{t('refreshVariant')}
									</button>
									<button
										type="button"
										onClick={() => {
											setVariantEdit(
												state.variants.find((item) => item.id === variantEdit.id) ?? null,
											)
											setVariantDirty(false)
										}}
									>
										{t('discard')}
									</button>
								</div>
								<p>{t('refreshHelp')}</p>
							</>
						)}
					</section>
					<section>
						<h2>{t('operations')}</h2>
						{state.operations.length === 0 && <p>{t('noOperations')}</p>}
						<ul>
							{state.operations.map((operation) => (
								<li
									key={operation.id}
									aria-current={operation.id === activeRelease ? 'true' : undefined}
								>
									<strong>
										{t(operation.kind === 'public' ? 'publicCandidate' : 'privateExport')}
									</strong>{' '}
									— {t(`status.${operation.status}`)} —{' '}
									{formatter.dateTime(new Date(operation.created_at), {
										dateStyle: 'medium',
										timeStyle: 'short',
									})}
									{operation.locale && ` (${operation.locale.toUpperCase()})`}
									{operation.status === 'failed' && (
										<>
											<p>{t('renderFailed', { attempts: operation.attempts })}</p>
											<button
												type="button"
												disabled={busy || operation.attempts >= 3}
												onClick={() =>
													void command({ action: 'retry', id: operation.id }, 'retryQueued')
												}
											>
												{t('retry')}
											</button>
										</>
									)}
									{operation.status === 'ready' && (
										<div className="pp-actions">
											{(operation.kind === 'public'
												? (['en', 'cs'] as const)
												: [operation.locale!]
											).map((locale) => (
												<a
													key={locale}
													href={`${endpoint}/download?id=${encodeURIComponent(operation.id)}&locale=${locale}`}
												>
													{t('pdf', { locale: locale.toUpperCase() })}
												</a>
											))}
											{operation.kind === 'public' && (
												<button
													type="button"
													disabled={busy}
													onClick={() => void openReview(operation.id)}
												>
													{t('review')}
												</button>
											)}
										</div>
									)}
								</li>
							))}
						</ul>
					</section>
					{review && candidate && (
						<section aria-labelledby="review-title">
							<h2 id="review-title">{t('review')}</h2>
							<p>{t('reviewHelp')}</p>
							{candidateIsOld && <p role="status">{t('excludedChanges')}</p>}
							<p>{t('structural', { result: t(publishable ? 'valid' : 'invalid') })}</p>
							<div className="pp-actions">
								{(['en', 'cs'] as const).map((locale) => (
									<span key={locale}>
										<a
											href={`${endpoint}/download?id=${encodeURIComponent(candidate.operation.id)}&locale=${locale}`}
										>
											{t('pdf', { locale: locale.toUpperCase() })}
										</a>
										{candidate.dependencies
											.filter((item) => !item.route.includes('.pdf') && !item.route.includes('{'))
											.map((item) => (
												<a
													key={item.id}
													target="_blank"
													rel="noopener noreferrer"
													href={`/api/professional-profile/preview?candidate=${encodeURIComponent(candidate.operation.id)}&locale=${locale}&route=${encodeURIComponent(item.route === '*' ? '/' : item.route.replace(/\/\*$/, ''))}`}
												>
													{t('preview', {
														surface: t(`surfaces.${item.id}`),
														locale: locale.toUpperCase(),
													})}
												</a>
											))}
									</span>
								))}
							</div>
							{candidate.dependencies.map((dependency) => (
								<details key={dependency.id}>
									<summary>{t(`surfaces.${dependency.id}`)}</summary>
									<p>{t('impactRoute', { route: dependency.route })}</p>
									{dependency.protectedCopy.length > 0 && <p>{t('protectedWarning')}</p>}
									<div className="pp-paired">
										{(['en', 'cs'] as const).map((locale) => (
											<div key={locale} lang={locale}>
												<h3>{t(locale)}</h3>
												<h4>{t('before')}</h4>
												<ReviewContent
													content={review.before}
													fields={dependency.fields}
													locale={locale}
												/>
												<h4>{t('after')}</h4>
												<ReviewContent
													content={candidate.snapshot.content}
													fields={dependency.fields}
													locale={locale}
												/>
											</div>
										))}
									</div>
								</details>
							))}
							<div className="pp-actions">
								<button
									type="button"
									disabled={
										busy ||
										!publishable ||
										candidate.operation.ever_public ||
										activeRelease === candidate.operation.id
									}
									onClick={() => setConfirmation('publish')}
								>
									{t('publish')}
								</button>
								<button
									type="button"
									disabled={
										busy ||
										!publishable ||
										!candidate.operation.ever_public ||
										activeRelease === candidate.operation.id
									}
									onClick={() => setConfirmation('restore')}
								>
									{t('restore')}
								</button>
								{candidate.operation.ever_public && !candidate.operation.withdrawn && (
									<button
										type="button"
										disabled={busy}
										onClick={() => {
											setWithdrawIntent({
												id: candidate.operation.id,
												generation: review.generation,
												needsReplacement: candidate.operation.id === review.activeKey,
											})
											setConfirmation('withdraw')
										}}
									>
										{t('withdraw')}
									</button>
								)}
							</div>
							{confirmation && (
								<div role="group" aria-labelledby="confirm-title">
									<h3 id="confirm-title">{t(`${confirmation}Confirm`)}</h3>
									<p>{t(confirmation === 'withdraw' ? 'withdrawHelp' : 'wholeCandidate')}</p>
									{confirmation === 'withdraw' &&
										withdrawIntent?.needsReplacement &&
										candidate.operation.id === withdrawIntent.id && (
											<>
												<label>
													{t('replacement')}
													<select
														value={replacementId}
														onChange={(event) => setReplacementId(event.target.value)}
													>
														<option value="">{t('selectReplacement')}</option>
														{state.operations
															.filter(
																(item) =>
																	item.kind === 'public' &&
																	item.status === 'ready' &&
																	!item.withdrawn &&
																	item.id !== withdrawIntent.id,
															)
															.map((item) => (
																<option key={item.id} value={item.id}>
																	{formatter.dateTime(new Date(item.created_at), {
																		dateStyle: 'medium',
																		timeStyle: 'short',
																	})}
																</option>
															))}
													</select>
												</label>
												<button
													type="button"
													disabled={busy || !replacementId}
													onClick={() => void openReview(replacementId, withdrawIntent)}
												>
													{t('reviewReplacement')}
												</button>
											</>
										)}
									<div className="pp-actions">
										<button
											type="button"
											disabled={
												busy ||
												(confirmation === 'withdraw' &&
													(!withdrawIntent ||
														(withdrawIntent.needsReplacement &&
															(candidate.operation.id === withdrawIntent.id || !publishable))))
											}
											onClick={() => {
												const input: Command =
													confirmation === 'withdraw' && !withdrawIntent?.needsReplacement
														? {
																action: 'withdraw',
																id: withdrawIntent!.id,
																operationKey: crypto.randomUUID(),
																confirmed: true,
															}
														: {
																action: 'activate',
																releaseKey: candidate.operation.id,
																expectedGeneration: review.generation,
																operationKey: crypto.randomUUID(),
																confirmationHash: candidate.snapshot.contentHash,
																confirmed: true,
																mode:
																	confirmation === 'withdraw'
																		? candidate.operation.ever_public
																			? 'restore'
																			: 'publish'
																		: confirmation,
																...(confirmation === 'withdraw'
																	? { withdrawKey: withdrawIntent!.id }
																	: {}),
															}
												void command(
													input,
													confirmation === 'publish'
														? 'publishedSuccess'
														: confirmation === 'restore'
															? 'restored'
															: 'withdrawn',
												).then((result) => {
													if (result !== null) {
														setConfirmation(null)
														setReview(null)
													}
												})
											}}
										>
											{t('confirm')}
										</button>
										<button type="button" disabled={busy} onClick={() => setConfirmation(null)}>
											{t('cancel')}
										</button>
									</div>
								</div>
							)}
						</section>
					)}
					<section id="publication-history">
						<h2>{t('history')}</h2>
						{state.history.length === 0 && <p>{t('noHistory')}</p>}
						<ul>
							{state.history.map((entry) => (
								<li key={entry.id}>
									{t(`historyActions.${entry.action}`)} —{' '}
									{formatter.dateTime(new Date(entry.created_at), {
										dateStyle: 'medium',
										timeStyle: 'short',
									})}
									<button
										type="button"
										disabled={busy}
										onClick={() => void openReview(entry.release_key)}
									>
										{t('inspect')}
									</button>
								</li>
							))}
						</ul>
					</section>
				</>
			)}
		</div>
	)
}

function ReviewContent({
	content,
	fields,
	locale,
}: {
	content: ProfileContent | null
	fields: readonly string[]
	locale: ProfileLocale
}) {
	const t = useProfileTranslations()
	if (!content) return <p>{t('noPublication')}</p>
	const selectedFields = fields.includes('*')
		? PROFESSIONAL_FIELDS
		: PROFESSIONAL_FIELDS.filter((field) => fields.includes(field))
	return (
		<>
			<dl>
				{selectedFields.map((field) => (
					<div key={field}>
						<dt>{t(`editorial.${field.replaceAll('.', '_')}`)}</dt>
						<dd>{content.translations[locale].fields[field] ?? t('missing')}</dd>
					</div>
				))}
			</dl>
			{fields.some((field) => field === '*' || field in content.facts) && (
				<ProfileReviewTree
					value={{
						facts: Object.fromEntries(
							Object.entries(content.facts).filter(
								([key]) => fields.includes('*') || fields.includes(key),
							),
						),
						prose: Object.fromEntries(
							Object.entries(content.translations[locale]).filter(
								([key]) => key !== 'fields' && (fields.includes('*') || fields.includes(key)),
							),
						),
					}}
				/>
			)}
		</>
	)
}

function ProfileReviewTree({ value }: { value: unknown }) {
	const t = useProfileTranslations()
	if (value === null || value === '') return <span>{t('missing')}</span>
	if (Array.isArray(value))
		return (
			<ul>
				{value.map((entry, index) => (
					<li key={index}>
						<ProfileReviewTree value={entry} />
					</li>
				))}
			</ul>
		)
	if (typeof value === 'object')
		return (
			<dl>
				{Object.entries(value)
					.filter(([key]) => !['id', 'bulletIds'].includes(key))
					.map(([key, child]) => (
						<div key={key}>
							<dt>{t.has(`fields.${key}`) ? t(`fields.${key}`) : t(key)}</dt>
							<dd>
								<ProfileReviewTree value={child} />
							</dd>
						</div>
					))}
			</dl>
		)
	return (
		<span>
			{typeof value === 'string' && ['moreThan', 'contract', 'employee'].includes(value)
				? t(value)
				: String(value)}
		</span>
	)
}

export default function ProfessionalProfileClient({
	messages,
	initialLocale = 'en',
}: {
	messages: Messages
	initialLocale?: ProfileLocale
}) {
	const [locale, setLocale] = useState<ProfileLocale>(initialLocale)
	return (
		<NextIntlClientProvider
			locale={locale}
			timeZone="Europe/Prague"
			messages={{ professionalProfileAdmin: messages[locale] }}
		>
			<div className="professional-profile-language">
				<label>
					{locale === 'en'
						? (messages.en.interfaceLanguage as string)
						: (messages.cs.interfaceLanguage as string)}
					<select
						value={locale}
						onChange={(event) => setLocale(event.target.value as ProfileLocale)}
					>
						<option value="en">{messages[locale].en as string}</option>
						<option value="cs">{messages[locale].cs as string}</option>
					</select>
				</label>
			</div>
			<ProfileWorkspace />
		</NextIntlClientProvider>
	)
}
