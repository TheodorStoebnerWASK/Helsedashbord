// Kjører søk og nøkkelord mot grunnlaget og regner ut hva som er nytt for én bruker.
// «Nytt» betyr: et dokument som traff, men som ikke var med da brukeren opprettet søket eller sist markerte det som
// lest. Dokumenter eldre enn VINDU dager regnes aldri som nye, så eldre dokumenter som dukker opp ved en
// dataoppdatering, ikke vises som nye.
import { korpus } from './korpus';
import { kompiler, ordUttrykk } from './sok';
import type { Dok, Felt, Filter, Festet, Lest, Sok } from './typer';
import { MAL } from './typer';

export const VINDU = 120;
const grense = () => new Date(Date.now() - VINDU * 864e5).toISOString();

export interface Rå { dok: Dok; ord: string[]; felt: Felt[] }
const minne = new Map<string, Rå[]>();

/** Alle treff for et uttrykk med filter, nyeste først. Mellomlagres per serverinstans (grunnlaget endres bare ved ny publisering). */
export function treff(uttrykk: string, filter: Filter = {}): { feil?: string; liste: Rå[] } {
  const k = `${uttrykk}\u0000${JSON.stringify(filter)}`;
  const m = minne.get(k);
  if (m) return { liste: m };
  const c = kompiler(uttrykk, filter);
  if (c.feil) return { feil: c.feil, liste: [] };
  const { dok, tekst } = korpus();
  const liste: Rå[] = [];
  for (const d of dok) { const r = c.test(d, tekst.get(d.id)!); if (r) liste.push({ dok: d, ...r }); }
  if (minne.size > 400) minne.clear();
  minne.set(k, liste);
  return { liste };
}

export interface Mal { mal: string; navn: string; uttrykk: string; filter: Filter }
export const malForSok = (s: Sok): Mal => ({ mal: MAL.sok(s.id), navn: s.navn, uttrykk: s.uttrykk, filter: s.filter });
export const malForOrd = (f: Festet): Mal => ({ mal: MAL.ord(f.ord), navn: f.ord, uttrykk: ordUttrykk(f.ord), filter: f.kilder?.length ? { kilder: f.kilder } : {} });

/** Utgangspunktet når noe begynner å følges: alt som treffer nå, regnes som sett. */
export function grunnlinje(m: Mal): Lest {
  const g = grense();
  return { fra: new Date().toISOString(), ider: treff(m.uttrykk, m.filter).liste.filter((r) => r.dok.dato >= g).map((r) => r.dok.id) };
}
export function erNy(dok: Dok, lest: Lest | undefined): boolean {
  if (!lest) return false;
  return dok.dato >= grense() && !lest.ider.includes(dok.id);
}
