// Setter sammen det rådgiverne ser i radaren: signaler (med tilbakemelding), selskapskoblinger, salgsmuligheter,
// kundeoppfølging og milepæler. Kjøres på serveren; kunde- og profildata forlater aldri serveren uten innlogging.
import { lesFil, endreFil } from '@/lib/overvaking/lager';
import { radarData, justerMedTilbakemelding } from './data';
import { alleSelskaper } from './selskaper';
import { koblinger, lagIndeks } from './kobling';
import { sektorerFor, hovedsektorerFor } from './sektorer';
import { budsjett, historisk, lagTittel, prosess } from './kvalitet';
import { analyser, type Analyse } from './analyse';
import { aktorType, stortingsstatus } from './rens';
import { tomRadar, type DokInfo, type Kobling, type RadarFil, type RadarSelskap, type Signal } from './typer';

export const lesRadar = () => lesFil<RadarFil>('radar', tomRadar);
export const endreRadar = <R,>(f: (d: RadarFil) => R) => endreFil<RadarFil, R>('radar', tomRadar, f);

/** Analysen per signal (fylles av bygg(), der koblingene er kjent) */
const ANALYSE = new Map<string, Analyse>();
export const analyseFor = (s: Signal) => ANALYSE.get(s.id) ?? analyser(s);

/** Signalet slik det sendes til nettleseren (uten lange felt som ikke trengs i listene) */
export function kortSignal(s: Signal, d?: DokInfo) {
  const a = analyseFor(s);
  return {
    niva: a.niva, venter: a.venter || undefined, tidskritisk: a.tidskritisk || undefined, dagerTilFrist: a.dagerTilFrist, betydning: a.betydning, begrunnede: a.begrunnede, vekt: a.vekt, grunnlag: a.grunnlag,
    id: s.id, dok: s.dok, dato: s.dato, kilde: s.kilde, funnet: s.funnet, tittel: lagTittel(s), hist: historisk(s) || undefined, budsjett: budsjett(s) || undefined, prosess: prosess(s), kategori: a.kategori, type: s.ki?.type || s.type, avsender: s.avsender,
    utdrag: s.utdrag.length > 700 ? s.utdrag.slice(0, 700) + '…' : s.utdrag, sted: s.sted, endring: s.ki?.hvaEndres || (s.endring && s.endring.length >= 40 && /\p{L}{4,}\s+\p{L}{4,}/u.test(s.endring) ? s.endring : undefined), dagens: s.ki?.dagens ?? s.dagens, nytt: s.ki?.nytt ?? s.nytt,
    retning: s.retning, dimensjoner: s.dimensjoner, sektorer: sektorerFor(s), hoved: hovedsektorerFor(s), bransjer: [...new Set([...s.bransjer, ...(s.ki?.bransjer || [])])],
    negert: s.ki ? s.ki.negert : s.negert, avvist: s.ki ? s.ki.avvist : s.avvist, forbehold: s.ki?.forbehold?.length ? s.ki.forbehold : s.forbehold,
    milepael: s.milepael, prioritet: s.prioritet, gjentakelse: s.gjentakelse, nyIVersjon: s.nyIVersjon, metadata: s.metadata, regel: s.regel,
    konsekvenser: s.ki?.dyp?.konsekvenser || s.ki?.konsekvenser, kiVurdering: s.ki?.vurdering, kiModell: s.ki ? (s.ki.dyp?.modell || s.ki.modell) : undefined,
    radgivningsbehov: s.ki?.dyp?.radgivningsbehov,
    dokTittel: d?.tittel, dokType: d?.dokType, dokUrl: d?.url,
    aktor: aktorType(s, d?.dokType), stortingsstatus: stortingsstatus(s.dok), forslagsstiller: s.ki?.forslagsstiller, politiskStatus: s.ki?.status, analysert: !!s.ki,
  };
}
export type KortSignal = ReturnType<typeof kortSignal>;

