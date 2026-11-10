import { z } from 'zod'
import { requireProfileAdmin } from '@/lib/professional-profile/auth'
import { ProfileCommands } from '@/lib/professional-profile/commands'
import { privateHeaders, profileErrorResponse, readCommand } from '@/lib/professional-profile/http'
import { rendererDigest } from '@/lib/professional-profile/manifest'
import { PROFESSIONAL_DEPENDENCIES } from '@/lib/professional-profile/dependencies'
import { ProfileError } from '@/lib/professional-profile/errors'

export const dynamic = 'force-dynamic'
const key = z.string().uuid()
const source = z.enum(['draft', 'published'])
const commandSchema = z.discriminatedUnion('action', [
	z.object({ action: z.literal('seed') }).strict(),
	z.object({ action: z.literal('save'), content: z.unknown(), expectedToken: key }).strict(),
	z
		.object({
			action: z.literal('prepare'),
			kind: z.enum(['public', 'private']),
			source,
			locale: z.enum(['en', 'cs']).optional(),
			variantId: key.optional(),
			commandKey: key,
			expectedToken: key.optional(),
		})
		.strict(),
	z.object({ action: z.literal('retry'), id: key }).strict(),
	z.object({ action: z.literal('variant-create'), source, overlay: z.unknown() }).strict(),
	z
		.object({
			action: z.literal('variant-save'),
			id: key,
			expectedToken: key,
			overlay: z.unknown(),
			refreshSource: source.optional(),
		})
		.strict(),
	z
		.object({
			action: z.literal('activate'),
			releaseKey: key,
			expectedGeneration: z.number().int().nonnegative(),
			operationKey: key,
			confirmationHash: z.string().regex(/^[a-f0-9]{64}$/),
			confirmed: z.literal(true),
			mode: z.enum(['publish', 'restore']),
			withdrawKey: key.optional(),
		})
		.strict(),
	z
		.object({
			action: z.literal('withdraw'),
			id: key,
			operationKey: key,
			confirmed: z.literal(true),
		})
		.strict(),
])

export async function GET(request: Request) {
	try {
		const { payload, user } = await requireProfileAdmin(request.headers)
		const commands = new ProfileCommands(payload)
		const candidate = new URL(request.url).searchParams.get('candidate')
		if (candidate) {
			if (!key.safeParse(candidate).success) throw new ProfileError('not-found', 404)
			return Response.json(
				{
					operation: await commands.repository.operation(candidate),
					snapshot: await commands.repository.snapshot(candidate),
					dependencies: PROFESSIONAL_DEPENDENCIES,
				},
				{ headers: privateHeaders },
			)
		}
		let draft = null
		try {
			draft = await commands.draft()
		} catch (error) {
			if ((error as { status?: number }).status !== 404) throw error
		}
		const [active, operations, history, variants] = await Promise.all([
			commands.repository.active(),
			commands.repository.list(),
			commands.repository.history(),
			payload.find({
				collection: 'cv-variants',
				limit: 100,
				depth: 0,
				overrideAccess: false,
				user,
			}),
		])
		return Response.json(
			{
				draft,
				active,
				operations,
				history,
				variants: variants.docs,
				dependencies: PROFESSIONAL_DEPENDENCIES,
			},
			{ headers: privateHeaders },
		)
	} catch (error) {
		return profileErrorResponse(error)
	}
}

export async function POST(request: Request) {
	try {
		const { payload, user } = await requireProfileAdmin(request.headers)
		const parsed = commandSchema.safeParse(await readCommand(request))
		if (!parsed.success) throw new ProfileError('invalid-request')
		const input = parsed.data
		const commands = new ProfileCommands(payload)
		let result: unknown
		switch (input.action) {
			case 'seed':
				result = await commands.seed()
				break
			case 'save':
				result = await commands.save(input.content, input.expectedToken)
				break
			case 'prepare':
				result = await commands.prepare({ ...input, rendererHash: await rendererDigest() })
				break
			case 'retry':
				result = await commands.repository.retry(input.id)
				break
			case 'variant-create':
				result = await commands.createVariant({ ...input, rendererHash: await rendererDigest() })
				break
			case 'variant-save':
				result = await commands.updateVariant({ ...input, rendererHash: await rendererDigest() })
				break
			case 'activate':
				result = await commands.repository.activate({
					releaseKey: input.releaseKey,
					expectedGeneration: input.expectedGeneration,
					operationKey: input.operationKey,
					confirmationHash: input.confirmationHash,
					rendererHash: await rendererDigest(),
					action: input.mode,
					actor: String(user.id),
					withdrawKey: input.withdrawKey,
				})
				break
			case 'withdraw':
				result = await commands.repository.withdraw(input.id, String(user.id), input.operationKey)
				break
		}
		return Response.json({ result: result ?? null }, { headers: privateHeaders })
	} catch (error) {
		return profileErrorResponse(error)
	}
}
