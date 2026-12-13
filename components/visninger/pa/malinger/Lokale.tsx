'use client';
// Lokale målinger: kommunestyre- og fylkestingsmålinger fra Poll of polls i et kart, med største parti, endring fra
// lokalvalget 2023, kommuner og fylker med størst endring, sammenligning av selvvalgte enheter, en samlet oversikt per
// kommune eller fylke, nasjonal mot lokal oppslutning og de sist publiserte målingene. Gamle målinger merkes tydelig.
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePaStart, paGaTil } from '../oversikt/felles';
import * as echarts from 'echarts/core';
import { MapChart } from 'echarts/charts';
import { TooltipComponent, VisualMapComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { api } from '@/lib/sektor';
import { Seksjon, Segment, Stat } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { MalingTabell } from '../Malinger';
import { kommentarerOm, PopKommentarer } from '../PopKommentarer';
import {
  useMalinger, Laster, kortNavn, farge, fmt, pp, rund, dato, mndNavn, dagerMellom, leggTilDager, idag, snittAv, maalt, partiId,
  POP, KILDE_EGEN, ROD, BLA, type Maling, type MalingData,
} from './felles';

echarts.use([MapChart, TooltipComponent, VisualMapComponent, CanvasRenderer]);

interface Parti { k: string; pst?: number; man?: number }
interface Enhet { navn: string; fylke?: string; ko?: Parti[]; fy?: Parti[]; mandater?: number }
interface LokalData { kommuner: Record<string, Enhet>; fylker: Record<string, Enhet> }
type Type = 'kommune' | 'fylke';
type Ferskhet = '30' | '90' | '180' | '365' | 'alle';
const VALG23 = '2023-09-11';
const FERSK: { id: Ferskhet; navn: string }[] = [{ id: '30', navn: '30 dager' }, { id: '90', navn: '90 dager' }, { id: '180', navn: '6 mnd' }, { id: '365', navn: '1 år' }, { id: 'alle', navn: 'Alle' }];
const PARTIER9 = ['Ap', 'Høyre', 'Frp', 'SV', 'Sp', 'KrF', 'Venstre', 'MDG', 'Rødt'];
const GAMMEL = 180;

let lokalCache: LokalData | null = null;
function useLokal() {
  const [d, setD] = useState<LokalData | null>(lokalCache);
  useEffect(() => { if (!lokalCache) fetch(api('lokal')).then((r) => r.json()).then((j) => { lokalCache = j; setD(j); }).catch(() => {}); }, []);
  return d;
}
/** Valgresultatet 2023 for et Poll of polls-parti. */
const res23 = (e: Enhet | undefined, type: Type, p: string) => (type === 'kommune' ? e?.ko : e?.fy)?.find((x) => partiId(x.k) === partiId(p));
const storstI = (m: Maling) => Object.entries(m.p).filter(([k]) => k !== 'Andre').sort((a, b) => (b[1] || 0) - (a[1] || 0))[0];
const alder = (m?: Maling) => (m ? dagerMellom(m.d, idag()) : 9999);

export function Lokale({ fast }: { fast?: Type } = {}) {
  const { d, feil } = useMalinger();
  const lokal = useLokal();
  const [typeValg, setType] = useState<Type>(fast || 'kommune');
  const type = fast || typeValg;
  const [fersk, setFersk] = useState<Ferskhet>('365');
  const [modus, setModus] = useState<'storst' | 'endring' | 'alder'>('storst');
  const [parti, setParti] = useState('Ap');
  const [valgt, setValgt] = useState('');
  // Åpnet fra Sammendrag med en bestemt kommune eller et fylke
  const start = usePaStart(fast === 'fylke' ? 'opinion/mfylke' : 'opinion/mlokal');
  useEffect(() => {
    if (!start?.nr) return;
    setType(start.type === 'fylke' ? 'fylke' : 'kommune'); setFersk('alle'); setValgt(String(start.nr));
  }, [start]);
  if (!d?.lokalt) return <Laster d={d} feil={feil} />;
  const enheter = (type === 'kommune' ? d.lokalt.kommuner : d.lokalt.fylker) || {};
  const fra = fersk === 'alle' ? '2000-01-01' : leggTilDager(idag(), -Number(fersk));
  const iPeriode = Object.entries(enheter).map(([nr, e]) => ({ nr, e, siste: e.malinger[e.malinger.length - 1] })).filter((x) => x.siste && x.siste.d >= fra);
  const settType = (t: Type) => { setType(t); setValgt(''); };
  return (
    <>
      <div className="lokale-filtre">
        {!fast && <Segment etikett="Valg" verdi={type} sett={settType} valg={[{ id: 'kommune', navn: `Kommunestyrevalg (${Object.keys(d.lokalt.kommuner || {}).length} kommuner)` }, { id: 'fylke', navn: `Fylkestingsvalg (${Object.keys(d.lokalt.fylker || {}).length} fylker)` }]} />}
        <Segment etikett="Siste måling innen" verdi={fersk} sett={setFersk} valg={FERSK} />
      </div>
      <div className="stats kompakt">
        <Stat tall={iPeriode.length} etikett={`${type === 'kommune' ? 'kommuner' : 'fylker'} med måling i perioden`} hint={`av ${Object.keys(enheter).length} med målinger siden 2019`} />
        <Stat tall={iPeriode.reduce((a, x) => a + x.e.malinger.filter((m) => m.d >= fra).length, 0)} etikett="lokale målinger i perioden" />
        <Stat tall={dato(Object.values(enheter).flatMap((e) => e.malinger.map((m) => m.d)).sort().pop())} etikett="siste lokale måling" />
      </div>
      <div className="rutenett-2 kart-rad">
        <Kart type={type} d={d} lokal={lokal} fra={fra} modus={modus} setModus={setModus} parti={parti} setParti={setParti} valgt={valgt} setValgt={setValgt} />
        <div>
          {valgt && enheter[valgt] ? <Enhetsoversikt nr={valgt} type={type} d={d} lokal={lokal} lukk={() => setValgt('')} />
            : <Toppliste type={type} d={d} lokal={lokal} fra={fra} parti={parti} setParti={setParti} velg={setValgt} />}
        </div>
      </div>
      <Sammenlign type={type} d={d} lokal={lokal} />
      <NasjonalMotLokal d={d} />
      <SisteLokale d={d} lokal={lokal} velg={(t, nr) => { if (fast && t !== fast) { paGaTil(t === 'fylke' ? 'opinion/mfylke' : 'opinion/mlokal', { type: t, nr }); return; } setType(t); setValgt(nr); window.scrollTo({ top: 0, behavior: 'smooth' }); }} />
      <PopLokaltSnitt d={d} type={type} />
      {d.lokalt.land?.[type]?.malinger.length ? <MalingTabell malinger={d.lokalt.land[type].malinger} partier={d.lokalt.land[type].partier} /> : null}
      <Metode />
    </>
  );
}

// ---------- Kartet ----------
function Kart({ type, d, lokal, fra, modus, setModus, parti, setParti, valgt, setValgt }: {
  type: Type; d: MalingData; lokal: LokalData | null; fra: string; modus: 'storst' | 'endring' | 'alder'; setModus: (m: 'storst' | 'endring' | 'alder') => void;
  parti: string; setParti: (p: string) => void; valgt: string; setValgt: (v: string) => void;
}) {
  const niva = type === 'kommune' ? 'kommuner' : 'fylker';
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);
  const [geo, setGeo] = useState<Record<string, boolean>>({});
  useEffect(() => {
    if (geo[niva]) return;
    fetch(`/kart/${niva}.json`).then((r) => r.json()).then((g) => { echarts.registerMap(`pa-m-${niva}`, g); setGeo((x) => ({ ...x, [niva]: true })); }).catch(() => {});
  }, [niva, geo]);
  const enheter = (type === 'kommune' ? d.lokalt?.kommuner : d.lokalt?.fylker) || {};
  const info = useMemo(() => (nr: string) => {
    const e = enheter[nr]; const s = e?.malinger[e.malinger.length - 1];
    if (!s) return { farge: '#F1EFE9', v: undefined as number | undefined, tekst: 'Ingen lokale målinger siden 2019' };
    if (s.d < fra) return { farge: '#E4E1D8', v: undefined, tekst: `Ingen måling i perioden (siste ${dato(s.d)})` };
    if (modus === 'alder') { const a = alder(s); return { farge: '', v: a, tekst: `Siste måling ${dato(s.d)} (${a} dager siden), ${s.b}` }; }
    if (modus === 'endring') {
      const r = res23((type === 'kommune' ? lokal?.kommuner : lokal?.fylker)?.[nr], type, parti);
      const v = maalt(s.p[parti]);
      if (s.d < VALG23 || v == null || r?.pst == null) return { farge: '#E4E1D8', v: undefined, tekst: s.d < VALG23 ? `Siste måling er fra før valget 2023 (${dato(s.d)})` : 'Ikke sammenlignbart' };
      return { farge: '', v: rund(v - r.pst), tekst: `${kortNavn(parti)}: ${fmt(v)} % (${dato(s.d)}) mot ${fmt(r.pst)} % ved valget 2023, ${pp(rund(v - r.pst))} poeng` };
    }
    const st = storstI(s);
    return { farge: farge(st?.[0]), v: undefined, tekst: `Størst: ${kortNavn(st?.[0] || '')} ${fmt(st?.[1])} % (${s.b}, ${dato(s.d)})` };
  }, [enheter, fra, modus, parti, lokal, type]);
  useEffect(() => {
    if (!ref.current || !geo[niva]) return;
    if (!inst.current) { inst.current = echarts.init(ref.current); const ro = new ResizeObserver(() => inst.current?.resize()); ro.observe(ref.current); }
    const nokkel = type === 'kommune' ? 'kommunenummer' : 'fylkesnummer';
    const alle = type === 'kommune' ? Object.keys(lokal?.kommuner || enheter) : Object.keys(lokal?.fylker || enheter);
    const data = [...new Set([...alle, ...Object.keys(enheter)])].map((nr) => { const x = info(nr); return { name: nr, value: x.v ?? null, itemStyle: x.farge ? { areaColor: x.farge } : undefined }; });
    const navn = (nr: string) => enheter[nr]?.navn || (type === 'kommune' ? lokal?.kommuner?.[nr]?.navn : lokal?.fylker?.[nr]?.navn) || nr;
    inst.current.setOption({
      tooltip: { trigger: 'item', formatter: (p: { name: string }) => `<strong>${navn(p.name)}</strong><br/>${info(p.name).tekst}` },
      series: [{
        type: 'map', map: `pa-m-${niva}`, nameProperty: nokkel, roam: true, selectedMode: 'single', data, aspectScale: 0.5, layoutCenter: ['50%', '50%'], layoutSize: '100%', scaleLimit: { min: 0.8, max: 25 },
        itemStyle: { borderColor: '#FFFFFF', borderWidth: type === 'kommune' ? 0.3 : 1, areaColor: '#F1EFE9' },
        emphasis: { label: { show: false }, itemStyle: { borderColor: '#0A0A0A', borderWidth: 1.2 } }, select: { label: { show: false }, itemStyle: { borderColor: '#0A0A0A', borderWidth: 2 } },
      }],
      ...(modus === 'endring' ? { visualMap: { type: 'continuous', min: -15, max: 15, left: 10, bottom: 10, text: ['+15', '-15 poeng'], calculable: false, inRange: { color: ['#E5402A', '#F4F2EC', '#2E9E6E'] } } }
        : modus === 'alder' ? { visualMap: { type: 'continuous', min: 0, max: 365, left: 10, bottom: 10, text: ['1 år', 'i dag'], calculable: false, inRange: { color: ['#0A0A0A', '#C9C5BB'] } } } : { visualMap: undefined }),
    }, true);
    inst.current.off('click');
    inst.current.on('click', (p) => { const nr = (p as { name: string }).name; if (enheter[nr]) setValgt(nr); });
  }, [geo, niva, info, modus, type, enheter, lokal, setValgt]);
  useEffect(() => { const i = inst.current; if (!i) return; i.dispatchAction({ type: 'unselect', seriesIndex: 0, name: Object.keys(enheter) }); if (valgt) i.dispatchAction({ type: 'select', seriesIndex: 0, name: valgt }); }, [valgt, enheter, geo]);
  useEffect(() => () => { inst.current?.dispose(); inst.current = null; }, []);
  return (
    <div>
      <div className="lokale-filtre">
        <Segment etikett="Kartet viser" verdi={modus} sett={setModus} valg={[{ id: 'storst', navn: 'Største parti' }, { id: 'endring', navn: 'Endring fra 2023' }, { id: 'alder', navn: 'Alder på målingen' }]} />
        {modus === 'endring' && <select className="sesjonvelger" value={parti} onChange={(e) => setParti(e.target.value)} aria-label="Parti">{PARTIER9.map((p) => <option key={p} value={p}>{kortNavn(p)}</option>)}</select>}
      </div>
      <div ref={ref} className="lokal-kart" style={{ width: '100%', height: 560 }} role="img" aria-label="Kart over lokale målinger" />
      <p className="dempet liten-tekst">Grå: ingen måling i valgt periode. Klikk for detaljer. Kartet viser siste måling i hver {type === 'kommune' ? 'kommune' : 'fylke'}, ikke et snitt.</p>
    </div>
  );
}

