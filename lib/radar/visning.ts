// Setter sammen det rådgiverne ser i radaren: signaler (med tilbakemelding), selskapskoblinger, salgsmuligheter,
// kundeoppfølging og milepæler. Kjøres på serveren; kunde- og profildata forlater aldri serveren uten innlogging.
import { lesFil, endreFil } from '@/lib/overvaking/lager';
import { radarData, justerMedTilbakemelding } from './data';
import { alleSelskaper } from './selskaper';
import { koblinger, lagIndeks } from './kobling';
import { sektorerFor, hovedsektorerFor } from './sektorer';
import { budsjett, historisk, kategori, lagTittel, prosess } from './kvalitet';
import { tomRadar, type DokInfo, type Kobling, type RadarFil, type RadarSelskap, type Signal } from './typer';

export const lesRadar = () => lesFil<RadarFil>('radar', tomRadar);
export const endreRadar = <R,>(f: (d: RadarFil) => R) => endreFil<RadarFil, R>('radar', tomRadar, f);

/** Signalet slik det sendes til nettleseren (uten lange felt som ikke trengs i listene) */
export function kortSignal(s: Signal, d?: DokInfo) {
  return {
    id: s.id, dok: s.dok, dato: s.dato, kilde: s.kilde, funnet: s.funnet, tittel: lagTittel(s), hist: historisk(s) || undefined, budsjett: budsjett(s) || undefined, prosess: prosess(s), kategori: kategori({ prioritet: s.prioritet, historisk: historisk(s), budsjett: budsjett(s) }), type: s.ki?.type || s.type, avsender: s.avsender,
    utdrag: s.utdrag.length > 700 ? s.utdrag.slice(0, 700) + '…' : s.utdrag, sted: s.sted, endring: s.ki?.hvaEndres || (s.endring && s.endring.length >= 40 && /\p{L}{4,}\s+\p{L}{4,}/u.test(s.endring) ? s.endring : undefined), dagens: s.ki?.dagens ?? s.dagens, nytt: s.ki?.nytt ?? s.nytt,
    retning: s.retning, dimensjoner: s.dimensjoner, sektorer: sektorerFor(s), hoved: hovedsektorerFor(s), bransjer: [...new Set([...s.bransjer, ...(s.ki?.bransjer || [])])],
    negert: s.ki ? s.ki.negert : s.negert, avvist: s.ki ? s.ki.avvist : s.avvist, forbehold: s.ki?.forbehold?.length ? s.ki.forbehold : s.forbehold,
    milepael: s.milepael, prioritet: s.prioritet, gjentakelse: s.gjentakelse, nyIVersjon: s.nyIVersjon, metadata: s.metadata, regel: s.regel,
    konsekvenser: s.ki?.dyp?.konsekvenser || s.ki?.konsekvenser, kiVurdering: s.ki?.vurdering, kiModell: s.ki ? (s.ki.dyp?.modell || s.ki.modell) : undefined,
    radgivningsbehov: s.ki?.dyp?.radgivningsbehov,
    dokTittel: d?.tittel, dokType: d?.dokType, dokUrl: d?.url,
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
  // Koblinger er dyre å regne ut; gjenbrukes i ett minutt så lenge profilene ikke er endret
  const nøkkel = JSON.stringify(Object.values(radar.profiler).map((p) => [p.orgnr, p.endret]));
  if (!koblingCache || koblingCache.nøkkel !== nøkkel || Date.now() - koblingCache.tid > 60_000) {
    const selskaper = await alleSelskaper(radar.profiler);
    const indeks = lagIndeks(selskaper);
    const per = new Map<string, { liste: Kobling[]; muligTotalt: number }>();
    for (const s of aktuelle) if (s.prioritet.total >= 30 || radar.vurderinger[s.id]) per.set(s.id, koblinger(s, dokumenter[s.dok], indeks));
    koblingCache = { nøkkel, tid: Date.now(), per, selskaper };
  }
  return { aktuelle, dokumenter, kilder, logg, koblinger: koblingCache.per, selskaper: koblingCache.selskaper };
}

/** Salgsmuligheter: dokumenterte og sannsynlige koblinger til selskaper som ikke er kunder, på signaler med kommersiell betydning.
 *  Mulige koblinger (bare bransje) blir ikke salgsmuligheter automatisk, men kan løftes fram manuelt fra signalet. */
export function muligheter(aktuelle: Signal[], per: Map<string, { liste: Kobling[] }>, radar: RadarFil) {
  const ut: { id: string; signal: string; orgnr: string; navn: string; niva: Kobling['niva']; grunn: string[]; kunde: boolean; ansvarligKunde?: string; manuell?: boolean }[] = [];
  const sett = new Set<string>();
  for (const s of aktuelle) {
    if (radar.vurderinger[s.id]?.status === 'irrelevant' || s.prioritet.total < 45 || s.prioritet.kommersiell < 8) continue;
    if ((s.negert && !s.avvist) || s.gjentakelse?.art === 'gjentatt') continue;
    // Omtale av eldre forslag og ordinære budsjettbevilgninger er ikke nye rådgivningsmuligheter
    if (historisk(s) || budsjett(s)) continue;
    for (const k of per.get(s.id)?.liste || []) {
      if (k.niva === 'mulig' || k.kunde) continue;
      const id = `${s.id}~${k.orgnr}`; sett.add(id);
      ut.push({ id, signal: s.id, orgnr: k.orgnr, navn: k.navn, niva: k.niva, grunn: k.grunn, kunde: false, ansvarligKunde: k.ansvarlig });
    }
  }
  // Muligheter rådgiverne har lagt til manuelt fra et signal (også fra mulige koblinger)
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
    if (radar.vurderinger[s.id]?.status === 'irrelevant' || s.gjentakelse?.art === 'gjentatt' || historisk(s)) continue;
    for (const k of per.get(s.id)?.liste || []) {
      // Bare konkret og begrunnet sammenheng: kunden er nevnt, eller profilens regelverk, ordning eller lisens er nevnt.
      // Bransjetilhørighet alene er ikke nok (det var dette som koblet f.eks. plan- og bygningsloven til legemiddelselskaper).
      if (!k.kunde || k.niva === 'mulig') continue;
      ut.push({ id: `${s.id}~${k.orgnr}`, signal: s.id, orgnr: k.orgnr, navn: k.navn, niva: k.niva, grunn: k.grunn, ansvarlig: k.ansvarlig, sektorer: k.sektorer });
    }
  }
  return ut;
}
