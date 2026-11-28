# Curriculum Vitae decisions

| Field | Value |
| --- | --- |
| Scope | `/curriculum-vitae`, `/cs/curriculum-vitae`, the generated CV PDFs and the download controls |
| Status vocabulary | See [`README.md`](README.md) |
| Last updated | 2026-11-13 |

## CV-01 — The CV keeps its own direct public routes · `locked`

**Decision.** `/curriculum-vitae` and its localized Czech route `/cs/curriculum-vitae`
stay as direct public routes.

**Why.** The CV is the page a recruiter is most likely to open from a link that was sent
to them. A stable, guessable, unprefixed URL that survives is worth more than tidier
route nesting.

**What would reopen it.** A change to the site's public URL strategy, which would have
to account for links already sent out.

## CV-02 — Approved design frames · `locked`

Use these nodes for CV work. Verify a node still matches the shipped view before
implementing against it.

| Surface | Node |
| --- | --- |
| Desktop light | `124:369` |
| Tablet light | `132:399` |
| Mobile light | `131:593` |
| Desktop dark | `136:190` |
| Mobile dark | `136:283` |
| Download Action component set | `122:181` (10 variants with approved prototype reactions) |

The frames still contain a non-canonical e-mail and, in the highlights grid and the download
section, copy that predates COD-92 (the four highlight cards, the `Download the CV as a PDF`
heading and its paragraph). Those are mockup defects; the confirmed public identity and the
catalogs override them.

**Figma reconciled, 2026-11-06 (BD-29).** In all five frames the hero role (`124:392`,
`132:405`, `131:599`, `136:196`, `136:289`) and intro (`124:393`, `132:406`, `131:600`,
`136:197`, `136:290`) match `curriculumVitae.hero.role` and `.intro`, so the `8+ years`
sentence is gone; the profile title (`126:399`, `132:423`, `131:617`, `136:214`, `136:307`)
matches `curriculumVitae.highlights.title`; the download eyebrow (`130:468`, `132:486`,
`131:680`, `136:277`, `136:370`) reads `ENGLISH · SENIOR SOFTWARE ENGINEER`, the rendered form
of `languageLabel · roleLabel`. The "Lead experience" card has no counterpart in the file.

Measured geometry lives in `docs/audits/2026-07-30-cv-redesign-baseline.md`, including
an approved icon-size deviation from the Figma glyph. Look the values up there; do not
restate them in this record, so there is only one number to keep correct.

## CV-03 — Downloads are locale-first; public languages share one profile · `locked`

**Decision amended, 2026-11-09.** The English UI downloads the English PDF and the Czech
UI the Czech PDF, with no public profile selector. Both public languages express the same
professional facts, meaning, selection, order and emphasis under
[PP-01](professional-profile.md). Private tailoring is a separate saved-source overlay.

Every download control keeps `curriculumVitae.download.label` (“Download CV” /
“Stáhnout životopis”) and an accessible sentence template naming the canonical person.
The accessible name includes its visible label verbatim (WCAG 2.5.3). A label does not
name the format or the PDF language; normal locale-first routing settles the download.

**Stable URLs.** These paths have been sent out and remain unchanged:

| Path | Serves after reviewed CMS cutover |
| --- | --- |
| `/curriculum-vitae/CV_Karel_Kutchan.pdf` | the English translation of the active public profile |
| `/curriculum-vitae/CV_Karel_Kutchan_CS.pdf` | the Czech translation of that same public profile |

Page-generated links pin their release with `r`; unpinned links select the current active
release. Previously public non-withdrawn releases remain available. Private/unpublished or
unknown keys return 404, withdrawn keys return 410, and unavailable CMS reads return 503.
GET and HEAD share authorization and no-store behavior. See PP-03/PP-04 for preparation,
activation, restore and the explicit temporary legacy mode.

**History.** The prior CV-03 distinguished an English React profile from a Czech general
profile. That distinction is superseded by the owner's bilingual-publication decision of
2026-11-09. The uniform visible-label contract (COD-76), the removal of format/profile
meta-copy (COD-92), the stable paths, and the BD-29 Senior Software Engineer presentation
are retained. The approved frames' download heading/paragraph still predate COD-92;
CV-02 records those design defects.

