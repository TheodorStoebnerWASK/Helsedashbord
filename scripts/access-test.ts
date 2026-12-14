// Kvalitetstest av Access-vurderingen for utvalgte selskaper (ingen KI, ingen nettverk).
import { readFileSync } from 'node:fs';
import { analyserSelskap } from '../lib/selskapsanalyse';
import { accessVurdering, accessPoeng, KATEGORI_NAVN, FASE_NAVN, TJENESTER } from '../lib/access';

const acc = JSON.parse(readFileSync('data/access.json', 'utf8'));
const marked = JSON.parse(readFileSync('data/marked.json', 'utf8'));
const MAAL = process.argv.slice(2).length ? process.argv.slice(2) : ['921386540', '865684452', '828882082', '932264064'];
let feil = 0;
const sjekk = (ok: boolean, melding: string) => { if (!ok) { feil++; console.log('  FEIL:', melding); } };
for (const nr of MAAL) {
  const s = marked.selskaper.find((x: { nokkel: string }) => x.nokkel === nr);
  if (!s) { console.log(nr, 'ikke funnet'); feil++; continue; }
  const anl = analyserSelskap(s, acc, { marked }).anl.filter((a) => a.vekt >= 1.5);
  const rader = anl.map((a) => ({ a, v: accessVurdering(a) })).sort((x, y) => accessPoeng(y.a, y.v) - accessPoeng(x.a, x.v));
  console.log(`\n== ${s.navn} (${rader.length} anledninger)`);
  for (const { a, v } of rader.slice(0, 5)) {
    console.log(`- [${KATEGORI_NAVN[v.kategori]} · ${FASE_NAVN[v.fase]}] ${a.type} ${a.dato} – ${a.navn}: ${a.tekst}`);
    console.log(`    Hvorfor nå: ${v.hvorforNa}`);
    console.log(`    Tilbud: ${v.tilbud.join(' | ')}`);
    sjekk(v.tilbud.length <= 3 && v.tilbud.every((t) => TJENESTER.has(t)), 'tilbud utenfor katalogen eller over 3');
    sjekk(!/ventes .*siden|kan trenge hjelp|bør kontakte selskapet|skal planlegges nå|må svare på spørsmål nå/i.test(a.tekst + v.hvorforNa), 'forbudt formulering');
    sjekk(!(/klokkestopp/i.test(a.tekst) && v.kategori === 'kontakt'), 'klokkestopp gitt Kontakt nå');
    sjekk(!(/CHMP/.test(a.type) && /markedsføringstillatelse er gitt|godkjent i EU/i.test(v.hvorforNa)), 'CHMP behandlet som MT');
    sjekk(!(/Ikke innført/.test(a.type) && v.kategori === 'kontakt' && Date.now() - Date.parse(a.dato) > 120 * 864e5), 'gammelt avslag vist som nytt');
    sjekk(!(/CHMP/.test(a.type) && v.kategori === 'kontakt' && Date.now() - Date.parse(a.dato) > 90 * 864e5), 'gammel CHMP gitt Kontakt nå');
  }
}
console.log(feil ? `\n${feil} feil` : '\nAlle kontroller bestått');
process.exit(feil ? 1 : 0);
