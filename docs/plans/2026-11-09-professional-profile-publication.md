# Professional profile editing and CV publication
Status: provisional

Date: 2026-11-09

Planning baseline: `4e730f8260b12e46a4945676b34f3c41f571a53a`

Scope: implementation authorized on 2026-11-10. Merge and production deployment remain separate owner actions.

## Execution status — 2026-11-10

Implementation baseline is `29896d1` from current `dev`, preserving the intervening software-engineering positioning and expanded CLI variants/cover letters.

- M1 contracts and governance are implemented; paired content validation and the phone-free public projection have focused passing tests.
- M2 real-Postgres transactions, clean/upgrade migrations, a no-op generated migration, request-time production build, actual navigation and the bounded renderer have been exercised. The dynamic-rendering 404 regression is corrected. Matched-image navigation, concurrent publication coherence and local baseline-versus-CMS response timings are recorded.
- M3–M5 persistence/commands and M4 worker code exist. Real PostgreSQL tests pass for concurrent saves/publication, idempotency, atomic PDF pairs and restore/withdrawal; actual public/private PDF jobs have completed in the bounded worker.
- M6 mapped public content, contacts, metadata, request-pinned previews and footer integration are implemented and verified across all four browsers. The public client provider contains only required static UI namespaces, and a bounded public DTO cache never caches the active pointer. Existing visual baselines pass unchanged.
- M7 admin workflow is implemented and verified, including paired save, private export, immutable review, keyboard publication and restoration of exact prior PDF bytes.
- M8 encrypted-copy support, isolated recovery verification, immutable web/worker artifact pairing, conditional production wiring and read-only compatibility checks are implemented and locally exercised. The separate production overlay has no capacity defaults and remains inactive. Actual off-host destination/retrieval, shared-host allocation, approved first publication, deployment/cutover and removal of the temporary legacy mode remain outstanding.

The full unit/component gate passed 374 tests, the separate editorial/security gate passed 17, and real-Postgres integration passed 10; final focused translation/admin checks also passed. Typecheck, formatter and lint (warnings only) passed. The full pinned run passed 799 cases and skipped 40; its four failures were the same Czech booking metadata regression, fixed without changing expected copy. The final image passed all 32 metadata tests in legacy mode and all 52 combined metadata/publication tests in CMS mode across four browsers. CMS visual/interaction verification passed 76 pinned Chromium cases without rebaselining. See the audit for exact coverage and limitations.

Measured evidence is recorded in `docs/audits/2026-11-10-professional-profile-publication.md`. This status is not a release-readiness claim.

## Goal and approved direction

Edit one professional profile in Payload, privately export a saved draft or tailored variant, and deliberately publish its dependent website content and both public PDFs without deploying code.

The owner confirmed:

- Public English and Czech contain the same facts, meaning, selection, ordering and emphasis. Only translation and natural language expression differ. The old English React / Czech general public-profile distinction is superseded; there is no public PDF profile selector.
- Postgres is the production source of professional content. The owner accepts that a database outage can make the public professional content unavailable. Backups are part of the delivery.
- The implementation plan belongs in `docs/plans/`.

Use Payload drafts, immutable publication snapshots and bounded PDF bytes in the existing Postgres, plus one transactional pointer to the active publication. Do not introduce Git/content synchronization, a separate JSON publication store or a silent fallback to old repository content.

Shared contacts and professional identity also appear in the footer and booking fallback. Consequently, this change introduces a database dependency across localized frontend pages, including otherwise static Work, booking and Insights chrome. Preserve the independent, database-free full-document global 404.

In scope: professional facts; CV prose; dependent Home/About/Experience/Contact/footer content and metadata; bilingual public/private PDF workflows; publication history; authorization; migration; backup and verification.

Out of scope: article localization, arbitrary page building, brand redesign, importing new logo assets, publicly exposing the admin, external translation services, approval hierarchies, scheduling publication, automatic PR creation or deployment.

## Existing constraints

