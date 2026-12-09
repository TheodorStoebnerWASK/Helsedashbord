'use client';
// Byggesteiner for fanen Velgerne: felles filter, graf av en SSB-tabell (med nedtrekk for hver dimensjon),
// graf av en rapporttabell (med valg av gruppe eller parti) og en tabellvelger per tema.
import { createContext, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Segment, Chips } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import {
  type Kube, type RapportTabell, type Tabeller, kubeVerdi, dimNavn, kodeMedData, ssbKilde, ssbParti, partiNavn, partiFargeV, erParti,
  tabellSpec, erTidsakse, FARGER, PARTI_REKKE, OMRADER, KILDEKORT,
} from './data';

// ---------- Felles filter ----------
export interface VFilter { partier: string[]; omrade: string; fra: string; til: string; valgtype: 'st' | 'ko' | 'fy' }
const STANDARD: VFilter = { partier: [], omrade: '', fra: '1945', til: '2025', valgtype: 'st' };
const Ctx = createContext<{ f: VFilter; sett: (e: Partial<VFilter>) => void }>({ f: STANDARD, sett: () => {} });
export const useVFilter = () => useContext(Ctx);
export function VFilterTilbyder({ children }: { children: React.ReactNode }) {
  const [f, setF] = useState<VFilter>(STANDARD);
  return <Ctx.Provider value={{ f, sett: (e) => setF((x) => ({ ...x, ...e })) }}>{children}</Ctx.Provider>;
}
const AAR = ['1945', '1949', '1953', '1957', '1961', '1965', '1969', '1973', '1977', '1981', '1985', '1989', '1993', '1997', '2001', '2005', '2009', '2013', '2017', '2021', '2025'];
/** Filterlinje: viser bare filtrene som gjelder for visningen. Valgene gjelder på tvers av underfanene. */
export function FilterLinje({ vis }: { vis: ('partier' | 'omrade' | 'periode' | 'valgtype')[] }) {
  const { f, sett } = useVFilter();
  const aktiv = (f.partier.length ? 1 : 0) + (f.omrade ? 1 : 0) + (f.fra !== '1945' || f.til !== '2025' ? 1 : 0);
  return (
    <div className="velger-filter">
      {vis.includes('valgtype') && <Segment etikett="Valg" verdi={f.valgtype} sett={(v) => sett({ valgtype: v })} valg={[{ id: 'st', navn: 'Stortingsvalg' }, { id: 'ko', navn: 'Kommunestyrevalg' }, { id: 'fy', navn: 'Fylkestingsvalg' }]} />}
      {vis.includes('omrade') && (
        <label className="velger-etikett">Politikkområde
          <select className="sesjonvelger" value={f.omrade} onChange={(e) => sett({ omrade: e.target.value })}>
            <option value="">Alle områder</option>
            {OMRADER.map((o) => <option key={o.id} value={o.id}>{o.navn}</option>)}
          </select>
        </label>
      )}
      {vis.includes('periode') && (
        <span className="velger-etikett">Periode
          <select className="sesjonvelger" value={f.fra} onChange={(e) => sett({ fra: e.target.value })} aria-label="Fra">{AAR.filter((a) => a <= f.til).map((a) => <option key={a}>{a}</option>)}</select>
          <select className="sesjonvelger" value={f.til} onChange={(e) => sett({ til: e.target.value })} aria-label="Til">{AAR.filter((a) => a >= f.fra).map((a) => <option key={a}>{a}</option>)}</select>
        </span>
      )}
      {vis.includes('partier') && <Chips valg={PARTI_REKKE.map((p) => ({ id: p, navn: partiNavn(p) }))} valgt={f.partier} sett={(v) => sett({ partier: v })} farge={partiFargeV} />}
      {aktiv > 0 && <button className="knapp--stille knapp" onClick={() => sett({ partier: [], omrade: '', fra: '1945', til: '2025' })}>Nullstill filtre</button>}
    </div>
  );
}

