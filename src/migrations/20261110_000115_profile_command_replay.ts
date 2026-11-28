import { type MigrateUpArgs, type MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   ALTER TABLE "profile_operations" ADD COLUMN "request_hash" varchar;`)
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  throw new Error('Command replay identities are retained for safe retries. Roll back compatible application code instead.')
}
