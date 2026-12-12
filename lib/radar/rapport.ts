// Rapporter fra radaren: umiddelbare varsler, daglig oppsummering per område og ukesrapport.
// Rapporten bygges på serveren for den innloggede rådgiveren. Kundeinformasjon tas bare med for innloggede brukere.
import type { Kobling, RadarFil, Signal } from './typer';
import { sektorerFor, hovedsektorerFor, HOVEDNAVN } from './sektorer';
import { kortSignal, muligheter, kundeoppfolging, analyseFor, type KortSignal } from './visning';
import { finnTeam } from '@/lib/team';
import type { DokInfo } from './typer';

export type RapportArt = 'umiddelbar' | 'daglig' | 'ukentlig';
export interface RapportFilter { dimensjon?: string; bransje?: string; sektor?: string; radgiver?: string; team?: string }

const dag = (d: Date) => d.toISOString().slice(0, 10);
/** Perioden rapporten gjelder: i dag, i går (daglig) eller siste sju dager (ukentlig) */
export function periode(art: RapportArt, nå = new Date()) {
  const til = dag(nå);
  const fra = art === 'ukentlig' ? dag(new Date(nå.getTime() - 7 * 864e5)) : art === 'daglig' ? dag(new Date(nå.getTime() - 864e5)) : til;
  return { fra, til, id: `${art}:${art === 'ukentlig' ? `${fra}–${til}` : til}` };
}

export function lagRapport(art: RapportArt, filter: RapportFilter, data: { aktuelle: Signal[]; dokumenter: Record<string, DokInfo>; koblinger: Map<string, { liste: Kobling[]; muligTotalt: number }> }, radar: RadarFil, { medKunder }: { medKunder: boolean }) {
  const p = periode(art);
  const radgiver = filter.radgiver ? finnTeam(filter.radgiver) : undefined;
  const passer = (s: Signal) => (!filter.sektor || sektorerFor(s).includes(filter.sektor) || hovedsektorerFor(s).includes(filter.sektor)) && (!filter.dimensjon || s.dimensjoner.includes(filter.dimensjon)) && (!filter.bransje || s.bransjer.includes(filter.bransje) || s.ki?.bransjer?.includes(filter.bransje));
  const når = (s: Signal) => s.dato?.slice(0, 10) || s.funnet;
  // Råtreff (historiske referanser, budsjettlinjer, gjentakelser, nektende setninger) kommer aldri med i rapporter
  const iPerioden = data.aktuelle.filter((s) => når(s) >= p.fra && når(s) <= p.til && passer(s) && radar.vurderinger[s.id]?.status !== 'irrelevant' && analyseFor(s).niva !== 'ratreff');
  // Bare dokumenterte og sannsynlige koblinger følger med i rapporter og utsendelser; bransjetreff alene er for svake
  const kort = (s: Signal) => ({ ...kortSignal(s, data.dokumenter[s.dok]), selskaper: (data.koblinger.get(s.id)?.liste || []).filter((k) => k.niva !== 'mulig').slice(0, 6).map((k) => ({ navn: k.navn, niva: k.niva, kunde: medKunder && k.kunde })) });
  // Bare kommersielt relevante signaler. Umiddelbare varsler krever analysert signal («Bør vurderes raskt»), en
  // tidskritisk frist og begrunnet selskapseksponering: uanalyserte råtreff og svake koblinger sendes aldri ut.
  const terskel = art === 'daglig' ? 40 : 35;
  const viktigste = iPerioden.filter((s) => { const a = analyseFor(s); return a.niva === 'kommersiell' && (art === 'umiddelbar' ? a.kategori === 'raskt' && a.tidskritisk && a.begrunnede > 0 : a.vekt >= terskel); })
    .sort((a, b) => analyseFor(b).vekt - analyseFor(a).vekt).slice(0, art === 'ukentlig' ? 10 : art === 'daglig' ? 15 : 8);
  const perId = new Map(data.aktuelle.map((s) => [s.id, s]));
  const iPer = new Set(iPerioden.map((s) => s.id));
  const muligeAlle = muligheter(iPerioden, data.koblinger, radar).filter((m) => iPer.has(m.signal) && radar.muligheter[m.id]?.status !== 'avvist');
  const nyeMuligheter = muligeAlle.filter((m) => {
    if (!radgiver) return true;
    const t = radar.muligheter[m.id];
    return t?.ansvarlig === radgiver.id || finnTeam(m.ansvarligKunde)?.id === radgiver.id;
  }).slice(0, 25).map((m) => ({ ...m, signal: kort(perId.get(m.signal)!), tilstand: radar.muligheter[m.id] }));
  const kunder = medKunder ? kundeoppfolging(iPerioden, data.koblinger, radar)
    .filter((k) => (!radgiver || finnTeam(k.ansvarlig)?.id === radgiver.id) && (!filter.team || k.sektorer.includes(filter.team)))
    .slice(0, 30).map((k) => ({ ...k, signal: kort(perId.get(k.signal)!) })) : [];
  const idag = dag(new Date()), om60 = dag(new Date(Date.now() + 60 * 864e5));
  const milepaler = data.aktuelle.filter((s) => s.milepael?.dato && s.milepael.dato >= idag && s.milepael.dato <= om60 && passer(s) && analyseFor(s).niva === 'kommersiell' && radar.vurderinger[s.id]?.status !== 'irrelevant')
    .sort((a, b) => a.milepael!.dato!.localeCompare(b.milepael!.dato!));
  // Én milepæl per dokument og dato, så samme frist ikke gjentas
  const settM = new Set<string>();
  const milepælListe = milepaler.filter((s) => { const n = `${s.dok}|${s.milepael!.dato}`; if (settM.has(n)) return false; settM.add(n); return true; }).slice(0, 15).map(kort);
  // Kjente intensjoner som er ført videre i nye dokumenter (bevegelse i saker vi kjenner)
  const videreført = iPerioden.filter((s) => s.gjentakelse?.art === 'videreført' && analyseFor(s).niva === 'kommersiell').slice(0, 10).map(kort);
  // Daglig: gruppert per hovedsektor
  const perOmrade: Record<string, KortSignal[]> = {};
  if (art === 'daglig') for (const s of viktigste) for (const b of (hovedsektorerFor(s).length ? hovedsektorerFor(s) : ['annet'])) (perOmrade[HOVEDNAVN[b] || 'Øvrige'] ||= []).push(kort(s));
  return { art, periode: p, filter, laget: new Date().toISOString(), antallSignaler: iPerioden.length, viktigste: viktigste.map(kort), muligheter: nyeMuligheter, kunder, milepaler: milepælListe.map(({ selskaper: _s, ...x }) => x), videreført: videreført.map(({ selskaper: _s, ...x }) => x), perOmrade };
}
export type Rapport = ReturnType<typeof lagRapport>;