// ---------- Størst endring ----------
function Toppliste({ type, d, lokal, fra, parti, setParti, velg }: { type: Type; d: MalingData; lokal: LokalData | null; fra: string; parti: string; setParti: (p: string) => void; velg: (nr: string) => void }) {
  const enheter = (type === 'kommune' ? d.lokalt?.kommuner : d.lokalt?.fylker) || {};
  const rader = Object.entries(enheter).map(([nr, e]) => {
    const s = e.malinger[e.malinger.length - 1];
    if (!s || s.d < fra || s.d < VALG23) return null;
    const r = res23((type === 'kommune' ? lokal?.kommuner : lokal?.fylker)?.[nr], type, parti); const v = maalt(s.p[parti]);
    return r?.pst != null && v != null ? { nr, navn: e.navn, s, v, r: r.pst, e: rund(v - r.pst) } : null;
  }).filter((x): x is NonNullable<typeof x> => !!x).sort((a, b) => b.e - a.e);
  const liste = (l: typeof rader) => <ul className="enkel-liste">{l.map((x) => <li key={x.nr}><button className="lenkeknapp" onClick={() => velg(x.nr)}>{x.navn}</button> <strong className={x.e > 0 ? 'opp' : 'ned'}>{pp(x.e)}</strong> <span className="dempet liten-tekst">{fmt(x.v)} % ({x.s.b}, {dato(x.s.d)}) mot {fmt(x.r)} %</span></li>)}</ul>;
  return (
    <div className="infoboks">
      <h3>Størst endring fra lokalvalget 2023</h3>
      <div className="lokale-filtre"><select className="sesjonvelger" value={parti} onChange={(e) => setParti(e.target.value)} aria-label="Parti">{PARTIER9.map((p) => <option key={p} value={p}>{kortNavn(p)}</option>)}</select></div>
      {rader.length ? <>
        <h4>Størst fremgang</h4>{liste(rader.slice(0, 6))}
        <h4>Størst tilbakegang</h4>{liste([...rader].reverse().slice(0, 6))}
      </> : <p className="dempet">Ingen målinger etter valget 2023 i valgt periode.</p>}
      <p className="dempet liten-tekst">Siste måling i hver {type === 'kommune' ? 'kommune' : 'fylke'} etter valget 11. september 2023, minus valgresultatet. Prosentpoeng. {rader.length} {type === 'kommune' ? 'kommuner' : 'fylker'} har tall. Lokale målinger har ofte 400 til 600 svar, så feilmarginen er 3 til 5 poeng for mellomstore partier.</p>
    </div>
  );
}

