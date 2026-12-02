// Etatoversikten: leder, ansatte og nettsted fra Enhetsregisteret, og logo fra etatens nettsted.
// Leder er daglig leder slik den er registrert i Brønnøysund (direktør, departementsråd eller administrerende direktør).
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { hentLogo, hentLedelse, domeneFra } from './selskaper.mjs';

const BRREG = 'https://data.brreg.no/enhetsregisteret/api/enheter/';
const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };

/** Riksvåpenet fra Wikimedia Commons (fritt), brukt som logo for departementene. Hentes én gang. */
async function riksvapen(dir, logg) {
  const fil = `${dir}/riksvapen.png`;
  if (existsSync(fil)) return '/logo/riksvapen.png';
  try {
    const api = 'https://commons.wikimedia.org/w/api.php?action=query&titles=File:Coat_of_arms_of_Norway.svg&prop=imageinfo&iiprop=url&iiurlwidth=160&format=json';
    const j = await (await fetch(api, { headers: UA, signal: AbortSignal.timeout(30000) })).json();
    const url = Object.values(j.query?.pages || {})[0]?.imageinfo?.[0]?.thumburl;
    if (!url) throw new Error('fant ikke bildet');
    const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    writeFileSync(fil, Buffer.from(await r.arrayBuffer()));
    return '/logo/riksvapen.png';
  } catch (e) { logg(`ADVARSEL: riksvåpenet: ${e.message.slice(0, 80)}`); return undefined; }
}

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
    if (/regjeringen\.no/.test(e.url || '') || /departement/i.test(e.navn)) x.logo = await riksvapen(dir, logg) || x.logo;
    else if (domene && !/regjeringen\.no/.test(domene)) x.logo = await hentLogo({ nokkel: `etat-${e.orgnr}`, navn: e.navn, domene }, dir, null) || x.logo;
    ut[e.orgnr] = x;
  }
  logg(`Etater: ${Object.keys(ut).length} fra Brønnøysund, ${Object.values(ut).filter((x) => x.leder).length} med leder, ${Object.values(ut).filter((x) => x.logo).length} med logo`);
  return ut;
}