- Baseline versions: Next.js 16.2.11, Payload 3.86.0, next-intl 4.13.4; the lockfile resolves Playwright 1.62.0. Recheck the lockfile when execution starts.
- `src/content/curriculum-vitae.ts` supplies structured facts. The two catalogs supply CV and related prose. `tools/cv-pdf/` uses Chromium, vendored fonts and semantic tokens. Current public PDFs are replaced deliberately, not regenerated by the application build.
- Phone stays out of public HTML, RSC/client data and public profile APIs, but deliberately remains in publicly downloadable PDFs.
- Experience preserves its separate NDA-safe narrative; it is not the dated CV timeline. Preserve one designated current-role badge and existing employer-visibility rules.
- Existing public PDF filenames and locale-first downloads remain stable.
- Existing Media is public; it cannot store private CV exports.
- Production admin is currently private through an SSH tunnel. Preserve this access model in v1.
- The shared VPS has limited resources. Container limits and any new worker service require measurements and an accompanying production-operations decision update. A separate container does not create spare capacity.
- Keep finite locale/Work parameters, the English routing bridge, localized global 404 contract and the documented dynamic-article 404 exception. Do not introduce root `loading.tsx` or relax routing to accommodate CMS reads.

## Content model and ownership

One canonical profile owns locale-neutral facts and common presentation order. Stable IDs identify experience, education, skills, projects, languages and individual narrative bullets. Preserve the distinction between professional positioning and the role of the current engagement.

Editorial translations use explicit `en` and `cs` field groups keyed to those same IDs. Do not turn on global Payload localization or change English-only article editorial behavior. Full sentences remain whole; do not concatenate translated fragments.

Validation has three modes:

1. **Draft:** permits incomplete translations while validating supplied facts and references.
2. **Private export:** requires valid shared facts/references and complete content for the selected locale. The other locale may be incomplete. Never substitute another language silently.
3. **Public preparation:** requires both locales, matching entity/bullet identities and common selection/order, with no empty counterpart. Structural checks cannot establish semantic equivalence; the owner confirms meaning when publishing the prepared candidate.

UI labels, navigation, generic section headings, error/accessibility templates and locked brand copy remain in both next-intl catalogs. Production editorial values move to CMS once. Seed fixtures and immutable historical snapshots are not competing editable sources.

### Migration map

The following is the finite scope to implement. `*` means all existing stable entry IDs within that family. Verify consumers during M1; unexpected fields are a reviewed scope adjustment.

| Existing source | New owner or treatment |
| --- | --- |
| `src/content/curriculum-vitae.ts`: person, positioning, current experience, experience/earlier experience, education, skills, projects, languages, highlights | Canonical facts, relationships and shared ordering; remove obsolete public PDF profile discriminator |
| `src/content/site.ts`: contact; `contact.methods.location.value` | Canonical public contact facts and paired location text; site/domain configuration and navigation stay code-owned |
| `home.hero.identity.name` | Canonical person name rather than independently translated copies |
| `home.hero.eyebrow`, `curriculumVitae.hero.role`, `footer.role` | Professional-title/location presentation; do not equate senior positioning with the current engagement role |
| `home.hero.paragraphs.experience`, `home.hero.paragraphsCompact.experience`, `home.experience.description` | Paired professional Home prose; retain desktop/compact formulations |
| `home.hero.availability`, `contact.hero.availability` | One paired availability statement consumed by both surfaces |
| `about.hero.intro` | Paired About introduction; working-style and values remain brand copy, included in impact review if contradicted |
| `experience.hero.title`, `experience.hero.intro`, `experience.progression.entries.*.{role,description}`, `experience.capabilities.list` | Paired separate Experience narrative/capabilities, with shared item identities |
| Within `curriculumVitae`: `hero.intro`, `highlights.title`, `highlights.entries.*`, `skills.entries.*`, `projects.entries.*`, `experience.intro`, `experience.entries.*.{title,summary,descriptions.*}`, `experience.earlierExperience.entries.*`, `education.entries.*.degree`, `education.languages.*.{name,level}`, `profile.paragraphs.*` | Canonical paired CV presentation; preserve shared bullet IDs/order; other generic labels remain catalogs |
| `{home,about,experience,contact,curriculumVitae}.metadata.description` | Paired professional metadata |
| `curriculumVitae.download.{roleLabel,accessibilityLabel}`, `home.metadata.title`, `booking.metadata.description`, `insights.metadata.openGraphTitle` | Keep translated sentence templates, interpolate canonical identity/title/location instead of literal duplicate facts |
| Root layout author/creator and professional keywords | Root keeps static brand/domain defaults; common leaf metadata projection supplies canonical identity where applicable. Article-author identity remains editorial article data |
| `src/content/contact.ts` and the contact portion of `src/content/booking.ts` | Derive destinations from the pinned public DTO; booking schedule URL and consent wording remain configuration/catalogs |
| Home headline, quality paragraphs, principles, CTA/section labels, Contact expectations/intro | Stay code/brand-owned. The impact report identifies contradictions without silently rewriting them |
| `src/content/workedWith.ts` | Remains the approved asset/rights/geometry registry. Link evidence to professional facts and flag contradictions; never automatically add or remove marks |

