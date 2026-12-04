// Henter nøkkeltall for finanspolitikken fra Nasjonalbudsjettet (Meld. St. 1, PDF gjort om med `pdftotext -layout`).
// For hver rad (f.eks. «Strukturelt oljekorrigert underskudd») leses tallene i tabellen sammen med årstallene i tabellhodet.
// Bare tabeller der antall tall stemmer med antall år brukes. Ingen tall beregnes her.
import { readFileSync } from 'node:fs';

const TALL = /-?\d{1,3}(?: \d{3})*(?:,\d+)?/g;
const tall = (s) => Number(s.replace(/ /g, '').replace(',', '.'));

export const RADER = {
  oljekorrigert: /^\s*(?:=\s*)?Oljekorrigert (?:underskudd|overskudd)\b/i,
  strukturelt: /^\s*Strukturelt,? oljekorrigert (?:budsjett)?underskudd(?:,? mrd\. kroner| i løpende priser)?[\s.]*\d/i,
  pstFond: /^\s*(?:Prosent av fondskapitalen|Målt i pst\. av Statens pensjonsfond utland|I prosent av kapitalen i Statens pensjonsfond utland)/i,
  pstBnp: /^\s*(?:Prosent av trend-BNP|Målt i pst\. av trend-BNP)/i,
  impuls: /^\s*(?:Budsjettimpuls|Budsjettindikator|Endring fra året før i prosentpoeng \(budsjettindikator\))/i,
  utgiftsvekst: /^\s*Reell,? underliggende utgiftsvekst/i,
  forventetAvkastning: /^\s*Forventet realavkastning/i,
  overfortSpu: /^\s*\+?\s*Overført fra Statens pensjonsfond utland/i,
  kontantstrom: /^\s*-?\s*Netto kontantstrøm fra petroleumsvirksomhet/i,
  spuVerdi: /^\s*Markedsverdien av Statens pensjonsfond utland/i,
  totaleUtgifter: /^\s*Totale utgifter\b/i,
  utgifterUtenomPetro: /^\s*2\s+Utgifter utenom petroleumsvirksomhet/i,
};

export function lesNasjonalbudsjett(tekst, budsjettaar) {
  const l = tekst.split('\n');
  const ut = {};
  for (const [nokkel, rx] of Object.entries(RADER)) {
    const funn = [];
    for (let i = 0; i < l.length; i++) {
      if (!rx.test(l[i])) continue;
      // Tallene står etter prikkelinjen; fjern fotnotetall som henger på etiketten
      const del = l[i].replace(/^[^\d-]*?(?:\.\s*){2,}|^.*?\s{3,}/, '');
      const verdier = (del.match(TALL) || []).map(tall);
      // Tabellhodet: nærmeste linje over med minst tre årstall
      let aar = null;
      for (let j = i - 1; j >= Math.max(0, i - 45); j--) {
        const a = l[j].match(/\b(?:19|20)\d\d\b/g);
        if (a && a.length >= 3 && !/[a-zæøå]{4}/i.test(l[j].replace(/\b(?:Regnskap|Anslag|Saldert|budsjett|Prognose|Prop|RNB|NB)\w*/gi, ''))) { aar = a.map(Number); break; }
      }
      if (!aar || verdier.length !== aar.length || !aar.includes(budsjettaar)) continue;
      funn.push({ linje: i + 1, ar: Object.fromEntries(aar.map((a, k) => [a, verdier[k]])) });
    }
    if (funn.length) ut[nokkel] = funn;
  }
  return ut;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const f of process.argv.slice(2)) {
    const aar = Number(f.match(/stm(\d{4})/)[1]) + 1;
    const r = lesNasjonalbudsjett(readFileSync(f, 'utf8'), aar);
    console.log('==', aar);
    for (const [k, v] of Object.entries(r)) console.log(' ', k.padEnd(20), v.map((x) => `[${x.linje}] ` + Object.entries(x.ar).map(([a, b]) => `${a}:${b}`).join(' ')).join(' || '));
  }
}
