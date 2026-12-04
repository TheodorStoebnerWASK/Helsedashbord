'use client';
// Felles for Målinger: datahenting (én gang for alle underfanene), filtre som går igjen på tvers av grafene,
// tidsserier (Poll of polls sine månedssnitt, glidende snitt og månedssnitt av et utvalg) og partikonstellasjoner.
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/sektor';
import { Segment, Chips } from '../../../felles';
import { farge, partiKortNavn, partiId } from '@/lib/paParti';
import H from '@/config/pa/hendelser.json';
import type { MalingData, Maling } from '../Malinger';
import type { Datatype } from '@/lib/graf';

export type { MalingData, Maling };

// ---------- Data ----------
let cache: MalingData | null = null;
let lover: Promise<MalingData> | null = null;
export function useMalinger(): { d: MalingData | null; feil: string } {
  const [d, setD] = useState<MalingData | null>(cache);
  const [feil, setFeil] = useState('');
  useEffect(() => {
    if (cache) return;
    lover = lover || fetch(api('malinger')).then((r) => r.json());
    lover.then((j) => { cache = j; setD(j); }).catch(() => { lover = null; setFeil('Kunne ikke laste målingene.'); });
  }, []);
  return { d, feil };
}
export function Laster({ d, feil }: { d: MalingData | null; feil: string }) {
  if (feil) return <p className="dempet">{feil}</p>;
  if (!d) return <p className="dempet"><span className="spinner" /> Laster målingene …</p>;
  return <p className="dempet">Målingene er ikke hentet ennå. De kommer med neste dataoppdatering.</p>;
}

