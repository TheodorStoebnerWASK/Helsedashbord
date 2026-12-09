'use client';
// Velgerne: velgerstrømmer, partibytte, nettovandringer, viktigste saker og lokalvalget 2023.
// Tallene er hentet fra valgforskningen (Institutt for samfunnsforskning og SSB), se config/pa/velgerdata.json.
import { useEffect, useMemo, useRef, useState } from 'react';
import * as echarts from 'echarts/core';
import { SankeyChart } from 'echarts/charts';
import { TooltipComponent } from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';
import { Seksjon, Segment, Stat } from '../../felles';
import { Graf } from '../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { PARTIER, partiFarge } from '@/lib/parti';
import data from '@/config/pa/velgerdata.json';

echarts.use([SankeyChart, TooltipComponent, CanvasRenderer]);

type Matrise = Record<string, Record<string, number | null>>;
const D = data as unknown as {
  overganger2025: { matrise: Matrise; rader2021: string[]; kolonner2025: string[]; kilde: string; side: number; andreMatriser: Record<string, { matrise: Matrise; kilde: string; side: number; kolonner2023?: string[] }>; nettoOverganger2021til2025: { data: Record<string, Record<string, number>> } };
  byttetParti: { serier: Record<string, Record<string, number>>; fordeling2025: Record<string, number>; etterGruppe2025: { data: Record<string, number[]> }; naarBestemteVelgerne2025: { data: Record<string, { bestemtSeg: number }> } };
  viktigsteSaker2025: { alle2025: { data: Record<string, number> }; tidsserie2005_2025: { data: Record<string, Record<string, number>> }; etterParti: { data: Record<string, Record<string, number>> } };
  viktigsteSaker2023lokal: { kommune: { data2023: Record<string, number>; tidsserie1999_2023: Record<string, Record<string, number>> } };
  nettovandringer: { _meta: { perioder: string[] } } & Record<string, Record<string, Record<string, number>>>;
  lokal2023: { stemmedeling: { alle: { data: Record<string, number> }; etterParti: { data: Record<string, number> } }; partilojalitet2019til2023: { data: Record<string, number> }; valgdeltakelseOverTid: { kommunestyrevalg: Record<string, number>; fylkestingsvalg: Record<string, number> } };
  fakta: { tekst: string; kilde: string; side: number | string }[];
};

const PARTI = ['R', 'SV', 'A', 'Sp', 'MDG', 'KrF', 'V', 'H', 'FrP'];
const navn = (k: string) => (k === 'A' ? 'Ap' : PARTIER[k]?.kort || k);
const fargeFor = (k: string) => (k === 'Stemte ikke' ? '#C9C5BB' : k === 'Andre' || k === 'FNB' || k === 'INP' ? '#8A877F' : partiFarge(k));
const KILDE25 = 'Konflikt og mobilisering. En studie av stortingsvalget 2025';
const KILDE23 = 'Lokalvalgene 2023. Maktforskyvning og normalisering';
// Resultatet ved stortingsvalget 2021 (prosent av godkjente stemmer) og valgdeltakelsen, brukt til å vekte strømmene
const RES2021: Record<string, number> = { R: 4.7, SV: 7.6, A: 26.3, Sp: 13.5, MDG: 3.9, KrF: 3.8, V: 4.6, H: 20.4, FrP: 11.6, Andre: 3.6 };
const DELTAKELSE2021 = 77.2;

