# Lokální databáze a syntetický seed

Pro běžný vývoj není potřeba přístup na VPS ani kopie produkční databáze, uživatelů nebo médií. Lokální Compose spouští jen PostgreSQL 15, který naslouchá na `127.0.0.1:55432` a ukládá data do samostatného lokálního svazku.

1. Zkopírujte `.env.local.example` do `.env.local` a zvolte vlastní hodnotu `PAYLOAD_SECRET` pro vývoj. Existující `.env.local` nepřepisujte: upravte jen odpovídající místní hodnoty.
2. Spusťte `docker compose -f compose.dev.yaml up -d --wait`.
3. Nainstalujte závislosti pomocí `pnpm install --frozen-lockfile`.
4. Spusťte `pnpm migrate:local`, potom `pnpm seed:local` a nakonec `pnpm dev`. Migrace spusťte znovu po aktualizaci schématu; používají se pouze verzované migrace, nikoli automatický schema push. Pokud byl starší lokální svazek spravovaný přes schema push, příkaz ho odmítne. Data nemažte ani nepřepisujte; takový svazek je potřeba nejdřív zkontrolovat samostatně.

Seed vytvoří smyšlený článek v Insights, jeho téma, fiktivního autora a jednoduchý obrázek. Článek má cestu `/insights/codeguy-local-fixture-post`. Při opakovaném spuštění existující článek nepřepisuje. Seed nekopíruje ani nemaže žádný vzorový obrázek, veřejné assety ani produkční obsah. Lokálně nahraný ilustrační soubor se nevkládá do Gitu.

Příkaz odmítne jiné připojení než vyhrazené místní připojení z příkladu i proces běžící v produkčním režimu. Nenastavujte stejné údaje pro jinou službu. Pokud je port obsazený, nejdřív zjistěte, který místní proces ho používá. Databázi můžete zastavit příkazem `docker compose -f compose.dev.yaml stop`; lokální data zůstanou zachována.

Seed článku nepublikuje profesní profil. Veřejné stránky a CV čtou pouze aktivní
publikaci CMS. Pro ověření veřejného webu bez produkčních dat spusťte
`pnpm test:e2e:pinned:chromium`, který připraví jednorázovou databázi a testovací
publikaci. Pokud pracujete přímo s `pnpm dev`, inicializujte profil v místní
administraci, připravte obě PDF pomocí workeru a publikaci výslovně potvrďte
podle [provozního návodu](professional-profile-operations.md).

Původní `seed.ts` je historický a tento postup ho nepoužívá.

## Oddělení obrázků a uploadů

`public/media` je pracovní úložiště Payloadu. Nové uploady ani jejich
velikostní varianty nepatří do Gitu; statické obrázky webu a testovací podklady
patří mimo tento adresář. Historický `seed.ts` čte svůj podklad z
`tools/seed-fixtures/img.webp` a nadále ho nahrává pod názvem `img.webp`.
Dosud verzované soubory v `public/media` se neodstraňují bez kontroly odkazů
v CMS, včetně konceptů a variant, a používaných veřejných URL.