A static dependency manifest drives the impact report. It is not a runtime graph of separate approvals. Show affected prose and evidence when facts change. A relevant conflict with locked brand claims must be resolved through the existing governance before publication.

Existing Payload About and Contact are legacy sources: current public routes use static content, and the inspected `src/lib/api/getHomePageData.ts` has no consumers. Verify this again, preserve their DB rows/media references, label them Legacy and restrict them to admin read-only access. Remove the unused aggregate loader only after confirming no consumers. Seed discrepancies can be reported for review; never overwrite canonical content from these collections automatically. Do not drop their tables or change unrelated editorial APIs.

## Persistence and publication commands

Proposed domain module: `src/lib/professional-profile/`, separating schema/validation, dependency manifest, DTO projections, repository, commands, publication and server-only reads.

Proposed Payload collections: `ProfessionalProfiles`, `CvVariants`, `ProfileReleases`. Internal Postgres tables hold artifact metadata/bytes, the active pointer and activation history. These internal tables have no generic public mutation interface.

- **Draft:** use Payload versions/drafts, explicit save in v1 and a DB-checked optimistic edit token. Do not create a second revision-history implementation. A stale save preserves local input and reports a conflict.
- **Variant:** a private named overlay over an immutable saved source. Allowed changes are localized introduction/highlights, emphasis and selected/reordered experience IDs. It cannot overwrite facts/contact/education. Explicit refresh reports changed or removed references; invalid references fail validation in every mode.
- **Snapshot:** immutable payload with schema version, source identity, content hash, renderer manifest and fixed issue date. A draft used by a variant/export must be pinned to a durable snapshot, not an evictable version-history entry. Preparation status and operation metadata are separate mutable records.
- **Artifacts:** regular `bytea` columns, not JSON/base64, Payload uploads or PostgreSQL large objects. Include purpose, locale, source/content/renderer hashes, byte length and unique output key. Ordinary profile reads never select bytes.
- **Active pointer:** release ID plus monotonic generation. Activate with a conditional update or row lock against the expected generation, and record history in the same transaction. Never use an unprotected find-then-update sequence.

Current PDFs measured during planning are 267,355 and 316,550 bytes. Set a 2 MiB per-artifact cap with a clear failure, never truncation. Actual longest supported content must pass the M2 benchmark.

Commands cover save, variant creation/refresh, private export, preparation, activation with review confirmation, withdrawal and restore. Prepare/export operations have unique input/operation keys; activation has an idempotency key and expected generation. Retrying a successful operation returns the same result.

Preparation freezes content, generates EN then CS in one job, validates both and commits matching bytes/metadata plus readiness. Generation occurs outside the activation transaction. A failed job leaves the old publication active. The final Publish action includes exactly one explicit owner confirmation bound to the immutable candidate ID/hash. A changed draft requires a new candidate; it cannot mutate a reviewed candidate.

Activation verifies readiness, compatibility, both matching artifacts, the confirmation and expected active generation. A newer draft may coexist with the candidate; the UI identifies changes excluded from publication. A concurrent activation returns a conflict instead of overwriting it.

