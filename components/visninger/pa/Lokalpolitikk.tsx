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

echarts.use([MapChart, TooltipComponent, VisualMapComponent, CanvasRenderer]);

interface Parti { k: string; n?: string; pst?: number; man?: number }
interface Enhet { navn: string; fylke?: string; ko?: Parti[]; fy?: Parti[]; st?: Parti[]; mandater?: number; sb?: number; kunMandater?: boolean; bystyre?: boolean; ordforer?: { navn?: string; parti?: string; vara?: string; varaParti?: string } }
interface LokalMaling { d: string; b: string; o?: string; p: Record<string, number | null>; m: Record<string, number | null> }
interface Lokalt { kommuner: Record<string, { navn: string; partier: string[]; malinger: LokalMaling[] }>; fylker: Record<string, { navn: string; partier: string[]; malinger: LokalMaling[] }> }
interface Valgte { kommuner: Record<string, [string, string][]>; fylker: Record<string, [string, string][]> }
interface LokalData { oppdatert: string; land: { ko: Parti[]; fy: Parti[]; st: Parti[] }; kommuner: Record<string, Enhet>; fylker: Record<string, Enhet> }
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
  const [modus, setModus] = useState<Modus>('storst');
  const [parti, setParti] = useState('A');
  const [valgt, setValgt] = useUnderside();
  const [lokalt, setLokalt] = useState<Lokalt | null>(null);
  const [valgte, setValgte] = useState<Valgte | null>(null);
  const [q, setQ] = useState('');
  const [visAntall, setVisAntall] = useState(40);
  const ref = useRef<HTMLDivElement>(null);
  const inst = useRef<echarts.ECharts | null>(null);

  useEffect(() => { fetch(api('lokal')).then((r) => r.json()).then(setD).catch(() => setFeil('Kunne ikke laste lokalpolitikken.')); }, []);
  useEffect(() => { fetch(api('malinger')).then((r) => r.json()).then((j) => setLokalt(j.lokalt || null)).catch(() => {}); }, []);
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
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [geo, niva, d, enheter, verdi, modus, parti]);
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

  return (
    <>
      <div className="stats kompakt">
        <Stat tall={Object.keys(enheter).length} etikett={niva === 'kommuner' ? 'kommuner' : 'fylker'} />
        {landet?.length ? <Stat tall={partiKortNavn(storst(landet)!.k)} etikett={`største parti ved ${niva === 'kommuner' ? 'kommunestyrevalget' : 'fylkestingsvalget'} 2023`} hint={`${fmt(storst(landet)!.pst)} % på landsbasis`} /> : null}
        {ordforerTall[0] && <Stat tall={ordforerTall[0][1]} etikett={`${niva === 'kommuner' ? 'ordførere' : 'fylkesordførere'} fra ${PARTIER[ordforerTall[0][0]].navn}`} />}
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
          {e ? <Detalj e={e} niva={niva} lukk={() => setValgt('')} malinger={lokaleMalinger} valgte={valgteHer} /> : (
            <>
              <h3>{niva === 'kommuner' ? 'Kommunevalget 2023' : 'Fylkestingsvalget 2023'}</h3>
              <p className="dempet liten-tekst">Klikk på {niva === 'kommuner' ? 'en kommune' : 'et fylke'} i kartet for detaljer. Dra og scroll for å zoome.</p>
              <Partistolper partier={landet} />
            </>
          )}
        </div>
      </div>
      <Seksjon tittel={niva === 'kommuner' ? `Kommunene etter størrelse (${Object.keys(enheter).length})` : 'Alle fylkene'}>
        <div className="tabell-rull">
          <table className="pa-tabell">
            <thead><tr><th>{niva === 'kommuner' ? 'Kommune' : 'Fylke'}</th><th>{niva === 'kommuner' ? 'Ordfører' : 'Fylkesordfører'}</th><th>Største parti</th><th>Representanter</th>{niva === 'kommuner' && <th>Stemmeberettigede</th>}</tr></thead>
            <tbody>
              {Object.entries(enheter).sort((a, b) => (niva === 'kommuner' ? (b[1].sb || 0) - (a[1].sb || 0) : a[1].navn.localeCompare(b[1].navn, 'nb'))).slice(0, niva === 'kommuner' ? visAntall : 20).map(([nr, x]) => {
                const s = storst(lokale(x));
                return (
                  <tr key={nr} className={`klikkbar${nr === valgt ? ' valgt' : ''}`} onClick={() => setValgt(nr)}>
                    <td>{x.navn}</td><td>{x.ordforer?.navn ? `${x.ordforer.navn} (${x.ordforer.parti ? partiKortNavn(ordforerKode(x.ordforer.parti) || '') : '?'})` : '–'}</td>
                    <td><i className="prikk" style={{ background: farge(s?.k) }} /> {storstTekst(s)}</td>
                    <td>{x.mandater ?? '–'}</td>{niva === 'kommuner' && <td>{x.sb?.toLocaleString('nb-NO') ?? '–'}</td>}
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        {niva === 'kommuner' && visAntall < Object.keys(enheter).length && <button className="knapp knapp-lys vis-flere" onClick={() => setVisAntall(400)}>Vis alle {Object.keys(enheter).length} kommunene</button>}
        <p className="dempet liten-tekst">Kilder: valgresultat.no og Valgdirektoratets lister over valgte kandidater (med forbehold om senere endringer), ordførere fra Wikipedias liste over ordførere 2023–2027, lokale målinger fra Poll of polls, kart fra Kartverket via github.com/robhop/fylker-og-kommuner. Kommunene er slått sammen til dagens inndeling.</p>
      </Seksjon>
    </>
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

function Detalj({ e, niva, lukk, malinger, valgte }: { e: Enhet; niva: 'kommuner' | 'fylker'; lukk: () => void; malinger?: { partier: string[]; malinger: LokalMaling[] }; valgte?: [string, string][] }) {
  const lokal = niva === 'kommuner' ? e.ko : e.fy;
  const [visValgte, setVisValgte] = useState(false);
  const organ = niva === 'kommuner' ? (e.navn === 'Oslo' ? 'bystyret' : 'kommunestyret') : e.bystyre ? 'bystyret' : 'fylkestinget';
  const siste = malinger?.malinger[malinger.malinger.length - 1];
  const partier = (malinger?.partier || []).filter((p) => p !== 'Andre');
  const malGraf: GrafSpec | null = malinger && malinger.malinger.length > 1 ? {
    id: `lokal-maling-${e.navn}`, tittel: `Lokale målinger i ${e.navn}`, undertittel: 'Prosent', kilde: 'Poll of polls', form: 'linje', enhet: '%',
    kategorier: malinger.malinger.map((m) => `${m.d.slice(8, 10)}.${m.d.slice(5, 7)}.${m.d.slice(2, 4)}`),
    serier: partier.map((p) => ({ navn: partiKortNavn(p), farge: farge(p), data: malinger.malinger.map((m) => m.p[p] ?? 0) })),
  } : null;
  return (
    <>
      <div className="detalj-hode">
        <h3>{e.navn}</h3>
        <button className="lukk-knapp" onClick={lukk} aria-label="Lukk" title="Lukk">×</button>
      </div>
      {e.ordforer?.navn
        ? <p><strong>{niva === 'kommuner' ? 'Ordfører' : 'Fylkesordfører'}:</strong> {e.ordforer.navn}{e.ordforer.parti ? ` (${partiKortNavn(e.ordforer.parti)})` : ''}{e.ordforer.vara && <><br /><span className="dempet liten-tekst">Varaordfører: {e.ordforer.vara}{e.ordforer.varaParti ? ` (${partiKortNavn(e.ordforer.varaParti)})` : ''}</span></>}</p>
        : <p className="dempet liten-tekst">{niva === 'kommuner' ? 'Ordfører' : 'Fylkesordfører'} er ikke registrert.</p>}
      <p className="dempet liten-tekst">{e.mandater ? `${e.mandater} representanter i ${organ}` : ''}{e.sb ? ` · ${e.sb.toLocaleString('nb-NO')} stemmeberettigede` : ''}</p>
      <div className="partirad-hode med-mandater"><h4>Valget 2023</h4><span /><span className="tall">Prosent</span><span className="tall mandat">Repr.</span></div>
      <Partistolper partier={lokal} mandater />
      {e.kunMandater && <p className="dempet liten-tekst">Prosentene mangler hos valgresultat.no; mandatene er fra Valgdirektoratets liste over valgte.</p>}
      {siste && (
        <>
          <h4>Siste lokale måling: {siste.b}{siste.o ? ` / ${siste.o}` : ''}, {Number(siste.d.slice(8, 10))}.{Number(siste.d.slice(5, 7))}.{siste.d.slice(0, 4)}</h4>
          <Partistolper partier={partier.map((p) => ({ k: p, pst: siste.p[p] ?? 0, man: siste.m[p] ?? undefined }))} mandater />
          {malGraf && <Graf spec={malGraf} hoyde={260} />}
          <p className="dempet liten-tekst">{malinger!.malinger.length} lokale målinger siden 2019 hos Poll of polls.</p>
        </>
      )}
      {e.st?.length ? <><h4>Stortingsvalget 2025</h4><Partistolper partier={e.st} /></> : null}
      {valgte?.length ? (
        <>
          <button className="lenkeknapp" onClick={() => setVisValgte(!visValgte)}>{visValgte ? '− Skjul' : '+ Vis'} de {valgte.length} valgte representantene</button>
          {visValgte && (
            <div className="valgte-liste">
              {[...new Set(valgte.map(([, p]) => p))].map((p) => (
                <div key={p}>
                  <h4><i className="prikk" style={{ background: farge(p) }} /> {partiKortNavn(p)} ({valgte.filter(([, x]) => x === p).length})</h4>
                  <p className="liten-tekst">{valgte.filter(([, x]) => x === p).map(([n]) => n).join(', ')}</p>
                </div>
              ))}
              <p className="dempet liten-tekst">Valgt i 2023, med forbehold om senere endringer (fritak, opprykk av vara).</p>
            </div>
          )}
        </>
      ) : null}
    </>
  );
}
