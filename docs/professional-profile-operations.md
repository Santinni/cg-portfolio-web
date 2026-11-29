# Professional profile operations

## Production baseline (2026-11-28)

- Codeguy.cz serves its professional profile from Payload (`PROFILE_CONTENT_SOURCE=cms`).
  The web and PDF worker run the same immutable revision,
  `a1ba1e45cd0e7e86ace73894dff71f97c2f6942d`, deployed successfully in
  [Actions run 46136481678, attempt 2](https://github.com/Santinni/cg-portfolio-web/actions/runs/46136481678/attempts/2).
  The active bilingual publication observed after cutover started with `f88d87a9`.
  These are dated observations, not values to pin for future deployments.
- The current worker allocation is 768 MiB RAM with a 768 MiB total memory-plus-swap cap
  (no extra swap), 1 CPU, 128 PIDs and 128 MiB of disposable scratch. It has no public
  listener and runs one consumer against a read-only root filesystem.
- Admin remains SSH-only. Use the operator tunnel below and sign in with a Payload
  administrator before opening `http://127.0.0.1:3001/admin/professional-profile`.
  Do not expose admin or its management API on the public host.
- The first cutover is complete. This record does not attest that the encrypted
  off-host retrieve/decrypt/restore drill in [PO-04](decisions/production-operations.md)
  has passed. The authorized one-time decision to proceed did not change backup
  policy or grant a standing exception. Do not change backups, cron, destinations
  or key material as part of profile operations; those require separate owner direction.

```sh
ssh -N -L 127.0.0.1:3001:127.0.0.1:3000 codeguy-karel
```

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

## Publication

The deployed profile reads only the active CMS release and its artifacts. Set
`PROFILE_CONTENT_SOURCE=cms` explicitly. The application does not fall back to repository
content or static PDFs after an error. Historical PDF fixtures are test-only.

[CMS-only verification](https://github.com/Santinni/cg-portfolio-web/actions/runs/46153789853)
covers existing stable and release-pinned public URLs and the same-release publication
workflow. Isolated packaged checks confirmed that a first publication works with the paired
worker and that an unavailable database returns 503, not a static PDF. Routine content
recovery uses a compatible prior CMS publication; see the rollback procedure below.

The owner saves a draft, prepares both PDFs, reviews all affected surfaces and confirms one immutable candidate. Private variants never offer publication. Public links pin a release with `?r=`. Historic public links remain available until deliberate withdrawal; withdrawn links return 410. Replacing an active withdrawn release is one transaction. Restore reuses a previously published, compatible, non-withdrawn release and its existing PDF bytes.

## Production deployment and rollback

Release CI publishes the web image and `ghcr.io/santinni/cg-portfolio-web-pdf-worker:<full-git-sha>`
from the same source, and compares their packaged renderer digests. A failed comparison
blocks deployment. Publishing an image does not start a worker or authorize CMS cutover.

Production selects the `professional-profile` overlay on an explicitly approved CMS deploy.
The base services and limits are not changed by the overlay. The deployment uses these
owner-controlled settings; the values above describe the current verified allocation,
not defaults or authorization to resize it:

| Variable | Required decision |
| --- | --- |
| `PROFILE_WORKER_APPROVED=true` | Owner-controlled deployment gate, not evidence of backup recovery or blanket approval for future releases |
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
The deploy requires `PROFILE_CONTENT_SOURCE=cms`, the worker approval flag and explicit
capacity settings. It pulls the matching worker, runs the target release's read-only
compatibility check before replacing traffic, and persists both image references together
after success. It never changes `PROFILE_CONTENT_SOURCE` automatically.

### Subsequent CMS releases

Keep the approved source set to `cms`, stage matching web and worker images, and pause profile
publication during the compatibility check and traffic switch. Run the read-only command below
for the target pair; stop on mismatch or an unhealthy active publication. Verify the running
revision, the EN and CS CV pages, both PDF endpoints and the worker separately after deployment.
A shallow web health check alone does not exercise the worker.

For routine CMS-to-CMS rollback, the previous web must have a worker from the same commit.
Check that pair against the active publication before replacing traffic. If it is incompatible,
stop and obtain approval for a compatible content activation before retrying. Do not restore the
database or rewrite publication history automatically.

### First CMS activation (historical)

The first cutover used one immutable release in two checkpoints. The candidate web initially
served legacy content while the separately authorized worker prepared the first signed-off
EN/CS publication through SSH-only admin. With publication paused, the same release was
switched to `cms`: the paired read-only preflight ran before the original main-push
deployment job was rerun. The rerun switched the running source without changing the release SHA.
This describes that cutover, not an instruction to repeat it or bypass production or recovery
approval on any later occasion.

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
the production file. All three operations reject a missing or non-`cms` content source.
`mode` prints `cms`; `approval` also requires `PROFILE_WORKER_APPROVED=true`. The default
`preflight` checks the matching worker SHA and renderer identity, then runs the worker's
read-only active-publication compatibility check:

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