// ---------- Kompakt flervalg (i stedet for mange filterknapper) ----------
/** Nedtrekk med avkrysning. Brukes når det er mange valg, så grafen ikke drukner i knapper. */
export function Flervalg({ etikett, valg, valgt, sett, farge }: { etikett: string; valg: { id: string; navn: string }[]; valgt: string[]; sett: (v: string[]) => void; farge?: (id: string) => string }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const lukk = (e: MouseEvent) => { if (ref.current?.open && !ref.current.contains(e.target as Node)) ref.current.open = false; };
    document.addEventListener('click', lukk); return () => document.removeEventListener('click', lukk);
  }, []);
  const tekst = valgt.length === 0 ? 'Ingen valgt' : valgt.length <= 2 ? valg.filter((v) => valgt.includes(v.id)).map((v) => v.navn).join(', ') : `${valgt.length} av ${valg.length} valgt`;
  return (
    <details className="flervalg" ref={ref}>
      <summary><span className="flervalg-etikett">{etikett}</span> {tekst}</summary>
      <div className="flervalg-liste" role="group" aria-label={etikett}>
        <div className="flervalg-handling">
          <button type="button" className="lenkeknapp" onClick={() => sett(valg.map((v) => v.id))}>Alle</button>
          <button type="button" className="lenkeknapp" onClick={() => sett([])}>Ingen</button>
        </div>
        {valg.map((v) => (
          <label key={v.id}>
            <input type="checkbox" checked={valgt.includes(v.id)} onChange={() => sett(valgt.includes(v.id) ? valgt.filter((x) => x !== v.id) : [...valgt, v.id])} />
            {farge && <i className="prikk" style={{ background: farge(v.id) }} />}{v.navn}
          </label>
        ))}
      </div>
    </details>
  );
}
const MANGE_VALG = 6;
const stor = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);