**Implementation status.** Publication integration is in progress; the old PDF bytes are
legacy assets until the first reviewed complete release is deliberately activated. This
record does not certify their equivalence, a production cutover or completed browser proof.
Existing download component and production smoke contracts remain required.

**What would reopen it.** A change to public profile selection, download semantics or
stable URL strategy, with all previously issued links accounted for.

## CV-04 — Phone number boundary · `locked`

**Decision.** The phone number stays out of the HTML pages and the homepage hero. It is
deliberately present in the generated CV PDF, which is publicly downloadable.

**Why.** The PDF is the artifact a recruiter keeps and acts on, and a CV without a phone
number is weaker for that purpose. The HTML pages are indexed and scraped, which is a
different exposure profile.

**Do not** describe the phone number as "withheld" without that qualification — it is
withheld from one surface, not from the public.

## CV-05 — Contact and download primitives stay semantically separate · `locked`

**Decision.** `ContactLink` handles e-mail and external profile navigation.
`DownloadAction` is the only CV download primitive. Location is non-interactive metadata
with no destination. Do not merge them into one universal action component, and do not
open `mailto:` in a new tab.

**Why.** They are different user intents with different accessible semantics. A single
component would have to branch on intent internally and would get the semantics wrong for
at least one of them.

**Implementation status: met.** Unified on 2026-09-02 under COD-77. One component,
`src/components/site/ContactLink.tsx`, serves every contact surface in two variants: `row`
for `/contact` and `inline` for the CV hero, with the homepage identity row (COD-79) and a
future footer covered by the same contract. In CMS mode destinations now come from
`profileContactMethods` over the page's pinned public DTO (PP-02/PP-04), so CV, Contact,
footer and booking fallback cannot independently select different published contacts.
The former `contactMethods`/`site.ts` values are retained only as legacy seed/test fixtures.

Inline text names an external profile by its platform label and a direct channel by its
value, because inline space fits one string per method and those are the strings a visitor
uses. `src/__tests__/components/contact-link.test.tsx` holds the semantics in both
locales, `src/__tests__/unit/contact-link-usage.test.ts` stops a surface from reintroducing
a bespoke anchor, and `src/__tests__/e2e/curriculum-vitae.spec.ts` asserts the rendered
hero contract.

**Approved deviation.** Inline external profile links now carry the same `ArrowUpRight`
affordance as the `/contact` rows; the approved CV frames show underlined text with no
glyph. One contract cannot signal "this leaves the site" on one surface and stay silent on
another. Recorded in `docs/audits/2026-09-02-cv-shared-primitive-audit.md`.

**Amended 2026-09-03, same day, superseded before merge.** The arrow widened the CV contact
row past the 350 px content column at 390 px, wrapping `GitHub` onto a second line and
growing the hero by 52 px. The first fix made the `inline` variant density-switched: icon
density below 768 px, label and arrow restored above it. That shipped and was verified, then
was replaced the same day by the decision below — recorded here because the underlying
measurement, and the reason a same-width gap fix wasn't enough, are still the evidence for
what follows. Full detail in `docs/audits/2026-09-03-cv-contact-wrap.md`.

**Final form.** In the `inline` variant, LinkedIn and GitHub always render as their brand
mark alone in a 44×44 target — monochrome, `--text-primary`, not the platform's brand
colour — with no arrow and no visible label, at every width from 320 px to desktop. E-mail
is untouched: underlined text, no icon. There is no responsive switch left: a direct channel
is a value worth reading, a profile is a destination recognized by a globally known mark,
and that distinction holds as much at 1440 px as at 390 px, so one rule replaced two.

