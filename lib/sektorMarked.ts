// Markedslistene for WA Maritim og WA Kritisk infrastruktur (config/<sektor>/selskaper.json),
// gjort om til samme form som helse-markedet, så Pitch, Møter og Kontaktinfo kan brukes som de er.
import type { MarkedData } from './types';

export interface SektorKategori { id: string; navn: string; om?: string; vinkler?: string; myndigheter?: string; under: { navn: string; om?: string; vinkler?: string }[] }
export interface SektorSelskap { id: string; navn: string; kategori: string; under?: string; hq?: string; eierskap?: string; om?: string; ogsaI?: string }
export interface SektorMarked { kategorier: SektorKategori[]; selskaper: SektorSelskap[] }

export function tilMarkedData(m: SektorMarked): MarkedData & { kategorier: SektorKategori[] } {
  return {
    kategorier: m.kategorier,
    sektorer: m.kategorier.map((k) => ({ id: k.id, navn: k.navn, kategori: '' })),
    selskaper: m.selskaper.map((s) => ({ nokkel: s.id, navn: s.navn, sektor: s.kategori, under: s.under, kommune: s.hq, eierskap: s.eierskap, om: s.om, ogsaI: s.ogsaI })),
  };
}

/** Offentlig eid (stat, kommune, fylke, IKS) */
export const erOffentlig = (eierskap?: string) => /statlig|kommunal|fylkes|interkommunal|iks|\bkf\b/i.test(eierskap || '');
