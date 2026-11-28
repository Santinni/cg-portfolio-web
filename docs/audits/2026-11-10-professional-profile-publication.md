# Professional profile publication verification

Date: 2026-11-10

Implementation baseline: `29896d1` on `feat/professional-profile-publication`

Status: local implementation evidence; no production deployment or host capacity measurement.

## Persistence

The isolated `cg-profile-test` Compose project uses PostgreSQL 15, tmpfs storage and host port 55439. No development or production database was used. Always pass `-p cg-profile-test`: the local `.env` can override a Compose file's project name.

The initial schema and additive professional-profile migration applied successfully. A second `migrate:create preservation_check --skip-empty` completed without producing a migration, including the explicit custom tables. Automatic schema push is disabled.

Ten real-Postgres integration scenarios passed after the request-identity migration: draft-only idempotent seed; one winner in simultaneous stale-token saves; denied anonymous/wrong-role collection and version reads and bypass writes; frozen duplicate preparation and incomplete-pair rejection; one winner in simultaneous activation with idempotent replay; historical download, restore without generation and withdrawal returning 410; corruption/renderer/review rejection preserving the active release; expired-lease recovery rejecting late completion and a fourth attempt; reconciliation after a lost response and a newer draft; active-only compatibility that ignores unpublished future schemas while rejecting corrupt PDF headers. A second final `migrate:create preservation_check --skip-empty` produced no migration files.

## Renderer and worker

Pinned runtime: Node 24.18.0, ICU 78.3, Linux x64, Playwright 1.62.0, Chromium revision 1234. Renderer benchmark image manifest: `14d926ba206f3ba22d8cfde357bf0e9f43283308875ba49093c12dd5f6019ddb`; measured renderer digest: `155d97931f6b89e1896703fcb6fbe8f507d16cbc4d3c17155ba6f001d05abf40`. Later source/catalog changes require a new manifest and final rebuild; these identifiers describe the measured inputs.

Limits: 512 MiB memory with the same total memory/swap limit, one CPU, read-only root, 128 MiB scratch tmpfs, no network for renderer-only measurements. Public pair runs sequentially. Canonical input includes all 11 roles. The representative long private input repeats each existing paragraph and bullet twice and adds two highlights (32,225 bytes EN / 33,991 bytes CS).

| Render | Elapsed | PDF bytes | Pages |
| --- | ---: | ---: | ---: |
| First EN | 3,661 ms | 199,905 | 3 |
| First CS | 1,923 ms | 241,560 | 3 |
| Warm EN | 1,835 ms | 199,905 | 3 |
| Warm CS | 1,820 ms | 241,560 | 3 |
| Long EN variant | 1,746 ms | 218,562 | 4 |
| Long CS variant | 1,831 ms | 262,444 | 4 |

Sampled cgroup usage peaked at 227,549,184 bytes in the final isolated renderer run. An earlier cold-cache run reached 478,724,096 bytes. These are aggregate sampled memory values including file cache; they do not establish spare capacity on the shared production VPS.

Cancellation with six active Chromium processes at 1,100 ms settled at 1,230 ms, leaving zero active Chromium processes and zero scratch directories. The initial process-group-only cleanup failed to kill separately grouped Chromium descendants; the corrected implementation explicitly handles the browser process tree.

Tagged A4, Inter font descriptors and Czech diacritics text extraction passed. All 14 canonical/long-input pages were visually inspected without overlap or clipping. This is a representative long input, not proof that every structurally permitted maximum-length profile will fit; oversize/timeout remain explicit operation failures.

Actual worker-to-Postgres execution at 512 MiB/one CPU stored one matching EN/CS public pair and one CS-only private PDF while English paragraphs were incomplete. Each completed on attempt one. Aggregate sampled memory reached 302,002,176 bytes (baseline 99,803,136 bytes including Payload initialization). These jobs did not change the active publication. The supervised process initialized against the isolated DB and exited zero after SIGTERM, with no OOM.

## Request-time rendering and navigation

