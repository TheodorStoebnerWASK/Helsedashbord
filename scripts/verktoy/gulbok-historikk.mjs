// Bygger config/pa/gulbok-historikk.json: regjeringens forslag (Prop. 1 S, Gul bok) per post for alle budsjettår
// vi har Gul bok for. Finansdepartementets nettsider stenger for automatiske oppslag, så PDF-ene lastes ned for hånd,
// gjøres om til tekst med `pdftotext -layout` og leses her. Tallene kontrolleres mot dokumentets egne summer.
// Bruk: node scripts/verktoy/gulbok-historikk.mjs <mappe med prp*guld*.txt> > config/pa/gulbok-historikk.json
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import { lesGulbok } from './gulbok.mjs';

// Orddeling fra PDF-en: «pensjons- kasse» → «pensjonskasse», men behold «helse- og omsorg»
const rens = (s) => (s || '').replace(/\u00ad\s*/g, '').replace(/(\p{L})- (?!og\b|eller\b|samt\b|til\b|m\.m\b)(\p{Ll})/gu, '$1$2').replace(/\s+/g, ' ').replace(/(\p{Ll}) departementet$/u, '$1departementet').trim();
const stor = (s) => (s ? s[0].toUpperCase() + s.slice(1) : s);

// Gul bok for disse årene ble lagt fram av avtroppende regjering; ny regjering la fram en tilleggsproposisjon
const TILLEGG = {
  2014: 'Lagt fram av regjeringen Stoltenberg II i oktober 2013. Regjeringen Solberg la fram endringer i Prop. 1 S Tillegg 1 (2013–2014).',
  2022: 'Lagt fram av regjeringen Solberg i oktober 2021. Regjeringen Støre la fram endringer i Prop. 1 S Tillegg 1 (2021–2022).',
};

const mappe = process.argv[2];
const ut = { kilde: 'Finansdepartementet, Gul bok (Prop. 1 S, «Forslag til vedtak om statsbudsjettet»). Tallene er lest fra PDF og kontrollert mot dokumentets summer per departement og totalt.', enhet: '1000 kroner', aar: {}, navn: {} };
for (const f of readdirSync(mappe).filter((x) => /^prp\d{8}0001guldddpdfs\.txt$/.test(x)).sort()) {
  const a0 = f.slice(3, 7); const aar = Number(a0) + 1;
  const r = lesGulbok(readFileSync(join(mappe, f), 'utf8'));
  if (r.avvik.length) { console.error(`${aar}: ${r.avvik.length} avvik, hoppet over`); continue; }
  const dep = []; const kat = [];
  const idx = (liste, n) => { if (!n) return -1; let i = liste.indexOf(n); if (i < 0) { i = liste.length; liste.push(n); } return i; };
  const p = {};
  for (const x of r.poster) {
    const id = String(x.kap).padStart(4, '0') + String(x.post).padStart(2, '0');
    const d = stor(rens(x.dep)); const k = x.kat && x.kat !== x.dep ? stor(rens(x.kat)) : null;
    const b = Math.round(x.b / 1000);
    if (p[id]) { p[id][0] += b; continue; } // samme post to ganger (sjelden): summer
    p[id] = [b, idx(dep, d), idx(kat, k)];
    ut.navn[id] = [rens(x.kn), rens(x.n)]; // nyeste år vinner (filene leses i stigende rekkefølge)
  }
  ut.aar[aar] = { dok: `Prop. 1 S (${a0}–${aar})`, ...(TILLEGG[aar] ? { merknad: TILLEGG[aar] } : {}), utgifter: Math.round(r.total.utgifter / 1e6), inntekter: Math.round(r.total.inntekter / 1e6), dep, kat, p };
  console.error(`${aar}: ${Object.keys(p).length} poster, ${dep.length} dep, ${kat.length} kat`);
}
process.stdout.write(JSON.stringify(ut));