Restore activates a previous complete compatible release without regenerating its PDF. Withdrawn releases cannot be restored directly: prepare a new reviewed candidate to republish their content. Withdrawing the active release requires a ready replacement. Preserve history and intentional artifacts in v1; no arbitrary automatic expiry of old public links. Private-export deletion, if exposed, requires explicit owner action and must reject any public/shared reference. Remove only abandoned renderer scratch automatically after its job has ended. Monitor storage growth.

### Custom-table compatibility

Declare internal tables in an explicit Drizzle schema module, using a `bytea` custom type, and register them with the installed Postgres adapter schema hooks. `beforeSchemaInit` supports added tables; use `afterSchemaInit` only where generated-table extensions require it. Disable automatic schema push and document explicit local development migrations.

Schema-hook additions are not automatically included in `generate:db-schema` output. Keep custom declarations explicit and imported; do not assume generated schema files contain them. Prove clean creation, upgrade and a second generated migration diff without accidental DROP. Isolate adapter-specific SQL in the repository and pass transaction context through all participating writes. Regenerate Payload types and admin import map.

## Admin UX and authorization

Navigation: Professional profile, Private CV variants, Publication history. Reuse Payload controls and existing visual primitives. Normal UI shows dates, saved/unsaved changes and progress, not hashes or database terminology.

1. **Save draft:** no public side effect; indicate incomplete translations and stale-save conflicts.
2. **Export private PDF:** select saved source, locale and optional variant. Show the source and progress. Corrected draft facts can be exported without public publication.
3. **Prepare publication:** freeze the saved content and create both PDFs. Show queued/running/failed/ready status and retry. Further editing stays separate.
4. **Review:** before/after by affected surface, paired locale content, actual web previews and both PDFs. The report distinguishes structural checks from human meaning review. It has no per-field approval workflow.
5. **Publish:** one explicit confirmation of the complete ready candidate and its bilingual equivalence. No publish checkbox next to download. Show success only after committed activation; reconcile uncertain responses through operation status/idempotency.
6. **History:** inspect changes/artifacts, confirm a specific restore or withdrawal. Private variants have no public-publish action. Already downloaded documents cannot be recalled.

Only the existing admin role may manage professional content. Article author/publisher permissions do not carry over. Authenticate and authorize commands on the server, including trusted origin/CSRF protection, input validation and safe Local API use. Internal write flags are server-created, never accepted from client input. Enforce immutable payloads beyond hiding fields in the admin.

Raw profiles, variants, candidates, jobs and artifact bytes are not anonymous collection API data. Verify REST and GraphQL access paths for new records; do not globally disable unrelated GraphQL or rewrite Caddy API policy. A narrow trusted server reader may intentionally use privileged internal reads to construct a whitelisted public projection after validating publication state. `overrideAccess: false` cannot magically authorize anonymous access to admin-only snapshots.

Private previews/downloads require admin authentication, no-store and noindex. Candidate IDs are not credentials. Never pass raw snapshots to `NextIntlClientProvider`, client props, browser bundles, public APIs or logs. Whitelist public DTOs; keep phone and private overlay metadata out. Validate URL schemes, escape all renderer/header/footer interpolation, reject arbitrary HTML/CSS/paths and prohibit renderer network access beyond packaged assets.

## Public rendering, previews and PDF URLs

Use a server-only request-memoized reader to select one active release for page, applicable metadata and footer. Cache immutable payloads by release/schema identity; do not persistently cache the mutable pointer in v1. Use `await connection()` before initializing Payload/reading the pointer to ensure request-time behavior. Keep the current `cacheComponents` setting unchanged; PDF route handlers explicitly opt out of static output through supported route configuration.

Live profile data must not remain in a persistent App Router layout: client navigation can preserve the old footer while loading new page data. Introduce a common server `PublicPage` envelope at each public route leaf, containing the existing main landmark and footer. Static document/provider/navigation remain in the root layout. Page and metadata share the memoized reader; the footer receives that page's DTO. English adapters reuse localized leaves without double wrapping. Do not assume a single root template remounts for every nested route.

