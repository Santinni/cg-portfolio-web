# Changelog

Historie důležitých dodávek. [Linear](https://linear.app/codeguys/issue/COD-75/epic-post-launch-portfolio-delivery) vede otevřenou práci. Pull requesty uchovávají podrobnosti, testy a revize. Provozní postupy a trvalá rozhodnutí patří do svých samostatných dokumentů.

## Unreleased

Změny jsou sloučené do `dev`, nikoli ověřené v produkci.

- Aktualizovaný provozní návod a odstranění statické záložní cesty pro veřejný profil a CV. [#97](https://github.com/Santinni/cg-portfolio-web/pull/97), [#98](https://github.com/Santinni/cg-portfolio-web/pull/98)
- České a anglické texty rezervací zvou na úvodní hovor k náboru i zakázce, bez změny odkazu. [#99](https://github.com/Santinni/cg-portfolio-web/pull/99)
- Ikony a loga mají sjednocený generátor. Staré soubory mimo CMS byly uklizené; favicon, Apple/PWA ikony a manifest vycházejí ze stejného SVG. [#100](https://github.com/Santinni/cg-portfolio-web/pull/100), [#101](https://github.com/Santinni/cg-portfolio-web/pull/101), [#102](https://github.com/Santinni/cg-portfolio-web/pull/102), [#104](https://github.com/Santinni/cg-portfolio-web/pull/104).
- Vývojový `db:pull` ověřuje a importuje offline balíček článku do odděleného lokálního Payloadu, bez přístupu do produkce. [#103](https://github.com/Santinni/cg-portfolio-web/pull/103)

- Aktualizovaný runtime webu a PDF workeru, Next.js, React a Payload. Migrace přidává čas poslední žádosti o reset hesla; před nasazením ověřit kompatibilitu naplánovaných publikací. [#110](https://github.com/Santinni/cg-portfolio-web/pull/110)

## 2026-11-28 · produkce

- Veřejný profil a obě jazykové verze CV přešly na Payload CMS s workerem pro PDF. Administrace zůstala neveřejná. [#93](https://github.com/Santinni/cg-portfolio-web/pull/93), [#94](https://github.com/Santinni/cg-portfolio-web/pull/94)
- Obnovené SEO náhledy a veřejné obálky článků, obecná dvoustránková CV, izolovaná vývojová databáze a opakovatelná regenerace ikon. [#87](https://github.com/Santinni/cg-portfolio-web/pull/87)

Starší auditní podklady: [implementační zpráva](https://github.com/Santinni/cg-portfolio-web/blob/aac59235cfbdde4158adfbeb7dadbc84ea1826fd/IMPLEMENTATION_REPORT.md), [plán analýzy](https://github.com/Santinni/cg-portfolio-web/blob/aac59235cfbdde4158adfbeb7dadbc84ea1826fd/docs/plan-analyzy.md), [záznam původních revizí](https://github.com/Santinni/cg-portfolio-web/blob/aac59235cfbdde4158adfbeb7dadbc84ea1826fd/docs/changelog.md). Nejde o aktuální backlog; zbývající ověřená omezení a jejich kontext jsou v COD-75.