function Strommer() {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!ref.current) return;
    const inst = echarts.init(ref.current, undefined, { renderer: 'canvas' });
    const m = D.overganger2025.matrise;
    const vekt = (r: string) => (r === 'Stemte ikke' ? 100 - DELTAKELSE2021 : (RES2021[r] * DELTAKELSE2021) / 100);
    const noder = [...D.overganger2025.rader2021.map((r) => ({ name: `${navn(r)} 2021`, itemStyle: { color: fargeFor(r) } })), ...D.overganger2025.kolonner2025.map((k) => ({ name: `${navn(k)} 2025`, itemStyle: { color: fargeFor(k) } }))];
    const lenker = D.overganger2025.rader2021.flatMap((r) => D.overganger2025.kolonner2025.map((k) => ({ source: `${navn(r)} 2021`, target: `${navn(k)} 2025`, value: Math.round(((m[r][k] ?? 0) * vekt(r)) * 10) / 1000, pst: m[r][k] })))
      .filter((l) => l.value >= 0.15);
    inst.setOption({
      tooltip: {
        trigger: 'item', confine: true, backgroundColor: '#fff', borderColor: '#E4E1D8', textStyle: { color: '#0A0A0A', fontSize: 12 },
        formatter: (p: { dataType: string; data: { source: string; target: string; pst: number; value: number }; name: string }) => p.dataType === 'edge'
          ? `${p.data.source} → ${p.data.target}<br><b>${String(p.data.pst).replace('.', ',')} %</b> av ${p.data.source.replace(' 2021', '')}s velgere fra 2021<br><span style="color:#7D7A74">ca. ${p.data.value.toFixed(1).replace('.', ',')} % av alle stemmeberettigede</span>`
          : p.name,
      },
      series: [{
        type: 'sankey', left: 4, right: 70, top: 8, bottom: 8, nodeGap: 6, nodeWidth: 14, draggable: false, layoutIterations: 0,
        data: noder, links: lenker, emphasis: { focus: 'adjacency' },
        lineStyle: { color: 'source', opacity: 0.35, curveness: 0.5 },
        label: { fontSize: 12, color: '#4A4843', fontFamily: 'DM Sans, sans-serif' },
      }],
    });
    const ro = new ResizeObserver(() => inst.resize()); ro.observe(ref.current);
    return () => { ro.disconnect(); inst.dispose(); };
  }, []);
  return <div ref={ref} style={{ width: '100%', height: 560 }} aria-label="Velgerstrømmer fra stortingsvalget 2021 til 2025" />;
}

