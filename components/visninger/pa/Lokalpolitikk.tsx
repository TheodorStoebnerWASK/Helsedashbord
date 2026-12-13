'use client';
// WA Public Affairs: kommunestyrene og fylkestingene i et interaktivt kart (valget 2023), med ordfører og stortingsvalget 2025.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { MapChart } from 'echarts/charts';
import { TooltipComponent, VisualMapComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { api } from '@/lib/sektor';
import { Seksjon, Segment, Stat, useUnderside } from '../../felles';
import { Graf } from '../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { farge, partiId, partiKortNavn } from '@/lib/paParti';
import { PARTIER, PARTI_REKKEFOLGE } from '@/lib/parti';
import { kommentarerOm, PopKommentarer, type PopKommentar } from './PopKommentarer';
import { useHusk } from '../../husk';

echarts.use([MapChart, TooltipComponent, VisualMapComponent, CanvasRenderer]);

interface Parti { k: string; n?: string; pst?: number; man?: number }
interface Person { navn: string; parti?: string; rolle?: string; wiki?: string; bilde?: string; nestleder?: boolean }
interface Ordforer { navn?: string; parti?: string; vara?: string; varaParti?: string; wiki?: string; varaWiki?: string; bilde?: string; varaBilde?: string; tidligere?: string[]; flertall?: string }
interface Fakta { senter?: string; vapen?: string; nett?: string; innb?: number; areal?: number; landareal?: number }
interface Hist { p: { k: string; pst: number }[]; fm?: number }
interface Organ { navn: string; url: string; personer: { navn: string; parti?: string; rolle?: string; type: string; bilde?: string }[] }
interface Enhet {
  navn: string; fylke?: string; ko?: Parti[]; fy?: Parti[]; st?: Parti[]; mandater?: number; sb?: number; fm?: number; stFm?: number; kunMandater?: boolean; bystyre?: boolean;
  ordforer?: Ordforer; fakta?: Fakta; hist?: Record<string, Hist>; raad?: { organ: string; kilde: string; medlemmer: Person[]; bareLeder?: boolean }; organer?: Organ[];
}
interface LokalMaling { d: string; b: string; o?: string; p: Record<string, number | null>; m: Record<string, number | null> }
interface Lokalt { kommuner: Record<string, { navn: string; partier: string[]; malinger: LokalMaling[] }>; fylker: Record<string, { navn: string; partier: string[]; malinger: LokalMaling[] }> }
interface Valgte { kommuner: Record<string, [string, string][]>; fylker: Record<string, [string, string][]> }
interface LokalData { oppdatert: string; land: { ko: Parti[]; fy: Parti[]; st: Parti[]; fm?: { ko?: number; fy?: number; st?: number } }; landHist?: Record<string, Hist>; ssbAar?: string; kommuner: Record<string, Enhet>; fylker: Record<string, Enhet> }
type Modus = 'storst' | 'ordforer' | 'st' | 'parti';

// Størst etter prosent, eller etter mandater der bare mandatene er kjent
const storst = (l?: Parti[]) => (l?.length ? [...l].sort((a, b) => (b.pst ?? -1) - (a.pst ?? -1) || (b.man ?? 0) - (a.man ?? 0))[0] : undefined);
// Ordførerens parti fra Wikidata er fullt navn («Høyre», «Arbeiderpartiet»)
// Ordførerens parti: kortnavn fra Wikipedia («Ap», «Frp») eller fullt navn («Høyre»)
const ordforerKode = (p?: string) => (p ? partiId(p) || Object.entries(PARTIER).find(([, x]) => x.navn.toLowerCase() === p.toLowerCase())?.[0] || p : undefined);
const fargeId = (id?: string) => (id && PARTIER[id] ? PARTIER[id].farge : '#C9C5BB');
const fmt = (v?: number | null) => (v == null ? '–' : v.toLocaleString('nb-NO', { maximumFractionDigits: 1 }));
const storstTekst = (s?: Parti) => (s ? (s.pst != null ? `${partiKortNavn(s.k)} ${fmt(s.pst)} %` : `${partiKortNavn(s.k)} (${s.man} repr.)`) : '–');

export function Lokalpolitikk({ niva }: { niva: 'kommuner' | 'fylker' }) {
  const [d, setD] = useState<LokalData | null>(null);
  const [geo, setGeo] = useState<Record<string, unknown>>({});
  const [feil, setFeil] = useState('');
  const [modus, setModus] = useHusk<Modus>('Lokalpolitikk:modus', 'storst');
  const [parti, setParti] = useHusk('Lokalpolitikk:parti', 'A');
  const [valgt, setValgt] = useUnderside();
  const [lokalt, setLokalt] = useState<Lokalt | null>(null);
  const [kommentarer, setKommentarer] = useState<PopKommentar[]>([]);
  const [valgte, setValgte] = useState<Valgte | null>(null);
  const [q, setQ] = useHusk('Lokalpolitikk:q', '');
  const [visAntall, setVisAntall] = useState(10);
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);

  useEffect(() => { fetch(api('lokal')).then((r) => r.json()).then(setD).catch(() => setFeil('Kunne ikke laste lokalpolitikken.')); }, []);
  useEffect(() => { fetch(api('malinger')).then((r) => r.json()).then((j) => { setLokalt(j.lokalt || null); setKommentarer(j.kommentarer || []); }).catch(() => {}); }, []);
  useEffect(() => { fetch(api('lokalvalgte')).then((r) => r.json()).then(setValgte).catch(() => {}); }, []);
  useEffect(() => {
    if (geo[niva]) return;
    fetch(`/kart/${niva}.json`).then((r) => r.json()).then((g) => { echarts.registerMap(`pa-${niva}`, g); setGeo((x) => ({ ...x, [niva]: g })); }).catch(() => setFeil('Kunne ikke laste kartet.'));
  }, [niva, geo]);

  const enheter = useMemo(() => (d ? (niva === 'kommuner' ? d.kommuner : d.fylker) : {}), [d, niva]);
  const lokale = (e: Enhet) => (niva === 'kommuner' ? e.ko : e.fy);
  const verdi = useMemo(() => (nr: string): { farge: string; tekst: string; v?: number } => {
    const e = enheter[nr];
    if (!e) return { farge: '#EEE', tekst: 'Ingen data' };
    if (modus === 'ordforer') { const id = ordforerKode(e.ordforer?.parti); return { farge: fargeId(id), tekst: e.ordforer?.navn ? `${niva === 'kommuner' ? 'Ordfører' : 'Fylkesordfører'}: ${e.ordforer.navn} (${e.ordforer.parti ? partiKortNavn(e.ordforer.parti) : 'ukjent parti'})` : 'Ordfører ikke registrert' }; }
    if (modus === 'st') { const s = storst(e.st); return { farge: farge(s?.k), tekst: s ? `Størst ved stortingsvalget 2025: ${partiKortNavn(s.k)} ${fmt(s.pst)} %` : 'Ingen data' }; }
    if (modus === 'parti') {
      const p = lokale(e)?.find((x) => partiId(x.k) === parti);
      return { farge: '', v: p?.pst ?? 0, tekst: `${PARTIER[parti]?.navn}: ${p?.pst != null ? `${fmt(p.pst)} %` : 'prosent ukjent'}${p?.man != null ? ` (${p.man} representanter)` : ''}` };
    }
    const s = storst(lokale(e));
    return { farge: farge(s?.k), tekst: s ? `Størst: ${storstTekst(s)}` : 'Ingen data' };
  }, [enheter, modus, parti, niva]);

  useEffect(() => {
    const g = geo[niva];
    if (!ref.current || !g || !d) return;
    if (!inst.current) {
      inst.current = echarts.init(ref.current);
      const ro = new ResizeObserver(() => inst.current?.resize());
      ro.observe(ref.current);
    }
    const nokkel = niva === 'kommuner' ? 'kommunenummer' : 'fylkesnummer';
    const data = Object.keys(enheter).map((nr) => { const v = verdi(nr); return { name: nr, value: v.v ?? 1, itemStyle: v.farge ? { areaColor: v.farge } : undefined }; });
    const maks = Math.max(10, ...data.map((x) => x.value));
    inst.current.setOption({
      tooltip: { trigger: 'item', formatter: (p: { name: string }) => {
        const e = enheter[p.name];
        const linjer = [verdi(p.name).tekst];
        if (e) {
          const st = storst(lokale(e));
          if (modus !== 'storst' && st) linjer.push(`Størst 2023: ${storstTekst(st)}`);
          if (modus !== 'ordforer' && e.ordforer?.navn) linjer.push(`${niva === 'kommuner' ? 'Ordfører' : 'Fylkesordfører'}: ${e.ordforer.navn}${e.ordforer.parti ? ` (${partiKortNavn(e.ordforer.parti)})` : ''}`);
          const m = (niva === 'kommuner' ? lokalt?.kommuner : lokalt?.fylker)?.[p.name];
          const sm = m?.malinger?.[m.malinger.length - 1];
          if (sm) linjer.push(`Siste måling: ${sm.b}, ${kortDato(sm.d)}`);
        }
        return `<strong>${e?.navn || p.name}</strong><br/>${linjer.join('<br/>')}`;
      } },
      visualMap: undefined,
      series: [{
        type: 'map', map: `pa-${niva}`, nameProperty: nokkel, roam: true, selectedMode: 'single', data,
        aspectScale: 0.5, layoutCenter: ['50%', '50%'], layoutSize: '100%', scaleLimit: { min: 0.8, max: 25 },
        itemStyle: { borderColor: '#FFFFFF', borderWidth: niva === 'kommuner' ? 0.3 : 1, areaColor: '#EEE' },
        emphasis: { label: { show: false }, itemStyle: { areaColor: undefined, borderColor: '#0A0A0A', borderWidth: 1.2 } },
        select: { label: { show: false }, itemStyle: { borderColor: '#0A0A0A', borderWidth: 2 } },
        ...(modus === 'parti' ? {} : {}),
      }],
      ...(modus === 'parti' ? { visualMap: { min: 0, max: maks, left: 10, bottom: 10, text: [`${fmt(maks)} %`, '0 %'], calculable: false, inRange: { color: ['#F4F2EC', fargeId(parti)] } } } : {}),
    }, true);
    inst.current.off('click');
    inst.current.on('click', (p) => setValgt((p as { name: string }).name));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, niva, d, enheter, verdi, modus, parti, lokalt]);
  // Marker valgt enhet i kartet, og fjern markeringen når detaljene lukkes
  useEffect(() => {
    const i = inst.current;
    if (!i) return;
    i.dispatchAction({ type: 'unselect', seriesIndex: 0, name: Object.keys(enheter) });
    if (valgt && enheter[valgt]) i.dispatchAction({ type: 'select', seriesIndex: 0, name: valgt });
  }, [valgt, enheter, geo, modus, parti]);
  useEffect(() => () => { inst.current?.dispose(); inst.current = null; }, []);

  if (feil) return <p className="dempet">{feil}</p>;
  if (!d) return <p className="dempet"><span className="spinner" /> Laster lokalpolitikken …</p>;
  if (!Object.keys(d.kommuner || {}).length) return <p className="dempet">Lokalpolitikken er ikke hentet ennå. Den kommer med neste dataoppdatering.</p>;

  const e = valgt ? enheter[valgt] : undefined;
  const lokaleMalinger = valgt ? (niva === 'kommuner' ? lokalt?.kommuner : lokalt?.fylker)?.[valgt] : undefined;
  const valgteHer = valgt ? (niva === 'kommuner' ? valgte?.kommuner : valgte?.fylker)?.[valgt] : undefined;
  const sokTreff = q.length > 1 ? Object.entries(enheter).filter(([, x]) => x.navn.toLowerCase().includes(q.toLowerCase())).slice(0, 8) : [];
  const ordforerTall = PARTI_REKKEFOLGE.map((p) => [p, Object.values(enheter).filter((x) => ordforerKode(x.ordforer?.parti) === p).length] as const).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const landet = niva === 'kommuner' ? d.land.ko : d.land.fy;
  const forklaring = modus === 'ordforer'
    ? ordforerTall.map(([p, n]) => ({ f: fargeId(p), t: `${PARTIER[p].kort === 'A' ? 'Ap' : PARTIER[p].kort} (${n})` }))
    : modus === 'parti' ? [] : PARTI_REKKEFOLGE.map((p) => ({ f: fargeId(p), t: PARTIER[p].kort === 'A' ? 'Ap' : PARTIER[p].kort })).concat({ f: '#8A877F', t: 'Lokale lister og andre' });
  const fylkeNavn = (nr?: string) => (nr ? d.fylker[nr]?.navn : undefined);
  const sortertAlfa = Object.entries(enheter).sort((a, b) => a[1].navn.localeCompare(b[1].navn, 'nb'));

  return (
    <>
      <div className="enhet-velger">
        <label className="dempet liten-tekst" htmlFor="enhet-velger">{niva === 'kommuner' ? 'Gå til kommune' : 'Gå til fylke'}</label>
        <select id="enhet-velger" className="sesjonvelger" value={valgt && enheter[valgt] ? valgt : ''} onChange={(x) => setValgt(x.target.value)}>
          <option value="">{niva === 'kommuner' ? `Velg blant ${Object.keys(enheter).length} kommuner` : 'Velg fylke'}</option>
          {niva === 'kommuner'
            ? Object.entries(d.fylker).sort((a, b) => a[1].navn.localeCompare(b[1].navn, 'nb')).map(([fnr, f]) => (
              <optgroup key={fnr} label={f.navn}>
                {sortertAlfa.filter(([, x]) => x.fylke === fnr).map(([nr, x]) => <option key={nr} value={nr}>{x.navn}</option>)}
              </optgroup>
            ))
            : sortertAlfa.map(([nr, x]) => <option key={nr} value={nr}>{x.navn}</option>)}
        </select>
        {e && <button className="knapp knapp-lys" onClick={() => setValgt('')}>← Tilbake til kartet</button>}
      </div>
      {e && valgt && <Enhetsside nr={valgt} e={e} niva={niva} d={d} lukk={() => setValgt('')} malinger={lokaleMalinger} valgte={valgteHer} kommentarer={kommentarer} lokalt={lokalt} fylkeNavn={fylkeNavn(e.fylke)} />}
      <div style={e ? { display: 'none' } : undefined}>
        <div className="stats kompakt">
          {landet?.length ? <Stat tall={partiKortNavn(storst(landet)!.k)} etikett={`største parti ved ${niva === 'kommuner' ? 'kommunestyrevalget' : 'fylkestingsvalget'} 2023`} hint={`${fmt(storst(landet)!.pst)} % på landsbasis`} /> : null}
          {ordforerTall[0] && <Stat tall={ordforerTall[0][1]} etikett={`${niva === 'kommuner' ? 'ordførere' : 'fylkesordførere'} fra ${PARTIER[ordforerTall[0][0]].navn}`} />}
          {d.land.fm?.[niva === 'kommuner' ? 'ko' : 'fy'] ? <Stat tall={`${fmt(d.land.fm[niva === 'kommuner' ? 'ko' : 'fy'])} %`} etikett="valgdeltakelse i 2023" /> : null}
          {lokalt && <Stat tall={Object.keys((niva === 'kommuner' ? lokalt.kommuner : lokalt.fylker) || {}).length} etikett={`${niva === 'kommuner' ? 'kommuner' : 'fylker'} med lokale målinger`} hint="Poll of polls" />}
        </div>
        <div className="lokale-filtre">
          <Segment etikett="Farg kartet etter" verdi={modus} sett={setModus} valg={[
            { id: 'storst', navn: niva === 'kommuner' ? 'Største parti i kommunestyret' : 'Største parti i fylkestinget' },
            { id: 'ordforer', navn: niva === 'kommuner' ? 'Ordførerens parti' : 'Fylkesordførerens parti' },
            { id: 'st', navn: 'Stortingsvalget 2025' },
            { id: 'parti', navn: 'Oppslutning for ett parti' },
          ]} />
          {modus === 'parti' && (
            <select className="sesjonvelger" value={parti} onChange={(x) => setParti(x.target.value)} aria-label="Velg parti">
              {PARTI_REKKEFOLGE.filter((p) => p !== 'PF').map((p) => <option key={p} value={p}>{PARTIER[p].navn}</option>)}
            </select>
          )}
          <div className="sok-med-treff">
            <input className="sokefelt" type="search" placeholder={niva === 'kommuner' ? 'Finn kommune' : 'Finn fylke'} value={q} onChange={(x) => setQ(x.target.value)} aria-label="Finn" />
            {sokTreff.length > 0 && <div className="sok-treffliste">{sokTreff.map(([nr, x]) => <button key={nr} onClick={() => { setValgt(nr); setQ(''); }}>{x.navn}</button>)}</div>}
          </div>
        </div>
        {forklaring.length > 0 && <div className="kart-forklaring">{forklaring.map((x) => <span key={x.t}><i style={{ background: x.f }} />{x.t}</span>)}</div>}
        <div className="kart-ramme">
          <div ref={ref} className="kart-flate" role="img" aria-label={`Kart over ${niva}`} />
          <div className="kart-detalj">
            <h3>{niva === 'kommuner' ? 'Kommunevalget 2023' : 'Fylkestingsvalget 2023'}</h3>
            <p className="dempet liten-tekst">Klikk i kartet for å åpne {niva === 'kommuner' ? 'kommunen' : 'fylket'}.</p>
            <Partistolper partier={landet} />
          </div>
        </div>
        <Seksjon tittel={niva === 'kommuner' ? (visAntall < Object.keys(enheter).length ? 'Største kommuner' : `Alle kommuner (${Object.keys(enheter).length})`) : 'Alle fylkene'}>
          <Oversiktstabell enheter={enheter} niva={niva} valgt={valgt} velg={setValgt} antall={niva === 'kommuner' ? visAntall : 30} lokalt={lokalt} />
          {niva === 'kommuner' && visAntall < Object.keys(enheter).length && <button className="knapp knapp-lys vis-flere" onClick={() => setVisAntall(400)}>Alle kommuner ({Object.keys(enheter).length})</button>}
          <Kilder />
        </Seksjon>
      </div>
    </>
  );
}