// ---------- Graf av en SSB-tabell ----------
const TOTAL = /^(i alt|alle|begge kjønn|hele|sum alle|alder i alt|utdanningsnivå i alt|alle næringer|alle yrker|alle aldre|alle inntektsgrupper|alle kommuner|hele befolkningen|alle typer valg|alle utdanningsnivå)/i;
const standardKode = (k: Kube, dim: string) => {
  const d = k.dims.find((x) => x.kode === dim)!;
  return (d.verdier.find(([, n]) => TOTAL.test(n)) || d.verdier[d.verdier.length - (dim === 'Tid' ? 1 : d.verdier.length)])[0];
};
const erPartiDim = (d: string) => /^PolitParti|^PartiValgliste/.test(d);
export interface KubeValg {
  kube?: Kube; x: string; serie?: string; tittel: string; undertittel?: string; enhet?: string; form?: GrafSpec['form'];
  /** Faste koder (dimensjonen vises ikke som filter) */
  faste?: Record<string, string>; startvalg?: Record<string, string>;
  /** Hvilke serier som vises først når det er mange */
  startSerier?: string[]; merknad?: string; hoyde?: number; byttAkser?: boolean; id: string;
  /** Rekkefølge og etiketter: skjul koder (f.eks. «Uoppgitt») */
  skjulKoder?: string[];
}
export function KubeGraf(p: KubeValg) {
  const { f } = useVFilter();
  const k = p.kube;
  const [valg, setValg] = useState<Record<string, string>>({});
  const [byttet, setByttet] = useState(false);
  const [serieValg, setSerieValg] = useState<string[] | null>(null);
  if (!k) return <p className="dempet liten-tekst">SSB-tallene hentes ved neste dataoppdatering.</p>;
  const x = byttet && p.serie ? p.serie : p.x;
  const serie = byttet && p.serie ? p.x : p.serie;
  const fri = [x, ...(serie ? [serie] : [])];
  const filterDims = k.dims.filter((d) => !fri.includes(d.kode) && !(p.faste && d.kode in p.faste));
  const aktivtValg: Record<string, string> = { ...p.faste };
  for (const d of filterDims) aktivtValg[d.kode] = valg[d.kode] ?? p.startvalg?.[d.kode] ?? standardKode(k, d.kode);
  // Kodene som har data med dette valget
  const iAar = (kode: string, dim: string) => dim !== 'Tid' || ((kode.slice(0, 4) >= f.fra) && (kode.slice(0, 4) <= f.til));
  const partiOk = (kode: string, dim: string) => !erPartiDim(dim) || !f.partier.length || f.partier.includes(ssbParti(kode) || '');
  const skjul = (kode: string) => p.skjulKoder?.includes(kode);
  const xKoder = kodeMedData(k, x, aktivtValg, serie ? [serie] : []).filter((v) => iAar(v.id, x) && partiOk(v.id, x) && !skjul(v.id));
  const alleSerier = serie ? kodeMedData(k, serie, aktivtValg, [x]).filter((v) => iAar(v.id, serie) && partiOk(v.id, serie) && !skjul(v.id)) : [];
  // Partier i dashbordets faste rekkefølge (R til FrP, Andre sist)
  const rekke = (dim: string) => (a: { id: string }, b: { id: string }) => {
    if (!erPartiDim(dim)) return 0;
    const i = (id: string) => { const j = PARTI_REKKE.indexOf(ssbParti(id) || ''); return j < 0 ? 99 : j; };
    return i(a.id) - i(b.id);
  };
  xKoder.sort(rekke(x));
  if (serie) alleSerier.sort(rekke(serie));
  const mange = alleSerier.length > MANGE_VALG;
  const valgteSerier = serie ? (serieValg ?? (p.startSerier?.length && !byttet ? p.startSerier : alleSerier.slice(0, mange ? 5 : 99).map((v) => v.id))).filter((s) => alleSerier.some((v) => v.id === s)) : [];
  const navn = (dim: string, kode: string) => (erPartiDim(dim) || /^PolitParti/.test(dim) ? partiNavn(ssbParti(kode) || dimNavn(k, dim, kode)) : dimNavn(k, dim, kode).replace(/ \(prosent\)$/, ''));
  const farge = (dim: string, kode: string, i: number) => (erPartiDim(dim) || /^PolitParti/.test(dim) ? partiFargeV(ssbParti(kode) || '') : FARGER[i % FARGER.length]);
  const linje = x === 'Tid' && xKoder.length > 2;
  // Hull i tidsserien (f.eks. ulike valgår per valgtype): trekk linjen forbi
  const harHull = linje && !!serie;
  const enkelSerieParti = !serie && erPartiDim(x);
  const spec: GrafSpec = {
    id: `vk-${p.id}-${x}-${serie || ''}-${Object.values(aktivtValg).join('.')}-${valgteSerier.join('.')}-${f.fra}${f.til}${f.partier.join('')}`,
    tittel: p.tittel, undertittel: [p.undertittel, ...filterDims.filter((d) => d.verdier.length > 1 && !/^ContentsCode$/.test(d.kode) || (d.kode === 'ContentsCode' && d.verdier.length > 1)).map((d) => navn(d.kode, aktivtValg[d.kode]))].filter(Boolean).join('. '),
    kilde: ssbKilde(k), datatype: k.type, enhet: p.enhet ?? '%', form: p.form || (linje ? 'linje' : (xKoder.length > 9 || xKoder.some((v) => navn(x, v.id).length > 16)) && !enkelSerieParti ? 'liggende' : 'stolpe'),
    skraEtiketter: linje && (xKoder.length > 14 || (xKoder.length > 6 && xKoder.some((v) => navn(x, v.id).length > 6))),
    utenEndeEtikett: linje && (valgteSerier.length > 3 || valgteSerier.some((v) => navn(serie || '', v).length > 18)),
    kategorier: xKoder.map((v) => navn(x, v.id)),
    serier: serie
      ? valgteSerier.map((s, i) => ({ navn: navn(serie, s), farge: farge(serie, s, i), data: xKoder.map((v) => kubeVerdi(k, { ...aktivtValg, [x]: v.id, [serie]: s })) }))
      : [{ navn: p.tittel, data: xKoder.map((v) => kubeVerdi(k, { ...aktivtValg, [x]: v.id })), ...(enkelSerieParti ? { fargerPerPunkt: xKoder.map((v, i) => farge(x, v.id, i)) } : { farge: '#3D99C7' }) }],
    merknad: p.merknad, kobleHull: harHull,
    desimaler: k.v.some((v) => v != null && !Number.isInteger(v)) ? 1 : undefined,
  };
  const kontroller = (
    <>
      {filterDims.filter((d) => d.verdier.length > 1).map((d) => {
        const alt = kodeMedData(k, d.kode, aktivtValg, fri).filter((v) => !skjul(v.id));
        if (alt.length < 2) return null;
        return alt.length <= 4 && alt.every((a) => a.navn.length < 26)
          ? <Segment key={d.kode} etikett={d.navn[0].toUpperCase() + d.navn.slice(1)} verdi={aktivtValg[d.kode]} sett={(v) => setValg({ ...valg, [d.kode]: v })} valg={alt.map((a) => ({ id: a.id, navn: navn(d.kode, a.id) }))} />
          : <label key={d.kode} className="velger-etikett">{d.navn[0].toUpperCase() + d.navn.slice(1)}
            <select className="sesjonvelger" value={aktivtValg[d.kode]} onChange={(e) => setValg({ ...valg, [d.kode]: e.target.value })}>
              {alt.map((a) => <option key={a.id} value={a.id}>{navn(d.kode, a.id)}</option>)}
            </select></label>;
      })}
      {serie && mange && <Flervalg etikett={stor(k.dims.find((d) => d.kode === serie)?.navn || 'Vis')} valg={alleSerier.map((v) => ({ id: v.id, navn: navn(serie, v.id) }))} valgt={valgteSerier} sett={setSerieValg} farge={erPartiDim(serie) ? (id) => partiFargeV(ssbParti(id) || '') : undefined} />}
      {p.byttAkser && p.serie && <button className="knapp--stille knapp" onClick={() => { setByttet(!byttet); setSerieValg(null); }}>Bytt akser</button>}
    </>
  );
  return <Graf spec={spec} hoyde={p.hoyde} kontroller={kontroller} />;
}