A Next.js 16.2.11 production build passed with `PROFILE_CONTENT_SOURCE=cms` and an unreachable local profile database URI (port 1). Compilation, TypeScript and all 30 prerender entries completed without initializing or querying the professional-profile database. Public leaves are request-time routes.

Production output at local port 3100 showed one main and one footer for CV → Work → nested Work → Insights → Back, with matching release markers. After a controlled activation following CV prefetch, the CV name, author metadata, footer and pinned PDF URL all used the newly active release. Separate English root layouts cause a full reload for some transitions; this was observed rather than misreported as client navigation. The later matched-image verification below also passed Czech same-root navigation and the final identity templates.

The proof exposed a framework interaction: the dynamic prerender manifest has no finite dynamic-route entries, so `generateStaticParams` plus `dynamicParams=false` alone no longer rejects every invalid locale/Work path before the localized tree. The static-route preflight now sends rejected paths to the independent global 404. The final source build passed 12 unknown/encoded/dotted production cases with genuine 404, noindex, correct raw document language, branded main and no footer. Assets and metadata handlers remain 200; `/api/health` retains its 60-request limit; `/apiary` is a public 404. English normalization preserves query parameters, and Czech article redirects do not claim Czech hreflang. The documented dynamic-article exception is not widened.

A separate production runtime at port 3101 used an unreachable DB, leaving the shared proof DB untouched. CV streamed HTTP 200 then rendered the localized error boundary: one main, no footer, no raw DB error, no legacy content fallback. Its title was empty. PDF returned 503. The independent Czech global 404 still returned 404 with `lang="cs"`. This records actual streaming behavior rather than claiming an HTTP 503 from a React boundary.

Actual admin browser verification exposed standalone URL reconstruction: the request URL used the listening hostname while the browser used the tunnel's host. The origin check and preview redirect now preserve browser authority, with negative tests for foreign/forwarded hosts. A process-wide internal write symbol also replaces separate bundle-local symbols so Payload hooks and command bundles share the same capability; JSON/REST/GraphQL cannot supply that symbol. The matched-image browser rerun passed actual saves, private exports and publication.

## Matched CMS browser verification

The final matched app and worker expose renderer digest `7233581f5e868f2edeccb0d3c643968881836b213b004f2dc4ffc56b5f81ad22`. The app image built and prerendered all 30 entries successfully. Final image identities are web `12b061386f80ede6cef6a8aca7be71474021c071ef2967e12c8a89baedcc499c` and worker `7769dc9f3315a05376028ed6fdca0507e57f28aeb063bdda475eb5b578967517`. Their reported image sizes are 128,471,626 and 1,350,164,961 bytes. Production disk headroom must include retained rollback artifacts; these sizes do not justify broader image pruning. The isolated stack uses PostgreSQL 15, real sequential PDF rendering and synthetic article/media fixtures in shared disposable RAM storage; it does not use host media or production data.

All **20 publication scenarios passed** across Chromium, Firefox, WebKit and mobile Chrome. The final image rerun combined them with 32 metadata cases: **52/52 passed in 3.4 minutes**, with retries disabled. Coverage includes paired draft editing and saving; unchanged public content before confirmation; private Czech export and anonymous denial; frozen bilingual web previews retaining browser authority/authentication; real EN/CS PDFs; one publish confirmation; new draft changes excluded from a prepared candidate; restore history and exact prior PDF byte identity. Canonical name, role, location, email and mapped prose changed across declared public consumers and metadata, while article authorship remained editorial. Raw/hydrated page checks rejected phone fields and discarded editorial text. Czech same-root navigation and Back preserved coherent publication markers. Admin copy explicitly discloses that phone details appear in public PDF downloads while remaining excluded from web pages.

Anonymous and author/publisher REST/version/command access was rejected. `/api/graphql` is not mounted in the existing application: measured requests returned 404 with a message-only envelope and no profile data. The test records that boundary; it does not claim a mounted GraphQL resolver ACL test or introduce a global GraphQL disable.

