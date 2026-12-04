'use client';
// WA Public Affairs: meningsmålinger fra Poll of polls. Stortingsvalg (alle målinger siden 2008 og månedssnittene),
// fylkestingsvalg og kommunestyrevalg (lokale målinger per fylke og kommune, og Poll of polls sitt nasjonale snitt).
// Grafer av gjennomsnittet, av enkeltmålinger (alle eller ett byrå) og av én måling mot forrige.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { ScatterChart, LineChart } from 'echarts/charts';
import { GridComponent, TooltipComponent, LegendComponent, DataZoomComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { api } from '@/lib/sektor';
import { Seksjon, Segment, Stat, Chips } from '../../felles';
import { Graf } from '../../Graf';
import { PopKommentarer, type PopKommentar } from './PopKommentarer';
import type { GrafSpec } from '@/lib/graf';
import { FONT, WA } from '@/lib/graf';
import { farge, partiKortNavn, partiId } from '@/lib/paParti';
import { Partioversikt, SnittMedHendelser, BlokkerOgRegjering, Sperregrensen, MandatMetode, Byraer, Valgkamper, MalingMotResultat } from './MalingAnalyse';

echarts.use([ScatterChart, LineChart, GridComponent, TooltipComponent, LegendComponent, DataZoomComponent, CanvasRenderer]);

export interface Maling { d: string; b: string; o?: string; p: Record<string, number | null>; m: Record<string, number | null> }
interface Lokal { navn: string; partier: string[]; malinger: Maling[] }
interface UkeSnitt { uke: string; p: Record<string, number | null>; m: Record<string, number | null> }
export interface MalingData {
  oppdatert: string; kilde: string; partier: string[]; malinger: Maling[];
  snitt: { mnd: string; p: Record<string, number | null>; m: Record<string, number | null> }[]; valg: Record<string, Record<string, number>>;
  kommentarer?: PopKommentar[];
  lokalt?: { oppdatert: string; kommuner: Record<string, Lokal>; fylker: Record<string, Lokal>; land: Record<string, { partier: string[]; malinger: Maling[] }>; snitt: Record<string, UkeSnitt[]> };
}

const ROD = ['R', 'SV', 'A', 'Sp', 'MDG'];
const BLA = ['KrF', 'V', 'H', 'FrP'];
const MND = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
const mndNavn = (m: string) => `${MND[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const dato = (d: string) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.${d.slice(0, 4)}`;
const fmt = (v?: number | null) => (v == null ? '–' : v.toLocaleString('nb-NO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
const valgFor = (valg: Record<string, number> | undefined, parti: string) => {
  if (!valg) return undefined;
  const id = partiId(parti);
  const kode = Object.keys(valg).find((k) => partiId(k) === id);
  return kode ? valg[kode] : undefined;
};
const ukeNavn = (u: string) => `uke ${Number(u.slice(6))} ${u.slice(2, 4)}`;

export function Malinger() {
  const [d, setD] = useState<MalingData | null>(null);
  const [feil, setFeil] = useState('');
  const [valg, setValg] = useState<'st' | 'fy' | 'ko'>('st');
  useEffect(() => { fetch(api('malinger')).then((r) => r.json()).then(setD).catch(() => setFeil('Kunne ikke laste målingene.')); }, []);
  if (feil) return <p className="dempet">{feil}</p>;
  if (!d) return <p className="dempet"><span className="spinner" /> Laster målingene …</p>;
  if (!d.snitt?.length) return <p className="dempet">Målingene er ikke hentet ennå. De kommer med neste dataoppdatering.</p>;
  const antLokale = (t: 'kommuner' | 'fylker') => Object.keys(d.lokalt?.[t] || {}).length;
  return (
    <>
      <div className="lokale-filtre">
        <Segment etikett="Valg" verdi={valg} sett={setValg} valg={[
          { id: 'st', navn: `Stortingsvalg (${d.malinger.length})` },
          { id: 'fy', navn: `Fylkestingsvalg${antLokale('fylker') ? ` (${antLokale('fylker')} fylker)` : ''}` },
          { id: 'ko', navn: `Kommunestyrevalg${antLokale('kommuner') ? ` (${antLokale('kommuner')} kommuner)` : ''}` },
        ]} />
      </div>
      {valg === 'st' ? <Stortinget d={d} /> : <LokaleMalinger d={d} type={valg === 'fy' ? 'fylke' : 'kommune'} />}
      <PopKommentarer kommentarer={d.kommentarer} />
      <p className="dempet liten-tekst">Kilde: <a href="https://www.pollofpolls.no/" target="_blank" rel="noreferrer">pollofpolls.no</a>. Hentes hver dag. Sist oppdatert {dato(d.oppdatert.slice(0, 10))}.</p>
    </>
  );
}

type Periode = 'valg2025' | '24' | '2021' | 'alle';
const PERIODER: { id: Periode; navn: string }[] = [{ id: 'valg2025', navn: 'Siden valget 2025' }, { id: '24', navn: 'Siste 24 måneder' }, { id: '2021', navn: 'Siden 2021' }, { id: 'alle', navn: 'Siden 2008' }];
const FRA_MND: Record<Periode, string> = { valg2025: '2025-09', '24': '', '2021': '2021-09', alle: '2008-01' };
const snittFor = (d: MalingData, periode: Periode) => (periode === '24' ? d.snitt.slice(-24) : d.snitt.filter((s) => s.mnd >= FRA_MND[periode]));
const fraDatoFor = (d: MalingData, periode: Periode) => (periode === '24' ? `${d.snitt[Math.max(0, d.snitt.length - 24)]?.mnd}-01` : `${FRA_MND[periode]}-01`);

/** Periodevalg som hører til én graf, slik at hver graf kan vise sin egen tidsperiode. */
function PeriodeVelger({ periode, sett }: { periode: Periode; sett: (p: Periode) => void }) {
  return <div className="graf-periode"><Segment etikett="Periode" verdi={periode} sett={sett} valg={PERIODER} /></div>;
}

function SnittGraf({ d, partier }: { d: MalingData; partier: string[] }) {
  const [periode, setPeriode] = useState<Periode>('valg2025');
  const spec: GrafSpec = useMemo(() => {
    const snitt = snittFor(d, periode);
    return {
      id: `pa-maling-${periode}`, tittel: 'Partioppslutning, gjennomsnitt per måned', undertittel: 'Prosent. Gjennomsnitt av alle nasjonale målinger publisert i måneden.',
      kilde: 'Poll of polls', form: 'linje', enhet: '%', skraEtiketter: snitt.length > 14,
      kategorier: snitt.map((s) => mndNavn(s.mnd)),
      serier: partier.map((p) => ({ navn: partiKortNavn(p), data: snitt.map((s) => s.p[p] ?? 0), farge: farge(p) })),
    };
  }, [d, partier, periode]);
  return <><PeriodeVelger periode={periode} sett={setPeriode} /><Graf spec={spec} hoyde={420} /></>;
}

function BlokkGraf({ d, partier }: { d: MalingData; partier: string[] }) {
  const [periode, setPeriode] = useState<Periode>('valg2025');
  const spec: GrafSpec = useMemo(() => {
    const snitt = snittFor(d, periode);
    return {
      id: `pa-maling-blokker-${periode}`, tittel: 'Mandater per blokk', undertittel: 'Rødgrønne: R, SV, Ap, Sp og MDG. Borgerlige: KrF, V, H og FrP. 85 gir flertall.', kilde: 'Poll of polls', form: 'linje', skraEtiketter: snitt.length > 14,
      kategorier: snitt.map((s) => mndNavn(s.mnd)),
      serier: [
        { navn: 'Rødgrønne', farge: '#E5402A', data: snitt.map((s) => partier.filter((p) => ROD.includes(partiId(p) || '')).reduce((a, p) => a + (s.m[p] || 0), 0)) },
        { navn: 'Borgerlige', farge: '#2F86B8', data: snitt.map((s) => partier.filter((p) => BLA.includes(partiId(p) || '')).reduce((a, p) => a + (s.m[p] || 0), 0)) },
      ],
    };
  }, [d, partier, periode]);
  return <><PeriodeVelger periode={periode} sett={setPeriode} /><Graf spec={spec} hoyde={300} /></>;
}

function Stortinget({ d }: { d: MalingData }) {
  const partier = useMemo(() => d.partier.filter((p) => p !== 'Andre'), [d]);
  const siste = d.snitt[d.snitt.length - 1];
  const forrige = d.snitt[d.snitt.length - 2];
  const [enkeltPeriode, setEnkeltPeriode] = useState<Periode>('valg2025');

  const motValg: GrafSpec = useMemo(() => ({
    id: 'pa-maling-mot-valg', tittel: `Snittet i ${mndNavn(siste.mnd)} mot valget 2025`, kilde: 'Poll of polls og valgresultat.no', form: 'stolpe', enhet: '%',
    kategorier: partier.map(partiKortNavn),
    serier: [
      { navn: 'Valget 2025', data: partier.map((p) => valgFor(d.valg?.['2025'], p) ?? 0), farge: '#C9C5BB' },
      { navn: `Snitt ${mndNavn(siste.mnd)}`, data: partier.map((p) => siste.p[p] ?? 0), fargerPerPunkt: partier.map(farge) },
    ],
  }), [siste, partier, d]);
  const mandater: GrafSpec = useMemo(() => ({
    id: 'pa-maling-mandater', tittel: `Mandater med snittet i ${mndNavn(siste.mnd)}`, undertittel: '85 mandater gir flertall', kilde: 'Poll of polls (mandatberegning)', form: 'stolpe',
    kategorier: partier.map(partiKortNavn),
    serier: [{ navn: 'Mandater', data: partier.map((p) => siste.m[p] ?? 0), fargerPerPunkt: partier.map(farge) }],
  }), [siste, partier]);
  const blokk = (liste: string[]) => partier.filter((p) => liste.includes(partiId(p) || '')).reduce((a, p) => a + (siste.m[p] || 0), 0);
  const storst = [...partier].sort((a, b) => (siste.p[b] || 0) - (siste.p[a] || 0))[0];
  const endring = forrige ? (siste.p[storst] || 0) - (forrige.p[storst] || 0) : 0;

  const [visning, setVisning] = useState<'oversikt' | 'tid' | 'byra' | 'alle'>('oversikt');
  return (
    <>
      <div className="stats kompakt">
        <Stat tall={partiKortNavn(storst)} etikett={`største parti i ${mndNavn(siste.mnd)}`} hint={`${fmt(siste.p[storst])} % (${endring >= 0 ? '+' : ''}${fmt(endring)} fra måneden før)`} />
        <Stat tall={blokk(ROD)} etikett="mandater til de rødgrønne" hint="R, SV, Ap, Sp og MDG" />
        <Stat tall={blokk(BLA)} etikett="mandater til de borgerlige" hint="KrF, V, H og FrP" />
        <Stat tall={d.malinger.filter((m) => m.d >= `${siste.mnd}-01`).length} etikett={`målinger i ${mndNavn(siste.mnd)}`} />
        <Stat tall={d.malinger.length.toLocaleString('nb-NO')} etikett="målinger i alt" hint={`siden ${dato(d.malinger[0]?.d || '2008-01-01')}`} />
      </div>
      <div className="lokale-filtre malingvisning">
        <Segment etikett="Visning" verdi={visning} sett={setVisning} valg={[
          { id: 'oversikt', navn: 'Nå' }, { id: 'tid', navn: 'Over tid' }, { id: 'byra', navn: 'Byråer og treffsikkerhet' }, { id: 'alle', navn: 'Alle målinger' },
        ]} />
      </div>
      {visning === 'oversikt' && <>
        <p className="dempet ingress-liten">Siste månedssnitt, endringer og mandater. Månedssnittet er gjennomsnittet av alle nasjonale stortingsmålinger publisert i måneden.</p>
        <Partioversikt d={d} partier={partier} />
        <SnittGraf d={d} partier={partier} />
        <div className="rutenett-2">
          <Graf spec={motValg} />
          <Graf spec={mandater} />
        </div>
        <MandatMetode />
        <BlokkGraf d={d} partier={partier} />
      </>}
      {visning === 'tid' && <>
        <p className="dempet ingress-liten">Utviklingen siden 2008 med valg, regjeringsskifter og andre hendelser langs tidsaksen, blokkene og regjeringspartiene, partiene rundt sperregrensen og valgkampene lagt oppå hverandre.</p>
        <SnittMedHendelser d={d} partier={partier} />
        <BlokkerOgRegjering d={d} partier={partier} />
        <Sperregrensen d={d} partier={partier} />
        <Valgkamper d={d} partier={partier} />
      </>}
      {visning === 'byra' && <>
        <p className="dempet ingress-liten">Enkeltmålinger fra hvert byrå, hvor mye byråene avviker fra snittet, og hvor godt de siste målingene traff valgresultatet.</p>
        <Enkeltmalinger malinger={d.malinger.filter((m) => m.d >= fraDatoFor(d, enkeltPeriode))} partier={partier} tittel="Stortingsvalg" periode={<PeriodeVelger periode={enkeltPeriode} sett={setEnkeltPeriode} />} />
        <Byraer d={d} partier={partier} />
        <MalingMotResultat d={d} partier={partier} />
      </>}
      {visning === 'alle' && <MalingTabell malinger={d.malinger} partier={d.partier} valg2025={d.valg?.['2025']} />}
    </>
  );
}

/** Spredningsgraf: hver prikk er én måling, linjen er et glidende snitt av de ti siste. Velg byrå og partier. */
export function Enkeltmalinger({ malinger, partier, tittel, periode }: { malinger: Maling[]; partier: string[]; tittel: string; periode?: React.ReactNode }) {
  const byraer = useMemo(() => [...new Map(malinger.map((m) => [m.b, malinger.filter((x) => x.b === m.b).length])).entries()].sort((a, b) => b[1] - a[1]), [malinger]);
  const [byra, setByra] = useState('');
  const [valgte, setValgte] = useState<string[]>(partier.slice(0, 4).length ? partier.filter((p) => ['Ap', 'Høyre', 'Frp', 'SV'].includes(p)).slice(0, 4) : partier.slice(0, 4));
  const utvalg = useMemo(() => malinger.filter((m) => !byra || m.b === byra), [malinger, byra]);
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);
  useEffect(() => {
    if (!ref.current) return;
    inst.current = echarts.init(ref.current);
    const ro = new ResizeObserver(() => inst.current?.resize());
    ro.observe(ref.current);
    return () => { ro.disconnect(); inst.current?.dispose(); inst.current = null; };
  }, []);
  useEffect(() => {
    const aktive = (valgte.length ? valgte : partier).filter((p) => partier.includes(p));
    const glidende = (p: string) => utvalg.map((m, i) => {
      const vindu = utvalg.slice(Math.max(0, i - 9), i + 1).map((x) => x.p[p]).filter((x): x is number => x != null);
      return [m.d, vindu.length ? Math.round((vindu.reduce((a, b) => a + b, 0) / vindu.length) * 10) / 10 : null];
    });
    inst.current?.setOption({
      textStyle: { fontFamily: FONT },
      grid: { left: 40, right: 16, top: 40, bottom: 60 },
      legend: { top: 0, textStyle: { fontFamily: FONT, color: WA.ink2 }, data: aktive.map(partiKortNavn) },
      tooltip: { trigger: 'item', formatter: (x: { seriesName: string; data: [string, number, string] }) => `<strong>${x.seriesName}</strong> ${fmt(x.data[1])} %<br/>${dato(x.data[0])}${x.data[2] ? `<br/>${x.data[2]}` : ''}` },
      xAxis: { type: 'time', axisLabel: { color: WA.muted, fontFamily: FONT }, axisLine: { lineStyle: { color: WA.line } } },
      yAxis: { type: 'value', axisLabel: { color: WA.muted, fontFamily: FONT, formatter: '{value} %' }, splitLine: { lineStyle: { color: WA.line, type: [3, 3] } } },
      dataZoom: [{ type: 'inside' }, { type: 'slider', height: 18, bottom: 8 }],
      series: aktive.flatMap((p) => [
        { name: partiKortNavn(p), type: 'scatter', symbolSize: 5, itemStyle: { color: farge(p), opacity: 0.55 }, data: utvalg.filter((m) => m.p[p] != null).map((m) => [m.d, m.p[p], `${m.b}${m.o ? ' / ' + m.o : ''}`]) },
        { name: partiKortNavn(p), type: 'line', showSymbol: false, smooth: true, lineStyle: { color: farge(p), width: 2 }, itemStyle: { color: farge(p) }, data: glidende(p), tooltip: { show: false } },
      ]),
    }, true);
  }, [utvalg, valgte, partier]);
  return (
    <Seksjon tittel={`Enkeltmålinger: ${tittel}`}>
      {periode}
      <div className="lokale-filtre">
        <select className="sesjonvelger" value={byra} onChange={(e) => setByra(e.target.value)} aria-label="Byrå">
          <option value="">Alle byråer ({malinger.length})</option>
          {byraer.map(([b, n]) => <option key={b} value={b}>{b} ({n})</option>)}
        </select>
        <Chips valg={partier.map((p) => ({ id: p, navn: partiKortNavn(p) }))} valgt={valgte} sett={setValgte} farge={farge} />
      </div>
      <div ref={ref} style={{ width: '100%', height: 400 }} role="img" aria-label="Enkeltmålinger over tid" />
      <p className="dempet liten-tekst">Hver prikk er én måling ({utvalg.length} i utvalget). Linjen er snittet av de ti siste målingene. Dra i feltet under grafen eller scroll for å zoome.</p>
    </Seksjon>
  );
}

export function MalingTabell({ malinger, partier, valg2025, valgEtikett = 'Valget 2025' }: { malinger: Maling[]; partier: string[]; valg2025?: Record<string, number>; valgEtikett?: string }) {
  const [antall, setAntall] = useState(25);
  const [valgt, setValgt] = useState<Maling | null>(null);
  const sortert = useMemo(() => [...malinger].reverse(), [malinger]);
  const forrige = valgt ? sortert.find((m) => m.b === valgt.b && m.d < valgt.d) : undefined;
  const p = partier.filter((x) => x !== 'Andre');
  const enkelt: GrafSpec | null = valgt ? {
    id: `maling-${valgt.b}-${valgt.d}`, tittel: `${valgt.b}${valgt.o ? ' / ' + valgt.o : ''}, ${dato(valgt.d)}`, undertittel: forrige ? `Mot forrige måling fra ${valgt.b} (${dato(forrige.d)})` : undefined, kilde: 'Poll of polls', form: 'stolpe', enhet: '%',
    kategorier: p.map(partiKortNavn),
    serier: [
      ...(forrige ? [{ navn: `Forrige (${dato(forrige.d)})`, data: p.map((x) => forrige.p[x] ?? 0), farge: '#C9C5BB' }] : []),
      { navn: dato(valgt.d), data: p.map((x) => valgt.p[x] ?? 0), fargerPerPunkt: p.map(farge) },
    ],
  } : null;
  return (
    <Seksjon tittel="Alle målinger" hoyre={<span className="dempet liten-tekst">Klikk på en måling for å lage graf av den</span>}>
      {enkelt && <div className="maling-valgt"><button className="lukk-knapp" onClick={() => setValgt(null)} aria-label="Lukk">×</button><Graf spec={enkelt} /></div>}
      <div className="tabell-rull">
        <table className="pa-tabell">
          <thead><tr><th>Måling</th><th>Dato</th>{partier.map((x) => <th key={x} style={{ color: farge(x) }}>{partiKortNavn(x)}</th>)}</tr></thead>
          <tbody>
            {sortert.slice(0, antall).map((m, i) => (
              <tr key={i} className={`klikkbar${valgt === m ? ' valgt' : ''}`} onClick={() => { setValgt(m); }}>
                <td>{m.b}{m.o ? <span className="dempet"> / {m.o}</span> : null}</td><td>{dato(m.d)}</td>{partier.map((x) => <td key={x}>{fmt(m.p[x])}</td>)}
              </tr>
            ))}
            {valg2025 && <tr className="dempet"><td><strong>{valgEtikett}</strong></td><td>8.9.2025</td>{partier.map((x) => <td key={x}>{fmt(valgFor(valg2025, x))}</td>)}</tr>}
          </tbody>
        </table>
      </div>
      {antall < sortert.length && <button className="knapp knapp-lys vis-flere" onClick={() => setAntall(antall + 100)}>Vis flere ({sortert.length - antall} igjen)</button>}{antall > 25 && <button className="knapp knapp-lys vis-flere" onClick={() => setAntall(25)}>Vis færre</button>}
    </Seksjon>
  );
}

export function LokaleMalinger({ d, type }: { d: MalingData; type: 'fylke' | 'kommune' }) {
  const lokalt = d.lokalt;
  const enheter = (type === 'fylke' ? lokalt?.fylker : lokalt?.kommuner) || {};
  const liste = useMemo(() => Object.entries(enheter).sort((a, b) => (b[1].malinger[b[1].malinger.length - 1]?.d || '').localeCompare(a[1].malinger[a[1].malinger.length - 1]?.d || '')), [enheter]);
  const [valgt, setValgt] = useState('');
  const e = valgt ? enheter[valgt] : undefined;
  const ukeSnitt = lokalt?.snitt?.[type] || [];
  const navn = type === 'fylke' ? 'fylkestingsvalg' : 'kommunestyrevalg';
  const partierSnitt = ['Ap', 'Høyre', 'Frp', 'SV', 'Sp', 'KrF', 'Venstre', 'MDG', 'Rødt'];
  const snittGraf: GrafSpec | null = ukeSnitt.length ? {
    id: `pa-lokal-snitt-${type}`, tittel: `Poll of polls: nasjonalt snitt for ${navn}`, undertittel: 'Beregnet fra lokale målinger, per uke (prosent)', kilde: 'Poll of polls', form: 'linje', enhet: '%',
    kategorier: ukeSnitt.map((u) => ukeNavn(u.uke)),
    serier: partierSnitt.map((p) => ({ navn: partiKortNavn(p), farge: farge(p), data: ukeSnitt.map((u) => u.p[p] ?? 0) })),
  } : null;
  const nasjonale = lokalt?.land?.[type];
  const siste = e?.malinger[e.malinger.length - 1];
  const p = (e?.partier || []).filter((x) => x !== 'Andre');
  const enhetGraf: GrafSpec | null = e && e.malinger.length > 1 ? {
    id: `pa-lokal-${type}-${valgt}`, tittel: `Målinger i ${e.navn}`, undertittel: `${navn[0].toUpperCase() + navn.slice(1)}, prosent`, kilde: 'Poll of polls', form: 'linje', enhet: '%',
    kategorier: e.malinger.map((m) => dato(m.d)),
    serier: p.map((x) => ({ navn: partiKortNavn(x), farge: farge(x), data: e.malinger.map((m) => m.p[x] ?? 0) })),
  } : null;
  const sisteGraf: GrafSpec | null = siste ? {
    id: `pa-lokal-siste-${type}-${valgt}`, tittel: `Siste måling i ${e!.navn}: ${siste.b}, ${dato(siste.d)}`, undertittel: 'Prosent og mandater', kilde: 'Poll of polls', form: 'stolpe', enhet: '%',
    kategorier: p.map((x) => `${partiKortNavn(x)} (${siste.m[x] ?? 0})`),
    serier: [{ navn: 'Oppslutning', data: p.map((x) => siste.p[x] ?? 0), fargerPerPunkt: p.map(farge) }],
  } : null;

  if (!lokalt) return <p className="dempet">De lokale målingene hentes ved neste dataoppdatering.</p>;
  return (
    <>
      <div className="stats kompakt">
        <Stat tall={liste.length} etikett={type === 'fylke' ? 'fylker med målinger' : 'kommuner med målinger'} hint="siden 2019" />
        <Stat tall={liste.reduce((a, [, x]) => a + x.malinger.length, 0)} etikett="lokale målinger" />
        {nasjonale?.malinger.length ? <Stat tall={nasjonale.malinger.length} etikett={`nasjonale målinger på ${navn}`} /> : null}
      </div>
      {snittGraf && <Graf spec={snittGraf} hoyde={360} />}
      <Seksjon tittel={type === 'fylke' ? 'Målinger per fylke' : 'Målinger per kommune'}>
        <div className="lokale-filtre">
          <select className="sesjonvelger" value={valgt} onChange={(x) => setValgt(x.target.value)} aria-label="Velg">
            <option value="">Velg {type === 'fylke' ? 'fylke' : 'kommune'} ({liste.length})</option>
            {[...liste].sort((a, b) => a[1].navn.localeCompare(b[1].navn, 'nb')).map(([nr, x]) => <option key={nr} value={nr}>{x.navn} ({x.malinger.length})</option>)}
          </select>
        </div>
        {e ? (
          <>
            <div className="rutenett-2">
              {sisteGraf && <Graf spec={sisteGraf} />}
              {enhetGraf ? <Graf spec={enhetGraf} /> : <div className="infoboks"><p className="dempet">Bare én måling i {e.navn} siden 2019.</p></div>}
            </div>
            <MalingTabell malinger={e.malinger} partier={e.partier} />
            <p className="liten-tekst"><a href={`#lokal/${type === 'fylke' ? 'fylker' : 'kommuner'}/${valgt}`}>Åpne {type === 'fylke' ? 'fylkessiden' : 'kommunesiden'} for {e.navn} →</a> (verv, fakta og tidligere valg)</p>
          </>
        ) : (
          <div className="tabell-rull">
            <table className="pa-tabell">
              <thead><tr><th>{type === 'fylke' ? 'Fylke' : 'Kommune'}</th><th>Siste måling</th><th>Største parti</th><th>Antall</th></tr></thead>
              <tbody>
                {liste.slice(0, 60).map(([nr, x]) => {
                  const s = x.malinger[x.malinger.length - 1];
                  const st = Object.entries(s.p).filter(([k]) => k !== 'Andre').sort((a, b) => (b[1] || 0) - (a[1] || 0))[0];
                  return (
                    <tr key={nr} className="klikkbar" onClick={() => setValgt(nr)}>
                      <td>{x.navn}</td><td>{s.b}, {dato(s.d)}</td><td><i className="prikk" style={{ background: farge(st?.[0]) }} /> {st ? `${partiKortNavn(st[0])} ${fmt(st[1])} %` : '–'}</td><td>{x.malinger.length}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </Seksjon>
      {nasjonale?.malinger.length ? <MalingTabell malinger={nasjonale.malinger} partier={nasjonale.partier} /> : null}
    </>
  );
}