/** Vindu for hva som vises: signaler fra dokumenter datert de siste 18 månedene */
const VINDU_DAGER = 540;
let koblingCache: { nøkkel: string; tid: number; per: Map<string, { liste: Kobling[]; muligTotalt: number }>; selskaper: RadarSelskap[] } | null = null;

export async function bygg(radar: RadarFil) {
  const { signaler, dokumenter, kilder, logg } = radarData();
  const grense = new Date(Date.now() - VINDU_DAGER * 864e5).toISOString().slice(0, 10);
  const aktuelle = justerMedTilbakemelding(signaler.filter((s) => (s.dato || s.funnet) >= grense), radar.vurderinger, dokumenter);
  // Koblinger er dyre å regne ut. De gjenbrukes så lenge profilene og vurderingene er de samme. Etter ti minutter
  // regnes de ut på nytt i bakgrunnen (kunderelasjoner fra CRM-ene kan ha endret seg), mens forrige resultat brukes.
  const nøkkel = nøkkelFor(radar);
  const regn = async () => {
    const selskaper = await alleSelskaper(radar.profiler);
    const indeks = lagIndeks(selskaper);
    const per = new Map<string, { liste: Kobling[]; muligTotalt: number }>();
    const analyse = new Map<string, Analyse>();
    let i = 0;
    for (const s of aktuelle) {
      // Slipper til andre forespørsler underveis, så utregningen ikke låser serveren i flere sekunder
      if (++i % 250 === 0) await new Promise((r) => setImmediate(r));
      const uten = analyser(s);
      if (uten.niva !== 'ratreff' || radar.vurderinger[s.id]) per.set(s.id, koblinger(s, dokumenter[s.dok], indeks));
      analyse.set(s.id, per.has(s.id) ? analyser(s, per.get(s.id)!.liste) : uten);
    }
    ANALYSE.clear(); for (const [k, v] of analyse) ANALYSE.set(k, v);
    koblingCache = { nøkkel, tid: Date.now(), per, selskaper };
  };
  if (!koblingCache || koblingCache.nøkkel !== nøkkel) { await (pågår ||= regn().finally(() => { pågår = null; })); }
  else if (Date.now() - koblingCache.tid > 10 * 60_000 && !pågår) { pågår = regn().catch(() => {}).finally(() => { pågår = null; }); }
  return { aktuelle, dokumenter, kilder, logg, koblinger: koblingCache!.per, selskaper: koblingCache!.selskaper };
}
let pågår: Promise<void> | null = null;
const nøkkelFor = (radar: RadarFil) => JSON.stringify([Object.values(radar.profiler).map((p) => [p.orgnr, p.endret]), Object.keys(radar.vurderinger).length]);
/** Om koblingene for disse profilene allerede er regnet ut i denne instansen (da er bygg() raskt) */
export const byggKlar = (radar: RadarFil) => !!koblingCache && koblingCache.nøkkel === nøkkelFor(radar);

/** Salgsmuligheter: kommersielt relevante signaler med begrunnet selskapseksponering hos virksomheter som ikke er kunder.
 *  - Bransjerelevans alene gir aldri salgsmulighet.
 *  - At en virksomhet er nevnt i dokumentet er ikke nok: signalet må også ha egen kommersiell betydning.
 *  - Offentlige og administrative aktører (helseforetak, direktorater, kommuner) blir aldri salgsmuligheter.
 *  - Samme politiske prosess gir én mulighet per virksomhet, ikke én per dokument der intensjonen gjentas. */
