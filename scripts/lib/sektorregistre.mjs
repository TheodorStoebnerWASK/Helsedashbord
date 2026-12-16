// Offentlige sektorregistre med organisasjonsnummer: dokumentert regulatorisk eksponering for virksomheter i
// markedsregisteret i WA Public Affairs. Hvert register hentes fra kilden ved hver kjøring av scripts/pa-selskaper.mjs.
// Feiler hentingen, brukes forrige vellykkede uttrekk (data/pa/sektorregistre.json), slik at registreringene ikke
// forsvinner fordi en nettside er nede. Bare offentlige foretaksopplysninger (navn, orgnr, registerets egne felt).
//
// Nytt register: legg til en oppføring i REGISTRE med en lesefunksjon som returnerer [{ orgnr, navn, merknad? }].
import { readFile, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';

const tekst = (s) => s.replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&#x27;|&#39;/g, "'").replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

/** Nkoms oversikt over kommersielle datasenteroperatører (datasenterforskriften). Kolonner: firmanavn, orgnr, kryptoutvinning. */
function lesNkomDatasenter(html) {
  const ut = [];
  for (const m of html.matchAll(/<tr[^>]*>\s*<td[^>]*>([\s\S]*?)<\/td>\s*<td[^>]*>\s*([\d\s]{9,11})\s*<\/td>\s*<td[^>]*>([\s\S]*?)<\/td>/g)) {
    const orgnr = m[2].replace(/\s/g, '');
    if (!/^\d{9}$/.test(orgnr)) continue;
    const krypto = tekst(m[3]);
    ut.push({ orgnr, navn: tekst(m[1]), merknad: /^ja/i.test(krypto) ? `Kryptoutvinning: ${krypto.replace(/^ja\s*/i, '').replace(/[()]/g, '').trim() || 'ja'}` : undefined });
  }
  return ut;
}

/** RMEs liste over selskaper med gyldig omsetningskonsesjon (energiloven). JSON-tjenesten bak listen på nve.no. */
const RME_ROLLER = { Kraftomsetning: 'kraftomsetning', Kraftproduksjon: 'kraftproduksjon', Distribusjonsnett: 'distribusjonsnett', Regionalnett: 'regionalnett', Sentralnett: 'transmisjonsnett', VidereskalgAvKonsesjonskraft: 'videresalg av konsesjonskraft', Aggregatorvirksomhet: 'aggregator' };
function lesRmeOmsetning(tekst) {
  return JSON.parse(tekst).map((x) => {
    const orgnr = String(x.Organisasjonsnummer || '').padStart(9, '0');
    const roller = Object.entries(RME_ROLLER).filter(([k]) => x[k]).map(([, v]) => v);
    return { orgnr, navn: x.Navn, merknad: [x.KonsesjonsTypeBeskrivelse, roller.join(', ')].filter(Boolean).join(': ') || undefined };
  }).filter((x) => /^\d{9}$/.test(x.orgnr));
}

export const REGISTRE = [
  {
    id: 'nkom-datasenter', navn: 'Nkom: datasenteroperatør', kilde: 'https://nkom.no/datasenter/oversikt',
    // Virksomhetene plasseres i undersektoren Datasentre når næringskoden ikke sier noe mer presist
    under: 'datasenter', les: lesNkomDatasenter, min: 20,
    // Tekst i selskapsprofilen; begynnelsen må svare til «lisens» i config/pa/eksponering.json
    tekst: 'Registrert datasenteroperatør hos Nkom',
    // Registeret er lite og presist: alle virksomhetene tas med i markedsregisteret
    alltidMed: true,
  },
  {
    id: 'rme-omsetningskonsesjon', navn: 'RME: omsetningskonsesjon', kilde: 'https://www.nve.no/umbraco/api/license/GetTradingLicensees?period=4',
    under: 'energi', les: lesRmeOmsetning, min: 400,
    tekst: 'Omsetningskonsesjon hos RME',
    // Over 800 konsesjonærer, også kommuner og små produsenter: registreringen legges bare på virksomheter som
    // allerede er med i markedsregisteret, og avgrensningen per næringskode gjelder som før
    alltidMed: false,
  },
];

/** Henter alle registrene. Returnerer { data, logg } der data[id] = { hentet, kilde, navn, under, enheter[] }. */
export async function hentSektorregistre(fil) {
  const før = existsSync(fil) ? JSON.parse(await readFile(fil, 'utf8')) : {};
  const data = {}; const logg = [];
  for (const r of REGISTRE) {
    try {
      const res = await fetch(r.kilde, { signal: AbortSignal.timeout(40000), headers: { Accept: 'application/json, text/html' } });
      if (!res.ok) throw new Error(String(res.status));
      const enheter = r.les(await res.text());
      // Et uttrekk med langt færre enheter enn forventet tyder på at siden er endret; behold forrige
      if (enheter.length < (r.min || 1)) throw new Error(`bare ${enheter.length} enheter`);
      data[r.id] = { navn: r.navn, kilde: r.kilde, under: r.under, tekst: r.tekst, alltidMed: r.alltidMed, hentet: new Date().toISOString().slice(0, 10), enheter };
      logg.push(`${r.navn}: ${enheter.length} enheter`);
    } catch (e) {
      if (før[r.id]) { data[r.id] = { ...før[r.id], tekst: r.tekst, alltidMed: r.alltidMed }; logg.push(`${r.navn}: henting feilet (${e.message}), bruker uttrekket fra ${før[r.id].hentet}`); }
      else logg.push(`${r.navn}: henting feilet (${e.message}), ingen tidligere uttrekk`);
    }
  }
  await writeFile(fil, JSON.stringify(data, null, 1) + '\n');
  return { data, logg };
}
