# WA-dashbord

Fire dashbord for Wergeland Apenes i én kodebase:

| Dashbord | Adresse | Passord (miljøvariabel) |
|---|---|---|
| WA Helse | `/` | `DASHBOARD_PASSWORD` |
| WA Maritim | `/maritim` | `DASHBOARD_PASSWORD_MARITIM` |
| WA Kritisk infrastruktur | `/kritisk` | `DASHBOARD_PASSWORD_KRITISK` |
| WA Public Affairs | `/pa` | `DASHBOARD_PASSWORD_PA` |

Produksjon: https://helsedashbord.vercel.app (Vercel-prosjektet «wergelandapenes», team WergelandApenes).

Tekst i grensesnittet følger [`WA-SPRAKGUIDE.md`](WA-SPRAKGUIDE.md). Regler for utvikling står i [`CLAUDE.md`](CLAUDE.md).

## Oppbygging

```
GitHub Actions ──► scripts/ henter offentlige data ──► data/*.json ──► commit ──► Vercel bygger
                                                                                     │
Nettleser ──► middleware (innlogging) ──► app/api/* ──► data/ (bygget inn) + lagring (Blob / Supabase)
```

- **Frontend og backend:** Next.js 15 på Vercel. API-rutene ligger i `app/api/`, grensesnittet i `components/`,
  felles logikk i `lib/`.
- **Offentlige data** (Stortinget, regjeringen.no, høringer, nyheter, Brønnøysund, SSB, anbud) hentes av skriptene i
  `scripts/` og committes til `data/`. De bygges inn i API-rutene ved hver publisering.
- **Egne data** (kunder, møter, notater, overvåking, tilbakemeldinger, KI-analyser) lagres i Vercel Blob gjennom
  `lib/blobJson.ts`. Kode for Supabase er klar (`lib/supabase.ts`), men slås først på med `LAGRING=supabase`.
  Egne data skal aldri ligge i repoet.

### Datainnhenting (`.github/workflows/`)

| Arbeidsflyt | Når (UTC) | Hva |
|---|---|---|
| `oppdater-data.yml` | 05:17 og 10:30, og når `scripts/` eller `config/` endres | Alle fire dashbord etter tur: Stortinget, regjeringen, høringsinnspill, nyheter, marked, tidlige signaler og anbud |
| `pa-nyheter.yml` | Hver time 05–22 | Nyheter for WA Public Affairs |
| `radar.yml` | 13:07 og 20:07 | Politisk radar (signaler, saker, selskapskoblinger) |
| `pa-selskaper.yml` | Mandag 04:23 | Markedsregisteret for WA Public Affairs |
| `ki-test.yml`, `probe.yml` | Manuelt | KI-test på historiske caser og sjekk av kilder |

Tidene startes av Vercel Cron (`vercel.json`), som kaller `/api/cron/<jobb>/<ttmm>`. Ruten starter jobben i GitHub med
`workflow_dispatch`, med mindre den allerede kjører eller står i kø. GitHubs egen planlegging er tatt ut,
fordi den startet jobbene timevis for sent. `GITHUB_DISPATCH_TOKEN` utløper 18.12.2027 og må fornyes før det. Tidene står i `lib/utlosere.ts` og må stemme med `vercel.json`.

Hvert dashbord konfigureres i `config/` (`config/maritim/`, `config/kritisk/`, `config/pa/`, og roten for WA Helse).

### Første lasting

Dashbordet henter først den gjeldende stortingsperioden (`/api/data`, `/api/<sektor>/data`). Voteringer og saker
fra tidligere perioder hentes etterpå fra `…/data/voteringer` og `…/data/eldre` (`lib/delData.ts`, `lib/sektorData.ts`).

## KI

- KI-agenten bruker Anthropic (`lib/ki/agent.ts`). Instruksene står i `PRINSIPPER`.
- Kostnadsgrensen er 0,50 USD per kjøring og 20 USD per måned, felles for alle dashbord. Den håndheves i
  `lib/ki/budsjett.ts`.
- KI kjøres aldri ved sidevisning, søk eller filtrering. Analysene lagres og gjenbrukes.

