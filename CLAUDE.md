# CLAUDE.md

WA-dashbordet: fire dashbord i én kodebase (Next.js på Vercel): WA Helse, WA Maritim, WA Kritisk infrastruktur og WA Public Affairs.

## Språk

All brukervendt tekst skal følge [`WA-SPRAKGUIDE.md`](WA-SPRAKGUIDE.md). Det gjelder faste tekster i grensesnittet,
regelbaserte formuleringer, rapporter og PDF, og KI-agentens instrukser. Les guiden før du skriver eller endrer tekst.

Kortversjon:
- Skriv for erfarne rådgivere: kort, aktivt bokmål. Ingen «Her kan du …»-introer, lærebokforklaringer, reklamespråk
  eller lange tankestreker. Fanenavnet sier hva siden er.
- Forklaringer av metode, datagrunnlag og forbehold legges i `<Metode>` (`components/Metode.tsx`), ikke i løpende tekst.
  Behold kildehenvisninger, lisens- og personvernforbehold og informasjon om datakvalitet.
- Statusverb må stemme med dokumentet: vurderer, anbefaler, foreslår, har vedtatt. Skill høringsfrist,
  publiseringsdato og ikrafttredelse.
- Tekster kortes aldri midt i en setning. Bruk `helSetning` og `utenHalvSetning` i `lib/tekst.ts`.
- Ikke endre maskinverdier, ruter, enums eller kategorier for å endre en visningsetikett.

## KI-agenten

- Prompten ligger i `lib/ki/agent.ts` (`PRINSIPPER`), Access-modellen i `config/ki/access-modell.json`.
- Kostnadsgrensen er 0,50 USD per kjøring og 20 USD per måned, felles for begge dashbordene (`lib/ki/budsjett.ts`).
- KI kjøres aldri ved sidevisning, søk eller filtrering, og brukes ikke til språkvask av kode eller lagrede analyser.
- Ikke hardkod særregler for enkeltsaker. Lærdommen skal gjelde alle sektorer.

## Data og personvern

- Ingen kundenotater, kontaktpersoner, møte- eller pitchdata i repoet. Ingen telefonnumre, e-postadresser eller
  fødselsdatoer for ansatte eller politikere.
- Hemmeligheter bare i GitHub-secrets eller Vercel-miljøvariabler.
- Ingen e-postutsendelser, og ingen selskaper kontaktes automatisk.
