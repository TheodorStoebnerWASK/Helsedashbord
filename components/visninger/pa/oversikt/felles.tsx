'use client';
// WA Public Affairs › Oversikt og Nyheter: felles hjelpere for forsiden, kalenderen, politikkområdene og store endringer.
import { useEffect, useState } from 'react';
import type { Data, Element } from '@/lib/types';
import { horingsfrist, depAvRss } from '../regjering/felles';

export const iDag = () => new Date().toISOString().slice(0, 10);
export const dagerTil = (iso?: string) => (iso ? (new Date(iso).getTime() - Date.now()) / 864e5 : NaN);
export const dagerSiden = (iso?: string) => (iso ? (Date.now() - new Date(iso).getTime()) / 864e5 : Infinity);

// ---------- Navigasjon med forhåndsvalgt filter ----------
// Nøkkeltall og «Se alle» åpner en annen side med riktig filter. Valget legges i sessionStorage og leses én gang
// av siden som åpnes, slik at filtrene ellers ikke følger med mellom fanene.
const START = 'wa-pa-start';
export function paGaTil(hash: string, valg?: Record<string, string | number | boolean>) {
  try { sessionStorage.setItem(START, JSON.stringify({ hash: hash.split('/').slice(0, 2).join('/'), valg: valg || {} })); } catch { /* ok */ }
  location.hash = hash;
  window.scrollTo({ top: 0 });
}
/** Filteret en annen side ba om ved navigasjon hit (leses én gang). */
export function usePaStart(side: string): Record<string, string | number | boolean> | null {
  const [v, setV] = useState<Record<string, string | number | boolean> | null>(null);
  useEffect(() => {
    try {
      const s = JSON.parse(sessionStorage.getItem(START) || 'null');
      if (s && s.hash === side) { sessionStorage.removeItem(START); setV(s.valg || {}); }
    } catch { /* ok */ }
  }, [side]);
  return v;
}

// ---------- Hva slags politisk utvikling et element er ----------
export type Utvikling = 'forslag' | 'vedtak' | 'lov' | 'horing';
export const UTVIKLING_NAVN: Record<Utvikling, string> = { forslag: 'Nytt forslag', vedtak: 'Vedtak', lov: 'Lov og forskrift', horing: 'Ny høring' };
export const UTVIKLING_FLERTALL: Record<Utvikling, string> = { forslag: 'Nye forslag', vedtak: 'Vedtak', lov: 'Lov- og forskriftsendringer', horing: 'Nye høringer' };
const REG_FORSLAG = new Set(['Proposisjon', 'Stortingsmelding', 'NOU', 'Strategi/plan']);

/** Saker, proposisjoner, høringer og vedtak. Skriftlige spørsmål, nyheter og pressemeldinger er ikke politisk utvikling i denne betydningen. */
export function utvikling(e: Element): Utvikling | null {
  if (e.type === 'sak') {
    if (e.status === 'Behandlet') return e.sakType === 'Lovsak' ? 'lov' : 'vedtak';
    if (e.status === 'Til behandling' || e.status === 'Varslet') return 'forslag';
    return null;
  }
  if (e.type === 'regjering') {
    if (e.dokType === 'Høring') return 'horing';
    if (e.dokType === 'Forskrift') return 'lov';
    if (REG_FORSLAG.has(e.dokType || '')) return 'forslag';
  }
  return null;
}

/** Kilden og hvem som har ansvaret: departementet (regjeringen.no) eller komiteen (Stortinget). */
export function ansvarlig(e: Element, data: Data) {
  if (e.type === 'regjering') return depAvRss(e.dep)?.rent || 'Regjeringen';
  return (e.komite && data.komiteNavn[e.komite]) || 'Stortinget';
}
export const kildeNavn = (e: Element) => (e.type === 'regjering' ? 'regjeringen.no' : 'stortinget.no');

/** Høringsfristen for en høring fra departementet (står i teksten på regjeringen.no) eller i Stortinget. */
export function fristFor(e: Element): string | null {
  if (e.type === 'horing') return e.frist || null;
  if (e.type === 'regjering' && e.dokType === 'Høring' && e.dato) return horingsfrist({ beskrivelse: e.beskrivelse, dato: e.dato });
  return null;
}

/** Stortingets høringer og departementenes høringer med frist som ikke har gått ut. */
export function apneHoringer(data: Data) {
  const nå = new Date().toISOString();
  return data.elementer.filter((e) => {
    const f = fristFor(e);
    return !!f && f >= nå;
  });
}

/** Kort, lesbar tittel: «Høring - NOU 2026:12 …» blir «NOU 2026:12 …». */
/** Nøkkel for samme politiske prosess: dokumentreferansen (Prop. 37 L (2026–2027), Meld. St., Dokument 8) fra
 *  regjeringen eller Stortinget, ellers tittelen uten referanse. Brukes til å vise et lovforslag én gang selv om det
 *  finnes både hos regjeringen og på Stortinget. */