// ---------- Én kommune eller ett fylke ----------
function Enhetsoversikt({ nr, type, d, lokal, lukk }: { nr: string; type: Type; d: MalingData; lokal: LokalData | null; lukk: () => void }) {
  const e = (type === 'kommune' ? d.lokalt?.kommuner : d.lokalt?.fylker)![nr];
  const valg = (type === 'kommune' ? lokal?.kommuner : lokal?.fylker)?.[nr];
  const s = e.malinger[e.malinger.length - 1];
  const a = alder(s);
  const p = e.partier.filter((x) => x !== 'Andre');
  const mot: GrafSpec = {
    id: `pa-m-lokal-mot-${type}-${nr}`, tittel: `${e.navn}: siste måling mot valget 2023`, undertittel: `Prosent. ${s.b}${s.o ? ` for ${s.o}` : ''}, ${dato(s.d)}`,
    kilde: `${POP}. Valgresultat: Valgdirektoratet`, datatype: 'maling', form: 'stolpe', enhet: '%', desimaler: 1, kategorier: p.map(kortNavn),
    serier: [{ navn: 'Valget 2023', farge: '#C9C5BB', data: p.map((x) => res23(valg, type, x)?.pst ?? null) }, { navn: dato(s.d), data: p.map((x) => s.p[x] ?? null), fargerPerPunkt: p.map(farge) }],
    merknad: a > GAMMEL ? `Målingen er ${a} dager gammel og beskriver ikke nødvendigvis situasjonen i dag.` : 'Lokale målinger har små utvalg. Endringer på noen få prosentpoeng er innenfor feilmarginen.',
  };
  const hist: GrafSpec | null = e.malinger.length > 1 ? {
    id: `pa-m-lokal-hist-${type}-${nr}`, tittel: `Alle målinger i ${e.navn}`, undertittel: `${type === 'kommune' ? 'Kommunestyrevalg' : 'Fylkestingsvalg'}, prosent, ${e.malinger.length} målinger siden 2019`,
    kilde: POP, datatype: 'maling', form: 'linje', enhet: '%', desimaler: 1, kategorier: e.malinger.map((m) => dato(m.d)), skraEtiketter: e.malinger.length > 8,
    serier: p.map((x) => ({ navn: kortNavn(x), farge: farge(x), data: e.malinger.map((m) => maalt(m.p[x])) })),
    markeringer: e.malinger.findIndex((m) => m.d >= VALG23) > 0 ? [{ kategori: dato(e.malinger[e.malinger.findIndex((m) => m.d >= VALG23)].d), tekst: 'Etter valget 2023' }] : undefined,
    merknad: 'Avstanden mellom punktene er ikke tidsriktig: hver måling er ett punkt.',
  } : null;
  // Mulige flertallsendringer: bare når målingen har mandater for alle representantene
  const total = valg?.mandater || (type === 'fylke' ? (valg?.fy || []).reduce((x, y) => x + (y.man || 0), 0) : undefined);
  const malteMandater = Object.values(s.m).reduce((x: number, y) => x + (y || 0), 0);
  const blokk = (ider: string[], kilde: 'maling' | 'valg') => (kilde === 'maling' ? p.filter((x) => ider.includes(partiId(x) || '')).reduce((x, y) => x + (s.m[y] || 0), 0) : ((type === 'kommune' ? valg?.ko : valg?.fy) || []).filter((x) => ider.includes(partiId(x.k) || '')).reduce((x, y) => x + (y.man || 0), 0));
  const kanMandater = total && malteMandater === total;
  const storst23 = ((type === 'kommune' ? valg?.ko : valg?.fy) || []).filter((x) => x.pst != null).sort((x, y) => (y.pst || 0) - (x.pst || 0))[0];
  const stN = storstI(s);
  const komm = kommentarerOm(d.kommentarer, [e.navn]);
  return (
    <div className="infoboks enhet-maling">
      <button className="lukk-knapp" onClick={lukk} aria-label="Lukk">×</button>
      <h3>{e.navn}</h3>
      {a > GAMMEL && <p className="advarsel">Siste måling er fra {dato(s.d)}, {a} dager siden. Tallene beskriver ikke nødvendigvis den politiske situasjonen i dag.</p>}
      <div className="stats kompakt">
        <Stat tall={dato(s.d)} etikett="siste måling" hint={`${s.b}${s.o ? ` for ${s.o}` : ''}`} />
        <Stat tall={`${kortNavn(stN?.[0] || '')} ${fmt(stN?.[1])} %`} etikett="største parti i målingen" hint={storst23 ? `Valget 2023: ${kortNavn(storst23.k)} ${fmt(storst23.pst)} %` : undefined} />
        <Stat tall={e.malinger.length} etikett="målinger siden 2019" />
      </div>
      <Graf spec={mot} />
      {kanMandater ? (
        <p className="liten-tekst">Mandater ({total} i alt, {Math.floor(total! / 2) + 1} gir flertall): rødgrønne partier (R, SV, Ap, Sp, MDG) {blokk(ROD, 'valg')} ved valget, {blokk(ROD, 'maling')} i målingen. Borgerlige partier (KrF, V, H, FrP) {blokk(BLA, 'valg')} ved valget, {blokk(BLA, 'maling')} i målingen. Lokale lister og andre partier er ikke med, og lokale flertall følger ofte ikke blokkene.</p>
      ) : <p className="dempet liten-tekst">Målingen har ikke mandattall for alle representantene, så mulige flertallsendringer vises ikke.</p>}
      {hist && <Graf spec={hist} />}
      <MalingTabell malinger={e.malinger} partier={e.partier} />
      {komm.length > 0 && <PopKommentarer kommentarer={komm} tittel={`Poll of polls om ${e.navn}`} antall={3} />}
      <p className="liten-tekst"><a href={`#lokal/${type === 'kommune' ? 'kommuner' : 'fylker'}/${nr}`}>Åpne {type === 'kommune' ? 'kommunesiden' : 'fylkessiden'} for {e.navn}</a> (verv, fakta og tidligere valg)</p>
    </div>
  );
}

