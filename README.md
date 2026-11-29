# CodeGuy portfolio web

Produkční osobní web CodeGuy nad Next.js App Router, TypeScriptem, Payload CMS
a PostgreSQL. Veřejná verze podle návrhu `Codeguy Portfolio - Final Design` je
nasazená na [https://codeguy.cz](https://codeguy.cz). HTTP provoz se automaticky
přesměruje na HTTPS a `www` na hlavní doménu.

## Požadavky

- Node.js 24 LTS (`>=24 <25`)
- pnpm 10.28
- PostgreSQL 15 pro stávající prostředí

Lokální Node 25 není podporovaný runtime projektu. Příkazy na něm mohou
fungovat, ale vypisují očekávané upozornění na nesplněný engine.

## Lokální spuštění

Pro vývoj stačí [samostatná lokální databáze a syntetický obsah](docs/seed.md). Přístup k produkci není potřeba.

## Docker

```bash
docker network create edge          # jednou; sdílená síť Caddy a stacku jobs.codeguy.cz
cp .env.caddy.example .env.caddy    # jen pro Caddy; lokálně stačí hash z `caddy hash-password`
docker compose up --build
```

Aplikace je dostupná na `http://localhost:3000`. PostgreSQL není publikovaný
na host port; je dostupný pouze uvnitř Compose sítě. `DB_PASSWORD` je povinný
a aplikace čeká na úspěšný healthcheck databáze.

Produkční image používá Node 24 LTS, Next standalone výstup a neprivilegovaného
uživatele `node`. Lokální `.env`, klíče, certifikáty, runtime média a dokumentace
jsou vyloučené z build contextu.

## Kontroly

```bash
pnpm lint
pnpm test:unit
pnpm test
pnpm typecheck
pnpm generate:types
pnpm build
```

E2E proti izolované CMS databázi spustí `pnpm test:e2e:pinned:chromium`;
po testech použijte `pnpm test:e2e:pinned:down`. Samotné `pnpm test:e2e`
vyžaduje lokální CMS s aktivní publikací profilu.

## Stav projektu

- [Changelog](docs/changelog.md) zaznamenává významné doručené změny a odlišuje `dev` od produkce.
- [Linear: portfolio](https://linear.app/codeguys/issue/COD-75/epic-post-launch-portfolio-delivery) vede otevřenou práci a její pořadí. PR dokládá implementaci, testy a revizi.
- [Rozhodnutí](docs/decisions/README.md), [měření](docs/audits/) a [provozní návod profilu](docs/professional-profile-operations.md) zůstávají na svém místě.

`IMPLEMENTATION_NOTES.md` a `CODE_REVIEW.md` popisují historický stav z července 2026, nikoli aktuální návod nebo backlog.

## Ikony a loga

Pro běžné ikony používejte `lucide-react`. Vlastní SVG ukládejte podle použití:

| Zdroj | Výstup |
| --- | --- |
| `src/assets/icons/` | Ikony o velikosti `1em` v `src/components/icons/` |
| `src/assets/logos/` | Loga s proporcemi podle `viewBox` v `src/components/logos/` |

Používejte názvy jako `download.svg` a platný `viewBox`. Pro barvu, která
má následovat motiv, použijte `currentColor`. Podsložky se zachovají, takže
`src/assets/icons/social/github.svg` vytvoří
`src/components/icons/social/GithubIconSvg.tsx`. Jména komponent musejí
být v každé skupině unikátní, i napříč podsložkami.

Po přidání, úpravě nebo odebrání SVG spusťte z kořene repozitáře:

```bash
pnpm icons:generate
```

Příkaz přegeneruje obě skupiny i jejich `index.ts` a odstraní už nepotřebné
komponenty označené jako generované. Do commitu patří změna zdrojového SVG
i odpovídající vygenerované soubory. Výstupy neupravujte ručně. Dekorativní
SVG skryjte před asistivními technologiemi; ovládací prvek tvořený pouze
ikonou musí mít vlastní přístupný název.

### Favicon a ikony pro Apple a PWA

`src/assets/icons/codeguy-logo.svg` je jediný zdroj pro React komponentu
`CodeguyLogoIconSvg` i pro prohlížečové ikony. Používá `viewBox="0 0 32 32"`.
Jiné SVG, ani stejně pojmenovaný soubor v jiné složce, výstupy nezmění.

`pnpm icons:generate` zapisuje přímo do `public/`: `icon.svg`, `favicon.ico`
(16, 32 a 48 px), `apple-icon.png` (180 px) a PWA PNG (192 a 512 px).
PWA má zaoblenou variantu `any` a zvláštní variantu `maskable` s plným
pozadím. Manifest odkazuje na oba typy. Stávající `public/icon.png` se
nepřegenerovává. `pnpm icons:clean` uklízí pouze generované React komponenty,
ne soubory v `public/`.

Po změně SVG commitněte i vygenerované soubory. CI spouští stejný příkaz
znovu a kontroluje rozdíly i chybějící výstupy. Soubory nikam ručně nekopírujte.

## Plánování a evidence práce

Práce na tomto repozitáři se eviduje ve dvou vrstvách, které se nesmí míchat:

- **Repozitář** vlastní proces — živé plány a backlog v `docs/plans/`,
  produktová rozhodnutí v `docs/decisions/`, naměřené audity v `docs/audits/`.
  Doručený plán se maže, ne archivuje (pravidlo v `AGENTS.md`).
- **Figma** (`Codeguy Portfolio - Final Design`, klíč `cs38WzlXKY9xfDYBinoKel`)
  vlastní výsledný produktový design — obrazovky, komponenty, stavy, prototypy
  a handoff anotace. Implementační plány do Figmy nepatří; pravidlo je
  zapsané v `.agents/skills/figma-product-delivery/SKILL.md`.
- **Linear** vlastní stav a pořadí úkolů. Práce na tomto repozitáři žije
  v projektu [Codeguy portfolio web](https://linear.app/codeguys/project/codeguy-portfolio-web-8c2db25da850)
  v týmu `Codeguys`, odděleně od nesouvisejícího produktu Revesto ve stejném
  týmu. Zastřešuje ji
  [COD-75 — EPIC: Post-Launch Portfolio Delivery](https://linear.app/codeguys/issue/COD-75/epic-post-launch-portfolio-delivery).

Konvence pro issues přebíráme z dosavadní praxe: české tituly s prefixem role
(`Frontend:`, `Design:`, `QA:`, `Product:`, `EPIC:`) a label `AI-Ready` pro
izolované úkoly s jednoznačnými vstupy, výstupy a validačními kroky versus
`Lidská práce` tam, kde je potřeba produktové, UX nebo architektonické
rozhodnutí.

Každé issue odkazuje na svůj plán v `docs/plans/`. Plán je zdroj pravdy pro
zadání a akceptační kritéria, Linear pro stav. Issue nese ověřený baseline
včetně konkrétních `soubor:řádek`, aby se zadání nemuselo znovu dohledávat.

Plány je nutné před spuštěním ověřit proti kódu. Část z nich vznikla na stroji,
kde agentovi selhávalo čtení workspace, takže popisovaly kód jen podle Figmy —
jeden plán byl tím pádem už hotový a jiný předepisoval změnu, která by rozbila
funkční chování. Oba nesou opravné hlášení.

## Produkční provoz

Větev `main` je zdroj produkce. Pull request musí projít kontrolou kvality,
testy a produkčním buildem s browser smoke testem. Po sloučení GitHub Actions
vytvoří neměnný GHCR image a po schválení prostředí `production` ho nasadí na
VPS.

Kompletní provisioning, GitHub nastavení, DNS, rollout, rollback, ověřovací
příkazy a řešení známých chyb jsou v [produkčním runbooku](docs/deployment.md).

Payload administrace a uživatelské API jsou z veřejného Caddy vstupu záměrně
blokované, dokud není přes privátní SSH tunel založen první vlastnický účet.

## Aktuální produkční baseline

První ověřený produkční rollout proběhl 28. července 2026. Veřejné HTTPS,
přesměrování z HTTP a `www`, přesná aplikační revize, databázová readiness a
zdraví všech Compose služeb byly po nasazení ověřeny. Ostatní VPS workloady,
zejména `docling-service`, nejsou součástí tohoto Compose projektu.
