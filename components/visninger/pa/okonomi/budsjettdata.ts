// Beregninger på budsjettpostene fra DFØ (og Gul bok): summer per gruppe, endringer mellom versjoner og år,
// nye og avviklede poster, og deflatering med KPI. Alle beløp i 1000 kroner.
import { K, type BFil, type BPost, type NokkelFil, type Versjon } from './felles';

export const postNr = (id: string) => `${Number(id.slice(0, 4))}.${id.slice(4)}`;
/** Beløp for posten. DFØ fører inntekter (kap. 3000 og over) med negativt fortegn, mens Gul bok-forslaget har dem positive:
 *  inntektene snus derfor til positive tall i alle versjoner, så versjonene kan sammenlignes. */
export const verdi = (p: BPost, aar: string | number, v: Versjon) => {
  const x = p.v[String(aar)]?.[K[v]];
  if (x == null) return null;
  return v !== 'forslag' && Number(p.k || 0) >= 3000 ? -x : x;
};
export const postNavn = (id: string, p: BPost) => `${postNr(id)} ${p.kn || ''}${p.n ? `: ${p.n}` : ''}`;

/** Postene som er med i en beregning: sammenlignbare utgifter, alle utgifter eller inntekter. */
export type Utvalg = 'sammenlignbar' | 'utgifter' | 'inntekter';
export const UTVALG: { id: Utvalg; navn: string }[] = [
  { id: 'sammenlignbar', navn: 'Sammenlignbare utgifter' }, { id: 'utgifter', navn: 'Alle utgifter' }, { id: 'inntekter', navn: 'Inntekter' },
];
export function iUtvalg(id: string, p: BPost, u: Utvalg) {
  const k = Number(id.slice(0, 4));
  if (u === 'inntekter') return k >= 3000;
  if (k >= 3000) return false;
  return u === 'utgifter' || !p.x;
}

/** År der versjonen finnes for minst én post. */
export function aarMed(f: BFil, v: Versjon) {
  const s = new Set<string>();
  for (const p of Object.values(f.poster)) for (const [a, r] of Object.entries(p.v)) if (r[K[v]] != null) s.add(a);
  return [...s].sort();
}

export function summer(f: BFil, aar: string, v: Versjon, gruppe: (id: string, p: BPost) => string | null, u: Utvalg = 'sammenlignbar') {
  const ut: Record<string, number> = {};
  for (const [id, p] of Object.entries(f.poster)) {
    if (!iUtvalg(id, p, u)) continue;
    const b = verdi(p, aar, v); if (b == null) continue;
    const g = gruppe(id, p); if (g == null) continue;
    ut[g] = (ut[g] || 0) + b;
  }
  return ut;
}
export const total = (f: BFil, aar: string, v: Versjon, u: Utvalg = 'sammenlignbar') => summer(f, aar, v, () => 'alle', u).alle ?? null;

