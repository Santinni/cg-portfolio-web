import { sql } from '@payloadcms/db-postgres'
import {
	boolean,
	check,
	customType,
	integer,
	jsonb,
	pgTable,
	serial,
	text,
	timestamp,
	uniqueIndex,
	varchar,
} from '@payloadcms/db-postgres/drizzle/pg-core'

const bytea = customType<{ data: Buffer; driverData: Buffer }>({
	dataType: () => 'bytea',
})

// Explicit declarations are required: Payload's generated schema omits hook additions.
export const profileOperations = pgTable(
	'profile_operations',
	{
		id: varchar('id').primaryKey(),
		inputKey: varchar('input_key').notNull().unique(),
		requestHash: varchar('request_hash'),
		kind: varchar('kind').notNull(),
		locale: varchar('locale'),
		status: varchar('status').notNull().default('queued'),
		attempts: integer('attempts').notNull().default(0),
		leaseToken: varchar('lease_token'),
		leaseUntil: timestamp('lease_until', { withTimezone: true }),
		failure: varchar('failure'),
		everPublic: boolean('ever_public').notNull().default(false),
		withdrawn: boolean('withdrawn').notNull().default(false),
		variant: jsonb('variant'),
		createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
		updatedAt: timestamp('updated_at', { withTimezone: true }).notNull().defaultNow(),
	},
	(t) => [
		check('profile_operation_kind', sql`${t.kind} IN ('public', 'private')`),
		check('profile_operation_status', sql`${t.status} IN ('queued', 'running', 'ready', 'failed')`),
		check('profile_operation_attempts', sql`${t.attempts} BETWEEN 0 AND 3`),
	],
)

export const profileArtifacts = pgTable(
	'profile_artifacts',
	{
		id: varchar('id').primaryKey(),
		releaseKey: varchar('release_key')
			.notNull()
			.references(() => profileOperations.id),
		locale: varchar('locale').notNull(),
		contentHash: varchar('content_hash').notNull(),
		rendererHash: varchar('renderer_hash').notNull(),
		sha256: varchar('sha256').notNull(),
		byteLength: integer('byte_length').notNull(),
		bytes: bytea('bytes').notNull(),
	},
	(t) => [
		uniqueIndex('profile_artifact_output').on(t.releaseKey, t.locale),
		check(
			'profile_artifact_size',
			sql`${t.byteLength} > 0 AND ${t.byteLength} <= 2097152 AND octet_length(${t.bytes}) = ${t.byteLength}`,
		),
		check('profile_artifact_locale', sql`${t.locale} IN ('en', 'cs')`),
	],
)

export const profileActive = pgTable(
	'profile_active',
	{
		id: integer('id').primaryKey(),
		releaseKey: varchar('release_key').references(() => profileOperations.id),
		generation: integer('generation').notNull().default(0),
	},
	(t) => [check('profile_active_singleton', sql`${t.id} = 1`)],
)

export const profileHistory = pgTable('profile_history', {
	id: serial('id').primaryKey(),
	operationKey: varchar('operation_key').notNull().unique(),
	releaseKey: varchar('release_key')
		.notNull()
		.references(() => profileOperations.id),
	previousKey: varchar('previous_key'),
	generation: integer('generation').notNull(),
	actor: varchar('actor').notNull(),
	action: varchar('action').notNull(),
	requestHash: text('request_hash').notNull(),
	createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
})

export const profileEditLocks = pgTable('profile_edit_locks', {
	id: varchar('id').primaryKey(),
	token: varchar('token').notNull(),
})

export const professionalTables = {
	profileOperations,
	profileArtifacts,
	profileActive,
	profileHistory,
	profileEditLocks,
}
