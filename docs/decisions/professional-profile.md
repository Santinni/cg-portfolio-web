# Professional profile publication decisions

| Field | Value |
| --- | --- |
| Owner | Karel Kutchan |
| Scope | Professional profile, dependent public pages, private variants and bilingual CV publication |
| Decided | 2026-11-09 |
| Implementation status | First CMS production cutover verified on 2026-11-28; see the operations runbook for the observed state |

The [operations runbook](../professional-profile-operations.md) records the first cutover and
current procedures. The [publication audit](../audits/2026-11-10-professional-profile-publication.md)
records measured evidence. The [original implementation plan](https://github.com/Santinni/cg-portfolio-web/blob/4593eff66b312182ce2621dbbdfd1d39dfe74f3c/docs/plans/2026-11-09-professional-profile-publication.md) is retained in Git history.
Off-host recovery remains unverified; see [PO-04](production-operations.md).

## PP-01 — One canonical profile with paired translations · `locked`

**Decision.** One profile owns professional identity, contacts, positioning, dated experience,
earlier experience, education, skills, projects, languages and shared presentation order.
Stable entity and narrative-bullet IDs are common to English and Czech. Explicit `en` and
`cs` editorial groups translate that same selection, ordering, emphasis and meaning.
Senior Software Engineer positioning (BD-29) is separate from the title of the current
engagement; one referenced ongoing engagement receives the current-role badge.

The public PDFs are translations of the same profile. This supersedes the English React /
Czech general-profile distinction in CV-03 and the deploy-only content boundary in CV-06.
Private variants may tailor introduction, highlights, emphasis and selected/reordered
experience IDs over a durable immutable saved source. They cannot redefine facts, contacts,
education, employers, dates, role titles or stacks, and never become public publications.

**Why.** The owner needs to correct and privately export a saved draft, then deliberately
publish one coherent bilingual professional record without a code deployment. Independent
language profiles and fact-overriding overlays would recreate contradictory sources.

**Validation.** Drafts may have incomplete translations but supplied facts and references
must be valid. Private export requires complete selected-locale content, with no language
fallback. Public preparation requires both complete locales and identical canonical IDs
and order. Structural validation cannot prove semantic equivalence: publication includes
one owner confirmation bound to the immutable candidate and its bilingual meaning.

**What would reopen it.** Another public locale, a new professional content family, or a
deliberate change to the public-versus-private profile contract.

## PP-02 — Professional editorial content has one production owner · `locked`

**Decision.** Postgres owns professional facts and the finite paired editorial scope:
Home professional eyebrow/experience prose, shared availability, About introduction,
Experience narrative/capabilities, CV presentation, professional metadata and public
contact/location/role presentation. The static dependency manifest in
`src/lib/professional-profile/dependencies.ts` drives one impact review across affected
surfaces, including metadata, footer and booking fallback on otherwise unrelated pages.

Brand headline, quality paragraphs, principles, values/working-style copy, CTA labels,
Contact expectations/intro, generic section labels, navigation, error/accessibility
templates and site/scheduler configuration remain code-owned. Sentence templates interpolate
canonical identity/title/location, with explicit translated grammatical name forms where
needed. Article authors remain article-editorial data. `workedWith` remains the approved
asset/rights/geometry registry; changes to professional facts flag relevant conflicts and
never add or remove marks automatically.

Locked brand claims remain governed by the existing brand decision log. A conflicting
professional change must resolve that governance before publication; the CMS is not a
route around approved copy. No identity, palette, typography or logo decision changes here.
The persistent navigation's mobile professional role is the BD-29 positioning claim;
its specialties describe the same frontend core. Both remain code-owned protected impact
dependencies, rather than receiving an independent live profile read in the root layout.
The specialties' exact sentence is not a separate verbatim brand lock. A change that makes
these claims inaccurate still requires an explicit governance/content resolution.

Existing Payload About and Contact are preserved Legacy records, admin-readable and
read-only. Their tables, rows and media references remain; they never overwrite the new
profile automatically. Article/topic/author/media editorial behavior remains English-only.
The paired professional groups are a scoped exception, not global Payload localization.

**Why.** Independent catalog copies and old aggregate CMS collections cannot remain
competing editable authorities once publication owns professional content.

**Consequence.** This adds a database dependency to professional chrome across localized
public pages. An unavailable database may make that content unavailable; stale repository
facts are not an outage fallback. The full-document global 404 stays database-independent.

## PP-03 — Immutable releases and one transactional active pointer · `locked`

**Decision.** Saved drafts use Payload versions and explicit optimistic edit checks.
Exports and preparation pin durable snapshots with schema version, source/content identity,
fixed issue date and renderer manifest/hash. Private snapshots, candidates and jobs are
admin-only; public reads receive an explicit whitelisted DTO. Phone is excluded from HTML,
RSC/client data and public profile APIs, while deliberately retained in the downloadable PDF.

One sequential job prepares both locale PDFs. Bounded PDF bytes live in ordinary Postgres
`bytea` columns alongside purpose, locale, hashes and lengths. Generation happens outside
activation. One transaction checks candidate readiness/compatibility, both matching artifacts,
owner confirmation and the expected active generation, then changes the active pointer and
records history. Commands have durable idempotency keys; concurrent activation cannot
silently overwrite a winner. Failed preparation leaves the current publication active.

Restore reactivates a complete compatible non-withdrawn release without regenerating it.
Withdrawing an active release requires a ready replacement. A withdrawn release requires
a new reviewed preparation to publish its content again. Private artifacts never use the
public Media collection or anonymous collection APIs.

**Alternatives.** The approved plan rejects Git/content synchronization, a separate JSON
publication store and a silent repository fallback. Keeping production content in source
cannot provide the approved no-deploy editing workflow; synchronizing it to another
mutable store would add an authority and consistency problem.

**Consequence.** Publication history and intentional artifacts are retained in v1; storage
growth needs monitoring. Database backups and a proven recovery path become delivery gates.

## PP-04 — Responses pin one release; rollout is explicit · `locked`

**Decision.** Request-time readers select one active release for page, applicable metadata
and footer. Public leaf envelopes own their main/footer so persistent layouts cannot retain
old professional chrome through navigation. Static document/provider/navigation remain in
the root layout. There is no persistent active-pointer cache in v1. Error boundaries use
static translated failure chrome without a second profile read or stale personal contacts.
An outage is not a missing page; finite/global 404 routing and language contracts stay strict.

Stable PDF filenames remain unchanged. Page-generated links pin a release through `r`;
unpinned links select the active release. Previously public non-withdrawn releases remain
available, unknown/private/unpublished keys return 404, withdrawn releases return 410,
and unavailable database reads return 503. Authorization applies to GET and HEAD, with
no-store responses in v1. Public GET never launches the renderer.

**Publication source.** The first cutover used a temporary source switch. The CMS-only
release requires `PROFILE_CONTENT_SOURCE=cms` for deploy and serves only matching release
artifacts. Source fixtures are migration and test inputs, not a second production editing
path. Seed data starts as a draft; each public candidate receives bilingual review.
An error must never switch sources. The old static editorial values and PDFs are seed/test
fixtures only. Historical Payload About and Contact records remain admin-readable and are
not a production content source (PP-02).

**Operational gates.** This record does not authorize deployment. The standing production
requirements remain measured shared-host worker capacity and accepted limits, isolated
real-Postgres migration/concurrency/access proof, tested encrypted off-host recovery including
PDF bytes, bilingual owner review, compatibility/rollback rehearsal, browser and performance
verification, and separate deployment authorization. The first cutover used an owner-approved
allocation and a one-time recovery exception, as recorded in the runbook; it does not attest
that all standing requirements were met or waive any of them. Existing manual cron and
project-scoped cleanup rules remain in force. Deploy compatible code before publishing a new
snapshot schema; activate a compatible prior release before rolling code back.

**What would reopen it.** Measured capacity or latency failing the accepted host envelope,
another publication storage/retention requirement, or a changed routing/caching topology.