// ---------- Format ----------
const MND = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
const MND_LANG = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
export const mndNavn = (m: string) => `${MND[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
export const mndLang = (m: string) => `${MND_LANG[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
export const dato = (d?: string) => (d ? `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.${d.slice(0, 4)}` : '–');
export const datoKort = (d: string) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.${d.slice(2, 4)}`;
export const fmt = (v?: number | null, des = 1) => (v == null || Number.isNaN(v) ? '–' : v.toLocaleString('nb-NO', { minimumFractionDigits: des, maximumFractionDigits: des }));
export const pp = (v?: number | null) => (v == null ? '–' : `${v > 0 ? '+' : ''}${fmt(v)}`);
export const rund = (v: number) => Math.round(v * 10) / 10;
export const snittAv = (v: number[]) => (v.length ? v.reduce((a, b) => a + b, 0) / v.length : null);
export const dagerMellom = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
export const leggTilDager = (d: string, n: number) => new Date(Date.parse(d) + n * 86400000).toISOString().slice(0, 10);
export const idag = () => new Date().toISOString().slice(0, 10);
export const kortNavn = partiKortNavn;
export { farge, partiId };

export const POP = 'Poll of polls (pollofpolls.no)';
export const KILDE_EGEN = `${POP}. Egne beregninger, Wergeland Apenes`;
export const VALGDIR = 'Valgresultat: Valgdirektoratet (valgresultat.no)';

// ---------- Politisk kontekst ----------
export type Regjering = { fra: string; til: string | null; navn: string; partier: string[] };
export const REGJERINGER = H.regjeringer as Regjering[];
export const HENDELSER = H.hendelser as { dato: string; type: string; tekst: string }[];
export const VALGDAGER = H.valgdager as Record<string, string>;
export const SISTE_VALG = Object.entries(VALGDAGER).sort((a, b) => b[1].localeCompare(a[1]))[0];
export const regjeringPaa = (dag: string) => REGJERINGER.find((r) => dag >= r.fra && (!r.til || dag < r.til));
export const ROD = ['R', 'SV', 'A', 'Sp', 'MDG'];
export const BLA = ['KrF', 'V', 'H', 'FrP'];
export const FLERTALL = 85;

/** Valgresultatet for et parti (Poll of polls-navn) fra valgresultat.no-kodene. */
export const resultatFor = (valg: Record<string, number> | undefined, parti: string) => {
  if (!valg) return undefined;
  const id = partiId(parti);
  const kode = Object.keys(valg).find((k) => partiId(k) === id);
  return kode ? valg[kode] : undefined;
};
/** 0 i et månedssnitt betyr at partiet ikke var målt (f.eks. MDG de første årene). */
export const maalt = (v?: number | null) => (v == null || v === 0 ? null : v);
/** Poll of polls-partiene (uten «Andre») som tilhører en liste dashbord-id-er. */
export const partierI = (partier: string[], ider: string[]) => partier.filter((p) => ider.includes(partiId(p) || ''));

/**
 * Partikonstellasjoner. «Etablert» er samarbeid som faktisk har eksistert (regjeringer og avtalefestet samarbeid), med periode.
 * Blokkene er en vanlig forenkling, ikke en avtale. Alt annet brukeren setter sammen, er bare matematisk mulig.
 */
export interface Konstellasjon { id: string; navn: string; partier: string[]; type: 'regjering' | 'samarbeid' | 'blokk'; periode?: string; merknad?: string }
export const KONSTELLASJONER: Konstellasjon[] = [
  { id: 'rodgronn-blokk', navn: 'Rødgrønn side', partier: ROD, type: 'blokk', merknad: 'Forenkling. MDG og Rødt har ikke vært del av en regjeringsavtale.' },
  { id: 'borgerlig-blokk', navn: 'Borgerlig side', partier: BLA, type: 'blokk', merknad: 'Forenkling. KrF har også samarbeidet med Ap og Sp lokalt.' },
  { id: 'ap-alene', navn: 'Ap alene (regjeringen)', partier: ['A'], type: 'regjering', periode: '2025-' },
  { id: 'ap-sp', navn: 'Ap og Sp (Støre-regjeringen)', partier: ['A', 'Sp'], type: 'regjering', periode: '2021-2025' },
  { id: 'ap-sp-sv', navn: 'Ap, Sp og SV', partier: ['A', 'Sp', 'SV'], type: 'samarbeid', periode: '2005-2013 i regjering, SV som budsjettpartner 2021-2025' },
  { id: 'solberg4', navn: 'H, FrP, V og KrF', partier: ['H', 'FrP', 'V', 'KrF'], type: 'regjering', periode: '2019-2020 i regjering, samarbeidsavtale 2013-2017' },
  { id: 'h-frp', navn: 'H og FrP (Solberg-regjeringen)', partier: ['H', 'FrP'], type: 'regjering', periode: '2013-2020' },
];
export const TYPE_NAVN = { regjering: 'Regjering', samarbeid: 'Etablert samarbeid', blokk: 'Blokk (forenkling)' } as const;

// ---------- Perioder ----------
export type PeriodeId = '30' | '90' | '180' | '365' | '730' | 'valg' | 'p2021' | 'p2017' | 'p2013' | 'p2009' | 'alle' | 'egen';
export const PERIODER: { id: PeriodeId; navn: string; gruppe: 'kort' | 'periode' }[] = [
  { id: '30', navn: '30 dager', gruppe: 'kort' }, { id: '90', navn: '90 dager', gruppe: 'kort' }, { id: '180', navn: '6 mnd', gruppe: 'kort' },
  { id: '365', navn: '1 år', gruppe: 'kort' }, { id: '730', navn: '2 år', gruppe: 'kort' }, { id: 'valg', navn: 'Siden valget', gruppe: 'kort' },
  { id: 'p2021', navn: '2021-2025', gruppe: 'periode' }, { id: 'p2017', navn: '2017-2021', gruppe: 'periode' }, { id: 'p2013', navn: '2013-2017', gruppe: 'periode' },
  { id: 'p2009', navn: '2009-2013', gruppe: 'periode' }, { id: 'alle', navn: 'Alt siden 2008', gruppe: 'periode' }, { id: 'egen', navn: 'Egne datoer', gruppe: 'periode' },
];
export function periodeDatoer(id: PeriodeId, egen?: { fra: string; til: string }): { fra: string; til: string; navn: string } {
  const t = idag();
  if (id === 'egen' && egen) return { fra: egen.fra, til: egen.til, navn: `${dato(egen.fra)} til ${dato(egen.til)}` };
  if (/^\d+$/.test(id)) return { fra: leggTilDager(t, -Number(id)), til: t, navn: `siste ${PERIODER.find((p) => p.id === id)!.navn}` };
  if (id === 'valg') return { fra: SISTE_VALG[1], til: t, navn: `siden valget ${SISTE_VALG[0]}` };
  const m = /^p(\d{4})$/.exec(id);
  if (m) { const a = m[1]; const b = String(Number(a) + 4); return { fra: VALGDAGER[a], til: VALGDAGER[b] || t, navn: `stortingsperioden ${a}-${b}` }; }
  return { fra: '2008-01-01', til: t, navn: 'hele historikken siden 2008' };
}

/** Periodevalg: hurtigvalg, stortingsperioder og egne datoer. */
export function PeriodeFilter({ verdi, sett, egen, settEgen, kort }: { verdi: PeriodeId; sett: (p: PeriodeId) => void; egen: { fra: string; til: string }; settEgen: (e: { fra: string; til: string }) => void; kort?: boolean }) {
  const valg = kort ? PERIODER.filter((p) => p.gruppe === 'kort' || p.id === 'alle') : PERIODER;
  return (
    <div className="filter-periode">
      <select className="sesjonvelger" value={verdi} onChange={(e) => sett(e.target.value as PeriodeId)} aria-label="Periode">
        <optgroup label="Siste">{valg.filter((p) => p.gruppe === 'kort').map((p) => <option key={p.id} value={p.id}>{p.navn}</option>)}</optgroup>
        <optgroup label="Stortingsperioder og egne datoer">{valg.filter((p) => p.gruppe === 'periode').map((p) => <option key={p.id} value={p.id}>{p.navn}</option>)}</optgroup>
      </select>
      {verdi === 'egen' && <>
        <label className="velger-etikett">Fra <input type="date" min="2008-01-01" max={egen.til} value={egen.fra} onChange={(e) => e.target.value && settEgen({ ...egen, fra: e.target.value })} /></label>
        <label className="velger-etikett">Til <input type="date" min={egen.fra} max={idag()} value={egen.til} onChange={(e) => e.target.value && settEgen({ ...egen, til: e.target.value })} /></label>
      </>}
    </div>
  );
}
export function usePeriode(start: PeriodeId = 'valg') {
  const [periode, setPeriode] = useState<PeriodeId>(start);
  const [egen, setEgen] = useState({ fra: '2021-09-13', til: idag() });
  const p = useMemo(() => periodeDatoer(periode, egen), [periode, egen]);
  return { periode, setPeriode, egen, setEgen, ...p };
}

// ---------- Beregningsmetode ----------
export type Metode = 'mnd' | 'glidende' | 'enkelt';
export const METODER: { id: Metode; navn: string }[] = [{ id: 'mnd', navn: 'Månedssnitt' }, { id: 'glidende', navn: 'Glidende 30 dager' }, { id: 'enkelt', navn: 'Enkeltmålinger' }];
export const METODE_TEKST: Record<Metode, string> = {
  mnd: 'Månedssnitt: med alle byråer er dette Poll of polls sitt publiserte snitt av alle nasjonale målinger i måneden. Med ett byrå eller én oppdragsgiver regner vi snittet av de valgte målingene selv. Måneder med færre enn fire målinger er markert, og inneværende måned er ikke ferdig.',
  glidende: 'Glidende snitt: for hver uke er snittet regnet av alle målinger publisert de siste 30 dagene (enkelt gjennomsnitt, ikke vektet for byrå eller utvalgsstørrelse). Egen beregning.',
  enkelt: 'Enkeltmålinger: hver prikk er én måling. Linjen er snittet av de ti siste målingene i utvalget.',
};
export function MetodeFilter({ verdi, sett }: { verdi: Metode; sett: (m: Metode) => void }) {
  return <Segment etikett="Beregning" verdi={verdi} sett={sett} valg={METODER} />;
}

/** Målingsutvalg etter byrå og oppdragsgiver. */
export function utvalg(ms: Maling[], { fra, til, byra, oppdrag }: { fra: string; til: string; byra?: string; oppdrag?: string }) {
  return ms.filter((m) => m.d >= fra && m.d <= til && (!byra || m.b === byra) && (!oppdrag || m.o === oppdrag));
}

export interface Tidsserie {
  kat: string[]; dager: string[]; verdier: Record<string, (number | null)[]>; antall: number[]; svake: boolean[];
  kilde: string; datatype: Datatype; metode: string; enhetTekst: string;
}
/** Partienes oppslutning over tid etter valgt metode. Manglende tall er null, aldri 0. */
export function lagTidsserie(d: MalingData, partier: string[], { fra, til, byra, oppdrag, metode }: { fra: string; til: string; byra?: string; oppdrag?: string; metode: Metode }): Tidsserie {
  const ms = utvalg(d.malinger, { fra: metode === 'glidende' ? leggTilDager(fra, -30) : fra, til, byra, oppdrag });
  const iMaaned = new Map<string, Maling[]>();
  for (const m of ms) { const k = m.d.slice(0, 7); iMaaned.set(k, [...(iMaaned.get(k) || []), m]); }
  const naa = idag().slice(0, 7);
  if (metode === 'mnd') {
    const filtrert = !!(byra || oppdrag);
    const mnd = filtrert ? [...iMaaned.keys()].filter((k) => k >= fra.slice(0, 7)).sort() : d.snitt.map((s) => s.mnd).filter((k) => k >= fra.slice(0, 7) && k <= til.slice(0, 7));
    const snittMnd = new Map(d.snitt.map((s) => [s.mnd, s]));
    const verdier = Object.fromEntries(partier.map((p) => [p, mnd.map((k) => {
      if (!filtrert) return maalt(snittMnd.get(k)?.p[p]);
      const v = (iMaaned.get(k) || []).map((m) => maalt(m.p[p])).filter((x): x is number => x != null);
      const s = snittAv(v); return s == null ? null : rund(s);
    })]));
    const antall = mnd.map((k) => (iMaaned.get(k) || []).length);
    return {
      kat: mnd.map(mndNavn), dager: mnd.map((k) => `${k}-15`), verdier, antall, svake: mnd.map((k, i) => antall[i] < 4 || k === naa),
      kilde: filtrert ? KILDE_EGEN : POP, datatype: filtrert ? 'egen' : 'maling', metode: METODE_TEKST.mnd, enhetTekst: 'Prosent, månedssnitt',
    };
  }
  // Glidende snitt per uke (søndager), av målingene de siste 30 dagene
  const uker: string[] = [];
  let u = leggTilDager(fra, (7 - new Date(fra).getUTCDay()) % 7);
  while (u <= til) { uker.push(u); u = leggTilDager(u, 7); }
  if (uker[uker.length - 1] !== til) uker.push(til);
  const vindu = uker.map((dag) => ms.filter((m) => m.d <= dag && m.d > leggTilDager(dag, -30)));
  const verdier = Object.fromEntries(partier.map((p) => [p, vindu.map((v) => { const x = v.map((m) => maalt(m.p[p])).filter((y): y is number => y != null); const s = snittAv(x); return s == null ? null : rund(s); })]));
  const antall = vindu.map((v) => v.length);
  return { kat: uker.map(datoKort), dager: uker, verdier, antall, svake: antall.map((n) => n < 4), kilde: KILDE_EGEN, datatype: 'egen', metode: METODE_TEKST.glidende, enhetTekst: 'Prosent, glidende snitt av målingene de siste 30 dagene' };
}

/** Snitt av målingene i et 30-dagersvindu som slutter på en dato (til endringsberegninger). */
export function vinduSnitt(ms: Maling[], slutt: string, parti: string, dager = 30) {
  const v = ms.filter((m) => m.d <= slutt && m.d > leggTilDager(slutt, -dager)).map((m) => maalt(m.p[parti])).filter((x): x is number => x != null);
  const s = snittAv(v);
  return { v: s == null ? null : rund(s), n: v.length };
}

/** Hendelser og regjeringsperioder plassert på en kategoriakse med kjente datoer. */
export function kontekst(t: { kat: string[]; dager: string[] }, typer: string[], visReg: boolean) {
  const naermest = (dag: string) => { if (!t.dager.length || dag < `${t.dager[0].slice(0, 7)}-01` || dag > t.dager[t.dager.length - 1]) return null; const i = t.dager.findIndex((x) => x >= dag); return t.kat[i < 0 ? t.kat.length - 1 : i]; };
  const markeringer = HENDELSER.filter((h) => typer.includes(h.type)).map((h) => ({ kategori: naermest(h.dato.length === 7 ? `${h.dato}-15` : h.dato) || '', tekst: h.tekst })).filter((m) => m.kategori);
  const omrader = visReg ? REGJERINGER.map((r, i) => {
    const a = naermest(r.fra < t.dager[0] ? t.dager[0] : r.fra); const b = naermest(r.til && r.til < t.dager[t.dager.length - 1] ? r.til : t.dager[t.dager.length - 1]);
    return a && b && a !== b ? { fra: a, til: b, tekst: r.navn.split(' (')[0], farge: i % 2 ? 'rgba(10,10,10,0.035)' : 'rgba(61,153,199,0.06)' } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x) : undefined;
  return { markeringer, omrader };
}

export const HENDELSE_TYPER = [{ id: 'valg', navn: 'Valg' }, { id: 'regjering', navn: 'Regjeringsskifter' }, { id: 'partileder', navn: 'Partilederbytter' }, { id: 'annet', navn: 'Andre hendelser' }];
export function KontekstFilter({ typer, settTyper, visReg, settVisReg }: { typer: string[]; settTyper: (v: string[]) => void; visReg: boolean; settVisReg: (v: boolean) => void }) {
  return (
    <div className="lokale-filtre">
      <span className="velger-etikett">Politisk tidslinje:</span>
      <Chips valg={HENDELSE_TYPER} valgt={typer} sett={settTyper} />
      <label className="bryter"><input type="checkbox" checked={visReg} onChange={(e) => settVisReg(e.target.checked)} /> Regjeringsperioder</label>
    </div>
  );
}

export function PartiVelger({ partier, valgt, sett }: { partier: string[]; valgt: string[]; sett: (v: string[]) => void }) {
  return <Chips valg={partier.map((p) => ({ id: p, navn: kortNavn(p) }))} valgt={valgt} sett={sett} farge={farge} />;
}

/** Byrå- og oppdragsgivervalg med antall målinger. */
export function ByraFilter({ ms, byra, settByra, oppdrag, settOppdrag }: { ms: Maling[]; byra: string; settByra: (b: string) => void; oppdrag?: string; settOppdrag?: (o: string) => void }) {
  const tell = (f: (m: Maling) => string | undefined) => [...ms.reduce((a, m) => { const k = f(m); if (k) a.set(k, (a.get(k) || 0) + 1); return a; }, new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]);
  return (
    <>
      <select className="sesjonvelger" value={byra} onChange={(e) => settByra(e.target.value)} aria-label="Målingsinstitutt">
        <option value="">Alle institutter</option>
        {tell((m) => m.b).map(([b, n]) => <option key={b} value={b}>{b} ({n})</option>)}
      </select>
      {settOppdrag && <select className="sesjonvelger" value={oppdrag} onChange={(e) => settOppdrag(e.target.value)} aria-label="Oppdragsgiver">
        <option value="">Alle oppdragsgivere</option>
        {tell((m) => m.o).map(([b, n]) => <option key={b} value={b}>{b} ({n})</option>)}
      </select>}
    </>
  );
}

/** Kort metodeboks under en graf. */
export function Metodeboks({ tittel = 'Metode og datagrunnlag', children }: { tittel?: string; children: React.ReactNode }) {
  return <details className="metodeboks"><summary>{tittel}</summary>{children}</details>;
}
export function Ingress({ children }: { children: React.ReactNode }) {
  return <p className="ingress-liten okonomi-ingress-tekst">{children}</p>;
}
