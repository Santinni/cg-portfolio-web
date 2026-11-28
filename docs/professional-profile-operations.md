# Professional profile operations

Status: implementation locally verified; production enablement gates remain outstanding and production remains in legacy mode.

## Local development and migration

Automatic schema push is disabled. Use explicit Payload migrations; custom Drizzle declarations are registered in `src/lib/professional-profile/tables.ts` and are not supplied by `generate:db-schema`.

```sh
docker compose -p cg-profile-test -f compose.profile-test.yaml up -d --wait
# Set DATABASE_URI to the isolated profile_test service before migration or tests.
pnpm payload migrate
pnpm profile:seed:dry-run
pnpm profile:seed
pnpm test:profile
```

The integration command refuses arbitrary databases; it requires local port 55439 and database `profile_test`. It clears only its profile fixtures. Do not run it while a browser proof uses the same test data. Always supply `-p`; an existing `.env` can otherwise override the Compose project name.

Seed creates or preserves a draft and never publishes. Review the paired languages in `/admin/professional-profile`. Only administrators can use this workspace, its command endpoints, raw collections and Payload version history.

## Worker and renderer compatibility

Build the web and renderer images from the same source revision. The web reads the packaged renderer manifest; it does not import or launch Chromium. The worker checks the candidate's frozen manifest before rendering. Templates, labels, mapping, tokens, fonts and pinned runtime contribute to the digest.

```sh
docker build -f Dockerfile.pdf-worker -t cg-profile-worker:local .
docker compose -p cg-profile-test -f compose.profile-test.yaml -f compose.profile-worker.yaml up --build worker
```

`compose.profile-worker.yaml` is a **local proof overlay**, not production authorization or a measured production allocation. One worker claims one durable operation at a time. Public preparation renders EN then CS and stores the pair atomically; private exports render only the requested language. The web never runs jobs automatically and generic HTTP job-run access is denied.

Failures keep the previous public release. Retry allows at most three attempts; incompatible renderer jobs require a fresh preparation. A lost HTTP response is reconciled by retrying the original operation key. Saving a newer draft does not change an existing candidate.

## Publication and temporary source mode

`PROFILE_CONTENT_SOURCE=legacy` is the temporary default. It serves the packaged legacy PDF bytes at the established URLs without profile DB reads. `cms` reads only the active release and its artifacts; it never falls back to repository data after an error.

The owner saves a draft, prepares both PDFs, reviews all affected surfaces and confirms one immutable candidate. Private variants never offer publication. Public links pin a release with `?r=`. Historic public links remain available until deliberate withdrawal; withdrawn links return 410. Replacing an active withdrawn release is one transaction. Restore reuses a previously published, compatible, non-withdrawn release and its existing PDF bytes.

Before CMS cutover, require: a ready reviewed bilingual release; final browser/visual gates; measured shared-host headroom and approved worker limits; a successful encrypted off-host restore drill; a compatible application rollback target; and separate deployment authorization. After verified cutover, remove the temporary legacy source/assets and production static editorial dependencies. Until then the live implementation plan remains.

## Prepared production wiring and owner enablement

Release CI publishes the web image and `ghcr.io/santinni/cg-portfolio-web-pdf-worker:<full-git-sha>`
from the same source, and compares their packaged renderer digests. A failed comparison
blocks deployment. Publishing an image does not start a worker or authorize CMS cutover.

The default `compose.yaml` and its existing service limits remain unchanged. The separate
`compose.profile-production.yaml` is selected only for an explicitly approved CMS deployment.
Before enabling it, record the host measurements and accepted limits in PO-03, complete the
actual remote restore drill in PO-04, obtain first bilingual approval, and authorize deployment.
Then supply these owner-controlled values in the application environment file:

| Variable | Required decision |
| --- | --- |
| `PROFILE_WORKER_APPROVED=true` | Capacity, recovery and cutover gates completed by the owner |
| `PROFILE_WORKER_IMAGE` | Immutable worker SHA paired with the current/rollback web image |
| `PROFILE_WORKER_MEMORY_LIMIT` | Accepted memory ceiling |
| `PROFILE_WORKER_MEMSWAP_LIMIT` | Accepted total memory plus swap ceiling |
| `PROFILE_WORKER_CPUS` | Accepted CPU ceiling |
| `PROFILE_WORKER_PIDS_LIMIT` | Accepted PID ceiling |
| `PROFILE_WORKER_TMPFS_BYTES` | Accepted disposable scratch allocation |

There are deliberately no production capacity defaults. Do not copy the isolated benchmark's
limits without reconciling simultaneous web traffic and the other stacks. The worker exposes
no ports, uses a read-only root and disposable scratch, and has one supervised consumer.
No remote credentials or decryption keys enter this overlay.

The deployment parses the environment through Compose; it never executes `.env` as shell.
Legacy mode selects neither the worker profile nor its required variables. CMS mode requires
the approval flag and explicit capacity settings, pulls the matching worker, runs the target
release's read-only compatibility check before replacing traffic, and persists both image
references together after success. It never changes `PROFILE_CONTENT_SOURCE` automatically.

