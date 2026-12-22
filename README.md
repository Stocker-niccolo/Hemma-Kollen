# Hemmakollen (fd Hemma Kollen)

Din digitala hemmapartner. Hemmakollen samlar hushållets återkommande kostnader,
avtal, räkningar, sysslor och viktiga datum i en lugn, mobilanpassad webbapp —
och säger till när det är läge att agera.

**Styrande dokument:** [`docs/HANDOFF.md`](./docs/HANDOFF.md) — läs den innan du
föreslår funktioner, design, arkitektur eller prioriteringar. `SPEC.md` beskriver
den byggda första versionen. [`docs/BESLUT.md`](./docs/BESLUT.md) är
beslutsliggaren: vad som är beslutat, rekommenderat och öppet, plus ägarsteg.

Webbversion: <https://stocker-niccolo.github.io/Hemma-Kollen/> — publik
landningssida med interaktiv demo (fiktiv data).

## Första versionen

- Hushållsöversikt med nästa räkning, veckans sysslor och besparingssignal.
- Räkningar med leverantör, belopp, förfallodatum och betalstatus.
- Delade sysslor med ansvarig, deadline och återkommande uppgifter.
- Gemensam inköpslista för mat, hushåll, djur och övriga inköp.
- Avtal och abonnemang för försäkring, bredband, streaming/TV, mobil, el,
  vatten och gym.
- Samlad månads- och årskostnad samt nästa viktiga avtalsdatum.
- Tydlig huvudmeny: Översikt, Räkningar, Inköpslista, Sysslor och Jämför avtal.
- Formulär för att lägga till, ändra och ta bort poster direkt i gränssnittet.
- Radera konto direkt i appen.
- Lösenordsfri inloggning via säker engångslänk i mejl.
- Automatisk skapelse av första hushållet och live-synkning av formulär/status.
- Supabase-grund för konto, hushåll, medlemmar, räkningar, sysslor, inköp och avtal.
- RLS-policyer som begränsar all hushållsdata till dess medlemmar.
- Demo-läge utan miljövariabler.

Full produktspecifikation: [`SPEC.md`](./SPEC.md).

## Kom igång

```bash
nvm use 22
npm install
cp .env.example .env
npm run dev
```

Utan `.env` kör appen på lokal exempeldata. När ett Supabase-projekt är
anslutet används `VITE_SUPABASE_URL` och `VITE_SUPABASE_ANON_KEY`, och appen
visar inloggning samt läser och skriver hushållets data. Om databasen ännu inte
är migrerad faller gränssnittet tillbaka till ett tydligt märkt demoläge.

## Chattrutan

På Översikten finns Hemmakollen-assistenten. Kunskapsbasen bor i
`src/data/kunskap.ts` och är enda källan till vad boten vet. Svaren kommer från
Claude via en liten Cloudflare Worker i [`worker/chatt/`](./worker/chatt/README.md)
som håller API-nyckeln. Utan `VITE_CHATT_URL` kör rutan en lokal FAQ-motor och
märks "Demo".

## Databasen

Den första migreringen finns i
[`supabase/migrations/20260813210000_initial_schema.sql`](./supabase/migrations/20260813210000_initial_schema.sql).
Den skapar:

- `profiles`
- `households`
- `household_members`
- `bills`
- `chores`
- medlems- och ägarstyrda RLS-policyer

Inköp och avtal läggs till av den efterföljande migreringen
[`supabase/migrations/20260814120000_shopping_and_contracts.sql`](./supabase/migrations/20260814120000_shopping_and_contracts.sql),
som skapar `shopping_items`, `contracts` och motsvarande RLS-policyer.
[`20261222020000_household_bootstrap_and_account_deletion.sql`](./supabase/migrations/20261222020000_household_bootstrap_and_account_deletion.sql)
lägger till `get_or_create_household()` och `delete_my_account()`. Alla
migreringar testas mot en Postgres i minnet i `supabase/migrations.test.ts`.

Efter att Supabase CLI är installerat och kontot är anslutet:

```bash
supabase login
supabase link --project-ref <projekt-id>
supabase db push
```

Lägg också till appens adress (`https://stocker-niccolo.github.io/Hemma-Kollen/`
och `http://localhost:5173/`) under Authentication → URL Configuration →
Redirect URLs i Supabase, annars fungerar inte inloggningslänken.

## Kvalitetskontroller

```bash
npm run lint
npm test
npm run build
```

Samma kontroller körs i GitHub Actions för varje pull request och push till
`main`. Varje push till `main` publicerar även webbversionen via GitHub Pages.

## Viktiga produktprinciper

- Hemmakollen ska kännas hjälpsam även utan ett partnererbjudande.
- Besparingar är alltid tydligt märkta som uppskattningar.
- Tjänsten jämför och länkar men ger inte egen försäkringsrådgivning.
- Minsta möjliga persondata lagras, och hushåll isoleras med RLS.
- Appen är fristående och delar inte kod med andra projekt.
