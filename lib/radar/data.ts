// Leser radarens offentlige data (data/pa/radar) én gang per serverinstans. Dataene følger med hver publisering.
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { rensSignal } from './rens';
import { BRANSJER, type DokInfo, type KildeInfo, type Kjoring, type Saksgang, type Signal, type SignalVurdering } from './typer';

const MAPPE = join(process.cwd(), 'data/pa/radar');
const les = <T,>(f: string, d: T): T => { try { return existsSync(join(MAPPE, f)) ? JSON.parse(readFileSync(join(MAPPE, f), 'utf8')) : d; } catch { return d; } };

let cache: { signaler: Signal[]; perId: Map<string, Signal>; dokumenter: Record<string, DokInfo>; kilder: Record<string, KildeInfo>; logg: Kjoring[]; prosess: Record<string, Saksgang> } | null = null;
export function radarData() {
  if (cache) return cache;
  const signaler: Signal[] = [];
  const mappe = join(MAPPE, 'signaler');
  if (existsSync(mappe)) for (const f of readdirSync(mappe).filter((x) => x.endsWith('.json')).sort()) signaler.push(...les<Signal[]>(`signaler/${f}`, []));
  // Bransjer regnes på nytt fra selve signalsetningen med dagens ordliste (eldre signaler fikk bransje fra
  // nabosetninger og dokumenttittel, f.eks. «behandling av begjæringer om tvangssalg» → helse)
  for (const s of signaler) { s.bransjer = BRANSJER.filter((b) => b.rx.test(s.utdrag)).map((b) => b.id); rensSignal(s); }
  signaler.sort((a, b) => String(b.dato || '').localeCompare(String(a.dato || '')) || b.prioritet.total - a.prioritet.total);
  cache = { signaler, perId: new Map(signaler.map((s) => [s.id, s])), dokumenter: les('dokumenter.json', {}), kilder: les('kilder.json', {}), logg: les('logg.json', []), prosess: les('prosess.json', {}) };
  return cache;
}

const likhet = (a: string[], b: string[]) => { if (!a.length || !b.length) return 0; const B = new Set(b); let f = 0; for (const x of a) if (B.has(x)) f++; return f / (a.length + b.length - f); };

/**
 * Rådgivernes tilbakemeldinger brukes til å forbedre filtreringen:
 *  - signaler markert irrelevante skjules som standard
 *  - signaler som ligner sterkt på et irrelevant-markert signal, eller kommer fra en regel/dokumenttype der de fleste
 *    vurderte treffene er irrelevante, får lavere prioritet (og motsatt for relevante)
 */
export function justerMedTilbakemelding(signaler: Signal[], vurderinger: Record<string, SignalVurdering>, dokumenter: Record<string, DokInfo>) {
  const stat = new Map<string, { rel: number; irr: number }>();
  const irrelevante: Signal[] = [], relevante: Signal[] = [];
  const { perId } = radarData();
  for (const [id, v] of Object.entries(vurderinger)) {
    const s = perId.get(id); if (!s) continue;
    for (const nøkkel of [`r:${s.regel}`, `d:${dokumenter[s.dok]?.dokType || s.kilde}`]) {
      const x = stat.get(nøkkel) || { rel: 0, irr: 0 };
      if (v.status === 'irrelevant') x.irr++; else if (v.status === 'relevant') x.rel++;
      stat.set(nøkkel, x);
    }
    if (v.status === 'irrelevant') irrelevante.push(s); else if (v.status === 'relevant') relevante.push(s);
  }
  return signaler.map((s) => {
    let faktor = 1;
    const grunner: string[] = [];
    for (const nøkkel of [`r:${s.regel}`, `d:${dokumenter[s.dok]?.dokType || s.kilde}`]) {
      const x = stat.get(nøkkel);
      if (x && x.rel + x.irr >= 4) { const andel = x.irr / (x.rel + x.irr); faktor *= 1.15 - 0.5 * andel; if (andel > 0.6) grunner.push('lignende treff er ofte vurdert som irrelevante'); }
    }
    if (!vurderinger[s.id]) {
      if (irrelevante.some((i) => likhet(i.k, s.k) >= 0.6)) { faktor *= 0.6; grunner.push('ligner et treff som er markert irrelevant'); }
      else if (relevante.some((i) => likhet(i.k, s.k) >= 0.6)) { faktor *= 1.15; grunner.push('ligner et treff som er markert relevant'); }
    }
    const total = Math.max(0, Math.min(100, Math.round(s.prioritet.total * faktor)));
    return total === s.prioritet.total && !grunner.length ? s : { ...s, prioritet: { ...s.prioritet, total, justert: grunner } as Signal['prioritet'] & { justert?: string[] } };
  });
}
