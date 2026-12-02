// Markedslistene for WA Maritim og WA Kritisk infrastruktur (config/<sektor>/selskaper.json),
// gjort om til samme form som helse-markedet, så Pitch, Møter og Kontaktinfo kan brukes som de er.
import type { MarkedData, Selskap } from './types';

export interface SektorKategori { id: string; navn: string; om?: string; vinkler?: string; myndigheter?: string; under: { navn: string; om?: string; vinkler?: string }[] }
export interface SektorSelskap { id: string; navn: string; orgnr?: string; kategori: string; under?: string; hq?: string; eierskap?: string; om?: string; ogsaI?: string }
export interface SektorMarked { kategorier: SektorKategori[]; selskaper: SektorSelskap[] }

const stedsnavn = (k?: string) => k?.toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (m, a, b) => a + b.toUpperCase()).replace(/ (I|Og|På) /g, (m) => m.toLowerCase());

/** Tall fra Brønnøysund (data/<sektor>/marked.json), hentet av datakjøringen. */
export type SektorTall = { oppdatert?: string; selskaper: (Partial<Selskap> & { id: string })[] };

export function tilMarkedData(m: SektorMarked, tall?: SektorTall): MarkedData & { kategorier: SektorKategori[]; oppdatert?: string } {
  const t = new Map((tall?.selskaper || []).map((x) => [x.id, x]));
  return {
    oppdatert: tall?.oppdatert,
    kategorier: m.kategorier,
    sektorer: m.kategorier.map((k) => ({ id: k.id, navn: k.navn, kategori: '' })),
    selskaper: m.selskaper.map((s) => {
      const x = t.get(s.id);
      const { id: _id, kommune, ...rest } = x || { id: '' };
      // Hovedkontor fra listen hvis den har det, ellers forretningsadressen i Enhetsregisteret
      return { ...rest, nokkel: s.id, orgnr: s.orgnr, navn: s.navn, sektor: s.kategori, under: s.under, kommune: s.hq || stedsnavn(kommune), eierskap: s.eierskap, om: s.om, ogsaI: s.ogsaI };
    }),
  };
}

/** Offentlig eid (stat, kommune, fylke, IKS) */
export const erOffentlig = (eierskap?: string) => /statlig|kommunal|fylkes|interkommunal|iks|\bkf\b/i.test(eierskap || '');
