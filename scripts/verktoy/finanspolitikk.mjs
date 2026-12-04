// Bygger config/pa/finanspolitikk.json fra Nasjonalbudsjettene (Meld. St. 1, `pdftotext -layout`).
// Lange tidsserier tas fra det nyeste dokumentet (siste revisjon av tallene); i tillegg lagres anslagene for
// budsjettåret slik de sto i hvert enkelt nasjonalbudsjett, for sammenligning mellom anslag og utfall.
// Bruk: node scripts/verktoy/finanspolitikk.mjs <mappe med stm*.txt> > config/pa/finanspolitikk.json
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { lesNasjonalbudsjett } from './nasjonalbudsjett.mjs';

const TALL = /-?\d{1,3}(?: \d{3})*(?:,\d+)?|(?<=\s)-(?=\s|$)/g;
const tall = (s) => (s === '-' ? null : Number(s.replace(/ /g, '').replace(',', '.')));

function tabell(l, tittelRx, kolonner, min = 2000) {
  const start = l.findIndex((x) => tittelRx.test(x));
  if (start < 0) throw new Error(`fant ikke ${tittelRx}`);
  const ut = {};
  for (let i = start + 1; i < Math.min(l.length, start + 80); i++) {
    const m = l[i].match(/^\s*((?:19|20)\d\d)\s+(.*)$/);
    if (!m) { if (Object.keys(ut).length && /^Kilde/.test(l[i].trim())) break; continue; }
    const v = (m[2].match(TALL) || []).map(tall);
    if (v.length !== kolonner.length) throw new Error(`${m[1]}: ${v.length} tall, ventet ${kolonner.length} (${l[i].trim()})`);
    if (+m[1] >= min) ut[m[1]] = Object.fromEntries(kolonner.map((k, j) => [k, v[j]]));
  }
  return ut;
}

const mappe = process.argv[2];
const filer = readdirSync(mappe).filter((f) => /^stm\d{8}0001000dddpdfs\.txt$/.test(f)).sort();
const nyeste = filer[filer.length - 1];
const nyesteAar = Number(nyeste.slice(7, 11));
const l = readFileSync(join(mappe, nyeste), 'utf8').replace(/−/g, '-').split('\n');

// Tabell 1.3: oljekorrigert og strukturelt overskudd (mill. kr), prosent av trend-BNP og endring fra året før
const t13 = tabell(l, /^Tabell 1\.\d+ Det strukturelle oljekorrigerte budsjettoverskuddet\. Mill\. kroner/, ['oljekorrigert', 'norgesBank', 'regnskap', 'aktivitet', 'strukturelt', 'pstBnp', 'endring']);
// Tabell 3.15: fondet, 3-prosentbanen og strukturelt underskudd (mrd. kr)
const t315 = tabell(l, /^Tabell 3\.\d+ Statens pensjonsfond utland, 3 prosent realavkastning/, ['fond', 'tre', 'strukturelt', 'treFast', 'struktureltFast', 'avvik', 'pstBnp', 'pstFond']);
// Tabell 1.2: anslag på strukturelt overskudd (prosent av trend-BNP) i hvert NB og RNB
const s12 = l.findIndex((x) => /^Tabell 1\.\d+ Strukturelt oljekorrigert overskudd på statsbudsjettet\. Anslag gitt i ulike/.test(x));
const anslag = {};
for (let i = s12 + 1; i < s12 + 60; i++) {
  const m = l[i].match(/^(R?NB)(\d\d)\s+(.*)$/);
  if (!m) continue;
  const v = (m[3].match(/-?\d+,\d/g) || []).map(tall);
  // Raden slutter alltid med anslaget for dokumentets eget år (tabellen har hull for 2021-2022 i noen rader)
  if (v.length) (anslag[2000 + Number(m[2])] ||= {})[m[1].toLowerCase()] = -v[v.length - 1]; // underskudd som positivt tall
}

// Hvert nasjonalbudsjett: anslag for budsjettåret slik det ble lagt fram
const perDok = {};
for (const f of filer) {
  const aar = Number(f.slice(7, 11));
  const r = lesNasjonalbudsjett(readFileSync(join(mappe, f), 'utf8').replace(/−/g, '-'), aar);
  const forst = (k, skala = 1) => { const x = r[k]?.find((y) => y.ar[aar] != null && Math.abs(y.ar[aar]) < 50000); return x ? Math.round(Math.abs(x.ar[aar]) * skala * 10) / 10 : null; };
  perDok[aar] = {
    dokument: `Meld. St. 1 (${aar - 1}–${aar}) Nasjonalbudsjettet ${aar}`,
    oljekorrigert: forst('oljekorrigert') ?? forst('overfortSpu'), spuVerdi: forst('spuVerdi'), totaleUtgifter: forst('totaleUtgifter'), utgifterUtenomPetro: forst('utgifterUtenomPetro'),
  };
}

const serie = {};
for (const a of Object.keys(t13)) {
  const x = t13[a]; const y = t315[a] || {};
  serie[a] = {
    oljekorrigert: x.oljekorrigert != null ? -x.oljekorrigert : null, // underskudd, mill. kr (dokumentet viser overskudd med minus)
    strukturelt: x.strukturelt != null ? -x.strukturelt : null,
    pstBnp: x.pstBnp != null ? -x.pstBnp : null,
    indikator: x.endring != null ? -x.endring : null, // budsjettindikator: positiv = ekspansiv
    fond: y.fond ?? null, tre: y.tre ?? null, treFast: y.treFast ?? null, struktureltFast: y.struktureltFast ?? null, avvik: y.avvik ?? null, pstFond: y.pstFond ?? null,
  };
}
console.log(JSON.stringify({
  kilde: `Finansdepartementet, Nasjonalbudsjettet (Meld. St. 1) ${filer.map((f) => f.slice(7, 11)).join(', ')}. Lange tidsserier fra Nasjonalbudsjettet ${nyesteAar}, tabell 1.3 og 3.15.`,
  enhet: { oljekorrigert: 'mill. kroner', strukturelt: 'mill. kroner', pstBnp: 'prosent av trend-BNP for Fastlands-Norge', indikator: 'prosentenheter av trend-BNP, positiv = ekspansiv', fond: 'mrd. kroner ved inngangen til året', tre: 'mrd. kroner (3 prosent av fondet)', treFast: `mrd. ${nyesteAar}-kroner (3 prosent av fondet)`, struktureltFast: `mrd. ${nyesteAar}-kroner`, avvik: `mrd. ${nyesteAar}-kroner, avvik fra 3-prosentbanen`, pstFond: 'prosent av fondskapitalen' },
  vintage: nyesteAar,
  serie, anslag, perDok,
}, null, 1));