// ---------- Graf av en rapporttabell ----------
export function RapportGraf({ t, hoyde, startRad, startKolonne, startVisning, startRader }: { t?: RapportTabell; hoyde?: number; startRad?: string; startKolonne?: string; startVisning?: 'rad' | 'kolonne'; startRader?: string[] }) {
  const [rad, setRad] = useState(startRad || '');
  const [kolonne, setKolonne] = useState(startKolonne || '');
  const [visning, setVisning] = useState<'rad' | 'kolonne'>(startVisning || 'rad');
  const [rader, setRader] = useState<string[]>(startRader || []);
  const [kolonner, setKolonner] = useState<string[]>(startKolonne ? [startKolonne] : []);
  if (!t) return null;
  const tekst = t.data.flat().some((v) => typeof v === 'string');
  if (tekst) return null;
  const tid = erTidsakse(t.kolonner);
  const partiKol = t.kolonner.filter(erParti).length >= 3;
  // Tidsserier: de fem største radene ved siste måling vises først
  const sisteKol = tid ? t.kolonner.map((k, i) => [k, i] as const).filter(([k]) => /^(1[89]|20)\d\d$/.test(String(k))).pop()?.[1] : undefined;
  const forvalgRader = tid && sisteKol != null && t.rader.length > 6
    ? t.rader.map((r, i) => [r, t.data[i][sisteKol]] as const).filter(([, v]) => typeof v === 'number').sort((a, b) => (b[1] as number) - (a[1] as number)).slice(0, 5).map(([r]) => r)
    : t.rader.slice(0, 8);
  const spec = tabellSpec(t, { rad, kolonne, visning, rader: rader.length ? rader : forvalgRader, kolonner });
  const kontroller = tid ? (
    t.rader.length > MANGE_VALG ? <Flervalg etikett="Vis" valg={t.rader.map((r) => ({ id: r, navn: erParti(r) ? partiNavn(r) : r }))} valgt={rader.length ? rader : forvalgRader} sett={setRader} farge={(id) => (erParti(id) ? partiFargeV(id) : '#7D7A74')} />
      : t.rader.length > 1 ? <Chips valg={t.rader.map((r) => ({ id: r, navn: erParti(r) ? partiNavn(r) : r }))} valgt={rader.length ? rader : forvalgRader} sett={setRader} farge={(id) => (erParti(id) ? partiFargeV(id) : '#7D7A74')} /> : null
  ) : partiKol ? (
    <>
      {t.rader.length > 1 && <Segment etikett="Vis" verdi={visning} sett={setVisning} valg={[{ id: 'rad', navn: 'Hva gruppen stemmer' }, { id: 'kolonne', navn: 'Partiet i gruppene' }]} />}
      {visning === 'rad' && t.rader.length > 1 && <label className="velger-etikett">Gruppe<select className="sesjonvelger" value={rad || t.rader[0]} onChange={(e) => setRad(e.target.value)}>{t.rader.map((r) => <option key={r}>{r}</option>)}</select></label>}
      {visning === 'kolonne' && <label className="velger-etikett">Parti<select className="sesjonvelger" value={kolonne || t.kolonner.find(erParti)} onChange={(e) => setKolonne(e.target.value)}>{t.kolonner.filter(erParti).map((k) => <option key={k} value={k}>{partiNavn(k)}</option>)}</select></label>}
    </>
  ) : t.kolonner.length > 1 ? (
    t.rader.filter(erParti).length >= 3
      ? <label className="velger-etikett">Vis<select className="sesjonvelger" value={kolonner[0] || t.kolonner[0]} onChange={(e) => setKolonner([e.target.value])}>{t.kolonner.map((k) => <option key={k}>{k}</option>)}</select></label>
      : t.kolonner.length > MANGE_VALG ? <Flervalg etikett="Vis" valg={t.kolonner.map((k) => ({ id: k, navn: erParti(k) ? partiNavn(k) : k }))} valgt={kolonner.length ? kolonner : spec.serier.map((x) => t.kolonner.find((k) => k === x.navn || partiNavn(k) === x.navn) || x.navn)} sett={setKolonner} />
      : <Chips valg={t.kolonner.map((k) => ({ id: k, navn: erParti(k) ? partiNavn(k) : k }))} valgt={kolonner.length ? kolonner : spec.serier.map((x) => t.kolonner.find((k) => k === x.navn || partiNavn(k) === x.navn) || x.navn)} sett={setKolonner} />
  ) : null;
  return (
    <div>
      <Graf spec={spec} hoyde={hoyde} kontroller={kontroller} />
      {(t.sporsmal || t.merknad) && (
        <details className="metodeboks liten">
          <summary>Om tallene: {t.nummer} i {KILDEKORT[t.kilde] || t.kilde}</summary>
          {t.sporsmal && <p><strong>Spørsmål:</strong> «{t.sporsmal.replace(/^«|»$/g, '')}»</p>}
          <p><strong>Datatype:</strong> {({ valgundersokelse: 'Valgundersøkelse (tverrsnitt)', panel: 'Panelundersøkelse (de samme velgerne spurt flere ganger)', registerdata: 'Registerdata', valgresultat: 'Faktisk valgresultat', medieanalyse: 'Medieanalyse', egen_beregning_i_rapporten: 'Forskernes beregning i rapporten' } as Record<string, string>)[t.datatype] || t.datatype}. {t.prosentuering === 'rad' ? 'Hver rad summerer til 100.' : t.prosentuering === 'kolonne' ? 'Hver kolonne summerer til 100.' : ''} {t.N ? `N = ${t.N}.` : ''}</p>
          {t.merknad && <p>{t.merknad}</p>}
          <p className="dempet">Originaltittel: {t.originaltittel}. Side {t.trykktSide ?? t.side}.</p>
        </details>
      )}
    </div>
  );
}

