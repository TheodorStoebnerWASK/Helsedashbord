// Status for datainnhentingen i WA Public Affairs: når hver datafil sist ble oppdatert, og advarsler fra siste kjøring.
// Alderen regnes ut ved visning, slik at en innhenting som har stoppet helt også blir synlig.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Datakilde { fil: string; navn: string; kilde: string; frekvens: string; maksTimer: number }

export const DATAKILDER: Datakilde[] = [
  { fil: 'dashboard.json', navn: 'Saker, høringer og regjeringsdokumenter', kilde: 'Stortinget, regjeringen.no', frekvens: 'Flere ganger daglig', maksTimer: 30 },
  { fil: 'stortinget.json', navn: 'Stortinget: representanter, komiteer og voteringer', kilde: 'data.stortinget.no', frekvens: 'Flere ganger daglig', maksTimer: 30 },
  { fil: 'malinger.json', navn: 'Partibarometre', kilde: 'Poll of polls', frekvens: 'Flere ganger daglig', maksTimer: 30 },
  { fil: 'lokal.json', navn: 'Lokalpolitikk og lokale målinger', kilde: 'Poll of polls, valgresultat.no, Wikidata', frekvens: 'Daglig', maksTimer: 30 },
  { fil: 'okonomi.json', navn: 'Norsk økonomi', kilde: 'SSB, Norges Bank', frekvens: 'Daglig', maksTimer: 30 },
  { fil: 'nokkeltall.json', navn: 'Nøkkeltall', kilde: 'SSB, Eurostat', frekvens: 'Daglig', maksTimer: 30 },
  { fil: 'statsregnskap.json', navn: 'Statsregnskapet', kilde: 'SSB', frekvens: 'Daglig', maksTimer: 30 },
  { fil: 'budsjettposter.json', navn: 'Budsjettposter', kilde: 'DFØ, Stortinget', frekvens: 'Hver andre dag', maksTimer: 24 * 3 + 6 },
  { fil: 'skatt.json', navn: 'Skatt og avgifter', kilde: 'Lovdata', frekvens: 'Ukentlig', maksTimer: 24 * 8 },
  { fil: 'statsforvaltning.json', navn: 'Statsforvaltningen', kilde: 'Brønnøysundregistrene', frekvens: 'Ukentlig', maksTimer: 24 * 8 },
  { fil: 'forvaltningsdatabasen.json', navn: 'Forvaltningsdatabasen', kilde: 'Sikt', frekvens: 'Ukentlig', maksTimer: 24 * 8 },
  { fil: 'marked.json', navn: 'Selskapsregisteret', kilde: 'Brønnøysundregistrene, Finanstilsynet, Nkom', frekvens: 'Ukentlig', maksTimer: 24 * 8 },
];

interface Lagret { kjort?: string; advarsler?: string[]; kilder?: Record<string, { oppdatert?: string; kjoring?: Record<string, number> }> }

export function datastatus(naa = Date.now()) {
  let d: Lagret = {};
  try { d = JSON.parse(readFileSync(join(process.cwd(), 'data/pa/datastatus.json'), 'utf8')); } catch { /* ikke kjørt ennå */ }
  const kilder = DATAKILDER.map((k) => {
    const l = d.kilder?.[k.fil];
    const timer = l?.oppdatert ? (naa - Date.parse(l.oppdatert)) / 36e5 : null;
    return { ...k, oppdatert: l?.oppdatert, kjoring: l?.kjoring, forsinket: timer == null || timer > k.maksTimer };
  });
  // Selve statusfilen skrives av den vanlige innhentingen; er den gammel, har hele innhentingen stoppet
  const kjortTimer = d.kjort ? (naa - Date.parse(d.kjort)) / 36e5 : null;
  return { kjort: d.kjort, innhentingStoppet: kjortTimer == null || kjortTimer > 30, advarsler: d.advarsler || [], kilder, forsinket: kilder.filter((k) => k.forsinket).length };
}
