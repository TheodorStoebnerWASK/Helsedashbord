// Etatoversikten: leder, ansatte og nettsted fra Enhetsregisteret, og logo fra etatens nettsted.
// Leder er daglig leder slik den er registrert i Brønnøysund (direktør, departementsråd eller administrerende direktør).
import { mkdirSync } from 'node:fs';
import { hentLogo, hentLedelse, domeneFra } from './selskaper.mjs';

const BRREG = 'https://data.brreg.no/enhetsregisteret/api/enheter/';

export async function hentEtater(etater, { rot, logg = console.log, gammel = {} }) {
  const dir = `${rot}public/logo`;
  mkdirSync(dir, { recursive: true });
  const ut = {};
  for (const e of etater) {
    if (!e.orgnr) continue;
    const x = { ...(gammel[e.orgnr] || {}) };
    try {
      const r = await fetch(BRREG + e.orgnr, { signal: AbortSignal.timeout(30000) });
      if (r.ok) {
        const j = await r.json();
        x.offisieltNavn = j.navn;
        x.ansatte = j.antallAnsatte ?? undefined;
        x.hjemmeside = j.hjemmeside || x.hjemmeside;
        x.kommune = j.forretningsadresse?.kommune || j.postadresse?.kommune;
      }
      const l = await hentLedelse(e.orgnr);
      if (l?.dagligLeder) x.leder = l.dagligLeder;
      if (l?.styreleder) x.styreleder = l.styreleder;
    } catch (err) { logg(`Etat ${e.navn}: ${err.message.slice(0, 60)}`); }
    // Departementene ligger på regjeringen.no, som stenger for automatisk henting; de får et merke i stedet
    const domene = domeneFra(e.url) && !/regjeringen\.no/.test(e.url) ? domeneFra(e.url) : domeneFra(x.hjemmeside);
    if (domene && !/regjeringen\.no/.test(domene)) x.logo = await hentLogo({ nokkel: `etat-${e.orgnr}`, navn: e.navn, domene }, dir, null) || x.logo;
    ut[e.orgnr] = x;
  }
  logg(`Etater: ${Object.keys(ut).length} fra Brønnøysund, ${Object.values(ut).filter((x) => x.leder).length} med leder, ${Object.values(ut).filter((x) => x.logo).length} med logo`);
  return ut;
}