Error boundaries keep equivalent static main landmarks and translated failure chrome, with no second CMS lookup. Any fallback footer includes only code-owned branding/navigation, not old personal contacts. Preserve the existing independent global-not-found document, which has no footer. An outage is not a missing page and must not become 404. PDF/command handlers can return 503; do not claim React error boundaries automatically produce HTTP 503. Record actual production streaming/status behavior in M2.

Add the authenticated candidate reader during public integration, reusing the same presentation components with an explicit frozen source. Preview authorization happens before selecting a candidate; public parameters never bypass it. M7 adds the admin navigation/links to that capability.

Preserve these public routes:

- `/curriculum-vitae/CV_Karel_Kutchan.pdf`
- `/curriculum-vitae/CV_Karel_Kutchan_CS.pdf`

Without `r`, serve the active release. Page-generated links add `?r=<releaseKey>` to pin their PDF. With `r`, authorize a previously public, non-withdrawn release. Unknown/private/unpublished IDs return 404 without disclosing existence, withdrawn IDs return 410, unavailable DB returns 503. Use no-store in v1 so future withdrawal checks are meaningful. Return application/pdf, a safe stable filename, Content-Length and nosniff; HEAD follows the same authorization.

When introducing these handlers, relocate unchanged legacy PDF bytes outside conflicting public paths (proposed `tools/cv-pdf/legacy/`) and explicitly package them in standalone output. Legacy mode serves those bytes without a profile DB lookup; CMS mode reads only release artifacts. There is no error-triggered fallback to legacy. Test both real URLs with an empty profile database before merging this transition.

Already rendered browser views may remain old. Each response and newly navigated page must be internally coherent, including prefetched/back-navigation cases. Do not promise simultaneous replacement of all open tabs.

## Renderer, worker and backup

Refactor `tools/cv-pdf/` into one input-driven rendering entry used by CLI, queue and tests. Preserve tags, A4, vendored Czech-capable fonts, semantic tokens and the canonical print-accent assertion. The CLI retains a compatible wrapper; the old TS/catalog loader becomes a seed/fixture adapter, not production content authority.

Freeze issue date and record a renderer manifest covering templates, CSS, fonts and token inputs. A worker must not silently process an old candidate with a different renderer after deployment. Incompatible jobs fail visibly and can be prepared again. Deploying a template never mutates an already published PDF.

Use an explicitly packaged renderer image and one supervised worker process. The web process does not auto-run the PDF queue and denies generic HTTP job-run access. Authenticated domain commands enqueue validated jobs. Publication is one sequential bilingual job; private export is one-locale. Persist operation state independently of job-table cleanup.

Initial limits: one consumer, 120-second timeout per PDF, 2 MiB per PDF, at most three attempts. Verify duplicate delivery/restart behavior and cleanup. Public GET never launches Chromium. The worker needs disposable scratch/tmpfs, not a persistent PDF volume.

Proposed production topology is a separate bounded worker container. M2 measures cold/warm longest representative CVs and variants, cancellation cleanup, aggregate memory and impact on simultaneous web load. Reconcile results with actual shared-host headroom before deployment. Record measured evidence in `docs/audits/` and update PO-03 with any service/limit change. If capacity is insufficient, production cutover stops for a worker-capacity decision; domain/UI implementation can continue. No production measurement is authorized merely by this plan.

Regular PDF bytea rows and publication metadata are included in the same consistent DB dump. Existing unrelated media backups remain. Add encrypted off-host DB backup and an isolated restore verifier checking schema, active/prior release references, bytes, hashes and access controls. A successful dump alone does not prove recovery. Provisioning destination/credentials is an owner operation; never put secrets in source/docs. Preserve manual cron installation and shared-host cleanup rules.

## File map and ordered milestones