// ---------- Sammenlign ----------
function Sammenlign({ type, d, lokal }: { type: Type; d: MalingData; lokal: LokalData | null }) {
  const enheter = (type === 'kommune' ? d.lokalt?.kommuner : d.lokalt?.fylker) || {};
  const [valgte, setValgte] = useState<string[]>([]);
  const [hva, setHva] = useState<'siste' | 'endring'>('siste');
  useEffect(() => { setValgte(Object.entries(enheter).sort((a, b) => b[1].malinger.length - a[1].malinger.length).slice(0, 3).map(([nr]) => nr)); }, [type]); // eslint-disable-line react-hooks/exhaustive-deps
  const valg = valgte.filter((nr) => enheter[nr]);
  const spec: GrafSpec = {
    id: `pa-m-lokal-sml-${type}-${hva}-${valg.join('')}`, tittel: hva === 'siste' ? 'Siste måling i hver' : 'Endring fra valget 2023',
    undertittel: hva === 'siste' ? 'Prosent' : 'Prosentpoeng, siste måling etter valget minus valgresultatet', kilde: hva === 'siste' ? POP : `${KILDE_EGEN}. Valgresultat: Valgdirektoratet`, datatype: hva === 'siste' ? 'maling' : 'egen',
    form: 'stolpe', enhet: hva === 'siste' ? '%' : 'pp', desimaler: 1, kategorier: PARTIER9.map(kortNavn),
    serier: valg.map((nr, i) => {
      const e = enheter[nr]; const s = e.malinger[e.malinger.length - 1]; const v23 = (type === 'kommune' ? lokal?.kommuner : lokal?.fylker)?.[nr];
      return { navn: `${e.navn} (${dato(s.d)})`, farge: ['#0A0A0A', '#3D99C7', '#E5402A', '#2E9E6E'][i], data: PARTIER9.map((p) => { const v = maalt(s.p[p]); if (hva === 'siste') return v; const r = res23(v23, type, p)?.pst; return v != null && r != null && s.d >= VALG23 ? rund(v - r) : null; }) };
    }),
    merknad: 'Målingene kan være tatt på ulike tidspunkter. Datoen står i forklaringen.',
  };
  const ledige = Object.entries(enheter).filter(([nr]) => !valg.includes(nr)).sort((a, b) => a[1].navn.localeCompare(b[1].navn, 'nb'));
  return (
    <Seksjon tittel={`Sammenlign ${type === 'kommune' ? 'kommuner' : 'fylker'}`} hoyre={<Segment etikett="Vis" verdi={hva} sett={setHva} valg={[{ id: 'siste', navn: 'Siste måling' }, { id: 'endring', navn: 'Endring fra 2023' }]} />}>
      <div className="lokale-filtre">
        {valg.map((nr) => <button key={nr} className="chip på" onClick={() => setValgte(valg.filter((x) => x !== nr))}>{enheter[nr].navn} ×</button>)}
        {valg.length < 4 && <select className="sesjonvelger" value="" onChange={(e) => e.target.value && setValgte([...valg, e.target.value])} aria-label="Legg til"><option value="">Legg til {type === 'kommune' ? 'kommune' : 'fylke'}</option>{ledige.map(([nr, e]) => <option key={nr} value={nr}>{e.navn} ({e.malinger.length})</option>)}</select>}
      </div>
      {valg.length ? <Graf spec={spec} /> : <p className="dempet">Velg opptil fire.</p>}
    </Seksjon>
  );
}