const REF = /(Prop\.|Meld\. St\.|Dokument 8:|Innst\.)\s*(\d+)\s*([A-Z]{0,3})\s*\((\d{4})[–-](\d{4})\)/;
export function prosessNokkel(e: { tittel: string; henvisning?: string }): string {
  const m = REF.exec(e.henvisning || '') || REF.exec(e.tittel);
  if (m && m[1] !== 'Innst.') return `${m[1]}${m[2]}${m[3]}-${m[4]}`.toLowerCase();
  return kortTittel(e.tittel.replace(REF, '').replace(/^\s*[-–:]\s*/, '')).toLowerCase().replace(/[^\p{L}\d]+/gu, ' ').trim().slice(0, 90);
}
/** Slår sammen elementer i samme prosess. Første element (etter rekkefølgen inn) vises; de andre følger med. */
export function grupperProsess<T extends { tittel: string; henvisning?: string }>(liste: T[]): { e: T; andre: T[] }[] {
  const per = new Map<string, { e: T; andre: T[] }>();
  for (const e of liste) { const k = prosessNokkel(e); const g = per.get(k); if (g) g.andre.push(e); else per.set(k, { e, andre: [] }); }
  return [...per.values()];
}
/** Tittel uten «Prop. 37 L (2026–2027) –»-prefiks */
export const utenRef = (t: string) => t.replace(REF, '').replace(/^\s*[-–:]\s*/, '').trim() || t;

export function kortTittel(t: string) {
  const r = t.replace(/^h[øo]y?ring\s*[-–:]?\s*/i, '').replace(/^(om|av)\s+/i, '').trim();
  return r.charAt(0).toUpperCase() + r.slice(1);
}

const LOVNAVN = /(?:lov(?:en|a)?|forskrift(?:en)?|loven)$/i;
/**
 * Kortere, leservennlig tittel til lister. Den offisielle tittelen endres ikke i datagrunnlaget og vises i sin helhet i
 * detaljvisningen. Kortes bare når tittelen er lang: samlede representantforslag («A / B») vises med det første,
 * EØS-samtykker og gjennomføringstekster etter tankestrek tas bort, og lange lovlister forkortes til første lov + «mfl.».
 */
export function kortSakstittel(t: string, maks = 90) {
  let r = kortTittel(utenRef(t.replace(/&#x?[0-9a-f]+;/gi, ' ').replace(/\s+/g, ' ').trim()));
  r = r.replace(/^(?:forslag|utkast) til\s+/i, '');
  r = r.charAt(0).toUpperCase() + r.slice(1);
  if (r.length <= maks) return r;
  r = r.split(' / ')[0];
  r = r.replace(/\s+og samtykke til\s+.*$/i, '');
  // Tankestrek utenfor parentes («… skipsarbeidsloven – gjennomføring av direktiv …»), ikke i «(2020 – 2021)»
  const rx = /\s[-–]\s/g; let mt: RegExpExecArray | null; let strek = -1;
  while ((mt = rx.exec(r))) { const før = r.slice(0, mt.index); if ((før.match(/\(/g) || []).length === (før.match(/\)/g) || []).length) { strek = mt.index; break; } }
  if (r.length > maks && strek >= 25) r = r.slice(0, strek);
  // «Endringer i hvitvaskingsloven, finansavtaleloven og finansforetaksloven (…)» → «Endringer i hvitvaskingsloven mfl. (…)»
  const m = /^((?:Midlertidige )?[Ee]ndring(?:er|ar) i (?:midlertidig(?:e)? lov(?:er)? om [^,(]+? i )?)([^,(]+?)((?:,\s*[^,(]+?)*\s+og\s+[^(]+?)(\s*\(.*\))?$/.exec(r);
  if (r.length > maks && m && LOVNAVN.test(m[2].trim().replace(/\s+mv\.?$/, ''))) r = `${m[1]}${m[2].trim()} mfl.${m[4] || ''}`;
  r = r.replace(/\s+mv\.(?=\s*\()/, '');
  if (r.length > maks) { const kutt = r.lastIndexOf(' ', maks - 1); r = r.slice(0, kutt > maks * 0.6 ? kutt : maks - 1).replace(/[,;:\s(]+$/, '') + ' …'; }
  return r;
}

/** Liten linjegraf (trend) uten akser. Manglende verdier tegnes ikke. */
export function Trend({ data, farge = '#3D99C7', bredde = 120, hoyde = 28 }: { data: (number | null)[]; farge?: string; bredde?: number; hoyde?: number }) {
  const v = data.filter((x): x is number => x != null);
  if (v.length < 2) return null;
  const maks = Math.max(...v, 1);
  const pkt = data.map((x, i) => (x == null ? null : `${(i / (data.length - 1)) * bredde},${hoyde - 2 - (x / maks) * (hoyde - 4)}`));
  const deler: string[][] = [[]];
  for (const p of pkt) { if (p) deler[deler.length - 1].push(p); else if (deler[deler.length - 1].length) deler.push([]); }
  return (
    <svg className="trend" width={bredde} height={hoyde} viewBox={`0 0 ${bredde} ${hoyde}`} aria-hidden="true">
      {deler.filter((d) => d.length > 1).map((d, i) => <polyline key={i} points={d.join(' ')} fill="none" stroke={farge} strokeWidth={1.6} />)}
    </svg>
  );
}

/** Endring som tall og prosent, uten verdi (økt aktivitet er ikke positivt eller negativt i seg selv). */
export function Endring({ na, for: forrige, minimum = 5 }: { na: number; for: number; minimum?: number }) {
  const d = na - forrige;
  const pst = forrige >= minimum ? Math.round((d / forrige) * 100) : null;
  return (
    <span className="endring-noytral" title={`${na} nå mot ${forrige} i perioden før`}>
      {d > 0 ? '↑' : d < 0 ? '↓' : '→'} {d > 0 ? '+' : ''}{d}{pst != null ? ` (${pst > 0 ? '+' : ''}${pst} %)` : ''}
    </span>
  );
}
