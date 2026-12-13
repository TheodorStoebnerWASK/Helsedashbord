// Henter eldre, historiske originaldokumenter fra Stortinget og lagrer de relevante avsnittene som testgrunnlag
// (data/pa/radar/test/historisk.json). Kjøres manuelt: node scripts/radar-historisk.mjs
//
// Avsnittene lagres slik de står i originaldokumentet, med dokumentets dato. Ingen fasit fra senere hendelser lagres;
// kvalitetstesten (scripts/radar-kvalitetstest.ts) kjører regelmotoren på avsnittene som om dokumentet var nytt.
import fs from 'node:fs';
import { avsnittFraStortingXml } from './lib/radar/tekst.mjs';

const SAKER = [
  { id: 'inns-201617-445s', tema: 'melk', tittel: 'Innst. 445 S (2016-2017) Jordbruksoppgjøret 2017', filter: /melk|mjølk|kvote|prisutjevning/i },
  { id: 'inns-201617-356l', tema: 'gjeld', tittel: 'Innst. 356 L (2016-2017) Lov om gjeldsinformasjon ved kredittvurdering av privatpersoner', filter: /gjeldsinformasjon|gjeldsopplysning|kreditt/i },
  { id: 'inns-202122-361s', tema: 'gjeld', tittel: 'Innst. 361 S (2021-2022) Representantforslag om styrking og utvidelse av Gjeldsregisteret', filter: /gjeldsregist|gjeldsinformasjon|gjeldsopplysning/i },
  { id: 'inns-201516-311', tema: 'refusjon', tittel: 'Innst. 311 L (2015-2016) Endringer i legemiddelloven (refusjonskontrakter og rabatter)', filter: /refusjon|rabatt|legemiddel|blåresept/i },
  { id: 'inns-202223-037s', tema: 'refusjon', tittel: 'Innst. 37 S (2022-2023) Representantforslag om migrenepasienter med individuell refusjon (CGRP-hemmere)', filter: /refusjon|CGRP|legemiddel|migrene/i },
  { id: 'inns-201819-350l', tema: 'konsesjon', tittel: 'Innst. 350 L (2018-2019) Endringer i akvakulturloven (tilpasning av produksjon av hensyn til miljøet)', filter: /akvakultur|tillatelse|konsesjon|produksjon/i },
  { id: 'inns-201617-438l', tema: 'konsesjon', tittel: 'Innst. 438 L (2016-2017) Endringer i konsesjonslovgivningen for vannkraft (lovrevisjon)', filter: /konsesjon|vilkår|revisjon|vannkraft/i },
  { id: 'inns-201718-322s', tema: 'konsesjon', tittel: 'Innst. 322 S (2017-2018) Representantforslag om regelverk for konsesjoner innen havvind', filter: /havvind|konsesjon|tildeling/i },
  { id: 'inns-202021-009s', tema: 'co2', tittel: 'Innst. 9 S (2020-2021) Bevilgninger på statsbudsjettet 2021 (energi og miljø)', filter: /CO2-kompensasjon|CO₂-kompensasjon|kompensasjon for indirekte|CO2-kompensasjonsordning/i },
];

const sesjon = (id) => { const m = id.match(/-(\d{4})(\d{2})-/); return `${m[1]}-20${m[2]}`; };
const lister = {};
async function dato(id) {
  const s = sesjon(id);
  if (!lister[s]) lister[s] = (await (await fetch(`https://data.stortinget.no/eksport/publikasjoner?publikasjontype=innstilling&sesjonid=${s}&format=json`)).json()).publikasjoner_liste || [];
  const p = lister[s].find((x) => x.id === id);
  const ms = p && Number((p.tilgjengelig_dato || '').match(/\d+/)?.[0]);
  return ms ? new Date(ms).toISOString().slice(0, 10) : undefined;
}

const ut = { hentet: new Date().toISOString().slice(0, 10), kilde: 'data.stortinget.no/eksport/publikasjon', dokumenter: [] };
for (const s of SAKER) {
  const r = await fetch(`https://data.stortinget.no/eksport/publikasjon?publikasjonid=${s.id}`);
  if (!r.ok) { console.log('FEIL', s.id, r.status); continue; }
  const { avsnitt } = avsnittFraStortingXml(await r.text());
  const valgt = avsnitt.filter((a) => s.filter.test(a.tekst)).map((a) => ({ n: a.n, kapittel: a.kapittel, tekst: a.tekst, del: a.del }));
  const d = await dato(s.id);
  console.log(s.id, d, `${avsnitt.length} avsnitt, ${valgt.length} relevante`);
  ut.dokumenter.push({ id: s.id, tema: s.tema, tittel: s.tittel, dato: d, url: `https://www.stortinget.no/no/Saker-og-publikasjoner/Publikasjoner/Innstillinger/Stortinget/${sesjon(s.id)}/${s.id}/`, avsnitt: valgt });
}
fs.mkdirSync('data/pa/radar/test', { recursive: true });
fs.writeFileSync('data/pa/radar/test/historisk.json', JSON.stringify(ut, null, 1));
console.log('Lagret data/pa/radar/test/historisk.json');
