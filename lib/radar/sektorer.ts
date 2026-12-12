// Sektorer i radaren (config/pa/radar-sektorer.json). Et signal hører til en sektor når selve signalsetningen treffer
// et av sektorens uttrykk. Nabosetninger og dokumenttittelen teller ikke: det var de som ga f.eks. en endring i
// bygningsloven et dusin sektorer. Samme inndeling brukes for selskapene (næringskoder) og signalene.
import cfg from '@/config/pa/radar-sektorer.json';

export interface Sektor { id: string; navn: string; beskrivelse: string }
export const SEKTORER: Sektor[] = cfg.sektorer.map(({ id, navn, beskrivelse }) => ({ id, navn, beskrivelse }));
export const SEKTORNAVN_RADAR: Record<string, string> = Object.fromEntries(SEKTORER.map((s) => [s.id, s.navn]));

const RX = cfg.sektorer.map((s) => ({ id: s.id, rx: new RegExp(`(?<![\\p{L}\\d])(?:${s.ord.join('|')})`, 'iu') }));
const cache = new Map<string, string[]>();
export function sektorerFor(s: { id: string; utdrag: string; kontekst?: string }): string[] {
  let v = cache.get(s.id);
  if (!v) {
    v = RX.filter((x) => x.rx.test(s.utdrag)).map((x) => x.id);
    if (cache.size > 50_000) cache.clear();
    cache.set(s.id, v);
  }
  return v;
}

/** Hovedsektorene (Marked og Overvåking). Undersektorene over er de detaljerte sektorene; skatt og avgift er et
 *  tverrgående politikkområde og ikke en sektor. */
export interface Hovedsektor { id: string; navn: string; under: string[] }
export const HOVEDSEKTORER: Hovedsektor[] = (cfg as unknown as { hovedsektorer: Hovedsektor[] }).hovedsektorer.map(({ id, navn, under }) => ({ id, navn, under }));
export const HOVEDNAVN: Record<string, string> = Object.fromEntries(HOVEDSEKTORER.map((h) => [h.id, h.navn]));
export const HOVED_FOR: Record<string, string> = Object.fromEntries(HOVEDSEKTORER.flatMap((h) => h.under.map((u) => [u, h.id])));
export const POLITIKKOMRADER = new Set(cfg.sektorer.filter((s) => (s as { tverrgaende?: boolean }).tverrgaende).map((s) => s.id));
/** Hovedsektorene et signal hører til (via undersektorene) */
export const hovedsektorerFor = (s: { id: string; utdrag: string; kontekst?: string }) => [...new Set(sektorerFor(s).map((u) => HOVED_FOR[u]).filter(Boolean))];

/** Undersektorer ut fra næringskoder, mest presise treff først (det første er virksomhetens primære) */
const NACE = cfg.sektorer.filter((s) => (s as { nace?: string[] }).nace?.length).map((s) => ({ id: s.id, nace: (s as { nace: string[] }).nace }));
export function underForNace(koder: string[]): string[] {
  const ut: { id: string; l: number; i: number }[] = [];
  koder.forEach((k, i) => { for (const s of NACE) { const l = Math.max(-1, ...s.nace.filter((p) => k.startsWith(p)).map((p) => p.length)); if (l >= 0) ut.push({ id: s.id, l, i }); } });
  return [...new Set(ut.sort((a, b) => a.i - b.i || b.l - a.l).map((x) => x.id))];
}