// ---------- Nasjonal mot lokal ----------
function NasjonalMotLokal({ d }: { d: MalingData }) {
  const [p, setP] = useState('Ap');
  const fra = '2019-09';
  const mnd = d.snitt.filter((s) => s.mnd >= fra).map((s) => s.mnd);
  const ukeTilMnd = (u: string) => { const [aar, uke] = [Number(u.slice(0, 4)), Number(u.slice(6))]; const dag = new Date(Date.UTC(aar, 0, 4 + (uke - 1) * 7)); return dag.toISOString().slice(0, 7); };
  const lokalMnd = (type: string) => { const g = new Map<string, number[]>(); for (const u of d.lokalt?.snitt?.[type] || []) { const v = maalt(u.p[p]); if (v != null) { const k = ukeTilMnd(u.uke); g.set(k, [...(g.get(k) || []), v]); } } return g; };
  const ko = lokalMnd('kommune'); const fy = lokalMnd('fylke');
  const snittMnd = new Map(d.snitt.map((s) => [s.mnd, s]));
  const antLokale = mnd.map((k) => Object.values(d.lokalt?.kommuner || {}).concat(Object.values(d.lokalt?.fylker || {})).reduce((a, e) => a + e.malinger.filter((m) => m.d.startsWith(k)).length, 0));
  const r = (v?: number[]) => { const s = v && snittAv(v); return s == null ? null : rund(s); };
  const spec: GrafSpec = {
    id: `pa-m-nasjonal-lokal-${partiId(p)}`, tittel: `${kortNavn(p)}: stortingsmålinger og lokale målinger`, undertittel: 'Prosent. Poll of polls sitt månedssnitt for stortingsvalg og deres nasjonale snitt beregnet fra lokale målinger (ukesnitt slått sammen per måned)',
    kilde: POP, datatype: 'maling', form: 'linje', enhet: '%', desimaler: 1, skraEtiketter: true, kobleHull: true, kategorier: mnd.map(mndNavn),
    serier: [
      { navn: 'Storting (nasjonale målinger)', farge: farge(p), data: mnd.map((k) => maalt(snittMnd.get(k)?.p[p])) },
      { navn: 'Kommunestyre (fra lokale målinger)', farge: '#7D7A74', data: mnd.map((k) => r(ko.get(k))) },
      { navn: 'Fylkesting (fra lokale målinger)', farge: '#C9C5BB', data: mnd.map((k) => r(fy.get(k))) },
    ],
    merknad: 'De lokale snittene er Poll of polls sine beregninger. Hvordan kommuner og fylker vektes og hvor gamle målinger som tas med, står ikke i dataene vi henter, så de er en indikasjon. Mange lokale partier og lister ligger i «Andre».',
  };
  const antall: GrafSpec = {
    id: 'pa-m-lokale-antall', tittel: 'Antall lokale målinger per måned', undertittel: 'Kommunestyre og fylkesting samlet', kilde: POP, datatype: 'maling', form: 'stolpe', enhet: 'antall', skraEtiketter: true,
    kategorier: mnd.map(mndNavn), serier: [{ navn: 'Målinger', farge: '#C9C5BB', data: antLokale }], skjulLegende: true,
    merknad: 'Det lokale snittet bygger på få og gamle målinger i perioder med lite måling, særlig langt fra et lokalvalg.',
  };
  return (
    <Seksjon tittel="Nasjonal og lokal oppslutning" hoyre={<Segment etikett="Parti" verdi={p} sett={setP} valg={PARTIER9.map((x) => ({ id: x, navn: kortNavn(x) }))} />}>
      <Graf spec={spec} hoyde={380} />
      <details className="metodeboks"><summary>Antall lokale målinger bak snittene</summary><Graf spec={antall} hoyde={200} /></details>
    </Seksjon>
  );
}

