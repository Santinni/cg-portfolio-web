import { type MigrateUpArgs, type MigrateDownArgs, sql } from '@payloadcms/db-postgres'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.execute(sql`
   CREATE TYPE "public"."enum_professional_profiles_status" AS ENUM('draft', 'published');
  CREATE TYPE "public"."enum__professional_profiles_v_version_status" AS ENUM('draft', 'published');
  CREATE TABLE "profile_operations" (
    "id" varchar PRIMARY KEY NOT NULL,
    "input_key" varchar NOT NULL,
    "kind" varchar NOT NULL,
    "locale" varchar,
    "status" varchar DEFAULT 'queued' NOT NULL,
    "attempts" integer DEFAULT 0 NOT NULL,
    "lease_token" varchar,
    "lease_until" timestamp with time zone,
    "failure" varchar,
    "ever_public" boolean DEFAULT false NOT NULL,
    "withdrawn" boolean DEFAULT false NOT NULL,
    "variant" jsonb,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "profile_operations_input_key_unique" UNIQUE("input_key"),
    CONSTRAINT "profile_operation_kind" CHECK ("profile_operations"."kind" IN ('public', 'private')),
    CONSTRAINT "profile_operation_status" CHECK ("profile_operations"."status" IN ('queued', 'running', 'ready', 'failed')),
    CONSTRAINT "profile_operation_attempts" CHECK ("profile_operations"."attempts" BETWEEN 0 AND 3)
  );

  CREATE TABLE "profile_artifacts" (
    "id" varchar PRIMARY KEY NOT NULL,
    "release_key" varchar NOT NULL,
    "locale" varchar NOT NULL,
    "content_hash" varchar NOT NULL,
    "renderer_hash" varchar NOT NULL,
    "sha256" varchar NOT NULL,
    "byte_length" integer NOT NULL,
    "bytes" "bytea" NOT NULL,
    CONSTRAINT "profile_artifact_size" CHECK ("profile_artifacts"."byte_length" > 0 AND "profile_artifacts"."byte_length" <= 2097152 AND octet_length("profile_artifacts"."bytes") = "profile_artifacts"."byte_length"),
    CONSTRAINT "profile_artifact_locale" CHECK ("profile_artifacts"."locale" IN ('en', 'cs'))
  );

  CREATE TABLE "profile_active" (
    "id" integer PRIMARY KEY NOT NULL,
    "release_key" varchar,
    "generation" integer DEFAULT 0 NOT NULL,
    CONSTRAINT "profile_active_singleton" CHECK ("profile_active"."id" = 1)
  );

  CREATE TABLE "profile_history" (
    "id" serial PRIMARY KEY NOT NULL,
    "operation_key" varchar NOT NULL,
    "release_key" varchar NOT NULL,
    "previous_key" varchar,
    "generation" integer NOT NULL,
    "actor" varchar NOT NULL,
    "action" varchar NOT NULL,
    "request_hash" text NOT NULL,
    "created_at" timestamp with time zone DEFAULT now() NOT NULL,
    CONSTRAINT "profile_history_operation_key_unique" UNIQUE("operation_key")
  );

  CREATE TABLE "profile_edit_locks" (
    "id" varchar PRIMARY KEY NOT NULL,
    "token" varchar NOT NULL
  );

  CREATE TABLE "professional_profiles" (
    "id" varchar PRIMARY KEY NOT NULL,
    "title" varchar,
    "edit_token" varchar,
    "content" jsonb,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "_status" "enum_professional_profiles_status" DEFAULT 'draft'
  );

  CREATE TABLE "_professional_profiles_v" (
    "id" serial PRIMARY KEY NOT NULL,
    "parent_id" varchar,
    "version_title" varchar,
    "version_edit_token" varchar,
    "version_content" jsonb,
    "version_updated_at" timestamp(3) with time zone,
    "version_created_at" timestamp(3) with time zone,
    "version__status" "enum__professional_profiles_v_version_status" DEFAULT 'draft',
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "latest" boolean
  );

  CREATE TABLE "profile_releases" (
    "id" varchar PRIMARY KEY NOT NULL,
    "purpose" varchar NOT NULL,
    "snapshot" jsonb NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  CREATE TABLE "cv_variants" (
    "id" varchar PRIMARY KEY NOT NULL,
    "title" varchar NOT NULL,
    "edit_token" varchar NOT NULL,
    "source_snapshot" jsonb NOT NULL,
    "overlay" jsonb NOT NULL,
    "updated_at" timestamp(3) with time zone DEFAULT now() NOT NULL,
    "created_at" timestamp(3) with time zone DEFAULT now() NOT NULL
  );

  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "professional_profiles_id" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "profile_releases_id" varchar;
  ALTER TABLE "payload_locked_documents_rels" ADD COLUMN "cv_variants_id" varchar;
  ALTER TABLE "profile_artifacts" ADD CONSTRAINT "profile_artifacts_release_key_profile_operations_id_fk" FOREIGN KEY ("release_key") REFERENCES "public"."profile_operations"("id") ON DELETE no action ON UPDATE no action;
  ALTER TABLE "profile_active" ADD CONSTRAINT "profile_active_release_key_profile_operations_id_fk" FOREIGN KEY ("release_key") REFERENCES "public"."profile_operations"("id") ON DELETE no action ON UPDATE no action;
  ALTER TABLE "profile_history" ADD CONSTRAINT "profile_history_release_key_profile_operations_id_fk" FOREIGN KEY ("release_key") REFERENCES "public"."profile_operations"("id") ON DELETE no action ON UPDATE no action;
  ALTER TABLE "_professional_profiles_v" ADD CONSTRAINT "_professional_profiles_v_parent_id_professional_profiles_id_fk" FOREIGN KEY ("parent_id") REFERENCES "public"."professional_profiles"("id") ON DELETE set null ON UPDATE no action;
  CREATE UNIQUE INDEX "profile_artifact_output" ON "profile_artifacts" USING btree ("release_key","locale");
  CREATE INDEX "professional_profiles_updated_at_idx" ON "professional_profiles" USING btree ("updated_at");
  CREATE INDEX "professional_profiles_created_at_idx" ON "professional_profiles" USING btree ("created_at");
  CREATE INDEX "professional_profiles__status_idx" ON "professional_profiles" USING btree ("_status");
  CREATE INDEX "_professional_profiles_v_parent_idx" ON "_professional_profiles_v" USING btree ("parent_id");
  CREATE INDEX "_professional_profiles_v_version_version_updated_at_idx" ON "_professional_profiles_v" USING btree ("version_updated_at");
  CREATE INDEX "_professional_profiles_v_version_version_created_at_idx" ON "_professional_profiles_v" USING btree ("version_created_at");
  CREATE INDEX "_professional_profiles_v_version_version__status_idx" ON "_professional_profiles_v" USING btree ("version__status");
  CREATE INDEX "_professional_profiles_v_created_at_idx" ON "_professional_profiles_v" USING btree ("created_at");
  CREATE INDEX "_professional_profiles_v_updated_at_idx" ON "_professional_profiles_v" USING btree ("updated_at");
  CREATE INDEX "_professional_profiles_v_latest_idx" ON "_professional_profiles_v" USING btree ("latest");
  CREATE INDEX "profile_releases_updated_at_idx" ON "profile_releases" USING btree ("updated_at");
  CREATE INDEX "profile_releases_created_at_idx" ON "profile_releases" USING btree ("created_at");
  CREATE INDEX "cv_variants_updated_at_idx" ON "cv_variants" USING btree ("updated_at");
  CREATE INDEX "cv_variants_created_at_idx" ON "cv_variants" USING btree ("created_at");
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_professional_profiles_fk" FOREIGN KEY ("professional_profiles_id") REFERENCES "public"."professional_profiles"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_profile_releases_fk" FOREIGN KEY ("profile_releases_id") REFERENCES "public"."profile_releases"("id") ON DELETE cascade ON UPDATE no action;
  ALTER TABLE "payload_locked_documents_rels" ADD CONSTRAINT "payload_locked_documents_rels_cv_variants_fk" FOREIGN KEY ("cv_variants_id") REFERENCES "public"."cv_variants"("id") ON DELETE cascade ON UPDATE no action;
  CREATE INDEX "payload_locked_documents_rels_professional_profiles_id_idx" ON "payload_locked_documents_rels" USING btree ("professional_profiles_id");
  CREATE INDEX "payload_locked_documents_rels_profile_releases_id_idx" ON "payload_locked_documents_rels" USING btree ("profile_releases_id");
  CREATE INDEX "payload_locked_documents_rels_cv_variants_id_idx" ON "payload_locked_documents_rels" USING btree ("cv_variants_id");`)
}

export async function down(_args: MigrateDownArgs): Promise<void> {
  throw new Error('Profile snapshots and PDFs are retained. Roll back compatible application code; do not drop publication history.')
}