// Sektorer i radaren (config/pa/radar-sektorer.json). Et signal hører til en sektor når selve kildeteksten
// (utdraget og setningene rundt) treffer et av sektorens uttrykk. Ingen kobling bygger på dokumenttittelen alene.
import cfg from '@/config/pa/radar-sektorer.json';

export interface Sektor { id: string; navn: string; beskrivelse: string }
export const SEKTORER: Sektor[] = cfg.sektorer.map(({ id, navn, beskrivelse }) => ({ id, navn, beskrivelse }));
export const SEKTORNAVN_RADAR: Record<string, string> = Object.fromEntries(SEKTORER.map((s) => [s.id, s.navn]));

const RX = cfg.sektorer.map((s) => ({ id: s.id, rx: new RegExp(`(?<![\\p{L}\\d])(?:${s.ord.join('|')})`, 'iu') }));
const cache = new Map<string, string[]>();
export function sektorerFor(s: { id: string; utdrag: string; kontekst?: string }): string[] {
  let v = cache.get(s.id);
  if (!v) {
    const t = `${s.utdrag} ${s.kontekst || ''}`;
    v = RX.filter((x) => x.rx.test(t)).map((x) => x.id);
    if (cache.size > 50_000) cache.clear();
    cache.set(s.id, v);
  }
  return v;
}