For the first CMS deployment, retain an explicit previous worker SHA paired with the previous
web image even if that worker has not run yet. Without a known pair, automated rollback stops.
Rollback verifies the previous release code against the active publication before replacing any
containers. If it is incompatible, deliberately activate a compatible complete release and
repeat the check; do not restore the database or rewrite publication history automatically.

The packaged operations entrypoint lives in the worker image, which carries the CLI dependencies;
the web standalone remains minimal. The helper requires the web and worker to carry the same
full 40-character Git SHA tag and matching valid packaged renderer digests before invoking
the worker's target-release code. Mode/approval checks and legacy rollback use inline web Node
without CLI imports or DB reads. Run migrations as a separate owner-authorized operation before
a CMS deployment that requires new tables. Preflight does not migrate, start the consumer or
render PDFs:

```sh
# Run from the existing project directory; TARGET_WORKER_IMAGE is the intended paired SHA.
# This one-time command does not publish ports or start dependencies.
APP_IMAGE="$TARGET_WORKER_IMAGE" docker compose --env-file .env -f compose.yaml run --rm -T --no-deps \
  --entrypoint node app tools/profile-ops.bundle.mjs migrate

# Verifies both target images, then runs paired worker code with read-only DB transactions.
sh ./profile-preflight.sh "$TARGET_WEB_IMAGE" /opt/codeguy/.env /opt/codeguy/compose.yaml \
  preflight "$TARGET_WORKER_IMAGE"

# Isolated recovery environment only; verify every stored snapshot and artifact.
APP_IMAGE="$TARGET_WORKER_IMAGE" APP_ENV_FILE="$RESTORE_ENV_FILE" \
  docker compose -p codeguy-profile-restore --env-file "$RESTORE_ENV_FILE" -f compose.yaml \
  run --rm -T --no-deps --entrypoint node app tools/profile-ops.bundle.mjs verify

# Only after the owner enablement gates above; normal deployment manages the same profile.
docker compose --env-file .env -f compose.yaml -f compose.profile-production.yaml \
  --profile professional-profile up -d profile-worker
```

For a local guard check, use a disposable environment file and the isolated test stack, never
the production file. `mode` prints only the validated enum; `approval` rejects an unapproved
CMS environment. Default `preflight` skips legacy without importing the bundle, rejects an
invalid mode, and fails closed for missing/mismatched worker images or renderer identities:

```sh
shellcheck deploy/profile-preflight.sh deploy/backup.sh deploy/backup-offhost.sh
sh deploy/profile-preflight.sh "$LOCAL_WEB_IMAGE" "$LOCAL_ENV_FILE" "$LOCAL_COMPOSE_FILE" mode
sh deploy/profile-preflight.sh "$LOCAL_WEB_IMAGE" "$LOCAL_ENV_FILE" "$LOCAL_COMPOSE_FILE" approval
sh deploy/profile-preflight.sh "$LOCAL_WEB_IMAGE" "$LOCAL_ENV_FILE" "$LOCAL_COMPOSE_FILE" \
  preflight "$LOCAL_WORKER_IMAGE"
```

## Backup and restore

PDFs use ordinary bounded PostgreSQL `bytea` rows, so the same consistent custom-format `pg_dump` includes snapshots, the active pointer, history and PDF bytes. Existing media backups remain separate.

The owner provisions `age`, `rclone`, an encryption public-recipient file and a configured remote outside the repository. Configure `BACKUP_AGE_RECIPIENTS_FILE` and `BACKUP_REMOTE` in the manually installed backup invocation. Keep the decryption key outside the VPS and outside the repository. `deploy/backup-offhost.sh` encrypts the completed dump before transfer and performs a byte comparison against the stored encrypted object. No plaintext dump is sent by that script. Provisioning or copying to an actual remote is an owner operation; no destination is assumed.

`backup.sh` checks the explicit host environment, the configured `.env` source mode and then the running app. A stopped CMS app does not relax the off-host requirement. CMS mode without a configured off-host destination fails visibly. The deployment installs the scripts and warns about missing cron; it does not edit cron.

For a recovery drill, retrieve an encrypted dump from the configured destination, decrypt it outside production, restore it into an isolated PostgreSQL 15 database, and run:

```sh
# DATABASE_URI and PAYLOAD_SECRET must target the isolated restore environment.
pnpm profile:verify
```

The verifier checks supported snapshot schemas, content and artifact hashes, active/prior references, complete PDF sets, and private/withdrawn collection access. Follow it with authenticated/anonymous HTTP checks against an isolated application using that restored DB. Log counts and checks, never CV text or credentials. Remove only the drill's own temporary files and database afterward.

Do not restore a database automatically during application rollback. Profile migrations are additive and their down operations deliberately refuse to erase snapshots or idempotency identities. Before rolling code back, activate a complete release that the target application schema supports and run the paired-target-image preflight described above. This read-only gate verifies the active schema and complete matching PDF pair; an unpublished future-schema candidate does not prevent a compatible rollback. Full `profile:verify` intentionally checks all stored snapshots during recovery. Keep publication paused during the preflight/traffic switch and deploy the compatible code through the normal release process.

CLI references: [age encryption options](https://github.com/FiloSottile/age#usage), [rclone byte verification](https://rclone.org/commands/rclone_check/).