The full unit/component suite passed **374 tests**, separate editorial/security tests passed **17**, and final real-Postgres integration passed **10**. Final targeted translation and admin tests passed after the copy corrections. Typecheck and formatting passed. Lint exited zero with three existing parity-test unused-variable warnings and two unused migration-argument warnings in source files. Four duplicate warnings came from local generated worker/operations bundles; those build outputs are now explicitly excluded alongside the existing generated artifacts.

The complete pinned legacy run finished in 16.7 minutes with **799 passed, 40 skipped and four failures**. All four failures were one Czech booking metadata sentence across the four projects. Its approved wording was restored using the existing instrumental name field; expected SEO assertions were not weakened. The final image then passed **32/32 legacy metadata cases** in 40.6 seconds, and the CMS 52-case rerun above also passed. The skips are conditional fixture/device coverage, not unreported passes. The complete run includes the required Chromium production/parity coverage; that coverage was not redundantly repeated wholesale after a metadata-only correction.

## Concurrent publication consistency

Controlled consistency proof ran four concurrent readers over English/Czech CV while eight domain-command activations alternated two complete real publications. All **60 responses** had matching main/footer release markers, author metadata, visible name and pinned PDF URL; both releases were observed. The original active release and draft were restored afterward. This is coherence evidence, not a production throughput benchmark.

## Local response-time comparison

Measured 2026-11-10 00:59:02 UTC against archived baseline commit `29896d1` (image `b79cbdcb4d94b64e511d83351a530afcbb41bc62a1c71f024c1212c61cb664cb`) and CMS image `139edc3d6711c36b5e3ae6679a895007d881640748424901a21c9ae36c0fd96d`. Both application containers had 1 GiB / 1.5 CPU / 256 PID limits. The CMS connection confirmed PostgreSQL `default_transaction_read_only=on`; no fixture data changed.

Three warm-ups preceded 30 serial alternating samples per route/variant, timing complete HTML response consumption over the same Docker bridge. All 272 requests returned 200, English document language and canonical identity; the CMS release remained fixed and neither container was OOM-killed.

| Route | Baseline p50 / p95 | CMS p50 / p95 | Median increase |
| --- | ---: | ---: | ---: |
| Home | 10.59 / 14.85 ms | 34.10 / 62.85 ms | 23.51 ms |
| CV | 34.90 / 53.52 ms | 38.24 / 71.85 ms | 3.34 ms |
| Work | 9.66 / 21.80 ms | 23.64 / 61.24 ms | 13.98 ms |
| Booking | 9.70 / 17.86 ms | 25.99 / 51.97 ms | 16.29 ms |

The first Home request after fresh application processes took 190.57 ms baseline versus 675.85 ms CMS, including first Payload use. First-route CV/Work/booking requests were 251.62/31.12/26.71 ms baseline and 99.88/102.03/41.24 ms CMS. Only Home is a first-application request; database caches were warm. Static Home/Work/booking become request-rendered, so there is a measured cost rather than zero regression. These local results do not establish production latency, concurrent-load performance or shared-host headroom. Owned comparison containers, archive and image were removed after the measurements.

## Approved visual sources

Read-only inspection on 2026-11-10 verified file `cs38WzlXKY9xfDYBinoKel` against the decision inventory. Runtime comparison follows the source inventory below.

| Surface | Inspected nodes | Current-source constraint |
| --- | --- | --- |
| CV light 1440 / 768 / 390 | `124:369`, `132:399`, `131:593` | Gutter 120/48/20; block padding 96/72/64; gap 32; name 64/68 bold |
| CV dark 1440 / 390 | `136:190`, `136:283` | Corresponding geometry verified; no approved dark-768 frame exists |
| Footer, both themes 1440 / 768 / 390 | `272:56/57/58`, `276:185/206/227` | Heights 316/276/556; block padding 48/32/32; widths 1185/672/350 |
| Home hero | Set `286:3362`, six variants | Heights 785/648/855 in both themes |
| Home Experience snapshot | `286:2504`, `286:2506` | Height 565; block padding 104; inline padding 120; gap 32 |
| Experience light 1440 / 768 / 390 | `7:192`, `7:333`, `8:43` | Older prose is not current copy authority; use geometry context |
| Download Action | Set `122:181`, ten variants | Height 52; compact width 52; reference expanded width 172; radius 4; gap 8; inline padding 20 |
| Booking | None, per BK-02 | Runtime/token/keyboard verification only; no Figma parity claim |