const Kilder = () => <p className="dempet liten-tekst">Kilder: valgresultat.no og Valgdirektoratets lister over valgte kandidater (med forbehold om senere endringer), ordførere, byråd og fylkesråd fra Wikipedia, folketall og areal fra SSB (tabell 11342), administrasjonssenter og våpen fra Wikidata, lokale målinger og kommentarer fra Poll of polls, kart fra Kartverket via github.com/robhop/fylker-og-kommuner. Kommunene er slått sammen til dagens inndeling.</p>;
const tusen = (v?: number) => (v == null ? '–' : Math.round(v).toLocaleString('nb-NO'));
const sisteMaling = (l?: { malinger: LokalMaling[] }) => l?.malinger[l.malinger.length - 1];
const kortDato = (d: string) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.${d.slice(0, 4)}`;

function Oversiktstabell({ enheter, niva, valgt, velg, antall, lokalt }: { enheter: Record<string, Enhet>; niva: 'kommuner' | 'fylker'; valgt?: string; velg: (nr: string) => void; antall: number; lokalt: Lokalt | null }) {
  const lokale = (e: Enhet) => (niva === 'kommuner' ? e.ko : e.fy);
  const rader = Object.entries(enheter).sort((a, b) => (b[1].fakta?.innb || b[1].sb || 0) - (a[1].fakta?.innb || a[1].sb || 0)).slice(0, antall);
  return (
    <div className="tabell-rull">
      <table className="pa-tabell">
        <thead><tr><th>{niva === 'kommuner' ? 'Kommune' : 'Fylke'}</th><th>Innbyggere</th><th>{niva === 'kommuner' ? 'Ordfører' : 'Fylkesordfører'}</th><th>Største parti 2023</th><th>Repr.</th><th>Valgdeltakelse</th><th>Siste lokale måling</th></tr></thead>
        <tbody>
          {rader.map(([nr, x]) => {
            const s = storst(lokale(x));
            const m = sisteMaling((niva === 'kommuner' ? lokalt?.kommuner : lokalt?.fylker)?.[nr]);
            const mStorst = m ? Object.entries(m.p).filter(([k]) => k !== 'Andre').sort((a, b) => (b[1] || 0) - (a[1] || 0))[0] : undefined;
            return (
              <tr key={nr} className={`klikkbar${nr === valgt ? ' valgt' : ''}`} onClick={() => velg(nr)}>
                <td><strong>{x.navn}</strong></td>
                <td>{tusen(x.fakta?.innb)}</td>
                <td>{x.ordforer?.navn ? `${x.ordforer.navn} (${x.ordforer.parti ? partiKortNavn(ordforerKode(x.ordforer.parti) || '') : '?'})` : '–'}</td>
                <td><i className="prikk" style={{ background: farge(s?.k) }} /> {storstTekst(s)}</td>
                <td>{x.mandater ?? '–'}</td>
                <td>{x.fm != null ? `${fmt(x.fm)} %` : '–'}</td>
                <td>{m && mStorst ? <><i className="prikk" style={{ background: farge(mStorst[0]) }} /> {partiKortNavn(mStorst[0])} {fmt(mStorst[1])} % <span className="dempet liten-tekst">({kortDato(m.d)})</span></> : <span className="dempet">–</span>}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

function Partistolper({ partier, mandater }: { partier?: Parti[]; mandater?: boolean }) {
  if (!partier?.length) return <p className="dempet liten-tekst">Ingen resultater.</p>;
  const medPst = partier.some((p) => p.pst != null);
  const sortert = [...partier].filter((p) => (medPst ? (p.pst || 0) > 0 || p.man : p.man)).sort((a, b) => (medPst ? (b.pst || 0) - (a.pst || 0) : (b.man || 0) - (a.man || 0))).slice(0, 14);
  const maks = Math.max(...sortert.map((p) => (medPst ? p.pst || 0 : p.man || 0)), 1);
  return (
    <div>
      {sortert.map((p) => (
        <div key={p.k} className={`partirad${mandater ? ' med-mandater' : ''}`}>
          <span title={p.n}>{partiKortNavn(p.k).slice(0, 18)}</span>
          <span className="bar" style={{ width: `${((medPst ? p.pst || 0 : p.man || 0) / maks) * 100}%`, background: farge(p.k) }} />
          <span className="tall">{p.pst != null ? `${fmt(p.pst)} %` : ''}</span>
          {mandater && <span className="tall mandat">{p.man ?? '–'}</span>}
        </div>
      ))}
    </div>
  );
}

// Halvsirkel som i en parlamentsfigur: én prikk per representant, partiene fra venstre mot høyre
function Seter({ partier }: { partier?: Parti[] }) {
  if (!partier?.some((p) => p.man)) return null;
  const rang = (k: string) => { const i = PARTI_REKKEFOLGE.indexOf(partiId(k) || ''); return i < 0 ? 99 : i; };
  const liste = [...partier].filter((p) => p.man).sort((a, b) => rang(a.k) - rang(b.k));
  const n = liste.reduce((a, p) => a + (p.man || 0), 0);
  // Antall rader velges slik at avstanden langs buen er omtrent lik avstanden mellom radene; setene fordeles
  // etter radenes lengde (radius). Innerste rad har radius 40 % av den ytterste.
  const R = 100, r0 = 40;
  const rader = Math.max(1, Math.min(10, Math.round(Math.sqrt((n * (R - r0)) / (Math.PI * (R + r0) / 2)))));
  const radier = Array.from({ length: rader }, (_, i) => (rader === 1 ? (R + r0) / 2 : r0 + ((R - r0) * i) / (rader - 1)));
  const sum = radier.reduce((a, b) => a + b, 0);
  const perRad = radier.map((r) => Math.round((n * r) / sum));
  let diff = n - perRad.reduce((a, b) => a + b, 0);
  for (let i = rader - 1; diff !== 0; i = (i - 1 + rader) % rader) { perRad[i] += Math.sign(diff); diff -= Math.sign(diff); }
  const seter: { x: number; y: number; v: number }[] = [];
  radier.forEach((r, i) => {
    const m = perRad[i];
    for (let j = 0; j < m; j++) {
      const v = m === 1 ? Math.PI / 2 : Math.PI - (Math.PI * j) / (m - 1);
      seter.push({ x: R + r * Math.cos(v), y: R - r * Math.sin(v), v });
    }
  });
  seter.sort((a, b) => b.v - a.v || a.y - b.y);
  const prikk = Math.min(((R - r0) / rader) * 0.4, ...radier.map((r, k) => (Math.PI * r) / Math.max(1, perRad[k] - 1) * 0.4));
  let i = 0;
  const farget = liste.flatMap((p) => Array.from({ length: p.man || 0 }, () => ({ ...seter[i++], p })));
  return (
    <figure className="seter" aria-label="Representantene etter parti">
      <svg viewBox={`${-prikk} ${-prikk} ${2 * R + 2 * prikk} ${R + 2 * prikk}`} role="img">
        {farget.map((s, k) => <circle key={k} cx={s.x} cy={s.y} r={prikk} fill={farge(s.p.k)}><title>{`${s.p.n || partiKortNavn(s.p.k)}: ${s.p.man}`}</title></circle>)}
        <text x={R} y={R - 6} textAnchor="middle" className="seter-tall">{n}</text>
      </svg>
      <figcaption className="seter-legende">
        {liste.map((p) => <span key={p.k}><i className="prikk" style={{ background: farge(p.k) }} />{partiKortNavn(p.k)} {p.man}</span>)}
      </figcaption>
    </figure>
  );
}

const wikiLenke = (t?: string) => (t ? `https://no.wikipedia.org/wiki/${encodeURIComponent(t.replace(/ /g, '_'))}` : undefined);
function PersonKort({ p, tittel }: { p: Person; tittel: string }) {
  const lenke = wikiLenke(p.wiki);
  return (
    <div className="dep-person verv-kort">
      {p.bilde ? <img src={p.bilde} alt={p.navn} width={72} height={90} loading="lazy" referrerPolicy="no-referrer" /> : <span className="dep-person-tom">{p.navn.split(' ').map((x) => x[0]).slice(0, 2).join('')}</span>}
      <div>
        <span className="dempet liten-tekst">{tittel}</span>
        <strong>{lenke ? <a href={lenke} target="_blank" rel="noreferrer">{p.navn}</a> : p.navn}</strong>
        {p.parti && <span className="liten-tekst"><i className="prikk" style={{ background: farge(ordforerKode(p.parti)) }} /> {PARTIER[ordforerKode(p.parti) || '']?.navn || p.parti}</span>}
      </div>
    </div>
  );
}