This is presentation only, and the distinction matters: the rendered element,
`data-contact-method`, href, target, rel and text content are identical at every width, so
the single contract this decision protects is intact and `/contact` (the `row` variant)
is untouched — that page is a browsed directory where every method keeps its label
regardless of width. Direct channels never enter icon-only rendering — an e-mail address is
named by its value, and no glyph replaces it, which is why only `linkedin` and `github`
render as a mark.

Because the label is hidden with `clip` rather than `display: none`, the choice is
load-bearing rather than cosmetic: `display: none` would remove the accessible name. That is
asserted, not merely intended — `renders external profiles as an icon-only brand target at
every width` in `src/__tests__/e2e/curriculum-vitae.spec.ts` checks the accessible name, the
single brand glyph, a 44×44 target (within the suite's ±0.5 px `expectPx` tolerance) and a
non-null but ≤1 px label box, for both
profiles across 1440/768/390/430/320 in both locales. The focus ring has its own test per
theme, because without a visible label it is the only cue a keyboard user gets.

The component tests in `src/__tests__/components/contact-link.test.tsx` prove which branch
the component takes, not the rendered result: this project's Vitest config sets no
`css.include`, so CSS Modules are not processed there and a class name assertion cannot fail
on a missing rule. Rendered proof lives in the Playwright specs and the pinned pixel suite.

**Known departure from the Figma file of record.** The approved `Contact Link` component
(`21:273`) has no icon-only state today; its `Social` kind always shows a leading
external-link icon plus a visible label, and the "Contact row" block (`131:601`) inside the
approved mobile CV frame (`131:593`) shows LinkedIn and GitHub wrapping onto a second row
with full labels intact — a different, independently-arrived-at answer to the same
narrow-width problem. This decision knowingly diverges from both. The Figma component gained
`Kind=LinkedIn Icon` and `Kind=GitHub Icon` variants on 2026-09-03; the CV frames themselves
still need updating before the file and the shipped page agree again. Until then, this
document and `docs/audits/2026-09-03-cv-contact-wrap.md` are the source of truth for what
shipped.

The shipped `.contactList` column gap is `--space-16`, where the Figma row specifies 12 px.
Recorded here so the difference is a decision, not a drift.

## CV-07 — The expanding download interaction is preserved, from the approved variant · `locked`

**Decision.** Keep the recognizable expanding download interaction, implemented from the
Download Action component set with semantic tokens, the 4 px system radius, accessible
focus and keyboard behaviour, and a label that stays understandable on touch devices.
Do not reuse the legacy pill styling in `ExpandingButton.module.css` as the visual
contract. Where the Download Action shares properties with ordinary buttons, use the
existing Button system and semantic control tokens; keep the CV-specific expansion
behaviour in a narrow component rather than altering unrelated buttons.

**Why.** The interaction is recognizable and was approved; the legacy pill styling it
superficially resembles was not.

**What would reopen it.** A newer approved Download Action variant in the design file of
record, or a usability finding against the expansion behaviour.

## CV-08 — The historical PDFs are a record, not a reference · `locked`

**Decision.** `docs/Karel_Kutchan_CV.pdf` and
`docs/Karel_Kutchan_CV_Frontend_React_Engineer_2026.pdf` are historical Google Docs
exports, kept only as a record of what was previously sent out. They are not design
references: they use Arial/Play and navy `#1F4E79`, which conflict with the current
identity. The assets under `public/curriculum-vitae/` are generated, not legacy.

**Why.** They look authoritative and are the wrong identity. Someone reaching for "the
CV design" could easily reach for one of them.

**What would reopen it.** Nothing about their status. Delete them only if the record of
what was previously sent out stops being useful.

## CV-09 — Curriculum vitae is a primary navigation destination · `locked`

**Decision.** `Curriculum vitae` (Czech `Životopis`) is an item of the shared primary
navigation, placed directly after Experience and before About, in the desktop menu and the
mobile dialog alike. The item opens the page; it never downloads a PDF. Download actions stay
on the page itself (CV-03, CV-05).

**Why.** The CV had been reachable only by URL since the CV rollout removed it from the
navigation pending the PDF decision (CV-03). With locale-first downloads settled, hiding the
page cost recruiters the most-opened route on the site. One entry in the navigation's shared
route-key source feeds both menus, so the item cannot drift between desktop and mobile.

**Implementation status: met.** COD-78 (BL-002b), PR #52: `navItems` in
`src/app/(frontend)/components/ui/navigation/index.tsx`, catalog key
`navigation.items.curriculumVitae`, exact-route `aria-current` (the route has no child
routes, so the prefix match is safe), keyboard activation and drawer close covered in
`launch.spec.ts`, order and current-state in `navigation.test.tsx`.

**What would reopen it.** A navigation redesign in Figma (component set `21:357`), or a
decision to make the CV a download rather than a page.

## CV-10 — One "Current role" badge; parallel engagements show only "present" · `locked`

**Decision.** The timeline badge ("Current role" / "Aktuální role") marks the single entry
named by `currentExperienceId` in the pinned canonical profile facts, not every entry whose
`end` is `null`. An ongoing parallel engagement renders "present" in its period and nothing
else. Entries stay in reverse chronological order of `start`, so a parallel engagement that
began later sits above the primary role.

**Why.** On 2026-09-13 the Národní knihovna ČR contract (Seeder, since 2026-02) joined the
timeline next to the BlueGhost lead role. Two badges would have said "current role" twice,
and the badge exists to answer "what is he now", which has one answer; the period already
tells the reader the contract is ongoing.

**What would reopen it.** The primary role changing (move `currentExperienceId`), or a
decision to present parallel engagements as a distinct kind of entry.

## CV-11 — The CV timeline and cards stay CV-only · `locked`

**Decision.** The `/curriculum-vitae` experience timeline, the highlight cards and the
download block keep their own components. They are not variants of the shared `Timeline`
(`/experience`) or of any shared card, and BL-002 work item 3 is closed without a refactor.

**Why.** The COD-84 decision brief (2026-09-11) measured the two timelines and found different
information contracts, not different densities: the shared `Timeline` renders NDA-safe
role/description pairs by design, the CV renders dated engagements with employer, badge and
stack (CV-10). The cards and the download block have a single consumer. Sharing would trade
one fork for a component with two modes and no second user. Karel decided on 2026-09-23.

**What would reopen it.** A second surface that needs dated engagements with employer and
stack, or the Experience page adopting the CV's information contract.

## CV-12 — The generated CV closes on two pages, and the build measures it · `locked`

**Decision.** The general CV prints on two A4 pages in both languages. A printed layout is
acceptable only when all three hold:

- Czech and English close on the same number of pages;
- no page before the last leaves more than 15 % of its text area empty;
- the last page of a multi-page document is at least 15 % full.

The generator measures this on the PDF it has just printed and writes nothing when a rule
fails (`tools/cv-pdf/layout-guard.mjs`, thresholds `MAX_EMPTY_SHARE_BEFORE_LAST_PAGE` and
`MIN_FILL_SHARE_LAST_PAGE`). A build of one language prints and measures the other in the
same run, so parity is checked whichever language is being built. In CMS mode the worker
applies the same two-page and fill checks to each general CV before storing either PDF
as a ready pair. Private CMS exports are not required to use the general CV's layout.

A role may continue on the next page, but only between two bullets: a head line or a stack
row never ends a page, and one bullet is never cut in half.

The body size (9 pt) and the page margins (11 mm top, 13 mm sides and bottom) are not the
lever for fitting a page. When the content outgrows two pages, the content is shortened or
this decision is reopened; neither value is changed quietly.

**Why.** Measured on 2026-11-13, both published PDFs ran to three pages with 23 % of page
one and 57–59 % of page three empty. The cause was `break-inside: avoid` on a whole role.
The second role is 171 pt tall and 167 pt remained under the first, so it moved to page two
as a block; the same happened at the foot of page two. With that one declaration removed
and nothing else changed, pages one and two filled to 97–98 %. A half-empty page reads as
careless, and pagination exists only once the document is printed — nothing in the
template can see it, so the build has to look.

**How it is measured.** The text area is the page minus the `@page` margins. A page counts
as filled down to its lowest text baseline inside that area, so the running footer in the
bottom margin does not count. The baselines are read from the PDF itself. Measured this way
on 2026-11-13 (Chromium from Playwright 1.62.0), the published files stand at 99 % and 94 %
(English) and 97 % and 95 % (Czech).

**Implementation status: met.** `src/__tests__/unit/cv-pdf-layout.test.ts` holds the page-
break rules, pins the body size and the margins, tests the guard, and applies it to the two
published files, which must both have two pages.

**What would reopen it.** Content that no longer fits two pages after honest shortening, or
a decision to print the CV at a different length.

## CV-13 — The summary names no employer, project or date; seven skills rows · `locked`

**Decision.** The professional summary of the CV — `curriculumVitae.profile.paragraphs`,
printed at the top of the PDF — says what Karel does and how he works. It names no
employer, no project and no date. Those are stated once, in the experience list.

Core skills are seven rows, in this order, on the CV page and in the PDF alike:

| # | Id | English label | Czech label |
| --- | --- | --- | --- |
| 1 | `frontendEngineering` | Frontend engineering | Frontendový vývoj |
| 2 | `integrationAndBackend` | Integration and backend | Integrace a backend |
| 3 | `aiAssistedDevelopment` | AI-assisted work | Práce s AI |
| 4 | `stateAndData` | Data and forms | Data a formuláře |
| 5 | `qualityAndTooling` | Quality and delivery | Kvalita a dodávka |
| 6 | `analysisAndDesign` | Analysis and design | Analýza a návrh |
| 7 | `accessibilityI18n` | Accessibility and UX | Přístupnost a UX |

The ids live in `src/content/curriculum-vitae.ts`; labels and descriptions live in both
catalogs under `curriculumVitae.skills.entries` and are not restated here.

**Why.** The previous summary restated the two most recent engagements with their dates,
so every change of role meant editing the summary as well as the experience list, and the
two could disagree. The previous set — with `validationAndForms`, `cssUiSystems` and
`cmsPlatformIntegration` where rows 2, 3 and 6 now stand — described a frontend specialist
only; the new set covers integration and backend work, AI-assisted work and analysis, in
line with BD-29.

**Wording status.** The Czech summary and both languages of the skills rows are the owner's
wording of 2026-11-13. The English draft keeps the same facts, presenting frontend as
Karel's background and maintainability as a benefit to the team. The skills rows
keep the supplied "modelling" and "internationalisation" verbatim.

**Implementation status: met.** `src/__tests__/unit/curriculum-vitae-i18n.test.ts` freezes
the row order in the facts and in both catalogs and keeps employer names and years out of
the summary. The wording itself is recorded in `docs/content/copy-change-ledger.md`
(COPY-20261113-001 and -002).

**What would reopen it.** A decision to lead the CV with the current engagement again, or a
change of positioning in `docs/brand/brand-decision-log.md`.

## CV-14 — Application variants are private · `locked`

**Decision.** A tailored application document — a variant CV written for one company, or a
cover letter — is never written under `public/` and never committed. Only the general CV
is published, at the stable paths of CV-03. The generator refuses an `--out` path inside
`public/` for every variant build and every cover-letter build, before it reads or writes
anything.

**Why.** Anything under `public/` is served once deployed. An application names the company
applied to and the role sought, and belongs to that one conversation. The earlier working
rule that allowed publishing an application under `public/<slug>/` is withdrawn.

**Implementation status: met.** `assertPrivateOutput` in `tools/cv-pdf/paths.mjs`, called
by `build.mjs` and `build-letter.mjs`; `src/__tests__/unit/cv-pdf-variant.test.ts` covers
the path rule and both command lines. Variant and letter sources stay outside the
repository.

**What would reopen it.** A deliberate decision to share an application by link, which
would need its own access control rather than a public folder.

## CV-15 — The PDF prints profile addresses, not platform names · `locked`

**Decision.** In the contact line of the generated PDF, LinkedIn and GitHub print as the
address a reader can type — `linkedin.com/in/karelkutchan`, `github.com/Santinni` — and
link to the full URL. The visible address is derived from the single `contact` object in
`src/content/site.ts`; nothing is restated. The cover letter prints its LinkedIn link the
same way. The contact line stays on one line in both languages at its 8 pt size.

**Why.** On paper a link is only its visible text. `LinkedIn | GitHub` told a reader that
profiles exist, not where they are.

This does not touch CV-05: on the web page the inline profiles stay icon-only targets with
a platform name as the accessible name. A page can be clicked; a printout cannot.

**Measured, 2026-11-13.** The line is 475 pt wide in English and 500 pt in Czech, in a
522 pt text column — one line in both.

**Implementation status: met.** `displayAddress` in `tools/cv-pdf/render.mjs`;
`src/__tests__/unit/cv-pdf-variant.test.ts` asserts the visible address and the full link
target in both languages.

**What would reopen it.** A contact line that no longer fits one line. The answer is then a
shorter line, not a smaller size.

## CV-16 — Print density that reaches two pages · `provisional`

**Decision.** With the copy of 2026-11-13 and the original spacing, the content measured
2.17 text-area pages in both languages (1 677 pt against 1 548 pt available on two pages).
The print rules below bring it to 1.94 pages (1 498 pt) without touching the body size or
the margins:

| Change in `tools/cv-pdf/cv-print.css` | Height saved, English / Czech |
| --- | --- |
| QR code moved from a row of its own under the contact line to the masthead corner, 17 mm → 14.5 mm | 57 pt / 57 pt |
| Body leading 12.5 pt → 12 pt (body size stays 9 pt) | 39 pt / 39 pt |
| Skills label column as wide as its longest label instead of 52 mm, labels set against the descriptions | 24 pt / 36 pt |
| Education and languages: languages as wide as their longest line instead of half and half | 24 pt / 12 pt |
| No extra gap between bullets (was 1.5 pt) | 24 pt / 24 pt |
| Gap above a section 9 pt → 6 pt | 9 pt / 9 pt |

Each figure is the height that returns when that one change is undone (2026-11-13,
Chromium from Playwright 1.62.0). Two of them are necessary: with the QR code back on its
own row both languages spill onto a third page that is 8 % full, and with 12.5 pt leading
the Czech one does. The rest is reserve — 46 pt on page two in English and 34 pt in Czech,
about three lines.

The skills table change also serves text extraction: with labels set against their
descriptions, plain `pdftotext` prints each label followed by its own description. With
left-aligned labels it printed all seven labels and then all seven descriptions.

**Why provisional.** These values were chosen during implementation to meet CV-12. The
owner has not yet reviewed the printed result. Cover letters share this stylesheet and take
the 12 pt leading and the smaller section gap with it.

**What would reopen it.** The owner's review of the printed CV, or shorter content — every
row above can then be undone on its own, and the layout guard says whether the document
still closes on two pages.

## CV-06 — Professional content is published from one CMS profile · `locked`

**Decision amended, 2026-11-09.** Professional facts and paired editorial CV prose move
into the canonical Postgres profile and immutable publication snapshots under
[PP-01–PP-04](professional-profile.md). Generic CV labels, accessibility sentence templates,
brand copy and print/layout configuration remain code-owned. The renderer consumes a
frozen snapshot; deployed templates cannot silently mutate already published PDF bytes.

**History.** The earlier provisional “CV content stays out of Payload” decision kept facts
in the shared source module and HTML CV copy in both catalogs. Its reopen condition —
editing the CV without a deployment — has now been explicitly approved. The shared source
and catalog values serve as migration/test fixtures during transition, not parallel
production editors after cutover. No Google Docs authoring workflow is reintroduced.

**Implementation status.** CMS publication and rollout remain in progress. Private exports
require only their chosen language; public preparation requires both languages and explicit
owner meaning review. Production operational, recovery and deployment gates remain open
until evidenced separately.

**What would reopen it.** A different publication authority or a changed editing/workflow
requirement.