export interface Endring { id: string; p: BPost; fra: number | null; til: number | null; diff: number; pst: number | null; status: 'ny' | 'borte' | 'endret'; omlegging?: string }
/** Endringer per post fra (aar A, versjon A) til (aar B, versjon B). Nye og avviklede poster merkes, og mulige omlegginger flagges. */
export function endringer(f: BFil, a: { aar: string; v: Versjon }, b: { aar: string; v: Versjon }, u: Utvalg) {
  const ut: Endring[] = [];
  for (const [id, p] of Object.entries(f.poster)) {
    if (!iUtvalg(id, p, u)) continue;
    const fra = verdi(p, a.aar, a.v); const til = verdi(p, b.aar, b.v);
    if (fra == null && til == null) continue;
    if ((fra || 0) === 0 && (til || 0) === 0) continue;
    const status = fra == null || fra === 0 ? 'ny' : til == null || til === 0 ? 'borte' : 'endret';
    ut.push({ id, p, fra, til, diff: (til || 0) - (fra || 0), pst: fra && til != null ? ((til - fra) / Math.abs(fra)) * 100 : null, status });
  }
  // Mulig omlegging: en ny og en avviklet post i samme departement med samme posttype og nesten samme beløp
  const nye = ut.filter((e) => e.status === 'ny' && Math.abs(e.til || 0) >= 10000);
  const borte = ut.filter((e) => e.status === 'borte' && Math.abs(e.fra || 0) >= 10000);
  for (const n of nye) {
    const m = borte.find((x) => !x.omlegging && x.p.d === n.p.d && x.id.slice(4, 5) === n.id.slice(4, 5) && Math.abs((n.til || 0) - (x.fra || 0)) <= 0.2 * Math.abs(x.fra || 1));
    if (m) { n.omlegging = postNr(m.id); m.omlegging = postNr(n.id); }
  }
  // Store endringer på samme kapittel i motsatt retning (penger flyttet mellom poster)
  const perKap = new Map<string, Endring[]>();
  for (const e of ut) { const k = e.id.slice(0, 4); if (!perKap.has(k)) perKap.set(k, []); perKap.get(k)!.push(e); }
  for (const liste of perKap.values()) {
    for (const e of liste) {
      if (e.omlegging || Math.abs(e.diff) < 50000) continue;
      const mot = liste.find((x) => x !== e && Math.sign(x.diff) === -Math.sign(e.diff) && Math.abs(x.diff + e.diff) <= 0.2 * Math.abs(e.diff));
      if (mot) e.omlegging = postNr(mot.id);
    }
  }
  return ut;
}

/** KPI-indeks per år (prognose der regnskap mangler), fra SSBs tabell 12880 (årlig endring). */
export function kpiIndeks(n?: NokkelFil | null) {
  const s = n?.serier?.prognoser?.serier?.kpi;
  if (!s?.length) return null;
  const idx: Record<string, number> = {};
  let x = 100;
  for (const p of [...s].sort((a, b) => a.t.localeCompare(b.t))) { x *= 1 + p.v / 100; idx[p.t] = x; }
  return idx;
}
/** Omregn til faste priser i basisåret. Null hvis prisindeksen mangler for et av årene. */
export const fastPris = (b: number | null, aar: string, basis: string, idx: Record<string, number> | null) =>
  b == null || !idx?.[aar] || !idx?.[basis] ? null : (b * idx[basis]) / idx[aar];

// ---------- Politikkområder (programområder i statsbudsjettet) ----------
export const OMRADER: { id: string; navn: string; omr: string[]; merknad?: string }[] = [
  { id: 'helse', navn: 'Helse og omsorg', omr: ['10', '30'], merknad: 'Programområde 10 og helsetjenester i folketrygden (30).' },
  { id: 'forsvar', navn: 'Forsvar', omr: ['04'] },
  { id: 'utdanning', navn: 'Utdanning og forskning', omr: ['07'] },
  { id: 'arbeid', navn: 'Arbeid og velferd', omr: ['09', '28', '29', '33'], merknad: 'Programområde 09 og folketrygdens stønader (28, 29, 33). Pensjonene er den største delen.' },
  { id: 'klima', navn: 'Klima og miljø', omr: ['12'] },
  { id: 'energi', navn: 'Energi', omr: ['18'] },
  { id: 'samferdsel', navn: 'Samferdsel', omr: ['21', '22'] },
  { id: 'naering', navn: 'Næring og innovasjon', omr: ['17'] },
  { id: 'landbruk', navn: 'Landbruk', omr: ['15'] },
  { id: 'kultur', navn: 'Kultur', omr: ['08'] },
  { id: 'kommune', navn: 'Kommuneøkonomi, bolig og forvaltning', omr: ['13'], merknad: 'Programområde 13, der rammetilskuddet til kommuner og fylker er den største delen. Detaljer per kommune ligger under Lokalpolitikk.' },
  { id: 'justis', navn: 'Justis og beredskap', omr: ['06'] },
  { id: 'utenriks', navn: 'Utenriks og bistand', omr: ['02', '03'] },
  { id: 'familie', navn: 'Barn og familie', omr: ['11'] },
  { id: 'digital', navn: 'Digitalisering og forvaltning', omr: ['01'] },
];
export const omradeFor = (omr?: string) => OMRADER.find((o) => omr && o.omr.includes(omr))?.id ?? null;