const VALGNAVN: Record<string, string> = { K2019: 'Kommunestyre 2019', K2023: 'Kommunestyre 2023', F2019: 'Fylkesting 2019', F2023: 'Fylkesting 2023', S2021: 'Storting 2021', S2025: 'Storting 2025' };
// Blander en farge med hvitt (t = 0 gir fargen, t = 1 hvit); beholder sekssifret hex slik at PPT-eksporten fungerer
const lys = (hex: string, t: number) => '#' + [1, 3, 5].map((i) => Math.round(parseInt(hex.slice(i, i + 2), 16) * (1 - t) + 255 * t).toString(16).padStart(2, '0')).join('');
const LYSHET = [0, 0.18, 0.36, 0.52, 0.66];
const sumParti = (l: { k: string; pst?: number }[] | undefined, id: string) => { if (!l?.length) return undefined; const v = l.filter((p) => partiId(p.k) === id).reduce((a, p) => a + (p.pst || 0), 0); return Math.round(v * 10) / 10; };

function Enhetsside({ nr, e, niva, d, lukk, malinger, valgte, kommentarer, lokalt, fylkeNavn }: {
  nr: string; e: Enhet; niva: 'kommuner' | 'fylker'; d: LokalData; lukk: () => void; malinger?: { partier: string[]; malinger: LokalMaling[] }; valgte?: [string, string][];
  kommentarer: PopKommentar[]; lokalt: Lokalt | null; fylkeNavn?: string;
}) {
  const [visValgte, setVisValgte] = useState(false);
  const kommune = niva === 'kommuner';
  const lokal = kommune ? e.ko : e.fy;
  const organ = kommune ? (e.navn === 'Oslo' ? 'bystyret' : 'kommunestyret') : e.bystyre ? 'bystyret' : 'fylkestinget';
  const f = e.fakta || {};
  // Fylkesrådet fra fylkeskommunens egen side når Wikipedia ikke har det (f.eks. Akershus)
  const raadOrgan = !e.raad ? e.organer?.find((o) => /fylkesråd/i.test(o.navn) && o.personer.filter((x) => x.type === 'raad' || x.type === 'leder').length >= 3) : undefined;
  const raad = e.raad || (raadOrgan ? { organ: 'Fylkesrådet', kilde: raadOrgan.url, medlemmer: raadOrgan.personer.filter((x) => x.type === 'raad' || x.type === 'leder').map((x) => ({ navn: x.navn, parti: x.parti, bilde: x.bilde, rolle: x.type === 'leder' ? 'fylkesrådsleder' : x.rolle?.toLowerCase() } as Person)) } : undefined);
  const utvalg = (e.organer || []).filter((o) => o !== raadOrgan && !(raad && /fylkesråd/i.test(o.navn)));
  const siste = sisteMaling(malinger);
  const malPartier = (malinger?.partier || []).filter((p) => p !== 'Andre');
  const lokalKode = kommune ? 'K' : 'F';
  // Tidligere valg: lokalvalgene 2019 og 2023, stortingsvalgene 2021 og 2025, og siste lokale måling
  const kolonnerUsortert = [
    { id: `${lokalKode}2019`, l: e.hist?.[`${lokalKode}2019`]?.p, fm: e.hist?.[`${lokalKode}2019`]?.fm },
    { id: `${lokalKode}2023`, l: lokal?.filter((p) => p.pst != null).map((p) => ({ k: p.k, pst: p.pst! })), fm: e.fm },
    { id: 'S2021', l: e.hist?.S2021?.p, fm: e.hist?.S2021?.fm },
    { id: 'S2025', l: e.st?.map((p) => ({ k: p.k, pst: p.pst || 0 })), fm: e.stFm },
  ].filter((k) => k.l?.length);
  const kolonner = [...kolonnerUsortert].sort((a, b) => a.id.slice(1).localeCompare(b.id.slice(1)));
  const malKol = siste ? { id: 'maling', navn: `Måling ${kortDato(siste.d)}`, l: Object.entries(siste.p).map(([k, v]) => ({ k, pst: v ?? 0 })) } : null;
  const hovedpartier = PARTI_REKKEFOLGE.filter((p) => p !== 'PF' && [...kolonner, ...(malKol ? [malKol] : [])].some((k) => (sumParti(k.l, p) || 0) > 0));
  const histGraf: GrafSpec | null = kolonner.length > 1 || malKol ? {
    id: `lokal-hist-${nr}`, tittel: `Valgresultater i ${e.navn}`, undertittel: 'Prosent av stemmene', kilde: 'valgresultat.no og Poll of polls', form: 'stolpe', enhet: '%',
    kategorier: hovedpartier.map((p) => (PARTIER[p].kort === 'A' ? 'Ap' : PARTIER[p].kort)),
    // Partifarger; eldre valg i lysere toner, nyeste valg og siste måling i full farge
    serier: [...kolonner.map((k, i) => {
      const t = LYSHET[kolonner.length - 1 - i + (malKol ? 1 : 0)] ?? 0.7;
      return { navn: VALGNAVN[k.id], farge: lys('#4A4843', t), fargerPerPunkt: hovedpartier.map((p) => lys(fargeId(p), t)), data: hovedpartier.map((p) => sumParti(k.l, p) ?? 0) };
    }), ...(malKol ? [{ navn: `Siste måling (${siste!.b})`, farge: '#4A4843', fargerPerPunkt: hovedpartier.map((p) => fargeId(p)), data: hovedpartier.map((p) => sumParti(malKol.l, p) ?? 0) }] : [])],
  } : null;
  const malGraf: GrafSpec | null = malinger && malinger.malinger.length > 1 ? {
    id: `lokal-maling-${nr}`, tittel: `Lokale målinger i ${e.navn}`, undertittel: 'Prosent', kilde: 'Poll of polls', form: 'linje', enhet: '%', skraEtiketter: true,
    kategorier: malinger.malinger.map((m) => kortDato(m.d)),
    serier: malPartier.map((p) => ({ navn: partiKortNavn(p), farge: farge(p), data: malinger.malinger.map((m) => m.p[p] ?? 0) })),
  } : null;
  const omtalt = kommentarerOm(kommentarer, [e.navn.split(' - ')[0]]);
  const kommunerHer = !kommune ? Object.entries(d.kommuner).filter(([, k]) => k.fylke === nr || (nr === '03' && k.fylke === '03')) : [];
  const ord = e.ordforer;
  const tittelOrd = kommune ? 'Ordfører' : e.bystyre ? 'Ordfører' : 'Fylkesordfører';

  return (
    <div className="enhetsside">
      <div className="enhet-hode">
        {f.vapen && <img src={`${f.vapen}?width=120`} alt={`Våpenet til ${e.navn}`} width={64} height={76} className="enhet-vapen" referrerPolicy="no-referrer" />}
        <div className="enhet-tittel">
          <h2>{e.navn}</h2>
          <p className="dempet">
            {kommune ? <>Kommune i {e.fylke ? <a href={`#lokal/fylker/${e.fylke}`}>{fylkeNavn || 'fylket'}</a> : 'Norge'}</> : nr === '03' ? 'Oslo er både kommune og fylke' : 'Fylkeskommune'}
            {f.nett && <> · <a href={f.nett} target="_blank" rel="noreferrer">{f.nett.replace(/^https?:\/\/(www\.)?/, '').replace(/\/$/, '')}</a></>}
            {kommune && <> · <a href={`https://www.pollofpolls.no/?cmd=Kommunestyre&kommune=${Number(nr)}`} target="_blank" rel="noreferrer">Poll of polls</a></>}
          </p>
        </div>
        <button className="lukk-knapp" onClick={lukk} aria-label="Lukk" title="Lukk">×</button>
      </div>

      <div className="stats kompakt">
        <Stat tall={tusen(f.innb)} etikett="innbyggere" hint={d.ssbAar ? `SSB, 1. januar ${d.ssbAar}` : 'SSB'} />
        <Stat tall={f.areal != null ? `${tusen(f.areal)} km²` : '–'} etikett="areal" hint={f.innb && f.landareal ? `${fmt(f.innb / f.landareal)} innbyggere per km² land` : undefined} />
        <Stat tall={f.senter || (kommune ? e.navn : '–')} etikett={kommune ? 'administrasjonssenter' : 'fylkeshovedstad'} hint={kommune ? 'sete for kommunestyret' : 'sete for fylkestinget'} />
        <Stat tall={tusen(e.sb)} etikett="stemmeberettigede" hint={`${kommune ? 'kommunestyrevalget' : 'fylkestingsvalget'} 2023`} />
        <Stat tall={e.fm != null ? `${fmt(e.fm)} %` : '–'} etikett="valgdeltakelse 2023" hint={d.land.fm?.[kommune ? 'ko' : 'fy'] != null ? `landet: ${fmt(d.land.fm[kommune ? 'ko' : 'fy'])} %` : undefined} />
        <Stat tall={e.mandater ?? '–'} etikett={`representanter i ${organ}`} />
      </div>

      <Seksjon tittel="Styrer nå" hoyre={<span className="dempet liten-tekst">ordfører og verv etter siste kjente endring</span>}>
        <div className="verv-rutenett">
          {ord?.navn ? <PersonKort tittel={tittelOrd} p={{ navn: ord.navn, parti: ord.parti, wiki: ord.wiki, bilde: ord.bilde }} /> : <p className="dempet">{tittelOrd} er ikke registrert.</p>}
          {ord?.vara && <PersonKort tittel={kommune || e.bystyre ? 'Varaordfører' : 'Fylkesvaraordfører'} p={{ navn: ord.vara, parti: ord.varaParti, wiki: ord.varaWiki, bilde: ord.varaBilde }} />}
        </div>
        {(ord?.flertall || ord?.tidligere?.length) && (
          <p className="liten-tekst">
            {ord?.flertall && <>Flertallet bak {kommune ? 'ordføreren' : 'fylkesordføreren'}: <strong>{ord.flertall}</strong>. </>}
            {ord?.tidligere?.length ? <span className="dempet">Tidligere i perioden: {ord.tidligere.join(', ')}.</span> : null}
          </p>
        )}
        {raad?.medlemmer.length ? (
          <>
            <h4 className="verv-under">{raad.organ}{raad.bareLeder ? '' : ` (${raad.medlemmer.length} medlemmer)`}</h4>
            <div className="verv-rutenett">
              {raad.medlemmer.map((m) => <PersonKort key={m.navn} p={m} tittel={`${(m.rolle || "medlem")[0].toUpperCase()}${(m.rolle || "medlem").slice(1)}${m.nestleder ? ' (nestleder)' : ''}`} />)}
            </div>
            <p className="dempet liten-tekst">{'bareLeder' in raad && raad.bareLeder ? 'Wikipedia har ennå ikke oppdatert listen over de øvrige medlemmene, så bare lederen vises. ' : ''}Kilde: {raad.kilde.startsWith('http') ? <a href={raad.kilde} target="_blank" rel="noreferrer">{kommune ? 'kommunens' : 'fylkeskommunens'} nettside</a> : <>Wikipedia («{raad.kilde}»)</>}.</p>
          </>
        ) : (
          null
        )}
        {utvalg.length > 0 && (
          <>
            <h4 className="verv-under">Utvalg og ledere</h4>
            <div className="organ-rutenett">
              {utvalg.map((o) => {
                const ledere = o.personer.filter((x) => x.type === 'leder' || x.type === 'nestleder');
                const andre = o.personer.filter((x) => x.type !== 'leder' && x.type !== 'nestleder');
                const etterParti = Object.entries(andre.reduce<Record<string, number>>((a, x) => { const k = x.parti || '?'; a[k] = (a[k] || 0) + 1; return a; }, {}));
                return (
                  <div key={o.url} className="organ-kort">
                    <h5><a href={o.url} target="_blank" rel="noreferrer">{o.navn}</a></h5>
                    {ledere.map((x) => <PersonKort key={x.navn} p={{ navn: x.navn, parti: x.parti, bilde: x.bilde }} tittel={x.type === 'leder' ? 'Leder' : 'Nestleder'} />)}
                    {!o.personer.length && <p className="dempet liten-tekst">Medlemmene står på <a href={o.url} target="_blank" rel="noreferrer">fylkeskommunens side</a>.</p>}
                    {andre.length > 0 && (
                      <details>
                        <summary>{andre.length} {andre.length === 1 ? 'medlem' : 'medlemmer'} til: {etterParti.map(([k, n]) => `${partiKortNavn(k)} ${n}`).join(', ')}</summary>
                        <ul>{andre.map((x) => <li key={x.navn}><i className="prikk" style={{ background: farge(x.parti) }} /> {x.navn} <span className="dempet">({x.parti ? partiKortNavn(x.parti) : 'parti ukjent'})</span></li>)}</ul>
                      </details>
                    )}
                  </div>
                );
              })}
            </div>
            <p className="dempet liten-tekst">Hentet automatisk fra {e.navn.split(' - ')[0]}s nettsider. Klikk på utvalget for fullstendig oversikt.</p>
          </>
        )}
      </Seksjon>

      <Seksjon tittel="Valgresultat 2023" hoyre={<span className="dempet liten-tekst">mandater ved valget, ikke senere partibytter</span>}>
        <div className="rutenett-2 sammensetning">
          <div className="sammensetning-seter">
            <Seter partier={lokal} />
            <p className="dempet liten-tekst">{e.mandater ? `${e.mandater} representanter. ` : ''}Én prikk per representant. Flertall: {Math.floor((e.mandater || 0) / 2) + 1}.</p>
          </div>
          <div>
            <div className="partirad-hode med-mandater"><h4>Valget 2023</h4><span /><span className="tall">Prosent</span><span className="tall mandat">Repr.</span></div>
            <Partistolper partier={lokal} mandater />
            {e.kunMandater && <p className="dempet liten-tekst">Prosentene mangler hos valgresultat.no; mandatene er fra Valgdirektoratets liste over valgte.</p>}
          </div>
        </div>
      </Seksjon>

      {kolonner.length > 0 && (
        <Seksjon tittel="Tidligere valg">
          {histGraf && <Graf spec={histGraf} hoyde={340} />}
          <div className="tabell-rull">
            <table className="pa-tabell tall-tabell">
              <thead><tr><th>Parti</th>{kolonner.map((k) => <th key={k.id}>{VALGNAVN[k.id]}</th>)}{malKol && <th>{malKol.navn}</th>}</tr></thead>
              <tbody>
                {hovedpartier.map((p) => (
                  <tr key={p}>
                    <td><i className="prikk" style={{ background: fargeId(p) }} /> {PARTIER[p].navn}</td>
                    {kolonner.map((k) => <td key={k.id}>{fmt(sumParti(k.l, p))}</td>)}
                    {malKol && <td><strong>{fmt(sumParti(malKol.l, p))}</strong></td>}
                  </tr>
                ))}
                <tr className="dempet"><td>Valgdeltakelse</td>{kolonner.map((k) => <td key={k.id}>{k.fm != null ? `${fmt(k.fm)} %` : '–'}</td>)}{malKol && <td />}</tr>
              </tbody>
            </table>
          </div>
          <p className="dempet liten-tekst">Prosent av godkjente stemmer i {kommune ? 'kommunen' : 'fylket'}. {kommune ? 'Kommuner som er slått sammen eller delt etter 2019 vises med resultatet for kommunen med samme navn den gang.' : 'Fylker som er delt eller slått sammen etter 2019 har ikke tall fra 2019.'}</p>
        </Seksjon>
      )}

      {siste && (
        <Seksjon tittel={`Lokale målinger (${malinger!.malinger.length})`}>
          <div className="rutenett-2">
            <div>
              <h4>Siste måling: {siste.b}{siste.o ? ` for ${siste.o}` : ''}, {kortDato(siste.d)}</h4>
              <div className="partirad-hode med-mandater"><span /><span /><span className="tall">Prosent</span><span className="tall mandat">Repr.</span></div>
              <Partistolper partier={malPartier.map((p) => ({ k: p, pst: siste.p[p] ?? 0, man: siste.m[p] ?? undefined }))} mandater />
            </div>
            {malGraf ? <Graf spec={malGraf} hoyde={300} /> : <div className="infoboks"><p className="dempet">Bare én lokal måling siden 2019.</p></div>}
          </div>
          <details className="pa-analysepanel">
          <summary>Alle målinger ({malinger!.malinger.length})</summary>
          <div className="tabell-rull">
            <table className="pa-tabell tall-tabell">
              <thead><tr><th>Dato</th><th style={{ textAlign: "left" }}>Byrå</th>{malPartier.map((p) => <th key={p}>{partiKortNavn(p)}</th>)}</tr></thead>
              <tbody>
                {[...malinger!.malinger].reverse().map((m, i) => (
                  <tr key={i}><td>{kortDato(m.d)}</td><td style={{ textAlign: "left" }}>{m.b}{m.o ? <span className="dempet liten-tekst"> / {m.o}</span> : null}</td>{malPartier.map((p) => <td key={p}>{fmt(m.p[p])}</td>)}</tr>
                ))}
              </tbody>
            </table>
          </div>
          </details>
        </Seksjon>
      )}
      {!siste && <p className="dempet liten-tekst">Poll of polls har ingen lokale målinger for {e.navn} siden valget i 2019.</p>}

      <PopKommentarer kommentarer={omtalt} tittel={`Poll of polls om ${e.navn}`} antall={4} />

      {!kommune && kommunerHer.length > 0 && (
        <Seksjon tittel={`Kommunene i ${e.navn} (${kommunerHer.length})`}>
          <Oversiktstabell enheter={Object.fromEntries(kommunerHer)} niva="kommuner" velg={(k) => { location.hash = `#lokal/kommuner/${k}`; }} antall={400} lokalt={lokalt} />
        </Seksjon>
      )}

      {valgte?.length ? (
        <Seksjon tittel={`Valgt i 2023 (${valgte.length})`} hoyre={<button className="lenkeknapp" onClick={() => setVisValgte(!visValgte)}>{visValgte ? '− Skjul' : '+ Vis alle'}</button>}>
          {visValgte ? (
            <div className="valgte-liste">
              {[...new Set(valgte.map(([, p]) => p))].map((p) => (
                <div key={p}>
                  <h4><i className="prikk" style={{ background: farge(p) }} /> {partiKortNavn(p)} ({valgte.filter(([, x]) => x === p).length})</h4>
                  <p className="liten-tekst">{valgte.filter(([, x]) => x === p).map(([n]) => n).join(', ')}</p>
                </div>
              ))}
            </div>
          ) : <p className="dempet liten-tekst">Alle som ble valgt til {organ} i 2023, gruppert etter parti.</p>}
          <p className="dempet liten-tekst">Fritak og opprykk av vara etter valget er ikke med.</p>
        </Seksjon>
      ) : null}
      <Kilder />
    </div>
  );
}