/** Velg blant flere rapporttabeller med en nedtrekksliste (i stedet for mange nesten like grafer). */
export function TabellVelger({ tabeller, etikett = 'Velg tabell', start, startRad }: { tabeller: RapportTabell[]; etikett?: string; start?: string; startRad?: (t: RapportTabell) => string | undefined }) {
  const brukbare = useMemo(() => tabeller.filter((t) => !t.data.flat().some((v) => typeof v === 'string') && t.data.flat().some((v) => typeof v === 'number')), [tabeller]);
  // Tabellene lastes etter første visning, så startvalget avgjøres når de finnes
  const [id, setId] = useState<string>();
  const t = brukbare.find((x) => x.id === id) || brukbare.find((x) => x.id === start) || brukbare[0];
  if (!t) return <p className="dempet">Ingen tabeller med dette utvalget.</p>;
  const grupper = [...new Set(brukbare.map((x) => x.kilde))];
  return (
    <div>
      <div className="lokale-filtre">
        <label className="velger-etikett velger-bred">{etikett} ({brukbare.length})
          <select className="sesjonvelger" value={t.id} onChange={(e) => setId(e.target.value)}>
            {grupper.map((g) => <optgroup key={g} label={KILDEKORT[g] || g}>{brukbare.filter((x) => x.kilde === g).map((x) => <option key={x.id} value={x.id}>{x.tittel} ({x.aar.length > 2 ? `${x.aar[0]}-${x.aar[x.aar.length - 1]}` : x.aar.join(', ')})</option>)}</optgroup>)}
          </select>
        </label>
      </div>
      <RapportGraf key={t.id} t={t} startRad={startRad?.(t)} />
    </div>
  );
}