The retired distinct-public-profiles note in Figma must not return. CV-05 explicitly accepts shipped 16px contact gaps instead of the frame's 12px and the recorded 24px download glyph override. CV frames have no footer; its canonical component is the reference.

The rebuilt CMS application passed **76 pinned Chromium checks**, with retries disabled and no snapshot updates: 54 visual/contact/footer/booking cases, 19 CV geometry/contact/focus/hover/reduced-motion/PDF cases, and three native-download/Czech-touch-label cases. All 12 EN/CS × light/dark × 1440/768/390 CV contact-region baselines and the whole English light desktop baseline passed unchanged. The natural Czech accessible name was preserved through the canonical genitive field. Four initial geometry failures measured hidden streamed content during loading; explicit visible-content waits corrected the test readiness without changing expected pixels.

A supplemental same-runtime matrix measured 36 CV/Contact/Booking route renders across those 12 combinations. Main and footer had the same release; footer heights were 316/276/556px with block padding 48/32/32px, matching the inspected canonical component. CV name typography was 64/68px, contact rows 1/1/2, and Download Action height/radius/glyph were 52/4/24px. No visible overflow was observed. Contact alignment, real keyboard focus, reduced motion and booking fallback/lazy loading passed. Real release-pinned PDF GET and HEAD checks verified MIME, signature, length, nosniff and no-store. Representative desktop and Czech dark mobile screenshots were inspected. No approved dark-tablet CV frame or booking route frame exists, so those combinations establish runtime/baseline coverage rather than a new Figma page-parity claim. Disposable screenshots and scripts were removed after recording these results.

## Remaining release evidence

Local recovery proof: a custom-format dump of the isolated database was encrypted with a temporary age key, copied and byte-checked using rclone against a local test destination, decrypted, compared to the original and restored into the separate `profile_restore` database. The recovery verifier passed with 7 releases, 11 artifacts, 1,128,599 PDF bytes and active generation 4, including private/withdrawn access checks. Both backup scripts passed shellcheck. This proves the local encryption/restore path, **not** an actual off-host copy or retrieval from the owner's destination.

Independent review identified and corrected explicit version-history authorization, inherited-property identifier traversal, original-request reconciliation after a draft changed, immutable withdrawal intent under concurrent publication, and preserving idempotency keys following HTTP 5xx. Focused regression tests and the integrated CMS browser run cover these changes.

Packaged operations were exercised in the real worker image with a read-only root, 512 MiB memory/total-swap ceiling and disposable scratch. Compatible active publication passed; unsupported schema, corrupt PDF hash and empty database were rejected. The empty DB still had zero public tables afterward. The full recovery command passed the seven-release/eleven-artifact fixture above. Explicit migration populated a separate empty DB, while a simulated dev-push migration record was rejected without prompting. The database-drop environment flag was rejected before any connection. The preflight uses read-only PostgreSQL connections, disables automatic migration/database creation and has bounded connection/query waits.

The actual deployment helper accepted an equal-SHA, equal-manifest web/worker pair, skipped legacy with an unreachable DB and no worker, and rejected differing SHA tags and a deliberately modified renderer manifest. The worker carries the operations dependencies and runs the exact target release's code; the web does not acquire a second operations dependency tree. Mocked negative branches and shellcheck also passed. CI runs packaged preflight against the synthetic complete publication before browser fixtures become ready. These are local helper/compatibility checks, not a production traffic-switch or two-revision rollback rehearsal.

Remaining gates: provision the actual off-host destination and retrieve/restore its encrypted backup; measure shared-host CPU/memory/disk headroom and approve worker allocation; approve the first bilingual publication; authorize and perform deployment/cutover and its compatible rollback rehearsal; then remove the temporary legacy source/assets and obsolete production editorial duplicates. No production source switch or deployment has occurred.