| Milestone | Main files and outcome | Exit criteria |
| --- | --- | --- |
| **M1 — Contracts** | New `src/lib/professional-profile/` schema/manifest/fixtures; mapped `src/content/*` and catalog fields. Update CV-03/CV-06, localization, homepage/site-chrome and affected brand governance, plus AGENTS where working rules change. | One ownership map; structural bilingual invariants; selected-locale private validation; strict overlays; reviewed canonical seed identified. Locked brand copy remains protected. No public behavior change. |
| **M2 — Technical proof** | Minimal server reader/PublicPage proof, real-Postgres activation repository test, generator image experiment; `compose.e2e.yaml` and proposed isolated integration test config/script. | Request-time output, real concurrency, migration preservation, page/metadata/footer consistency, strict 404s, measured renderer envelope. Resolve topology before broad edits. |
| **M3 — Models/migration** | New collection files, custom schema/tables, `src/migrations/` registry, `src/payload.config.ts`, generated types. Idempotent seed command creates a draft only. | Fresh/upgrade/restored DB paths; raw APIs and wrong roles rejected; stale-save behavior; seed dry-run reports locale discrepancies and preserves stable IDs. |
| **M4 — PDF pipeline** | Shared generator, worker/task, bytea repository and download handlers; legacy packaging adapter. | Real tagged PDFs in both languages, Czech fonts, incomplete-other-language private export, timeout/retry/crash tests, input/network/path guards and anonymous-access rejection. |
| **M5 — Publication** | Prepare/activate/restore/withdraw commands and history. | One winner in publish/restore races; duplicate operations harmless; missing/corrupt/oversized output cannot publish; incompatible schema/renderer rejected; no partial state. |
| **M6 — Public integration** | Locale route pages/Home blocks, About, Experience, Contact, booking fallback, metadata, shared footer and PublicPage; DTO/provider boundary; PDF routes and authenticated candidate reader. | Changes visible without rebuild across both locales and every declared dependency, including accessible names/metadata on otherwise unrelated routes; old links work; no private leakage; navigation/download/404 contracts preserved. |
| **M7 — Admin workflow** | Proposed `src/components/admin/professional-profile/`, scoped custom admin views, import-map registration and localized controls. | Owner can save, privately export, prepare, preview, publish and restore by keyboard; understandable progress/conflicts/retries; no accidental publication. |
| **M8 — Operations/cutover** | Renderer Dockerfile/packaging, `compose.yaml`, `deploy/backup.sh`, CI/runbook and first approved release. | Restore proven; host limits accepted from measurements; bilingual content reviewed; performance/visual gates pass; compatible code rollback rehearsed; owner separately authorizes deployment. |

M3/M4 depend on proven M1/M2 contracts. M5 depends on both. M6/M7 consume the established commands and DTOs. M8 cannot bypass production gates. Begin implementation branches from up-to-date `dev`, PR to `dev`, and promote only through the explicit release workflow. Reconcile this baseline with any newer work first; preserve unrelated user changes.

### M2 proof requirements

- No new profile DB read occurs during build; prove request-time behavior against production output and query evidence. Do not misattribute existing unrelated CMS behavior to this feature.
- Page, metadata and footer use one revision when activation occurs between or during controlled requests. Test actual client navigation, prefetch and Back across nested Work/Insights routes and locales.
- Preserve genuine finite/global 404 status, noindex and raw HTML language; keep the documented runtime-article exception narrow. Record real page/metadata outage status/body; PDF outage must be 503, never a false 404.
- Measure request-time chrome against baseline and preserve unrelated article/project caching where applicable. Do not silently accept a material latency/host-load regression.
- Two activations with the same expected generation yield one winner/history entry and one conflict. Repeating the winning idempotency key returns its original result.
- Prove custom-table preservation on clean install, upgrade, migration generation and local startup with schema push disabled.
- Measure longest public pair/private variant under representative memory limits, cold/warm render and cancellation. Record actual results, not projected numbers.

## Migration, rollout and rollback

Use an explicit temporary `legacy`/`cms` source switch, default legacy before first cutover. Import current shared facts and both catalogs. Reconcile prose into one public meaning/selection; never silently choose one language as truth or reintroduce the old split. The first prepared publication requires the same bilingual review as later releases.

Seed fixtures allow local/test execution without production data. Keep personal source facts out of new planning/audit prose. Legacy PDF paths work before a CMS publication exists. Cut over only when a compatible complete release, operation evidence and recovery are ready.

