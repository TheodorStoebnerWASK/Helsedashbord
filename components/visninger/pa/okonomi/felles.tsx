'use client';
// Felles datalag og byggeklosser for Økonomi-fanen: typer for budsjettpostene (DFØ), nøkkeltallene (SSB, Eurostat),
// skattesatsene (Lovdata), tidsgrafer med periodevalg og prognosemarkering, og klikkbare begreper.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/sektor';
import { Segment } from '../../../felles';
import { Graf } from '../../../Graf';
import type { Datatype, GrafSpec } from '@/lib/graf';
import { useLat } from '../../Innspill';
import { BEGREPER } from './begreper';
import H from '@/config/pa/hendelser.json';

// ---------- Typer ----------
export type Punkt = { t: string; v: number };
export interface NSerie {
  navn: string; enhet: string; serier: Record<string, Punkt[]>; tabell: string; tittel?: string; merknad?: string;
  valgt?: Record<string, string>; tekster?: Record<string, Record<string, string>>; prognoseFra?: number; oppdatertKilde?: string | null;
}
export interface NokkelFil { oppdatert: string | null; serier: Record<string, NSerie> }
export interface GammelSerie { navn: string; enhet: string; serie?: Punkt[]; serier?: Record<string, Punkt[]>; tabell?: string }
export interface OkonomiFil { oppdatert: string | null; serier: Record<string, GammelSerie> }

/** [forslag, saldert, per 30. juni, endelig bevilgning, regnskap, overført], 1000 kr */
export type Rad = (number | null)[];
export interface BPost { k: string; n?: string; kn?: string; d?: string; omr?: string; kat?: string; v: Record<string, Rad>; x?: 1 }
export interface Vedtak { t: string; raa?: string; lenke?: string; dato?: string; sum: number; antall: number }
export interface BFil {
  oppdatert: string | null; kilde: string; enhet: string; avgrensning: string; kolonner: string[]; forslagAar: number[];
  sisteRegnskap: number; regnskapDelvis: string; navn: { dep: Record<string, string>; omr: Record<string, string>; kat: Record<string, string> };
  props: Record<string, Vedtak[]>; poster: Record<string, BPost>;
  virksomheter: Record<string, { n: string; d?: string; aar: Record<string, number>; poster: string[] }>;
}
export interface SkattAar {
  vedtak: { tittel: string; dato?: string; lenke?: string; endring?: boolean }[];
  skatt?: Record<string, number | { sats: number; fra: number }[] | string>; skattKilde?: Kilde;
  folketrygd?: Record<string, number>; folketrygdKilde?: Kilde;
  mva?: Record<string, number>; mvaKilde?: Kilde;
  co2?: Record<string, number>; co2Kilde?: Kilde;
}
export interface Kilde { tittel: string; lenke?: string; dato?: string }
export interface SkattFil { oppdatert: string | null; kilde: string; aar: Record<string, SkattAar> }

export const useNokkel = () => useLat<NokkelFil>(api('nokkeltall')).data;
export const useOkonomi = () => useLat<OkonomiFil>(api('okonomi')).data;
export const useBudsjettposter = () => useLat<BFil>(api('budsjettposter')).data;
export const useSkatt = () => useLat<SkattFil>(api('skatt')).data;

// Kolonnene i budsjettpostene
export const K = { forslag: 0, saldert: 1, juni: 2, endelig: 3, regnskap: 4, overfort: 5 } as const;
export type Versjon = keyof typeof K;
export const VERSJONER: { id: Versjon; navn: string; kort: string }[] = [
  { id: 'forslag', navn: 'Regjeringens forslag (Prop. 1 S, Gul bok)', kort: 'Forslag' },
  { id: 'saldert', navn: 'Saldert budsjett (vedtatt i desember)', kort: 'Saldert' },
  { id: 'juni', navn: 'Etter revidert nasjonalbudsjett (per 30. juni)', kort: 'Etter RNB' },
  { id: 'endelig', navn: 'Endelig bevilgning (etter nysalderingen)', kort: 'Endelig' },
  { id: 'regnskap', navn: 'Regnskap', kort: 'Regnskap' },
];