export const finn = (t: Tabeller | null | undefined, id: string) => t?.tabeller.find((x) => x.id === id);
export const medTema = (t: Tabeller | null | undefined, ...tema: string[]) => (t?.tabeller || []).filter((x) => tema.includes(x.tema) && x.kilde !== 'VKS2017');

/** Kort forklaring av datatypene, vises der flere typer brukes side om side. */
export function Datatyper() {
  return (
    <details className="metodeboks">
      <summary>Om tallene: valgresultater, målinger, valgundersøkelser, paneler og egne beregninger</summary>
      <ul className="funn-liste">
        <li><span className="datatype datatype-valgresultat">Valgresultat</span> Faktiske stemmer og mandater (Valgdirektoratet og SSB). Ingen statistisk usikkerhet.</li>
        <li><span className="datatype datatype-maling">Meningsmåling</span> Poll of polls sine samlinger av byråenes målinger. Feilmarginen for en enkeltmåling med 1 000 svar er opptil om lag ±3 prosentpoeng.</li>
        <li><span className="datatype datatype-valgundersokelse">Valgundersøkelse</span> Spørreundersøkelse etter valget (Institutt for samfunnsforskning og SSB), vektet til valgresultatet. Svarene om tidligere stemmegivning bygger på hukommelse.</li>
        <li><span className="datatype datatype-panel">Panelundersøkelse</span> De samme velgerne spurt ved to valg. Viser faktiske overganger, ikke erindring. Panelvandringer og erindringsbaserte vandringer fra målinger blandes ikke.</li>
        <li><span className="datatype datatype-registerdata">Registerdata</span> Valgdeltakelse fra manntallet koblet til SSBs registre (utvalg av velgere).</li>
        <li><span className="datatype datatype-egen">Egen beregning</span> Wergeland Apenes sine beregninger på tallene over, for eksempel endringer og snitt. Metoden står under grafen.</li>
      </ul>
      <p className="dempet liten-tekst">Spørsmål, vekting og kategorier kan endres mellom undersøkelser. Der det har skjedd, står det i merknaden til grafen. Tall fra ulike kilder sammenlignes bare der de er laget på samme måte.</p>
    </details>
  );
}
export { PARTI_REKKE };