After cutover remove obsolete production static-content imports and editorial catalog duplication. Remove the temporary legacy switch/assets after the cutover verification phase before declaring delivery complete. Content rollback uses previous releases, not obsolete repository values.

App releases declare supported snapshot schema versions. Preflight rejects unsupported active publications before traffic switches. Use additive/expand-contract DB migrations. Deploy code supporting schema N before publishing N; before code rollback to N-1, activate a complete compatible non-withdrawn release. DB restoration remains a separate deliberate recovery action, never an automatic deploy rollback.

## Verification and definition of done

Target existing `curriculum-vitae-i18n.test.ts`, `cv-pdf-{layout,tokens}.test.ts`, contact/download component contracts and new schema/projection/command/security tests. Update `approved-copy.test.ts` and `src/__tests__/e2e/support/approved-copy.ts` deliberately: retain independent approved seed expectations and verbatim locked-brand checks; never replace these with catalog self-comparisons.

M2 adds a dedicated real-Postgres integration command/config, isolated from normal Vitest/jsdom and production databases. It is not an existing script. Wire it to CI with ephemeral data. Cover migrations, direct REST/GraphQL bypass attempts, wrong roles, CSRF, job/restart failures, publication races and restored artifact integrity.

Run narrow relevant tests, then existing gates:

```sh
pnpm test
pnpm test:unit
pnpm typecheck
pnpm lint
pnpm format:check
pnpm build
pnpm test:e2e:pinned
pnpm test:e2e:pinned:chromium
```

Required browser coverage includes CV, Experience downloads, footer, booking fallback, launch, locale routing and SEO. Prove translations with raw document language plus visible/accessibility copy. Change canonical name/title/location in a test publication and check visible text, accessible download names and declared metadata across an otherwise unrelated page. Keep stable filenames unchanged.

Functional specs run across all four pinned projects. Pixel/screenshot specs belong in `PARITY_SPECS` and run on pinned Chromium. Compare approved Figma nodes read-only for changed rendered surfaces: EN/CS, 1440/768/390, light/dark, wrapping, focus/hover, reduced motion and actual PDFs. Preserve responsive contact/download semantics; do not claim parity from code review or one viewport.

Delivery is complete when the owner can privately export corrected draft facts, publish one reviewed bilingual version across every declared dependency without rebuilding, restore a previous publication without regenerating PDFs, and restore DB including all referenced PDFs from an off-host backup. Draft/private data must remain inaccessible; page/metadata/PDF links must be coherent and routing/visual gates must pass.

Implementation can begin with M1/M2. Production remains gated by worker capacity, off-host recovery, approved initial bilingual content, compatibility and performance/visual checks, plus explicit deployment authorization. These tests and measurements have not been performed by the planning task.

After delivery, move lasting decisions into `docs/decisions/`, measured evidence into `docs/audits/`, and remove this live plan. Linear holds execution state/order when that work is created; this plan does not create issues automatically.

## Technical references

- [Payload transactions](https://github.com/payloadcms/payload/blob/main/docs/database/transactions.mdx): pass transaction context through participating operations.
- [Payload Postgres schema hooks](https://github.com/payloadcms/payload/blob/main/docs/database/postgres.mdx): explicit custom schema and generated-schema limitations; verify installed adapter behavior in M2.
- [Payload job execution](https://github.com/payloadcms/payload/blob/main/docs/jobs-queue/queues.mdx): jobs require an actual runner.
- [Next request-time rendering](https://github.com/vercel/next.js/blob/v16.2.9/docs/01-app/03-api-reference/04-functions/connection.mdx) and [metadata memoization](https://github.com/vercel/next.js/blob/v16.2.9/docs/01-app/01-getting-started/14-metadata-and-og-images.mdx): 16.2 reference; implementation proof uses installed 16.2.11.
- [PostgreSQL 15 binary columns](https://www.postgresql.org/docs/15/datatype-binary.html) and [consistent pg_dump](https://www.postgresql.org/docs/15/app-pgdump.html): ordinary bytea table data, not the separate large-object API.
