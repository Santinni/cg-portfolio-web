import type {
	ProfileContent,
	ProfileSnapshot,
	ProfileVariant,
} from '@/lib/professional-profile/schema'

export type Draft = { content: ProfileContent; editToken: string }
export type Operation = {
	id: string
	kind: 'public' | 'private'
	locale: 'en' | 'cs' | null
	status: 'queued' | 'running' | 'ready' | 'failed'
	attempts: number
	failure: string | null
	ever_public: boolean
	withdrawn: boolean
	created_at: string
}
export type Variant = {
	id: string
	title: string
	editToken: string
	sourceSnapshot: ProfileSnapshot
	overlay: ProfileVariant
}
export type Dependency = {
	id: string
	route: string
	fields: readonly string[]
	protectedCopy: readonly string[]
}
export type AdminState = {
	draft: Draft | null
	active: { releaseKey: string | null; generation: number }
	operations: Operation[]
	variants: Variant[]
	history: {
		id: number
		release_key: string
		previous_key: string | null
		action: string
		created_at: string
		generation: number
	}[]
	dependencies: Dependency[]
}
export type Candidate = {
	operation: Operation
	snapshot: ProfileSnapshot
	dependencies: Dependency[]
}
export const endpoint = '/api/professional-profile'