// ---------- Sist publiserte ----------
function SisteLokale({ d, lokal, velg }: { d: MalingData; lokal: LokalData | null; velg: (t: Type, nr: string) => void }) {
  const liste = useMemo(() => (['kommune', 'fylke'] as Type[]).flatMap((t) => Object.entries((t === 'kommune' ? d.lokalt?.kommuner : d.lokalt?.fylker) || {}).flatMap(([nr, e]) => e.malinger.map((m) => ({ t, nr, navn: e.navn, m })))).sort((a, b) => b.m.d.localeCompare(a.m.d)).slice(0, 15), [d]);
  return (
    <Seksjon tittel="Sist publiserte lokale målinger">
      <div className="tabell-rull">
        <table className="pa-tabell">
          <thead><tr><th>Dato</th><th>Sted</th><th>Valg</th><th>Institutt</th><th>Største parti</th><th>Endring fra 2023 for største parti</th></tr></thead>
          <tbody>{liste.map((x, i) => { const st = storstI(x.m); const r = res23((x.t === 'kommune' ? lokal?.kommuner : lokal?.fylker)?.[x.nr], x.t, st?.[0] || ''); return (
            <tr key={i} className="klikkbar" onClick={() => velg(x.t, x.nr)}>
              <td>{dato(x.m.d)}</td><td>{x.navn}</td><td>{x.t === 'kommune' ? 'Kommunestyre' : 'Fylkesting'}</td><td>{x.m.b}{x.m.o ? <span className="dempet"> / {x.m.o}</span> : null}</td>
              <td><i className="prikk" style={{ background: farge(st?.[0]) }} /> {kortNavn(st?.[0] || '')} {fmt(st?.[1])} %</td>
              <td className="tall">{r?.pst != null && st?.[1] != null ? pp(rund(st[1] - r.pst)) : '–'}</td>
            </tr>); })}</tbody>
        </table>
      </div>
    </Seksjon>
  );
}

