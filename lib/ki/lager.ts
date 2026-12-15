// Lagrede KI-analyser og kostnadsregnskap. Begge ligger i data/ki og følger med hver publisering, felles for
// WA Helse og WA Public Affairs (analysene gjenbrukes på tvers). Ingen kundedata: bare offentlige dokumenter,
// registerdata og analysen. Manuelle analyser fra dashbordet føres i et eget regnskap i privat lagring.
import { existsSync, readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import type { Forbruk } from './budsjett';
import type { KiAnalyse } from './agent';
import { utenHalvSetning } from '@/lib/tekst';

export const KI_MAPPE = join(process.cwd(), 'data/ki');
const les = <T,>(f: string, d: T): T => { try { const p = join(KI_MAPPE, f); return existsSync(p) ? JSON.parse(readFileSync(p, 'utf8')) : d; } catch { return d; } };

export interface AnalyseFil { analyser: Record<string, KiAnalyse>; ko?: { tid: string; antall: number; saker: string[] } }
export const lesAnalyser = (): AnalyseFil => les<AnalyseFil>('analyser.json', { analyser: {} });
/** Analysene slik de vises: eldre analyser ble kortet ved et fast tegnantall, så en avbrutt setning på slutten
 *  fjernes (eller merkes). Kildegrunnlaget vises som egen indikator, ikke som tillegg i usikkerheten.
 *  Råanalysen på disk endres ikke. */
export function visningsklar(a: KiAnalyse): KiAnalyse {
  const f = utenHalvSetning;
  return { ...a, hvaSkjer: f(a.hvaSkjer), konsekvenser: f(a.konsekvenser), behov: f(a.behov), hvorforNaa: a.hvorforNaa ? f(a.hvorforNaa) : a.hvorforNaa,
    ingenFunnGrunn: a.ingenFunnGrunn ? f(a.ingenFunnGrunn) : a.ingenFunnGrunn, prioritetGrunn: f(a.prioritetGrunn),
    usikkerhet: a.usikkerhet && { fakta: f(a.usikkerhet.fakta), mulig: f(a.usikkerhet.mulig), vurdering: f((a.usikkerhet.vurdering || '').replace(/\s*Bare tittel og ingress er lest\.\s*$/u, '')) },
    selskaper: (a.selskaper || []).map((x) => ({ ...x, hvorfor: f(x.hvorfor) })),
    foreslatteSelskaper: a.foreslatteSelskaper?.map((x) => ({ ...x, hvorfor: f(x.hvorfor) })),
    endringer: a.endringer?.map((x) => ({ ...x, tekst: f(x.tekst) })) };
}
export const lesAnalyserForVisning = (): AnalyseFil => { const fil = lesAnalyser(); return { ...fil, analyser: Object.fromEntries(Object.entries(fil.analyser).map(([k, a]) => [k, visningsklar(a)])) }; };
export const lesForbruk = (): Forbruk => les<Forbruk>('forbruk.json', { kjoringer: [] });
export function skrivKi(analyser: AnalyseFil, forbruk: Forbruk) {
  mkdirSync(KI_MAPPE, { recursive: true });
  writeFileSync(join(KI_MAPPE, 'analyser.json'), JSON.stringify(analyser, null, 1));
  // Regnskapet beholdes i 13 måneder
  const grense = new Date(Date.now() - 400 * 864e5).toISOString();
  forbruk.kjoringer = forbruk.kjoringer.filter((k) => k.tid >= grense);
  writeFileSync(join(KI_MAPPE, 'forbruk.json'), JSON.stringify(forbruk, null, 1));
}

let cache: { tid: number; fil: AnalyseFil; perSignal: Map<string, KiAnalyse[]> } | null = null;
/** Analysene indeksert per signal-ID (en sak kan ha fått ny ID når nye dokumenter kom til) */
export function analyseIndeks() {
  if (cache && Date.now() - cache.tid < 10 * 60_000) return cache;
  const fil = lesAnalyserForVisning();
  const perSignal = new Map<string, KiAnalyse[]>();
  for (const a of Object.values(fil.analyser)) for (const id of a.signaler) perSignal.set(id, [...(perSignal.get(id) || []), a]);
  cache = { tid: Date.now(), fil, perSignal };
  return cache;
}

/** Beste analyse for en sak: den som dekker flest av sakens signaler (nyeste ved likhet). `utdatert` når saken har
 *  fått signaler fra dokumenter analysen ikke har sett. */
export function analyseForSak(ider: string[], dokIder: string[]): (KiAnalyse & { utdatert: boolean }) | undefined {
  const { perSignal } = analyseIndeks();
  const treff = new Map<KiAnalyse, number>();
  // Analysen hører til saken bare når analysens hoveddokument er med i saken. Ellers kan en analyse av en
  // tidligere, for bred sammenslåing (samme lovnavn) bli hengende på en annen høring om samme lov.
  const dokSett = new Set(dokIder);
  for (const id of ider) for (const a of perSignal.get(id) || []) if (!dokIder.length || dokSett.has(a.dokumenter[0]?.id)) treff.set(a, (treff.get(a) || 0) + 1);
  const best = [...treff].sort((a, b) => b[1] - a[1] || b[0].dato.localeCompare(a[0].dato))[0]?.[0];
  if (!best) return undefined;
  const sett = new Set(best.dokumenter.map((d) => d.id));
  return { ...best, utdatert: dokIder.some((d) => !sett.has(d)) };
}