// Overgangstabell med fargestyrke etter prosent
function Matrisetabell({ m, rader, kolonner, radTekst, kolTekst }: { m: Matrise; rader: string[]; kolonner: string[]; radTekst: string; kolTekst: string }) {
  return (
    <div className="tabell-rull">
      <table className="tall-tabell matrise">
        <thead><tr><th>{radTekst} ↓ / {kolTekst} →</th>{kolonner.map((k) => <th key={k} className="tall"><i className="prikk" style={{ background: fargeFor(k) }} />{navn(k)}</th>)}</tr></thead>
        <tbody>
          {rader.map((r) => (
            <tr key={r}>
              <td><i className="prikk" style={{ background: fargeFor(r) }} /> {navn(r)}</td>
              {kolonner.map((k) => { const v = m[r]?.[k]; return <td key={k} className="tall" style={v ? { background: `rgba(61,153,199,${Math.min(0.85, v / 70)})`, fontWeight: r === k ? 600 : undefined } : undefined}>{v == null ? '' : String(v).replace('.', ',')}</td>; })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export type VelgerDel = 'nokkeltall' | 'strommer' | 'partiForParti' | 'netto25' | 'nettoHist' | 'bytte' | 'sakerTid' | 'saker25' | 'lokal23' | 'fakta';
const GAMLE: Record<'2025' | '2023' | 'tid', VelgerDel[]> = {
  '2025': ['nokkeltall', 'strommer', 'partiForParti', 'netto25', 'saker25', 'fakta'],
  tid: ['nettoHist', 'bytte', 'sakerTid', 'fakta'],
  '2023': ['lokal23', 'fakta'],
};
/** Innholdet fra de gamle underfanene, delt opp i biter som kan plasseres i den nye strukturen. */
export function PaVelgere({ del, deler }: { del?: '2025' | '2023' | 'tid'; deler?: VelgerDel[] }) {
  const vis = new Set<VelgerDel>(deler || GAMLE[del || '2025']);
  const [parti, setParti] = useState('A');
  const [nettoParti, setNettoParti] = useState('A');
  const [visTabell, setVisTabell] = useState(false);
  const b = D.byttetParti;
  const m = D.overganger2025.matrise;
  const fra = D.overganger2025.andreMatriser.hvorKomVelgerneFra2025.matrise;

  const hvorGikk: GrafSpec = useMemo(() => {
    const k = D.overganger2025.kolonner2025.filter((x) => (m[parti]?.[x] ?? 0) > 0).sort((a, c) => (m[parti][c] ?? 0) - (m[parti][a] ?? 0));
    return { id: `velg-gikk-${parti}`, tittel: `Hvor gikk ${navn(parti)}s velgere fra 2021?`, undertittel: 'Stemmegivning i 2025, prosent av partiets velgere i 2021', kilde: `${KILDE25}, tabell 6.1`, datatype: 'panel', form: 'liggende', enhet: '%', kategorier: k.map(navn), serier: [{ navn: '2025', data: k.map((x) => m[parti][x] ?? 0), fargerPerPunkt: k.map(fargeFor) }] };
  }, [parti, m]);
  const hvorKom: GrafSpec = useMemo(() => {
    const k = Object.keys(fra[parti] || {}).filter((x) => (fra[parti][x] ?? 0) > 0).sort((a, c) => (fra[parti][c] ?? 0) - (fra[parti][a] ?? 0));
    return { id: `velg-kom-${parti}`, tittel: `Hvor kom ${navn(parti)}s velgere i 2025 fra?`, undertittel: 'Stemmegivning i 2021, prosent av partiets velgere i 2025', kilde: `${KILDE25}, tabell 6.2`, datatype: 'panel', form: 'liggende', enhet: '%', kategorier: k.map(navn), serier: [{ navn: '2021', data: k.map((x) => fra[parti][x] ?? 0), fargerPerPunkt: k.map(fargeFor) }] };
  }, [parti, fra]);
  const netto25: GrafSpec = useMemo(() => {
    const d = D.overganger2025.nettoOverganger2021til2025.data[nettoParti] || {};
    const k = Object.keys(d).sort((a, c) => d[c] - d[a]);
    return { id: `velg-netto25-${nettoParti}`, tittel: `${navn(nettoParti)}: netto vinning og tap 2021-2025`, undertittel: 'Prosentpoeng av alle velgere. Over null: partiet vant netto velgere fra motparten', kilde: `${KILDE25}, figur 6.3`, datatype: 'panel', form: 'stolpe', enhet: 'pp', kategorier: k.map(navn), serier: [{ navn: 'Netto', data: k.map((x) => d[x]), fargerPerPunkt: k.map(fargeFor) }] };
  }, [nettoParti]);
  const nettoHist: GrafSpec = useMemo(() => {
    const d = D.nettovandringer[nettoParti === 'R' ? 'R' : nettoParti] || {};
    const motparter = PARTI.filter((p) => p !== nettoParti && d[p]);
    const perioder = D.nettovandringer._meta.perioder;
    // Én stolpe per periode, stablet med partifargene: over null vant partiet fra motparten, under null tapte det
    return { id: `velg-nettohist-${nettoParti}`, tittel: `${navn(nettoParti)}: netto velgervandringer 1989-2021`, undertittel: 'Prosent av alle i panelet, per valgperiode. Over null: vunnet fra partiet i fargen, under null: tapt til det', kilde: 'Valgforskningsprogrammet, faktaark om nettovandringer', datatype: 'panel', form: 'stolpe', stablet: true, enhet: '%', kategorier: perioder, serier: motparter.map((x) => ({ navn: navn(x), farge: fargeFor(x), data: perioder.map((p) => d[x]?.[p] ?? 0) })) };
  }, [nettoParti]);

  const bytteSpec: GrafSpec = {
    id: 'velg-bytte', tittel: 'Stadig flere bytter parti', undertittel: 'Prosent av velgerne, stortingsvalg', kilde: `${KILDE25}, figur 6.1`, datatype: 'valgundersokelse', form: 'linje', enhet: '%',
    kategorier: Object.keys(b.serier.byttetPartiBareMellomPartier),
    serier: [
      { navn: 'Byttet parti', farge: '#E3001B', data: Object.values(b.serier.byttetPartiBareMellomPartier) },
      { navn: 'Inkl. inn og ut av hjemmesitting', farge: '#0B2F6B', data: Object.keys(b.serier.byttetPartiBareMellomPartier).map((a) => b.serier.inklHjemmesittere[a] ?? 0) },
      { navn: 'Bestemte seg i valgkampen', farge: '#8A877F', data: Object.keys(b.serier.byttetPartiBareMellomPartier).map((a) => b.serier.bestemteSegUnderValgkampen[a] ?? 0) },
    ],
  };
  const gruppe = Object.entries(b.etterGruppe2025.data).filter(([g]) => g !== 'Totalt');
  const gruppeSpec: GrafSpec = { id: 'velg-gruppe', tittel: 'Hvem byttet parti i 2025?', undertittel: 'Prosent som stemte et annet parti enn i 2021', kilde: `${KILDE25}, tabell 6.3`, datatype: 'valgundersokelse', form: 'liggende', enhet: '%', kategorier: gruppe.map(([g]) => g), serier: [{ navn: 'Byttet parti', farge: '#3D99C7', data: gruppe.map(([, v]) => v[0]) }, { navn: 'Over blokkgrensen', farge: '#0B2F6B', data: gruppe.map(([, v]) => v[1]) }] };

  const saker = Object.entries(D.viktigsteSaker2025.alle2025.data);
  const sakerSpec: GrafSpec = { id: 'velg-saker25', tittel: 'Viktigste saker for velgerne i 2025', undertittel: 'Prosent som nevner saken som en av de to viktigste for stemmegivningen', kilde: `${KILDE25}, tabell 5.1`, datatype: 'valgundersokelse', form: 'liggende', enhet: '%', kategorier: saker.map(([s]) => s), serier: [{ navn: '2025', farge: '#3D99C7', data: saker.map(([, v]) => v) }] };
  const topp = saker.slice(0, 7).map(([s]) => s);
  const aar = Object.keys(D.viktigsteSaker2025.tidsserie2005_2025.data[topp[0]]);
  const sakerTidSpec: GrafSpec = { id: 'velg-sakertid', tittel: 'Sakene som avgjør, 2005-2025', undertittel: 'Prosent som nevner saken, de sju viktigste i 2025', kilde: `${KILDE25}, tabell 5.1`, datatype: 'valgundersokelse', form: 'linje', enhet: '%', kategorier: aar, serier: topp.map((s, i) => ({ navn: s, farge: ['#E3001B', '#1A7FD6', '#0B2F6B', '#F2B400', '#6AAE39', '#8A0B1F', '#00807A'][i], data: aar.map((a) => D.viktigsteSaker2025.tidsserie2005_2025.data[s][a] ?? 0) })) };
  const etterParti = D.viktigsteSaker2025.etterParti.data;
  const partiSaker = Object.keys(etterParti.A || {});

  const lok = D.viktigsteSaker2023lokal.kommune;
  const lokSaker = Object.entries(lok.data2023).filter(([s]) => s !== 'Andre saker');
  const lokSpec: GrafSpec = { id: 'velg-lok23', tittel: 'Viktigste sak ved kommunevalget 2023', undertittel: 'Prosent av velgerne (én sak hver)', kilde: `${KILDE23}, tabell 2.1`, datatype: 'valgundersokelse', form: 'liggende', enhet: '%', kategorier: lokSaker.map(([s]) => s), serier: [{ navn: '2023', farge: '#3D99C7', data: lokSaker.map(([, v]) => v) }] };
  const deltAar = Object.keys(D.lokal2023.valgdeltakelseOverTid.kommunestyrevalg);
  const deltSpec: GrafSpec = { id: 'velg-delt', tittel: 'Valgdeltakelse ved lokalvalg 1975-2023', undertittel: 'Prosent', kilde: `${KILDE23}, figur 3.1`, datatype: 'valgresultat', form: 'linje', enhet: '%', kategorier: deltAar, serier: [{ navn: 'Kommunestyrevalg', farge: '#0A0A0A', data: deltAar.map((a) => D.lokal2023.valgdeltakelseOverTid.kommunestyrevalg[a]) }, { navn: 'Fylkestingsvalg', farge: '#3D99C7', data: deltAar.map((a) => D.lokal2023.valgdeltakelseOverTid.fylkestingsvalg[a]) }] };
  const deling = D.lokal2023.stemmedeling.etterParti.data;
  const delingP = PARTI.filter((p) => deling[p] != null);
  const delingSpec: GrafSpec = { id: 'velg-deling', tittel: 'Stemte ulikt i kommune- og fylkesvalget', undertittel: 'Prosent av partiets kommunevelgere som stemte på et annet parti til fylkestinget, 2023', kilde: `${KILDE23}, tabell 4.6`, datatype: 'valgundersokelse', form: 'stolpe', enhet: '%', kategorier: delingP.map(navn), serier: [{ navn: 'Stemmedeling', data: delingP.map((p) => deling[p]), fargerPerPunkt: delingP.map(fargeFor) }] };
  const lojal = D.lokal2023.partilojalitet2019til2023.data;
  const lojalP = Object.keys(lojal).sort((a, c) => lojal[c] - lojal[a]);
  const lojalSpec: GrafSpec = { id: 'velg-lojal', tittel: 'Lojale kommunevelgere 2019-2023', undertittel: 'Prosent av partiets velgere i 2019 som stemte det samme i 2023', kilde: `${KILDE23}, tabell 1.3`, datatype: 'valgundersokelse', form: 'stolpe', enhet: '%', kategorier: lojalP.map(navn), serier: [{ navn: 'Stemte samme parti', data: lojalP.map((p) => lojal[p]), fargerPerPunkt: lojalP.map(fargeFor) }] };
  const lok1923 = D.overganger2025.andreMatriser.lokalvalg2019til2023kommunestyre;

  const lojal25 = PARTI.map((p) => [p, m[p]?.[p] ?? 0] as const).sort((a, c) => c[1] - a[1]);
  const lojal25Spec: GrafSpec = { id: 'velg-lojal25', tittel: 'Lojale stortingsvelgere 2021-2025', undertittel: 'Prosent av partiets velgere i 2021 som stemte det samme i 2025', kilde: `${KILDE25}, tabell 6.1`, datatype: 'panel', form: 'stolpe', enhet: '%', kategorier: lojal25.map(([p]) => navn(p)), serier: [{ navn: 'Stemte samme parti', data: lojal25.map(([, v]) => v), fargerPerPunkt: lojal25.map(([p]) => fargeFor(p)) }] };

  const partiValg = PARTI.map((p) => ({ id: p, navn: navn(p) }));
  return (
    <>
      {vis.has('nokkeltall') && <>
      <div className="stats kompakt">
        <Stat tall={`${b.serier.byttetPartiBareMellomPartier['2025']} %`} etikett="byttet parti 2021-2025" hint="av dem som stemte ved begge valg" />
        <Stat tall={`${b.serier.inklHjemmesittere['2025']} %`} etikett="endret stemmegivning" hint="medregnet inn og ut av hjemmesitting, rekord" />
        <Stat tall={`${b.fordeling2025.overBlokkgrensen} %`} etikett="krysset blokkgrensen" hint={`${b.fordeling2025.innadIBlokk} % byttet innad i blokken`} />
        <Stat tall={`${b.naarBestemteVelgerne2025.data['Før valgkampen'].bestemtSeg} %`} etikett="hadde bestemt seg før valgkampen" hint="stortingsvalget 2025" />
        <Stat tall={`${D.lokal2023.stemmedeling.alle.data['Alle som stemte i begge valg']} %`} etikett="stemte ulikt lokalt" hint="kommune og fylke, 2023" />
      </div></>}

      {vis.has('strommer') && <Seksjon tittel="Velgerstrømmer fra 2021 til 2025">
        <p className="dempet">Hvor velgerne fra stortingsvalget 2021 stemte i 2025. Venstre side viser partiet i 2021, høyre side partiet i 2025. Hold musen over en strøm for å se andelen. Tallene er fra valgundersøkelsens panel, der de samme velgerne er spurt etter begge valg, så de bygger ikke på hukommelse.</p>
        <Strommer />
        <p className="dempet liten-tekst">Kilde: {KILDE25}, tabell 6.1. Bredden på strømmene er beregnet ved å vekte andelene med partienes resultat og valgdeltakelsen i 2021. Strømmer under 0,15 prosent av velgerne er utelatt. «Stemte ikke» til «Stemte ikke» er ikke med.</p>
        <button className="knapp--stille knapp" onClick={() => setVisTabell(!visTabell)}>{visTabell ? 'Skjul tabellen' : 'Vis hele overgangstabellen'}</button>
        {visTabell && <Matrisetabell m={m} rader={D.overganger2025.rader2021} kolonner={D.overganger2025.kolonner2025} radTekst="2021" kolTekst="2025" />}
      </Seksjon>}

      {vis.has('partiForParti') && <Seksjon tittel="Parti for parti" hoyre={<Segment valg={partiValg} verdi={parti} sett={setParti} etikett="Parti" />}>
        <div className="rutenett-2">
          <Graf spec={hvorGikk} />
          <Graf spec={hvorKom} />
        </div>
      </Seksjon>}

      {vis.has('netto25') && <Seksjon tittel="Netto vinning og tap 2021-2025" hoyre={<Segment valg={partiValg} verdi={nettoParti} sett={setNettoParti} etikett="Parti" />}>
        <p className="dempet">Netto overganger viser hva partiet sitter igjen med når velgere har gått begge veier. Søyler over null betyr at partiet vant velgere fra motparten, søyler under null at det tapte.</p>
        <Graf spec={netto25} />
        <p className="dempet liten-tekst">Panelet fra valgundersøkelsen 2025 (de samme velgerne spurt ved begge valg). Grunnlaget er velgere som stemte ved minst ett av valgene, mens seriene for 1989-2021 bruker alle i panelet. Tallene for 2021-2025 er derfor ikke direkte sammenlignbare med den lange serien og vises for seg.</p>
      </Seksjon>}

      {vis.has('nettoHist') && <Seksjon tittel="Netto vinning og tap ved valgene 1989-2021" hoyre={<Segment valg={partiValg} verdi={nettoParti} sett={setNettoParti} etikett="Parti" />}>
        <p className="dempet">Netto overganger per valgperiode: hva partiet satt igjen med i bytte med hvert av de andre partiene.</p>
        <Graf spec={nettoHist} hoyde={380} />
      </Seksjon>}

      {vis.has('bytte') && <Seksjon tittel="Partibytte over tid">
        <div className="rutenett-2">
          <Graf spec={bytteSpec} />
          <Graf spec={lojal25Spec} />
        </div>
        <Graf spec={gruppeSpec} />
      </Seksjon>}

      {vis.has('sakerTid') && <Seksjon tittel="Sakene som har avgjort valgene, 2005-2025">
        <Graf spec={sakerTidSpec} hoyde={420} />
      </Seksjon>}

      {vis.has('saker25') && <Seksjon tittel="Sakene velgerne stemte på i 2025">
        <Graf spec={sakerSpec} />
        <h3 className="underoverskrift">Viktigste saker etter parti, 2025</h3>
        <div className="tabell-rull">
          <table className="tall-tabell matrise">
            <thead><tr><th>Sak</th>{Object.keys(etterParti).map((p) => <th key={p} className="tall"><i className="prikk" style={{ background: fargeFor(p) }} />{navn(p)}</th>)}</tr></thead>
            <tbody>
              {partiSaker.map((s) => (
                <tr key={s}><td>{s}</td>{Object.keys(etterParti).map((p) => { const v = etterParti[p][s]; return <td key={p} className="tall" style={v ? { background: `rgba(61,153,199,${Math.min(0.85, v / 45)})` } : undefined}>{v ?? ''}</td>; })}</tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="dempet liten-tekst">Prosent av partiets velgere som nevner saken som en av de to viktigste. Kilde: {KILDE25}, tabell 5.4.</p>
      </Seksjon>}

      {vis.has('lokal23') && <>
      <div className="stats kompakt">
        <Stat tall={`${D.lokal2023.stemmedeling.alle.data['Alle som stemte i begge valg']} %`} etikett="stemte ulikt lokalt" hint="kommune og fylke, 2023" />
      </div>
      <Seksjon tittel="Lokalvalget 2023">
        <div className="rutenett-2">
          <Graf spec={lokSpec} />
          <Graf spec={deltSpec} />
        </div>
        <div className="rutenett-2">
          <Graf spec={lojalSpec} />
          <Graf spec={delingSpec} />
        </div>
        <h3 className="underoverskrift">Velgerstrømmer ved kommunevalget 2019 til 2023</h3>
        <Matrisetabell m={lok1923.matrise} rader={Object.keys(lok1923.matrise)} kolonner={lok1923.kolonner2023 || []} radTekst="2019" kolTekst="2023" />
        <p className="dempet liten-tekst">Prosent av partiets velgere i 2019 (hele prosent, radene summerer til omtrent 100). Kilde: {KILDE23}, tabell 1.3.</p>
      </Seksjon>
      </>}

      {vis.has('fakta') && <Seksjon tittel="Viktige funn fra valgforskningen">
        <ul className="funn-liste">
          {D.fakta.map((f) => <li key={f.tekst}>{f.tekst} <span className="dempet liten-tekst">({f.kilde}, s. {f.side})</span></li>)}
        </ul>
        <p className="dempet liten-tekst">Kilder: Valgundersøkelsene fra Institutt for samfunnsforskning og SSB, publisert i {KILDE25} (Cappelen Damm Akademisk), {KILDE23}, Lokalvalgundersøkelsen 2023 (SSB), Velgerundersøkelsen 2021 (SSB Rapporter 2024/27) og Valgforskningsprogrammets faktaark om nettovandringer 1989-2021. Sidetallene viser til PDF-utgavene. SSB oppsummerer valgundersøkelsen 2025 i artikkelen «4 av 10 byttet parti».</p>
      </Seksjon>}
    </>
  );
}

// ---------- Grafer og nøkkeltall som brukes på Sammendrag ----------
/** Nøkkeltall om velgeratferd ved stortingsvalget 2025 (valgundersøkelsen 2025). */
export const VELGER_NOKKEL = {
  byttet: D.byttetParti.serier.byttetPartiBareMellomPartier['2025'],
  inklHjemme: D.byttetParti.serier.inklHjemmesittere['2025'],
  blokk: D.byttetParti.fordeling2025.overBlokkgrensen,
  innadBlokk: D.byttetParti.fordeling2025.innadIBlokk,
  forValgkamp: D.byttetParti.naarBestemteVelgerne2025.data['Før valgkampen'].bestemtSeg,
  kilde: `${KILDE25}, kapittel 6`,
};
const SAK_TID = D.viktigsteSaker2025.tidsserie2005_2025 as unknown as { data: Record<string, Record<string, number>>; N: Record<string, number> };
/** Viktigste saker ved siste valgundersøkelse og endringen fra forrige (samme spørsmål og kategorier, tabell 5.1). */
export function sakSpecs(): { viktig: GrafSpec; endring: GrafSpec; aar: string; forrige: string } {
  const aarene = Object.keys(SAK_TID.N).sort();
  const aar = aarene[aarene.length - 1]; const forrige = aarene[aarene.length - 2];
  const nTekst = (a: string) => SAK_TID.N[a]?.toLocaleString('nb-NO');
  const rader = Object.entries(SAK_TID.data).map(([s, v]) => ({ s, v: v[aar] ?? null, e: v[aar] != null && v[forrige] != null ? v[aar] - v[forrige] : null }));
  const viktig = [...rader].filter((r) => r.v != null && r.v >= 2).sort((a, b) => b.v! - a.v!);
  const endring = [...rader].filter((r) => r.e != null && Math.abs(r.e) >= 1).sort((a, b) => b.e! - a.e!);
  return {
    aar, forrige,
    viktig: {
      id: `velg-sam-saker-${aar}`, tittel: `Velgernes viktigste saker ${aar}`, undertittel: `Prosent som nevner saken som en av de to viktigste for stemmegivningen. N = ${nTekst(aar)}`,
      kilde: `${KILDE25}, tabell 5.1`, datatype: 'valgundersokelse', form: 'liggende', enhet: '%', kategorier: viktig.map((r) => r.s),
      serier: [{ navn: aar, farge: '#3D99C7', data: viktig.map((r) => r.v) }],
      merknad: 'Åpent spørsmål, kodet i faste kategorier. Velgerne kan nevne to saker, så summen er over 100. Saker nevnt av under 2 prosent er utelatt.',
    },
    endring: {
      id: `velg-sam-saker-endring-${aar}`, tittel: `Endring fra ${forrige} til ${aar}`, undertittel: `Prosentpoeng. N = ${nTekst(forrige)} (${forrige}) og ${nTekst(aar)} (${aar})`,
      kilde: `${KILDE25}, tabell 5.1. Egen beregning`, datatype: 'egen', form: 'liggende', enhet: 'pp', kategorier: endring.map((r) => r.s),
      serier: [{ navn: 'Endring', data: endring.map((r) => r.e), fargerPerPunkt: endring.map((r) => (r.e! > 0 ? '#0B6E4F' : '#B3261E')) }],
      merknad: `Samme spørsmål og kategorier i begge valgundersøkelsene. ${(D.viktigsteSaker2025 as unknown as { merknad?: string }).merknad || ""} Endringer under 1 poeng er utelatt.`,
    },
  };
}
/** Partibytte over tid, lojalitet 2021-2025 og partibytte etter gruppe. */
export function atferdSpecs(): { bytte: GrafSpec; lojal: GrafSpec; gruppe: GrafSpec } {
  const b = D.byttetParti; const m = D.overganger2025.matrise;
  const aar = Object.keys(b.serier.byttetPartiBareMellomPartier);
  const lojal = PARTI.map((p) => [p, m[p]?.[p] ?? null] as const).filter(([, v]) => v != null).sort((a, c) => (c[1] as number) - (a[1] as number));
  const gruppe = Object.entries(b.etterGruppe2025.data).filter(([g]) => g !== 'Totalt');
  return {
    bytte: {
      id: 'velg-sam-bytte', tittel: 'Velgervandringer over tid', undertittel: `Prosent av velgerne ved stortingsvalg ${aar[0]}-${aar[aar.length - 1]}`, kilde: `${KILDE25}, figur 6.1`, datatype: 'valgundersokelse', form: 'linje', enhet: '%',
      kategorier: aar, skraEtiketter: true, utenEndeEtikett: true,
      serier: [
        { navn: 'Byttet parti', farge: '#3D99C7', data: aar.map((a) => b.serier.byttetPartiBareMellomPartier[a] ?? null) },
        { navn: 'Endret stemmegivning, inkl. hjemmesitting', farge: '#0B2F6B', data: aar.map((a) => b.serier.inklHjemmesittere[a] ?? null) },
      ],
      merknad: 'Byttet parti: andel av dem som stemte ved begge valg. Inkludert hjemmesitting: også de som gikk inn i eller ut av gruppen som ikke stemte.',
    },
    lojal: {
      id: 'velg-sam-lojal', tittel: 'Velgerlojalitet 2021-2025', undertittel: 'Prosent av partiets velgere i 2021 som stemte på samme parti i 2025', kilde: `${KILDE25}, tabell 6.1`, datatype: 'panel', form: 'stolpe', enhet: '%',
      kategorier: lojal.map(([p]) => navn(p)), serier: [{ navn: 'Stemte samme parti', data: lojal.map(([, v]) => v), fargerPerPunkt: lojal.map(([p]) => fargeFor(p)) }],
      merknad: 'Panel: de samme velgerne spurt etter begge valg, så tallene bygger ikke på hukommelse.',
    },
    gruppe: {
      id: 'velg-sam-gruppe', tittel: 'Hvem byttet parti i 2025?', undertittel: 'Prosent som stemte et annet parti enn i 2021, etter kjønn, alder og utdanning', kilde: `${KILDE25}, tabell 6.3`, datatype: 'valgundersokelse', form: 'liggende', enhet: '%',
      kategorier: gruppe.map(([g]) => g), serier: [{ navn: 'Byttet parti', farge: '#3D99C7', data: gruppe.map(([, v]) => v[0]) }, { navn: 'Over blokkgrensen', farge: '#0B2F6B', data: gruppe.map(([, v]) => v[1]) }],
      merknad: 'Andel av dem som stemte ved begge valg. Undergruppene er små, så forskjeller på noen få poeng er usikre.',
    },
  };
}
/** Viktige funn fra valgforskningen (med side). */
export const VELGER_FAKTA = D.fakta;