export function muligheter(aktuelle: Signal[], per: Map<string, { liste: Kobling[] }>, radar: RadarFil) {
  const ut: { id: string; signal: string; orgnr: string; navn: string; niva: Kobling['niva']; grunn: string[]; kunde: boolean; ansvarligKunde?: string; manuell?: boolean; prosess?: string; flere?: string[] }[] = [];
  const sett = new Set<string>();
  const perProsess = new Map<string, (typeof ut)[number]>();
  // Automatiske kandidater bare fra nyere signaler (et halvt år); eldre saker ligger i signallisten og på profilene
  const grense = new Date(Date.now() - 183 * 864e5).toISOString().slice(0, 10);
  const kandidater = aktuelle.filter((s) => radar.vurderinger[s.id]?.status !== 'irrelevant' && analyseFor(s).niva === 'kommersiell' && (s.dato?.slice(0, 10) || s.funnet) >= grense)
    .sort((a, b) => analyseFor(b).vekt - analyseFor(a).vekt);
  for (const s of kandidater) {
    const a = analyseFor(s);
    const p = prosess(s) || s.dok;
    const liste = per.get(s.id)?.liste || [];
    // Koblinger som bare bygger på næringskoden (grunnprofilen), gir kandidater kun når signalet er blant de viktigste.
    // Begrepet må treffe en svært avgrenset gruppe (inntil 5), eller komme fra en konkret konsesjon (inntil 8 virksomheter). Bransjetreff gir aldri salgsmulighet.
    const viktig = a.kategori === 'raskt' || a.kategori === 'venter';
    for (const k of liste) {
      if (k.niva === 'mulig' || k.kunde || k.offentlig || k.ikkeSalg) continue;
      if (k.grunnprofil && !(viktig && ((k.bredde ?? 99) <= 5 || (k.lisens && (k.bredde ?? 99) <= 8)))) continue;
      if (k.niva === 'dokumentert' && !a.egenRelevans && !k.grunn.some((g) => g.startsWith('Signalet nevner'))) continue;
      const id = `${s.id}~${k.orgnr}`;
      const nøkkel = `${k.orgnr}|${p}`;
      const før = perProsess.get(nøkkel);
      if (før) { (før.flere ||= []).push(s.id); continue; }
      const m = { id, signal: s.id, orgnr: k.orgnr, navn: k.navn, niva: k.niva, grunn: k.grunn, kunde: false, ansvarligKunde: k.ansvarlig, prosess: prosess(s) };
      perProsess.set(nøkkel, m); sett.add(id); ut.push(m);
    }
  }
  // Muligheter rådgiverne har lagt til eller behandlet manuelt beholdes alltid
  for (const [id, m] of Object.entries(radar.muligheter)) {
    if (sett.has(id)) continue;
    const [sid, orgnr] = id.split('~');
    const k = per.get(sid)?.liste.find((x) => x.orgnr === orgnr);
    ut.push({ id, signal: sid, orgnr, navn: k?.navn || m.navn || orgnr, niva: k?.niva || 'mulig', grunn: k?.grunn || ['Lagt til manuelt'], kunde: !!k?.kunde, manuell: true });
  }
  return ut;
}

/** Kundeoppfølging: signaler med dokumentert eller sannsynlig sammenheng til eksisterende kunder */
export function kundeoppfolging(aktuelle: Signal[], per: Map<string, { liste: Kobling[] }>, radar: RadarFil) {
  const ut: { id: string; signal: string; orgnr: string; navn: string; niva: Kobling['niva']; grunn: string[]; ansvarlig?: string; sektorer: string[] }[] = [];
  for (const s of aktuelle) {
    if (radar.vurderinger[s.id]?.status === 'irrelevant' || analyseFor(s).niva === 'ratreff') continue;
    for (const k of per.get(s.id)?.liste || []) {
      // Bare konkret og begrunnet sammenheng: kunden er nevnt, eller profilens regelverk, ordning eller lisens er nevnt.
      // Bransjetilhørighet alene er ikke nok (det var dette som koblet f.eks. plan- og bygningsloven til legemiddelselskaper).
      if (!k.kunde || k.niva === 'mulig') continue;
      ut.push({ id: `${s.id}~${k.orgnr}`, signal: s.id, orgnr: k.orgnr, navn: k.navn, niva: k.niva, grunn: k.grunn, ansvarlig: k.ansvarlig, sektorer: k.sektorer });
    }
  }
  return ut;
}