// ---------- Formatering ----------
export const fmt = (v?: number | null, d = 1) => (v == null || Number.isNaN(v) ? '–' : v.toLocaleString('nb-NO', { minimumFractionDigits: d, maximumFractionDigits: d }));
export const mrd = (tusen?: number | null, d = 1) => (tusen == null ? '–' : `${fmt(tusen / 1e6, d)} mrd.`);
export const mill = (tusen?: number | null) => (tusen == null ? '–' : `${fmt(tusen / 1e3, 0)} mill.`);
export const kr = (tusen?: number | null) => (tusen == null ? '–' : Math.abs(tusen) >= 1e6 ? mrd(tusen) : mill(tusen));
export const pst = (v?: number | null, d = 1) => (v == null || !Number.isFinite(v) ? '–' : `${v > 0 ? '+' : ''}${fmt(v, d)} %`);
export const endringPst = (ny?: number | null, gml?: number | null) => (ny == null || gml == null || gml === 0 ? null : ((ny - gml) / Math.abs(gml)) * 100);
const MND = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
export const tidTekst = (t: string) => {
  const m = /^(\d{4})-(\d\d)$/.exec(t); if (m) return `${MND[Number(m[2]) - 1]} ${m[1].slice(2)}`;
  const q = /^(\d{4})-Q(\d)$/.exec(t); if (q) return `${q[2]}. kv. ${q[1].slice(2)}`;
  return t;
};
export const tidLang = (t?: string) => {
  if (!t) return '';
  const m = /^(\d{4})-(\d\d)$/.exec(t); if (m) return `${['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'][Number(m[2]) - 1]} ${m[1]}`;
  const q = /^(\d{4})-Q(\d)$/.exec(t); if (q) return `${q[2]}. kvartal ${q[1]}`;
  return t;
};
export const datoNorsk = (iso?: string | null) => (iso ? new Date(iso).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' }) : '');
export const siste = (s?: Punkt[]) => s?.[s.length - 1];
/** Verdien for samme periode ett år tidligere (måned, kvartal eller år). */
export const ettAarFor = (s: Punkt[] | undefined, t: string) => {
  if (!s) return undefined;
  const m = /^(\d{4})(.*)$/.exec(t); if (!m) return undefined;
  return s.find((x) => x.t === `${Number(m[1]) - 1}${m[2]}`);
};
export const FARGER = ['#2F86B8', '#E5402A', '#2E9E6E', '#DDA21A', '#8A5AB0', '#685048', '#4FB3BF', '#C8102E', '#7D7A74'];

// ---------- Regjeringer langs tidsaksen ----------
const REG_FARGE: Record<string, string> = { A: 'rgba(229,64,42,0.07)', H: 'rgba(47,134,184,0.08)' };
/** Regjeringsperioder som skyggelagte områder for en årsakse (budsjettår). Overgangsår legges til regjeringen som la fram budsjettet. */
export function regjeringerAar(aar: string[]) {
  const ut: { fra: string; til: string; tekst: string; farge?: string }[] = [];
  const regFor = (a: number) => {
    // Budsjettet for år a legges fram i oktober år a-1
    const dato = `${a - 1}-10-08`;
    return H.regjeringer.find((r) => r.fra <= dato && (!r.til || r.til > dato));
  };
  for (const a of aar) {
    const r = regFor(Number(a));
    if (!r) continue;
    const navn = r.navn.replace(/ \(.*$/, '');
    const forrige = ut[ut.length - 1];
    if (forrige && forrige.tekst === navn) forrige.til = a;
    else ut.push({ fra: a, til: a, tekst: navn, farge: REG_FARGE[r.partier[0]] || 'rgba(125,122,116,0.07)' });
  }
  return ut;
}
export const regjeringForBudsjett = (a: number) => H.regjeringer.find((r) => r.fra <= `${a - 1}-10-08` && (!r.til || r.til > `${a - 1}-10-08`));

// ---------- Tidsgraf ----------
export type Periode = '2' | '5' | '10' | '20' | 'alle';
export const PERIODER: { id: Periode; navn: string }[] = [{ id: '2', navn: '2 år' }, { id: '5', navn: '5 år' }, { id: '10', navn: '10 år' }, { id: '20', navn: '20 år' }, { id: 'alle', navn: 'Alt' }];
export interface Linje { navn: string; farge?: string; serie: Punkt[] }
/** Linje- eller stolpegraf med felles tidsakse, periodevalg og (valgfritt) skyggelagt prognoseperiode. Manglende tall vises aldri som 0. */
/** Felles periodevalg for alle TidsGraf-er under en side (null: hver graf bruker sin standard). */
export const FellesPeriode = createContext<Periode | null>(null);
export function TidsGraf({ id, tittel, undertittel, kilde, linjer, enhet, stolpe, standard = '10', prognoseFra, datatype = 'registerdata', merknad, desimaler, begreper, hoyde = 340, uten = false, referanselinjer, periode: styrt }: {
  id: string; tittel: string; undertittel?: string; kilde: string; linjer: Linje[]; enhet?: string; stolpe?: boolean; standard?: Periode;
  prognoseFra?: string; datatype?: Datatype; merknad?: string; desimaler?: number; begreper?: string[]; hoyde?: number; uten?: boolean;
  referanselinjer?: { verdi: number; tekst: string }[];
  /** Felles periodevalg styrt utenfra: grafen viser da ikke sitt eget. */
  periode?: Periode;
}) {
  const [periodeLokal, setPeriode] = useState<Periode>(standard);
  const felles = useContext(FellesPeriode);
  const periode = styrt ?? felles ?? periodeLokal;
  const spec: GrafSpec = useMemo(() => {
    const iAar = new Date().getFullYear();
    const fra = periode === 'alle' ? '0000' : String(iAar - Number(periode));
    const tider = [...new Set(linjer.flatMap((l) => l.serie.map((x) => x.t)))].filter((t) => t >= fra).sort();
    const prog = prognoseFra ? tider.filter((t) => t >= prognoseFra) : [];
    return {
      id: `${id}-${periode}`, tittel, undertittel, kilde, form: stolpe ? 'stolpe' : 'linje', enhet, skraEtiketter: tider.length > 14, datatype, desimaler,
      merknad: [merknad, prog.length ? `Skyggelagt: prognose fra ${prog[0]}.` : ''].filter(Boolean).join(' ') || undefined,
      kategorier: tider.map(tidTekst), kobleHull: !stolpe, referanselinjer,
      omrader: prog.length ? [{ fra: tidTekst(prog[0]), til: tidTekst(prog[prog.length - 1]), tekst: 'Prognose', farge: 'rgba(221,162,26,0.12)' }] : undefined,
      serier: linjer.map((l, i) => {
        const m = new Map(l.serie.map((x) => [x.t, x.v]));
        return { navn: l.navn, farge: l.farge || FARGER[i % FARGER.length], data: tider.map((t) => m.get(t) ?? null) };
      }),
    };
  }, [id, tittel, undertittel, kilde, linjer, enhet, stolpe, periode, prognoseFra, datatype, merknad, desimaler, referanselinjer]);
  if (!linjer.some((l) => l.serie.length)) return uten ? null : <p className="tomt">Ingen tall for «{tittel}» ennå.</p>;
  return (
    <div className="okonomi-graf">
      {!styrt && !felles && <div className="graf-periode"><Segment etikett="Periode" verdi={periode} sett={setPeriode} valg={PERIODER} /></div>}
      <Graf spec={spec} hoyde={hoyde} />
      {begreper?.length ? <BegrepLinje ider={begreper} /> : null}
    </div>
  );
}

// ---------- Begreper ----------
/** Et begrep som kan klikkes for en kort forklaring på siden. */
export function Begrep({ id, children }: { id: string; children?: React.ReactNode }) {
  const b = BEGREPER.find((x) => x.id === id);
  const [apen, setApen] = useState(false);
  const ref = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    if (!apen) return;
    const lukk = (e: MouseEvent) => { if (ref.current && !ref.current.contains(e.target as Node)) setApen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setApen(false); };
    document.addEventListener('mousedown', lukk); document.addEventListener('keydown', esc);
    return () => { document.removeEventListener('mousedown', lukk); document.removeEventListener('keydown', esc); };
  }, [apen]);
  if (!b) return <>{children}</>;
  return (
    <span className="begrep" ref={ref}>
      <button type="button" className="begrep-knapp" onClick={() => setApen((x) => !x)} aria-expanded={apen}>{children || b.navn}</button>
      {apen && (
        <span className="begrep-boble" role="dialog" aria-label={b.navn}>
          <strong>{b.navn}</strong>
          <span>{b.kort}</span>

        </span>
      )}
    </span>
  );
}
export function BegrepLinje({ ider }: { ider: string[] }) {
  return <p className="begrep-linje"><span className="dempet">Begreper:</span> {ider.map((id) => <Begrep key={id} id={id} />)}</p>;
}

/** Kort kildelinje med siste oppdatering. */
export function KildeNote({ kilde, oppdatert }: { kilde: string; oppdatert?: string | null }) {
  return <p className="dempet liten-tekst">Kilde: {kilde}{oppdatert ? `. Hentet ${datoNorsk(oppdatert)}` : ''}.</p>;
}

/** Ingress øverst i hver underfane: hva den viser og hvordan den brukes. */
export function Ingress({ children }: { children: React.ReactNode }) {
  return <div className="infoboks bred okonomi-ingress">{children}</div>;
}
