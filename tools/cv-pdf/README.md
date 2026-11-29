# CV PDF generator

Generates the CV as a tagged, text-selectable A4 PDF from the same facts and the
same design tokens the website renders.

```bash
node tools/cv-pdf/build.mjs --locale en
node tools/cv-pdf/build.mjs --locale cs
node tools/cv-pdf/build.mjs --locale en --variant ../new_job/cv/variants/acme.en.json
node tools/cv-pdf/build-letter.mjs --locale en --letter ../new_job/cv/letters/acme.en.json
```

| Flag | Meaning |
| --- | --- |
| `--locale` | `en` or `cs`. Required content comes from `messages/<locale>.json`. |
| `--variant` | Path to a variant overlay. Optional. |
| `--out` | Output path. Defaults to `tools/cv-pdf/out/`. Private variants and letters may be written outside this repository or in its ignored output directory only. |
| `--html` | Also write the intermediate HTML, for debugging layout. |
| `--issued-at` | Optional frozen UTC ISO date or `YYYY-MM-DD`. Defaults to the CLI invocation time. |

## Shared rendering boundary

`engine.mjs` accepts `{ facts, messages, locale, variant?, issuedAt }`. Facts and
selected-locale messages use the existing `render.mjs` input shape. The engine
copies and freezes the data before queueing, uses no catalog editorial data and accepts no
caller-supplied HTML, CSS, asset paths or browser options. `data.mjs` is the
compatible CLI/seed adapter for the original TypeScript and catalog sources;
production callers supply their saved snapshot instead.

```js
import { getRendererManifest, renderCvPdf } from './engine.mjs'

const manifest = await getRendererManifest()
// Save this identity when freezing the source; use that saved identity for rendering.
const result = await renderCvPdf(frozenInput, {
  expectedRendererDigest: manifest.digest,
  signal: abortController.signal,
})
// result: bytes, sha256, rendererDigest, locale, issuedAt, durationMs
```

Never replace a candidate's saved digest with the current digest during a retry.
An incompatible candidate must be prepared again. The manifest hashes renderer
code (including template-owned labels), CSS, both font subsets, QR and raw token
inputs, worker/projection/validation/schema mapping sources, plus both packaged catalogs for code-owned label compatibility. Catalogs
are hashed once at startup, never used as editorial input by the engine.
It also identifies Node/ICU, platform/architecture and the pinned
Playwright/Chromium revision. Compute publication identities in the intended
renderer image; a Windows CLI identity intentionally differs from Linux.
Frozen message labels belong to the candidate's content identity.

Each process renders sequentially. A PDF has a 120-second ceiling beginning when
its slot opens, including browser launch, and a 2 MiB output limit. A shorter
deadline and an AbortSignal are supported. Each Chromium runs in an isolated
subprocess/process group with disposable scratch. Cancellation kills the process
tree and removes that scratch before the next slot. Process termination and file
cleanup may take a few additional seconds after the render deadline on Windows.
All fonts/assets are inline. The browser disables scripts and service workers,
is offline and aborts every resource request; links remain clickable PDF
annotations. Header/footer text is escaped and the issue month uses frozen UTC.

`Dockerfile.pdf-worker` packages the engine, browser, dependencies and application
sources with the same pinned Node version as the web image (24.22.3) and Playwright 1.62.0. Build it with
`docker build -f Dockerfile.pdf-worker -t cg-portfolio-pdf:local .`.
Its default command starts one supervised professional-profile consumer, with
no HTTP job-run surface. To print compatibility without initializing the queue,
override it with `node tools/cv-pdf/manifest.mjs`.
Runtime configuration should provide disposable `/tmp` storage, one consumer and
the measured memory/CPU limits; no persistent PDF volume is needed. Queue state,
authorization, retries and artifact persistence belong to the profile repository.
The worker validates the saved snapshot and renderer identity before rendering,
creates public EN/CS sequentially, and commits the complete artifact set together.
Private exports render only the selected locale. SIGTERM aborts the active render;
a failed database write leaves the durable lease available for recovery.

For an isolated local database, use `compose.profile-test.yaml` with
`compose.profile-worker.yaml`. This development overlay does not modify the
production topology. `tools/build-profile-worker.mjs` bundles the dedicated
entrypoint; web processes never import or run that entrypoint.