function PopLokaltSnitt({ d, type }: { d: MalingData; type: Type }) {
  const uke = d.lokalt?.snitt?.[type] || [];
  if (!uke.length) return null;
  const navn = type === 'fylke' ? 'fylkestingsvalg' : 'kommunestyrevalg';
  const spec: GrafSpec = {
    id: `pa-lokal-snitt-${type}`, tittel: `Poll of polls: nasjonalt snitt for ${navn}`, undertittel: 'Prosent per uke, beregnet av Poll of polls fra lokale målinger',
    kilde: POP, datatype: 'maling', form: 'linje', enhet: '%', desimaler: 1, skraEtiketter: true, kobleHull: true,
    kategorier: uke.map((u) => `uke ${Number(u.uke.slice(6))} ${u.uke.slice(2, 4)}`), serier: PARTIER9.map((p) => ({ navn: kortNavn(p), farge: farge(p), data: uke.map((u) => maalt(u.p[p])) })),
    merknad: 'Vektingen av kommuner og fylker og hvor gamle målinger som tas med, er Poll of polls sin metode og står ikke i dataene vi henter.',
  };
  return <Seksjon tittel={`Nasjonalt snitt for ${navn}`}><Graf spec={spec} hoyde={360} /></Seksjon>;
}

function Metode() {
  return (
    <details className="metodeboks">
      <summary>Om de lokale målingene</summary>
      <p>Målingene er hentet fra Poll of polls for alle kommuner og fylker i dagens inndeling, fra september 2019. Kartet og listene viser siste måling i hver kommune eller hvert fylke, ikke et snitt, og de fleste steder måles sjelden. Målinger eldre enn seks måneder er merket, og grå kommuner har ingen måling i valgt periode.</p>
      <p>Valgresultatene fra 2023 er slått sammen til dagens kommuner og fylker. Målinger fra før en kommune- eller fylkesendring (for eksempel fylkene som ble delt i 2024) kan gjelde en annen enhet enn i dag, og endringer fra valget regnes bare for målinger tatt etter valget 11. september 2023.</p>
      <p>Lokale målinger har ofte 400 til 600 svar, så feilmarginen er større enn i nasjonale målinger. Lokale lister og mindre partier ligger i «Andre». Mandattallene i målingene er Poll of polls sine beregninger.</p>
    </details>
  );
}



