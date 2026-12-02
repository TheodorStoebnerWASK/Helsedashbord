'use client';
// WA Public Affairs: kommunestyrene og fylkestingene i et interaktivt kart (valget 2023), med ordfører og stortingsvalget 2025.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { MapChart } from 'echarts/charts';
import { TooltipComponent, VisualMapComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { api } from '@/lib/sektor';
import { Seksjon, Segment, Stat } from '../../felles';
import { farge, partiId, partiKortNavn } from '@/lib/paParti';
import { PARTIER, PARTI_REKKEFOLGE } from '@/lib/parti';

echarts.use([MapChart, TooltipComponent, VisualMapComponent, CanvasRenderer]);

interface Parti { k: string; n?: string; pst: number; man?: number }
interface Enhet { navn: string; fylke?: string; ko?: Parti[]; fy?: Parti[]; st?: Parti[]; mandater?: number; sb?: number; ordforer?: { navn?: string; parti?: string } }
interface LokalData { oppdatert: string; land: { ko: Parti[]; fy: Parti[]; st: Parti[] }; kommuner: Record<string, Enhet>; fylker: Record<string, Enhet> }
type Modus = 'storst' | 'ordforer' | 'st' | 'parti';

const storst = (l?: Parti[]) => (l?.length ? [...l].sort((a, b) => b.pst - a.pst)[0] : undefined);
// Ordførerens parti fra Wikidata er fullt navn («Høyre», «Arbeiderpartiet»)
const ordforerKode = (p?: string) => (p ? Object.entries(PARTIER).find(([, x]) => x.navn.toLowerCase() === p.toLowerCase())?.[0] || p : undefined);
const fargeId = (id?: string) => (id && PARTIER[id] ? PARTIER[id].farge : '#C9C5BB');
const fmt = (v?: number) => (v == null ? '–' : v.toLocaleString('nb-NO', { maximumFractionDigits: 1 }));

export function Lokalpolitikk({ niva }: { niva: 'kommuner' | 'fylker' }) {
  const [d, setD] = useState<LokalData | null>(null);
  const [geo, setGeo] = useState<Record<string, unknown>>({});
  const [feil, setFeil] = useState('');
  const [modus, setModus] = useState<Modus>('storst');
  const [parti, setParti] = useState('A');
  const [valgt, setValgt] = useState<string>('');
  const [q, setQ] = useState('');
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);

  useEffect(() => { fetch(api('lokal')).then((r) => r.json()).then(setD).catch(() => setFeil('Kunne ikke laste lokalpolitikken.')); }, []);
  useEffect(() => {
    if (geo[niva]) return;
    fetch(`/kart/${niva}.json`).then((r) => r.json()).then((g) => { echarts.registerMap(`pa-${niva}`, g); setGeo((x) => ({ ...x, [niva]: g })); }).catch(() => setFeil('Kunne ikke laste kartet.'));
  }, [niva, geo]);
  useEffect(() => { setValgt(''); }, [niva]);

  const enheter = useMemo(() => (d ? (niva === 'kommuner' ? d.kommuner : d.fylker) : {}), [d, niva]);
  const lokale = (e: Enhet) => (niva === 'kommuner' ? e.ko : e.fy);
  const verdi = useMemo(() => (nr: string): { farge: string; tekst: string; v?: number } => {
    const e = enheter[nr];
    if (!e) return { farge: '#EEE', tekst: 'Ingen data' };
    if (modus === 'ordforer') { const id = ordforerKode(e.ordforer?.parti); return { farge: fargeId(id), tekst: e.ordforer?.navn ? `Ordfører: ${e.ordforer.navn} (${e.ordforer.parti || 'ukjent parti'})` : 'Ordfører ikke registrert' }; }
    if (modus === 'st') { const s = storst(e.st); return { farge: farge(s?.k), tekst: s ? `Størst ved stortingsvalget 2025: ${partiKortNavn(s.k)} ${fmt(s.pst)} %` : 'Ingen data' }; }
    if (modus === 'parti') {
      const p = lokale(e)?.find((x) => partiId(x.k) === parti);
      return { farge: '', v: p?.pst ?? 0, tekst: `${PARTIER[parti]?.navn}: ${fmt(p?.pst ?? 0)} %${p?.man != null ? ` (${p.man} representanter)` : ''}` };
    }
    const s = storst(lokale(e));
    return { farge: farge(s?.k), tekst: s ? `Størst: ${s.n || s.k} ${fmt(s.pst)} %` : 'Ingen data' };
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
      tooltip: { trigger: 'item', formatter: (p: { name: string }) => `<strong>${enheter[p.name]?.navn || p.name}</strong><br/>${verdi(p.name).tekst}` },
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
  }, [geo, niva, d, enheter, verdi, modus, parti]);
  useEffect(() => () => { inst.current?.dispose(); inst.current = null; }, []);

  if (feil) return <p className="dempet">{feil}</p>;
  if (!d) return <p className="dempet"><span className="spinner" /> Laster lokalpolitikken …</p>;
  if (!Object.keys(d.kommuner || {}).length) return <p className="dempet">Lokalpolitikken er ikke hentet ennå. Den kommer med neste dataoppdatering.</p>;

  const e = valgt ? enheter[valgt] : undefined;
  const sokTreff = q.length > 1 ? Object.entries(enheter).filter(([, x]) => x.navn.toLowerCase().includes(q.toLowerCase())).slice(0, 8) : [];
  const ordforerTall = PARTI_REKKEFOLGE.map((p) => [p, Object.values(enheter).filter((x) => ordforerKode(x.ordforer?.parti) === p).length] as const).filter(([, n]) => n).sort((a, b) => b[1] - a[1]);
  const landet = niva === 'kommuner' ? d.land.ko : d.land.fy;
  const forklaring = modus === 'ordforer'
    ? ordforerTall.map(([p, n]) => ({ f: fargeId(p), t: `${PARTIER[p].kort === 'A' ? 'Ap' : PARTIER[p].kort} (${n})` }))
    : modus === 'parti' ? [] : PARTI_REKKEFOLGE.map((p) => ({ f: fargeId(p), t: PARTIER[p].kort === 'A' ? 'Ap' : PARTIER[p].kort })).concat({ f: '#8A877F', t: 'Lokale lister og andre' });

  return (
    <>
      <div className="stats kompakt">
        <Stat tall={Object.keys(enheter).length} etikett={niva === 'kommuner' ? 'kommuner' : 'fylker'} />
        {landet?.length ? <Stat tall={partiKortNavn(storst(landet)!.k)} etikett={`største parti ved ${niva === 'kommuner' ? 'kommunestyrevalget' : 'fylkestingsvalget'} 2023`} hint={`${fmt(storst(landet)!.pst)} % på landsbasis`} /> : null}
        {ordforerTall[0] && <Stat tall={ordforerTall[0][1]} etikett={`${niva === 'kommuner' ? 'ordførere' : 'fylkesordførere'} fra ${PARTIER[ordforerTall[0][0]].navn}`} hint="ifølge Wikidata" />}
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
          {e ? <Detalj e={e} niva={niva} /> : (
            <>
              <h3>{niva === 'kommuner' ? 'Kommunevalget 2023' : 'Fylkestingsvalget 2023'}</h3>
              <p className="dempet liten-tekst">Klikk på {niva === 'kommuner' ? 'en kommune' : 'et fylke'} i kartet for detaljer. Dra og scroll for å zoome.</p>
              <Partistolper partier={landet} />
            </>
          )}
        </div>
      </div>
      <Seksjon tittel={niva === 'kommuner' ? 'De største kommunene' : 'Alle fylkene'}>
        <div className="tabell-rull">
          <table className="pa-tabell">
            <thead><tr><th>{niva === 'kommuner' ? 'Kommune' : 'Fylke'}</th><th>{niva === 'kommuner' ? 'Ordfører' : 'Fylkesordfører'}</th><th>Største parti</th><th>Representanter</th>{niva === 'kommuner' && <th>Stemmeberettigede</th>}</tr></thead>
            <tbody>
              {Object.entries(enheter).sort((a, b) => (niva === 'kommuner' ? (b[1].sb || 0) - (a[1].sb || 0) : a[1].navn.localeCompare(b[1].navn, 'nb'))).slice(0, niva === 'kommuner' ? 40 : 20).map(([nr, x]) => {
                const s = storst(lokale(x));
                return (
                  <tr key={nr} className="klikkbar" onClick={() => { setValgt(nr); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                    <td>{x.navn}</td><td>{x.ordforer?.navn ? `${x.ordforer.navn} (${x.ordforer.parti ? partiKortNavn(ordforerKode(x.ordforer.parti) || '') : '?'})` : '–'}</td>
                    <td><i className="prikk" style={{ background: farge(s?.k) }} /> {s ? `${partiKortNavn(s.k)} ${fmt(s.pst)} %` : '–'}</td>
                    <td>{x.mandater ?? '–'}</td>{niva === 'kommuner' && <td>{x.sb?.toLocaleString('nb-NO') ?? '–'}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="dempet liten-tekst">Kilder: valgresultat.no (Valgdirektoratet), ordførere fra Wikidata, kart fra Kartverket via github.com/robhop/fylker-og-kommuner. Kommunene er slått sammen til dagens inndeling.</p>
      </Seksjon>
    </>
  );
}

function Partistolper({ partier, mandater }: { partier?: Parti[]; mandater?: boolean }) {
  if (!partier?.length) return <p className="dempet liten-tekst">Ingen resultater.</p>;
  const sortert = [...partier].sort((a, b) => b.pst - a.pst).slice(0, 12);
  const maks = Math.max(...sortert.map((p) => p.pst));
  return (
    <div>
      {sortert.map((p) => (
        <div key={p.k} className="partirad">
          <span title={p.n}>{partiKortNavn(p.k).slice(0, 16)}</span>
          <span className="bar" style={{ width: `${(p.pst / maks) * 100}%`, background: farge(p.k) }} />
          <span>{fmt(p.pst)} %{mandater && p.man != null ? ` · ${p.man}` : ''}</span>
        </div>
      ))}
    </div>
  );
}

function Detalj({ e, niva }: { e: Enhet; niva: 'kommuner' | 'fylker' }) {
  const lokal = niva === 'kommuner' ? e.ko : e.fy;
  return (
    <>
      <h3>{e.navn}</h3>
      {e.ordforer?.navn
        ? <p><strong>{niva === 'kommuner' ? 'Ordfører' : 'Fylkesordfører'}:</strong> {e.ordforer.navn}{e.ordforer.parti ? ` (${e.ordforer.parti})` : ''}</p>
        : <p className="dempet liten-tekst">{niva === 'kommuner' ? 'Ordfører' : 'Fylkesordfører'} er ikke registrert i Wikidata.</p>}
      <p className="dempet liten-tekst">{e.mandater ? `${e.mandater} representanter` : ''}{e.sb ? ` · ${e.sb.toLocaleString('nb-NO')} stemmeberettigede` : ''}</p>
      <h4>{niva === 'kommuner' ? 'Kommunestyrevalget 2023' : 'Fylkestingsvalget 2023'} (prosent · representanter)</h4>
      <Partistolper partier={lokal} mandater />
      {e.st?.length ? <><h4>Stortingsvalget 2025</h4><Partistolper partier={e.st} /></> : null}
    </>
  );
}