The build prints how far each page is filled and does not write the requested PDF or HTML when the layout
guard fails — see [Layout guard](#layout-guard).

## Why it looks the way it does

The point of this tool is that **the CV cannot drift**. Three separate guarantees:

**Each render has one frozen source.** The compatible CLI adapter bundles
`src/content/curriculum-vitae.ts` with esbuild and imports the repository seed.
In CMS mode the website and its PDFs use the same immutable publication snapshot;
the repository seed is not the source of later public edits. Export current CMS
content through the admin workspace, rather than expecting the legacy CLI adapter
to read the database.

**Colour comes from one place.** `tokens.mjs` parses
`src/app/(frontend)/styles/variables.css` and extracts the light-mode semantic
tokens. `cv-print.css` defines **no colours at all**; it only references tokens.
Dark-mode blocks are stripped during parsing, because brand guidelines §10.2 says
print uses the light palette and canonical teal — the dark-mode cyan is a
dark-surface expression, not a print colour.

The build **fails** if `--action-primary` stops resolving to `#0a6e80`. A CV that
silently prints in the wrong brand colour is worse than no CV.

**Copy is explicit.** The CLI adapter reads catalog copy; production rendering
receives selected-locale copy from the frozen publication input. Template-owned
service names are covered by the renderer manifest.

## Layout rules

`cv-print.css` owns page geometry and nothing else it does not have to:

- A4 with an 11mm top margin and 13mm at the sides and the bottom, set in `@page`
  and honoured via `preferCSSPageSize`.
- Spacing uses the token scale (`--space-*`) — no arbitrary values.
- The print type scale is the one deliberate deviation from the web tiers. Web
  tokens are tuned for a 1280px viewport where an H1 of 48px reads correctly; an
  A4 column is ~184mm, so the scale is restated in points at the top of the file.
  Same hierarchy, page-appropriate absolute size.
- A role may continue on the next page, but only between two bullets: a head
  line and a stack row never end a page (`break-after: avoid`) and one bullet is
  never cut in half (`break-inside: avoid`). Keeping a whole role together is
  what used to leave a fifth of a page empty.
- Core skills print as a table whose labels are set against their descriptions,
  in a column as wide as the longest label. The narrow, uniform gutter is what
  keeps text extraction row-wise: `pdftotext`, like any extractor that works
  from glyph positions, reads a gutter wider than the gap between rows as a
  column boundary — all labels first, then all descriptions. A label must never
  wrap.
- The QR code sits in the masthead corner, beside the name and the tagline, and
  takes no row of its own.

To change how the CV looks, change tokens or that print scale. Do not put values
in the template. Body size (`--print-body`) and the `@page` margins are not the
lever for fitting a page: if the content outgrows two pages, shorten the content
or reopen CV-12 in `docs/decisions/curriculum-vitae.md`.

After a layout change, check extraction as well as the page:

```bash
pdftotext -enc UTF-8 tools/cv-pdf/legacy/CV_Karel_Kutchan.pdf -
```

Each skill label must be followed directly by its own description.

## Layout guard

Pagination only exists once Chromium has printed the document, so the build
measures the PDF it has just produced (`layout-guard.mjs`) and fails when:

| Rule | Constant |
| --- | --- |
| Czech and English close on a different number of pages | — |
| a page before the last leaves more than 15 % of its text area empty | `MAX_EMPTY_SHARE_BEFORE_LAST_PAGE` |
| the last page of a multi-page document is less than 15 % full | `MIN_FILL_SHARE_LAST_PAGE` |

The text area is the page minus the `@page` margins, read from `cv-print.css`. A
page is filled down to its lowest text baseline inside that area; the running
footer sits in the bottom margin and does not count. The baselines come from the
PDF itself: Chromium's files are plain enough to read with `node:zlib` alone
(classic cross-reference table, Flate page streams, one text matrix per run), so
the guard adds no dependency. The reader throws on anything it does not
understand — a form XObject, an unknown stream filter — so a change in the PDF
producer fails the build instead of passing a layout nobody measured.

A build of the general CV prints and measures the other language in the same
run, without writing it, so exactly two pages in both languages are checked whichever language is
being built. A variant exists in one language and is measured on its own.

When the guard fails, the requested file is left untouched and the rejected
render is kept as `tools/cv-pdf/out/<name>.rejected.pdf` for inspection.

## Variants

A variant is an **overlay, never a copy**. It may reorder, re-emphasise and
rewrite prose, but hard facts always come from `curriculum-vitae.ts`.

```json
{
  "slug": "acme",
  "locale": "en",
  "headline": "Technical Analyst",
  "taglineKeywords": ["Requirements analysis", "API design"],
  "summary": ["Tailored paragraph one.", "Tailored paragraph two."],
  "highlightsTitle": "Target-fit highlights",
  "highlights": [{ "title": "Requirement from the ad", "body": "Evidence." }],
  "skills": [
    { "id": "cloudOperations", "title": "Cloud operations", "description": "New row." },
    { "id": "frontendEngineering", "title": "Frontend" },
    "qualityAndTooling"
  ],
  "experienceCopy": {
    "nkp": { "bullets": ["Rewritten bullet.", "Another one."] }
  },
  "earlierExperienceCopy": { "austroBohemia": { "summary": "Rewritten footnote." } },
  "emphasizeExperience": ["kontentAi", "blueghost"],
  "hideExperience": ["bitware"]
}
```

| Key | Effect |
| --- | --- |
| `locale` | Optional. The build refuses to render the variant under the other locale. |
| `headline`, `taglineKeywords` | Masthead line: role, then keywords separated by bars. |
| `summary` | Replaces the professional summary. A string or an array of paragraphs. |
| `highlights`, `highlightsTitle` | Optional target-fit section between summary and skills. |
| `skills` | Replaces the skills table. Each row is a catalog id (reuse its copy), an object with an `id` plus overriding `title`/`description`, or a new row with both. |
| `emphasizeSkills` | Without `skills`: floats those catalog rows to the top. |
| `experienceCopy` | Per role id, `bullets` or `summary`. `bullets` replaces the role's list. `summary` on its own replaces the whole body with that one statement, however many bullets the catalog holds. With both set, the bullets are printed and the summary is not. The head line (title, company, period) and the stack are facts and cannot be set here. |
| `earlierExperienceCopy` | Per earlier-experience id, `summary` only. |
| `emphasizeExperience` | Floats those roles to the top; everything else keeps chronological order. |
| `hideExperience` | Drops entries — useful for length, not for hiding anything awkward. |

Prose is still a claim about facts. A rewritten bullet may change emphasis and
wording; it may not describe work that did not happen.

The build **refuses** a variant that sets `experience`, `education`, `person`,
`contact` or `languages`, an unknown key, or a role overlay that touches
anything but `summary` and `bullets`. Facts are edited in `curriculum-vitae.ts`
where the website sees them too. `src/__tests__/unit/cv-pdf-variant.test.ts`
holds this contract.

Variants for specific companies live outside this repo, in `new_job/cv/variants/`,
one file per locale (`<slug>.<locale>.json`).

**A variant is private.** It is one application to one company, so its PDF is
never written under `public/` and never committed (CV-14). The build resolves existing links and refuses any output in a public or versionable project directory before reading the application data; without
`--out` it writes to the gitignored `tools/cv-pdf/out/`.

## Cover letters

`build-letter.mjs` renders a cover letter with the CV's masthead, tokens and
type scale, so the two documents in an application cannot disagree on identity.

```json
{
  "slug": "acme",
  "locale": "en",
  "headline": "Technical Analyst",
  "date": "2026-11-06",
  "recipient": ["Acme Corp.", "Hiring team", "Street 1", "110 00 Prague"],
  "subject": "Application: Technical Analyst",
  "salutation": "Dear hiring team,",
  "paragraphs": ["...", "..."],
  "closing": "Kind regards,",
  "enclosuresLabel": "Enclosure:",
  "enclosures": ["Curriculum vitae (CV_Karel_Kutchan.pdf)"]
}
```

Name, contact line and footer come from the shared facts; `headline` should
match the variant's. `letter-print.css` adds the letter blocks on top of
`cv-print.css` under the same rules (no colours, token spacing). Letter sources
live in `new_job/cv/letters/`.

`date` is a calendar day. The letter date and the footer month are formatted in
UTC (`dates.mjs`), so the same file prints the same date on every machine; the
CV footer names the month of the build, also read in UTC.

A cover letter is private in the same way as a variant: `build-letter.mjs`
uses the same output restrictions.

## Fonts

Inter is vendored in `fonts/` so the build is reproducible and works offline.
Inter v20 is a variable font, so one file per subset covers every weight. The
woff2 files are inlined as data URIs, making the generated HTML self-contained.

`latin-ext` is required for Czech diacritics and is not optional.

Refresh with `node tools/cv-pdf/fetch-fonts.mjs` — only when Inter itself needs
updating.

## Output

`tools/cv-pdf/out/` is gitignored. Generated PDFs are build artefacts; the public
legacy artifacts under `tools/cv-pdf/legacy/` are updated deliberately, not on every
run:

```bash
node tools/cv-pdf/build.mjs --locale en --out tools/cv-pdf/legacy/CV_Karel_Kutchan.pdf
node tools/cv-pdf/build.mjs --locale cs --out tools/cv-pdf/legacy/CV_Karel_Kutchan_CS.pdf
```

`src/__tests__/unit/cv-pdf-layout.test.ts` measures those two files with the
layout guard, so a published PDF that no longer passes it fails in Vitest.

Only the general CV is published. Anything under `public/` is served once
deployed, so tailored application documents — variant CVs and cover letters —
are never written there and never committed, and the stable paths in
`docs/decisions/curriculum-vitae.md` (CV-03) are never repointed at a variant.