## Sikkerhet

- **Innlogging:** et passord per dashbord, satt som miljøvariabel. Passordet gir en informasjonskapsel
  (SHA-256 av passord og `AUTH_SECRET`, httpOnly, 30 dager). Mangler variabelen, slipper ingen inn på det dashbordet.
- **Middleware** (`middleware.ts`) stenger alle sider og API-ruter for dem som ikke er innlogget på riktig dashbord.
  API-ruter svarer 401.
- **Sperre mot gjetting** (`lib/innloggingsvern.ts`): etter 10 feil forsøk fra samme adresse på 15 minutter
  stenges innloggingen for adressen ut perioden. IP-adressen lagres ikke, bare en hash.
- **Sikkerhetshoder** (`next.config.mjs`): siden kan ikke bygges inn i andre nettsider, og nettleseren gjetter ikke
  filtyper. Vercel legger på HSTS.
- **Hemmeligheter** står bare i Vercel-miljøvariabler og GitHub-secrets, aldri i koden. Repoet er offentlig.
- E-postinnlogging per bruker er under arbeid. Når den er på plass, skal de felles passordene byttes.

## Miljøvariabler

Settes i Vercel (Settings → Environment Variables). Skriptene i Actions bruker GitHub-secrets med samme navn.

| Variabel | Brukes til |
|---|---|
| `DASHBOARD_PASSWORD`, `…_MARITIM`, `…_KRITISK`, `…_PA` | Passord per dashbord |
| `AUTH_SECRET` | Salt for innloggingen. Byttes den, logges alle ut |
| `BLOB_READ_WRITE_TOKEN` | Vercel Blob (egne data) |
| `ANTHROPIC_API_KEY` | KI-agenten |
| `KI_MAANED_USD`, `KI_KJORING_USD` | Overstyrer KI-grensene (valgfritt) |
| `SUPABASE_URL`, `SUPABASE_SECRET_KEY`, `NEXT_PUBLIC_SUPABASE_*` | Supabase (settes av Vercel-integrasjonen) |
| `LAGRING` | `supabase` flytter egne data fra Blob til Supabase. Uten den brukes Blob |
| `CRON_SECRET` | Vercel sender den med hvert cron-kall. Uten den avviser `/api/cron` alle kall |
| `GITHUB_DISPATCH_TOKEN` | Finkornet GitHub-token som bare kan starte jobber i dette repoet (Actions: lese og skrive) |
| `DOFFIN_API_KEY` | GitHub-secret for norske anbud i WA Maritim og WA Kritisk infrastruktur |

## Lokalt

```bash
npm install
npm run data -- --sektor=maritim   # henter data for ett dashbord (helse, maritim, kritisk eller pa)
```

```bash
echo 'DASHBOARD_PASSWORD=test' > .env.local
echo 'AUTH_SECRET=en-lang-tilfeldig-tekst' >> .env.local
npm run dev                        # http://localhost:3000
```

Bak en proxy: `NODE_USE_ENV_PROXY=1 npm run data`. Uten `BLOB_READ_WRITE_TOKEN` virker ikke kunder, møter og
overvåking lokalt, men resten av dashbordet gjør det.

## Tester

```bash
npx tsc --noEmit                       # typekontroll
npx tsx scripts/radar-kvalitetstest.ts # signaler, saksmodell og selskapskoblinger mot historiske caser
npx tsx scripts/access-test.ts         # Access-modellen i WA Helse
npx tsx scripts/ki-budsjett-test.ts    # KI-budsjettet
```

## Design

Dashbordet bruker WA-designsystemet fra nettsiden. `app/tokens.css` er kopiert uendret derfra, og fontene i
`public/fonts/` er DM Sans og Source Serif 4 (SIL Open Font License). Endres merkevaren, kopieres `tokens.css` på nytt.

## Data og personvern

- Ingen kundenotater, kontaktpersoner, møte- eller pitchdata i repoet.
- Offentlige jobbadresser fra Stortinget og publiserte høringsinnspill ligger i dataene, slik kildene publiserer dem.
- Ingen e-postutsendelser, og ingen selskaper kontaktes automatisk.
