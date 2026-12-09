'use client';
// Fanen Velgerne, tematisk inndelt. Alt innhold fra de gamle underfanene (2025, 2023, over tid) er med, plassert der det hører hjemme.
import { useMemo, useState } from 'react';
import { Seksjon, Segment, Stat } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { PaVelgere, VELGER_NOKKEL, VELGER_FAKTA, sakSpecs, atferdSpecs } from '../Velgere';
import {
  useVelgerTabeller, useVelgerSsb, type Tabeller, type VelgerSsb, type ValgSum, type RapportTabell,
  ssbParti, partiNavn, partiFargeV, PARTI_REKKE, OMRADER, iOmrade, kildeTekst, KILDEKORT, FARGER, SSB_LISENS,
} from './data';
import { KubeGraf, RapportGraf, TabellVelger, FilterLinje, useVFilter, finn, medTema, Datatyper, VFilterTilbyder } from './Visning';

export type VelgerFane = 'sammendrag' | 'vandring' | 'profil' | 'saker' | 'holdning' | 'historikk';

export function Velgerne({ fane }: { fane: VelgerFane }) {
  const { t, feil } = useVelgerTabeller();
  const { s } = useVelgerSsb();
  return (
    <VFilterTilbyder>
      <div className={`velgere velgere-${fane}`}>
      {feil && <p className="dempet">Klarte ikke å laste tabellene fra valgforskningen.</p>}
      {fane === 'sammendrag' && <Sammendrag t={t} s={s} />}
      {fane === 'vandring' && <Vandringer t={t} s={s} />}
      {fane === 'profil' && <Profiler t={t} s={s} />}
      {fane === 'saker' && <Saker t={t} s={s} />}
      {fane === 'holdning' && <Holdninger t={t} s={s} />}
      {fane === 'historikk' && <Historikk t={t} s={s} />}
      <KilderBoks t={t} s={s} />
      </div>
    </VFilterTilbyder>
  );
}
type P = { t: Tabeller | null; s?: VelgerSsb };

// ---------- Valgresultater ----------
const BLOKK_RG = ['A', 'SV', 'Sp', 'R', 'MDG'];
const BLOKK_B = ['H', 'FrP', 'V', 'KrF'];
/** Andel av godkjente stemmer per parti, gruppert til dashbordets partier (resten = Andre). */
function andeler(st: Record<string, number> | undefined) {
  if (!st) return null;
  const sum = Object.values(st).reduce((a, b) => a + b, 0);
  if (!sum) return null;
  const ut: Record<string, number> = {};
  for (const [k, v] of Object.entries(st)) { const p = ssbParti(k) || 'Andre'; ut[p] = (ut[p] || 0) + v; }
  return Object.fromEntries(Object.entries(ut).map(([k, v]) => [k, Math.round((v / sum) * 1000) / 10]));
}
function fyLandAndeler(s?: VelgerSsb) {
  const k = s?.valg.fyLand;
  if (!k) return null;
  const par = k.dims.find((d) => d.kode === 'PolitParti');
  const tid = k.dims.find((d) => d.kode === 'Tid');
  const inn = k.dims.find((d) => d.kode === 'ContentsCode');
  if (!par || !tid || !inn) return null;
  // Tabell 14377 har stemmer med og uten Oslo; bruk tallene med Oslo (bystyrevalget regnes med for hele landet)
  const pros = inn.verdier.find(([kode]) => /prosent/i.test(kode))?.[0];
  const stemmeKode = inn.verdier.find(([kode]) => kode === 'StemmerInklOslo')?.[0] || inn.verdier[0][0];
  const ut: Record<string, Record<string, number>> = {};
  const idx = (pi: number, ii: number, ti: number) => {
    const valg: Record<string, number> = { PolitParti: pi, ContentsCode: ii, Tid: ti };
    return k.dims.reduce((s, d) => s * d.verdier.length + valg[d.kode], 0);
  };
  tid.verdier.forEach(([a], ti) => {
    const stemmer: Record<string, number> = {};
    par.verdier.forEach(([pk], pi) => {
      const ii = inn.verdier.findIndex(([kode]) => kode === (pros || stemmeKode));
      const v = k.v[idx(pi, ii, ti)];
      if (v != null && !/^(00|0|Total|I alt)$/i.test(pk)) stemmer[pk] = v;
    });
    if (Object.keys(stemmer).length) ut[a] = pros ? Object.fromEntries(Object.entries(stemmer).reduce((m, [pk, v]) => { const p = ssbParti(pk) || 'Andre'; m.set(p, Math.round(((m.get(p) || 0) + v) * 10) / 10); return m; }, new Map<string, number>())) : andeler(stemmer)!;
  });
  return ut;
}
function resultatSerie(s: VelgerSsb | undefined, type: 'st' | 'ko' | 'fy') {
  if (!s) return {} as Record<string, Record<string, number>>;
  if (type === 'fy') { const f = fyLandAndeler(s); if (f && Object.keys(f).length) return f; }
  const v: ValgSum | undefined = s.valg[type];
  return Object.fromEntries(Object.entries(v?.aar || {}).map(([a, x]) => [a, andeler(x.land) || {}]).filter(([, x]) => Object.keys(x).length));
}
// Sakene i spørsmålet om sakseierskap (tabell 5.5) og kategoriene i spørsmålet om viktigste sak (tabell 5.1)
const SAK_KOBLING: Record<string, string> = {
  Skatt: 'Skatter og avgifter', Helse: 'Helse', Forsvar: 'Utenriks- og forsvarspolitikk', Miljø: 'Miljø og klima', Innvandring: 'Innvandring',
  Skole: 'Skole og utdanning', Fordeling: 'Sosial utjevning og fattigdom', Familie: 'Barne- og familiepolitikk', Eldre: 'Eldreomsorg og pensjon',
  Distrikt: 'Distriktspolitikk', Samferdsel: 'Samferdsel',
};
const VALGNAVN = { st: 'Stortingsvalg', ko: 'Kommunestyrevalg', fy: 'Fylkestingsvalg' };

// ---------- Sammendrag ----------
/** Lenke fra en graf på forsiden til underfanen med hele analysen. */
function Videre({ til, tekst }: { til: string; tekst: string }) {
  return <a className="velger-videre" href={`#velgere/${til}`}>{tekst} →</a>;
}
function Sammendrag({ t, s }: P) {
  const del = s?.valg.stDeltakelse;
  const delAar = del?.dims.find((d) => d.kode === 'Tid')?.verdier.map(([k]) => k) || [];
  const delSiste = delAar[delAar.length - 1];
  const delVerdi = (a?: string) => (del && a ? del.v[delAar.indexOf(a)] : null);
  const n = VELGER_NOKKEL;
  const saker = sakSpecs();
  const atferd = atferdSpecs();
  const fmtP = (v: number | null | undefined) => (v == null ? '–' : `${String(v).replace('.', ',')} %`);
  // Sakseierskap: et eget spørsmål (hvilket parti har best politikk), holdt atskilt fra viktigheten
  const t55 = finn(t, 'km25-t5.5');
  const viktig = D_SAKER(saker);
  const eierskap = t55 ? t55.kolonner.map((sak, ki) => {
    const eiere = t55.rader.map((p, pi) => [p, t55.data[pi][ki]] as const).filter(([p, v]) => typeof v === 'number' && PARTI_REKKE.includes(p)).sort((x, y) => (y[1] as number) - (x[1] as number));
    const kat = SAK_KOBLING[sak];
    return { sak, kat, viktig: kat ? viktig[kat] ?? null : null, eiere: eiere.slice(0, 2) as (readonly [string, number])[] };
  }).filter((x) => x.eiere.length).sort((x, y) => (y.viktig ?? -1) - (x.viktig ?? -1)).slice(0, 8) : [];
  return (
    <div className="velger-forside">
      <div className="stats kompakt velger-nokkel">
        <Stat tall={fmtP(delVerdi(delSiste))} etikett="valgdeltakelse" hint={`Stortingsvalget ${delSiste || ''}${delVerdi(delAar[delAar.length - 2]) != null ? `, ${delAar[delAar.length - 2]}: ${fmtP(delVerdi(delAar[delAar.length - 2]))}` : ''}. Valgstatistikk (SSB)`} />
        <Stat tall={fmtP(n.byttet)} etikett="byttet parti" hint="2021-2025, av dem som stemte ved begge valg. Valgundersøkelse" />
        <Stat tall={fmtP(n.inklHjemme)} etikett="endret stemmegivning" hint="2021-2025, medregnet inn og ut av hjemmesitting. Valgundersøkelse" />
        <Stat tall={fmtP(n.blokk)} etikett="krysset blokkgrensen" hint={`2021-2025, av dem som stemte ved begge valg (${n.innadBlokk} % byttet innad). Valgundersøkelse`} />
        <Stat tall={fmtP(n.forValgkamp)} etikett="bestemt før valgkampen" hint="Stortingsvalget 2025. Valgundersøkelse" />
      </div>

      <Seksjon tittel="Velgernes politiske prioriteringer" hoyre={<Videre til="vsaker" tekst="Utvikling siden 2005 i Saker og sakseierskap" />}>
        <div className="rutenett-2 velger-par">
          <Graf spec={saker.viktig} hoyde={340} />
          <Graf spec={saker.endring} hoyde={340} />
        </div>
        {eierskap.length > 0 && <div className="velger-eierskap">
          <h3 className="underoverskrift">Hvilket parti har best politikk på saken?</h3>
          <div className="tabell-rull">
            <table className="pa-tabell velger-eier-tabell">
              <thead><tr><th>Sak</th><th className="tall">Viktig {saker.aar}</th><th>Best politikk</th><th>Nest flest</th></tr></thead>
              <tbody>{eierskap.map((x) => (
                <tr key={x.sak}>
                  <td>{x.kat || x.sak}</td>
                  <td className="tall">{x.viktig != null ? `${x.viktig} %` : '–'}</td>
                  {x.eiere.map(([p, v], i) => <td key={i}><i className="prikk" style={{ background: partiFargeV(p) }} />{partiNavn(p)} <span className="dempet">{v} %</span></td>)}
                  {x.eiere.length < 2 && <td />}
                </tr>))}
              </tbody>
            </table>
          </div>
          <p className="dempet liten-tekst">To ulike spørsmål i valgundersøkelsen {saker.aar}: hvilke saker som var viktigst for egen stemmegivning (tabell 5.1), og hvilket parti velgerne mener har best politikk på saken (tabell 5.5, prosent av alle, «ingen/vet ikke» holdt utenfor). Kategoriene i de to spørsmålene er ikke helt like.</p>
        </div>}
      </Seksjon>

      <Seksjon tittel="Velgeratferd">
        <div className="rutenett-2 velger-par">
          <div><Graf spec={atferd.bytte} hoyde={300} /><Videre til="vvandring" tekst="Velgervandringer" /></div>
          <div><KubeGraf id="sam-delt" kube={s?.kuber['deltakelse-valgtype']} x="Tid" serie="Valgtype" startSerier={['2', '1']} faste={{ Kjonn: '0' }} tittel="Valgdeltakelse" undertittel="Prosent av de stemmeberettigede" startvalg={{}} hoyde={300} /><Videre til="vhistorikk" tekst="Valghistorikk" /></div>
        </div>
        <div className="rutenett-2 velger-par">
          <div><Graf spec={atferd.lojal} hoyde={300} /><Videre til="vvandring" tekst="Hvor velgerne gikk, parti for parti" /></div>
          <div><KubeGraf id="sam-tillit" kube={s?.kuber.tillit} x="Tid" serie="InstitusjonOff" startSerier={['04', '02', '03', '06']} faste={{ ContentsCode: 'HoyTillit', Alder: '999', Kjonn: '0', Stemt: '0' }} skjulKoder={['AntallPers']} tittel="Høy tillit til politiske institusjoner" undertittel="Prosent med høy tillit" hoyde={300} /><Videre til="vholdning" tekst="Holdninger og tillit" /></div>
        </div>
      </Seksjon>

      <Seksjon tittel="Demografiske forskjeller">
        <div className="rutenett-2 velger-par">
          <div><KubeGraf id="sam-delt-alder" kube={s?.kuber['deltakelse-kjonn-alder']} x="Alder" serie="Kjonn" skjulKoder={['0']} tittel="Valgdeltakelse etter alder og kjønn" undertittel="Prosent av de stemmeberettigede" hoyde={400} /><Videre til="vprofil" tekst="Velgerprofiler" /></div>
          <div><Graf spec={atferd.gruppe} hoyde={400} /><Videre til="vprofil" tekst="Partivalg etter bakgrunn" /></div>
        </div>
      </Seksjon>

      <details className="metodeboks">
        <summary>Funn fra valgforskningen ({VELGER_FAKTA.length})</summary>
        <ul className="funn-liste">{VELGER_FAKTA.map((f) => <li key={f.tekst}>{f.tekst} <span className="dempet liten-tekst">({f.kilde}, s. {f.side})</span></li>)}</ul>
      </details>
    </div>
  );
}
/** Viktighet per kategori ved siste valgundersøkelse (fra grafen, så tallene er de samme). */
function D_SAKER(x: ReturnType<typeof sakSpecs>) {
  return Object.fromEntries(x.viktig.kategorier.map((k, i) => [k, x.viktig.serier[0].data[i]])) as Record<string, number | null>;
}

// ---------- Velgervandringer ----------
function Vandringer({ t, s }: P) {
  const [periode, setPeriode] = useState<'stortinget' | 'lokal'>('stortinget');
  return (
    <>
      <Segment etikett="Valg" verdi={periode} sett={setPeriode} valg={[{ id: 'stortinget', navn: 'Stortingsvalg' }, { id: 'lokal', navn: 'Lokalvalg 2019-2023' }]} />
      {periode === 'stortinget' ? <>
        <PaVelgere deler={['strommer', 'partiForParti']} />
        <Seksjon tittel="Hvor kom velgerne fra, og hvor gikk de? SSB-tallene">
          <p className="dempet">SSB publiserer de samme overgangene fra valgundersøkelsen. Velg parti i filteret over grafen.</p>
          <div className="rutenett-2">
            <KubeGraf id="vv-kom" kube={s?.kuber['kom-fra']} x="PolitPartiForrige" tittel="Hvor kom partiets velgere fra" undertittel="Prosent av partiets velgere, stemmegivning ved forrige valg" skjulKoder={['F00']} />
            <KubeGraf id="vv-gikk" kube={s?.kuber['gikk-til']} x="PolitPartiNeste" tittel="Hvor gikk partiets velgere" undertittel="Prosent av partiets velgere, stemmegivning ved neste valg" skjulKoder={['T00']} />
          </div>
        </Seksjon>
        <PaVelgere deler={['netto25', 'nettoHist', 'bytte']} />
        <Seksjon tittel="Mobilisering, beslutningstidspunkt og taktisk stemmegivning">
          <div className="rutenett-2">
            <RapportGraf t={finn(t, 'km25-f16.4')} />
            <RapportGraf t={finn(t, 'km25-f6.4')} />
          </div>
          <div className="rutenett-2">
            <RapportGraf t={finn(t, 'km25-f6.2')} />
            <RapportGraf t={finn(t, 'km25-f6.1')} />
          </div>
          <TabellVelger etikett="Flere tabeller om velgervandringer" tabeller={medTema(t, 'vandring', 'lojalitet', 'beslutningstidspunkt', 'taktisk').filter((x) => !['km25-f16.4', 'km25-f6.4', 'km25-f6.2', 'km25-f6.1'].includes(x.id))} />
        </Seksjon>
      </> : <PaVelgere deler={['lokal23']} />}
    </>
  );
}

// ---------- Velgerprofiler ----------
const PROFILER = [
  { id: 'parti-kjonn', navn: 'Kjønn', dim: 'Kjonn' },
  { id: 'parti-alder', navn: 'Alder', dim: 'Alder' },
  { id: 'parti-kjonn-alder', navn: 'Kjønn og alder', dim: 'Alder' },
  { id: 'parti-utdanning', navn: 'Utdanning', dim: 'UtdanNivaa' },
  { id: 'parti-inntekt', navn: 'Inntekt', dim: 'BruttoInnte' },
  { id: 'parti-arbeid', navn: 'Arbeidsstatus', dim: 'ArbStyrkStatus' },
  { id: 'parti-yrke-sektor', navn: 'Offentlig og privat sektor', dim: 'Sektor710' },
  { id: 'parti-yrke-sektor:Yrke', navn: 'Yrke', dim: 'Yrke' },
  { id: 'parti-yrke-sektor:NACE2007', navn: 'Næring', dim: 'NACE2007' },
  { id: 'parti-innvandring', navn: 'Innvandringsbakgrunn', dim: 'InnvandrLandbakgr' },
];
function Profiler({ t, s }: P) {
  const [p, setP] = useState(PROFILER[1].id);
  const [modus, setModus] = useState<'gruppe' | 'tid' | 'sammenlign'>('gruppe');
  const prof = PROFILER.find((x) => x.id === p)!;
  const kube = s?.kuber[prof.id.split(':')[0]];
  // Dimensjoner i samme tabell som ikke er valgt, låses til totalen
  const faste: Record<string, string> = {};
  if (prof.id.startsWith('parti-yrke-sektor')) for (const d of ['Sektor710', 'NACE2007', 'Yrke']) if (d !== prof.dim) faste[d] = d === 'Sektor710' ? 'ALLE' : d === 'NACE2007' ? '00-99' : (kube?.dims.find((x) => x.kode === 'Yrke')?.verdier.find(([, n]) => /alle|i alt/i.test(n))?.[0] || '');
  const merknad = 'Valgundersøkelsen (ISF og SSB). Andelen i gruppen som stemte på partiet. Utvalget i undergrupper kan være lite, så små forskjeller bør tolkes varsomt.';
  return (
    <>
      <FilterLinje vis={['partier']} />
      <Seksjon tittel="Partivalg etter bakgrunn" hoyre={
        <label className="velger-etikett">Bakgrunn
          <select className="sesjonvelger" value={p} onChange={(e) => setP(e.target.value)}>{PROFILER.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select>
        </label>
      }>
        <Segment etikett="Visning" verdi={modus} sett={setModus} valg={[{ id: 'gruppe', navn: 'Hva gruppen stemmer' }, { id: 'tid', navn: 'Partiet over tid' }, { id: 'sammenlign', navn: 'Sammenlign valg' }]} />
        <p className="dempet liten-tekst">{modus === 'gruppe' ? 'Partifordelingen i én gruppe ved ett valg.' : modus === 'tid' ? 'Ett partis oppslutning i hver gruppe, valg for valg.' : 'Ett partis oppslutning i gruppene, ett valg mot et annet (for eksempel Høyre 2021 mot 2025).'}</p>
        {modus === 'gruppe' && <KubeGraf key={`g${p}`} id={`pr-g-${p}`} kube={kube} x="PolitParti" tittel={`Partivalg etter ${prof.navn.toLowerCase()}`} undertittel="Prosent" faste={faste} merknad={merknad} />}
        {modus === 'tid' && <KubeGraf key={`t${p}`} id={`pr-t-${p}`} kube={kube} x="Tid" serie={prof.dim} startvalg={{ PolitParti: '03' }} faste={faste} tittel={`Oppslutning etter ${prof.navn.toLowerCase()}`} undertittel="Prosent" merknad={merknad} />}
        {modus === 'sammenlign' && <KubeGraf key={`s${p}`} id={`pr-s-${p}`} kube={kube} x={prof.dim} serie="Tid" startvalg={{ PolitParti: '03' }} faste={faste} startSerier={['2021', '2025']} tittel={`Oppslutning etter ${prof.navn.toLowerCase()}, valg mot valg`} undertittel="Prosent" merknad={merknad} />}
      </Seksjon>
      <Seksjon tittel="Partienes velgergrunnlag: hvem er velgerne?">
        <p className="dempet">Sammensetningen av partiets velgere (for eksempel hvor stor andel som er under 30 år). SSB publiserer slike partiprofiler for lokalvalgene; for stortingsvalget 2025 kommer tallene fra valgforskningen.</p>
        <div className="rutenett-2">
          <KubeGraf id="pr-lokprofil" kube={s?.kuber['lokal-partiprofil']} x="PolitParti" tittel="Partiprofiler ved lokalvalg" undertittel="Prosent av partiets velgere" startvalg={{ Alder: '25-44' }} merknad="Lokalvalgundersøkelsen (SSB). Kolonnene for hvert parti summerer til 100 innenfor hver bakgrunnsvariabel." />
          <TabellVelger etikett="Velgerprofiler i valgforskningen" tabeller={medTema(t, 'profil')} />
        </div>
      </Seksjon>
      <Seksjon tittel="Kjønnsgap, unge velgere og utdanning over tid">
        <div className="rutenett-2">
          <KubeGraf id="pr-kjonn" kube={s?.kuber['parti-kjonn']} x="Tid" serie="Kjonn" startvalg={{ PolitParti: '02' }} skjulKoder={['0']} tittel="Kjønnsforskjeller i partivalg 1969-2025" undertittel="Prosent av menn og kvinner som stemte på partiet" merknad={merknad} />
          <KubeGraf id="pr-unge" kube={s?.kuber['parti-kjonn-alder']} x="Tid" serie="PolitParti" faste={{ Kjonn: '0' }} startvalg={{ Alder: '18-34' }} startSerier={['01', '03', '02', '06', '55']} tittel="Partivalg i aldersgrupper 1997-2025" undertittel="Prosent" merknad={merknad} />
        </div>
        <div className="rutenett-2">
          <KubeGraf id="pr-utd" kube={s?.kuber['parti-utdanning']} x="Tid" serie="UtdanNivaa" faste={{ Kjonn: '0' }} startvalg={{ PolitParti: '03' }} tittel="Partivalg etter utdanning 1997-2025" undertittel="Prosent" merknad={merknad} />
          <TabellVelger etikett="Kjønnsgap i valgforskningen" tabeller={medTema(t, 'kjonnsgap')} />
        </div>
      </Seksjon>
    </>
  );
}

// ---------- Saker og sakseierskap ----------
function Saker({ t, s }: P) {
  const { f } = useVFilter();
  const o = OMRADER.find((x) => x.id === f.omrade);
  const nokkel = t?.saksnokkel || {};
  const t51 = finn(t, 'km25-t5.1');
  const t55 = finn(t, 'km25-t5.5');
  const t55e = finn(t, 'km25-t5.5-endring');
  const radIOmr = (tab?: RapportTabell) => (tab ? tab.rader.filter((r) => iOmrade(r, f.omrade, nokkel)) : []);
  const kolIOmr = (tab?: RapportTabell) => (tab ? tab.kolonner.filter((k) => iOmrade(k, f.omrade, nokkel)) : []);
  // Sammenstilling: hvor viktig er saken, og hvilket parti eier den?
  const sammenstilling = useMemo(() => {
    if (!t51 || !t55) return [];
    const i25 = t51.kolonner.indexOf('2025');
    const i21 = t51.kolonner.indexOf('2021');
    return t55.kolonner.map((sak, ki) => {
      const rad = t51.rader.find((r) => r === SAK_KOBLING[sak]) || t51.rader.find((r) => r.toLowerCase().startsWith(sak.toLowerCase()));
      const ri = rad ? t51.rader.indexOf(rad) : -1;
      const eiere = t55.rader.map((p, pi) => [p, t55.data[pi][ki]] as const).filter(([p, v]) => typeof v === 'number' && PARTI_REKKE.includes(p)).sort((a, b) => (b[1] as number) - (a[1] as number));
      const [eier, andel] = eiere[0] || ['', null];
      const ei = t55e ? t55e.rader.indexOf(eier) : -1;
      const endring = ei >= 0 ? t55e!.data[ei][t55e!.kolonner.indexOf(sak)] : null;
      return { sak, rad, viktig25: ri >= 0 ? t51.data[ri][i25] : null, viktig21: ri >= 0 ? t51.data[ri][i21] : null, eier, andel, nr2: eiere[1], endring };
    }).filter((x) => iOmrade(x.sak, f.omrade, nokkel));
  }, [t51, t55, t55e, f.omrade, nokkel]);
  const holdninger = finn(t, 'km25-t3.V2');
  const holdSpec: GrafSpec | null = useMemo(() => {
    if (!holdninger || !f.omrade) return null;
    const rader = holdninger.rader.filter((r) => iOmrade(r, f.omrade, nokkel));
    if (!rader.length) return null;
    const k25 = holdninger.kolonner.indexOf('Opinionsbalanse 2025');
    const k21 = holdninger.kolonner.indexOf('Opinionsbalanse 2021');
    const tall = (v: unknown) => (typeof v === 'number' ? v : null);
    return {
      id: `hold-${f.omrade}`, tittel: `Holdninger: ${o?.navn}`, undertittel: 'Opinionsbalanse: andel enig minus andel uenig, prosentpoeng', kilde: kildeTekst(holdninger), datatype: 'valgundersokelse', enhet: 'pp', form: 'liggende',
      kategorier: rader.map((r) => (r.length > 70 ? `${r.slice(0, 68)}…` : r)),
      serier: [{ navn: '2025', farge: '#0A0A0A', data: rader.map((r) => tall(holdninger.data[holdninger.rader.indexOf(r)][k25])) }, { navn: '2021', farge: '#3D99C7', data: rader.map((r) => tall(holdninger.data[holdninger.rader.indexOf(r)][k21])) }],
      merknad: 'Over null: flere er enige enn uenige i påstanden.',
    };
  }, [holdninger, f.omrade, o, nokkel]);
  const relevante = (t?.tabeller || []).filter((x) => f.omrade && x.politikkomrader.includes(f.omrade) && !['km25-t5.1', 'km25-t5.4', 'km25-t5.5', 'km25-t5.5-endring', 'km25-t3.V2'].includes(x.id) && x.kilde !== 'VKS2017');
  const ssbSaker = o?.ssb?.length ? o.ssb : undefined;
  return (
    <>
      <FilterLinje vis={['omrade']} />
      {o && <p className="ingress-liten">Viser tallene for <strong>{o.navn.toLowerCase()}</strong>: hvor viktig saken er for velgerne, hvilke partier som eier den, og hva velgerne mener.</p>}
      <Seksjon tittel="Velgernes viktigste saker over tid">
        <div className="rutenett-2">
          {t51 && <RapportGraf key={`51${f.omrade}`} t={t51} startVisning="rad" startRader={f.omrade && radIOmr(t51).length ? radIOmr(t51) : undefined} />}
          <KubeGraf key={`ssb${f.omrade}`} id="sak-ssb" kube={s?.kuber['viktigste-saker']} x="Tid" serie="ViktigsteSak" startSerier={ssbSaker || ['01', '07', '04', '05', '09']} tittel="Viktigste saker 1997-2025 (SSB)" undertittel="Prosent som nevner saken" merknad="Valgundersøkelsen. Velgerne kan nevne flere saker, så summen er over 100." />
        </div>
        <TabellVelger key={`sak${f.omrade}`} etikett="Viktigste sak etter parti og valg" tabeller={medTema(t, 'saker').filter((x) => !f.omrade || x.politikkomrader.includes(f.omrade))} start="km25-t5.4" startRad={(x) => (f.omrade ? radIOmr(x)[0] : undefined)} />
      </Seksjon>
      <PaVelgere deler={['saker25']} />
      <Seksjon tittel="Sakseierskap: hvilket parti har best politikk på saken?">
        <p className="dempet">Andelen velgere som mener partiet har best politikk på området. Endringen viser utviklingen fra 2021.</p>
        <div className="rutenett-2">
          {t55 && <RapportGraf key={`55${f.omrade}`} t={{ ...t55, kolonner: t55.kolonner, data: t55.data }} startKolonne={kolIOmr(t55)[0]} />}
          {t55e && <RapportGraf key={`55e${f.omrade}`} t={t55e} startKolonne={kolIOmr(t55e)[0]} />}
        </div>
        {sammenstilling.length > 0 && <>
          <h3 className="underoverskrift">Viktighet og eierskap, 2025</h3>
          <div className="tabell-rull">
            <table className="tall-tabell">
              <thead><tr><th>Sak</th><th className="tall">Viktig 2025</th><th className="tall">Viktig 2021</th><th>Eier saken</th><th className="tall">Andel</th><th className="tall">Endring fra 2021</th><th>Nest størst</th></tr></thead>
              <tbody>{sammenstilling.map((x) => (
                <tr key={x.sak}>
                  <td>{x.sak}{x.rad && x.rad !== x.sak ? <span className="dempet liten-tekst"> ({x.rad})</span> : null}</td>
                  <td className="tall">{x.viktig25 ?? '–'}</td><td className="tall">{x.viktig21 ?? '–'}</td>
                  <td><i className="prikk" style={{ background: partiFargeV(x.eier) }} />{partiNavn(x.eier)}</td>
                  <td className="tall">{x.andel ?? '–'}</td>
                  <td className={`tall ${typeof x.endring === 'number' ? (x.endring > 0 ? 'opp' : x.endring < 0 ? 'ned' : '') : ''}`}>{typeof x.endring === 'number' ? `${x.endring > 0 ? '+' : ''}${x.endring}` : '–'}</td>
                  <td>{x.nr2 ? `${partiNavn(x.nr2[0])} (${x.nr2[1]})` : ''}</td>
                </tr>))}
              </tbody>
            </table>
          </div>
          <p className="dempet liten-tekst">Viktighet: prosent som nevner saken blant de viktigste (tabell 5.1). Eierskap: prosent som mener partiet har best politikk (tabell 5.5 og endringen i 5.5). Kategoriene i de to spørsmålene er ikke helt like; navnet i parentes er kategorien i spørsmålet om viktigste sak. Forsvar sammenlignes med utenriks- og forsvarspolitikk samlet. «Ingen/vet ikke» er holdt utenfor eierskapet. Kilde: {KILDEKORT.KM2025}.</p>
        </>}
        <TabellVelger etikett="Flere tabeller om sakseierskap" tabeller={medTema(t, 'sakseierskap').filter((x) => !['km25-t5.5', 'km25-t5.5-endring'].includes(x.id))} />
      </Seksjon>
      <Seksjon tittel="Velgernes og medienes dagsorden">
        <p className="dempet">Hva mediene skrev om i valgkampen, sammenlignet med hva velgerne sa var viktig. Medieanalysen måler andel setninger om temaet, ikke hvor viktig temaet var for valget.</p>
        <div className="rutenett-2">
          <RapportGraf t={finn(t, 'km25-t4.1')} />
          <TabellVelger etikett="Flere tabeller om mediedagsorden" tabeller={medTema(t, 'mediedagsorden').filter((x) => !['km25-t4.1', 'km25-t13.1'].includes(x.id))} />
        </div>
        <RangTabell t={finn(t, 'km25-t13.1')} omrade={f.omrade} nokkel={nokkel} />
      </Seksjon>
      {holdSpec && <Seksjon tittel={`Hva mener velgerne om ${o?.navn.toLowerCase()}?`}><Graf spec={holdSpec} hoyde={Math.max(220, holdSpec.kategorier.length * 44 + 60)} /></Seksjon>}
      {relevante.length > 0 && <Seksjon tittel={`Alle tabeller om ${o?.navn.toLowerCase()}`}><TabellVelger key={f.omrade} etikett="Tabell" tabeller={relevante} /></Seksjon>}
      {radIOmr(t51).length === 0 && f.omrade && <p className="dempet">Saken er ikke en egen kategori i spørsmålet om viktigste sak.</p>}
    </>
  );
}
function RangTabell({ t, omrade, nokkel }: { t?: RapportTabell; omrade: string; nokkel: Record<string, string> }) {
  if (!t) return null;
  return (
    <figure className="graf">
      <figcaption className="graf-hode"><div><span className="datatype datatype-medieanalyse">Medieanalyse og valgundersøkelse</span><h3>{t.tittel}</h3><p className="dempet">Rangering, 1 = mest omtalt eller viktigst</p></div></figcaption>
      <div className="tabell-rull">
        <table className="tall-tabell">
          <thead><tr><th>Tema</th>{t.kolonner.map((k) => <th key={k} className="tall">{k}</th>)}</tr></thead>
          <tbody>{t.rader.map((r, i) => <tr key={r} className={omrade && iOmrade(r, omrade, nokkel) ? 'rad-uthevet' : ''}><td>{r}</td>{t.data[i].map((v, j) => <td key={j} className="tall">{v ?? '–'}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <p className="dempet liten-tekst">Kilde: {kildeTekst(t)}.</p>
    </figure>
  );
}

// ---------- Holdninger og tillit ----------
function Holdninger({ t, s }: P) {
  const { f } = useVFilter();
  const hold = medTema(t, 'holdninger').filter((x) => !f.omrade || x.politikkomrader.includes(f.omrade));
  return (
    <>
      <Seksjon tittel="Venstre og høyre, skillelinjer og polarisering">
        <div className="rutenett-2">
          <TabellVelger etikett="Ideologi" tabeller={medTema(t, 'ideologi')} />
          <TabellVelger etikett="Polarisering" tabeller={medTema(t, 'polarisering')} />
        </div>
        <FilterLinje vis={['omrade']} />
        <TabellVelger key={f.omrade} etikett="Holdninger til politiske spørsmål" tabeller={hold} />
      </Seksjon>
      <Seksjon tittel="Tillit til politikere og institusjoner">
        <KubeGraf id="ht-tillit" kube={s?.kuber.tillit} x="Tid" serie="InstitusjonOff" startSerier={['04', '02', '03', '06', '01']} faste={{}} startvalg={{ ContentsCode: 'HoyTillit', Alder: '999', Kjonn: '0', Stemt: '0' }} skjulKoder={['AntallPers']} tittel="Tillit til politiske institusjoner 2005-2025" undertittel="Prosent" merknad="Valgundersøkelsen (SSB). Velg høy eller lav tillit, og grupper i filtrene." />
        <div className="rutenett-2">
          <TabellVelger etikett="Tillit i valgforskningen" tabeller={medTema(t, 'tillit')} />
          <TabellVelger etikett="Demokrati og tilfredshet" tabeller={medTema(t, 'demokrati')} />
        </div>
      </Seksjon>
      <Seksjon tittel="Regjeringspreferanser, politisk interesse og mediebruk">
        <div className="rutenett-2">
          <TabellVelger etikett="Regjering" tabeller={medTema(t, 'regjering')} />
          <TabellVelger etikett="Politisk interesse" tabeller={medTema(t, 'interesse')} />
        </div>
        <TabellVelger etikett="Mediebruk" tabeller={medTema(t, 'medier')} />
        <TabellVelger etikett="Andre spørsmål" tabeller={medTema(t, 'annet')} />
      </Seksjon>
    </>
  );
}

// ---------- Valghistorikk ----------
function Historikk({ t, s }: P) {
  const { f } = useVFilter();
  const [aar, setAar] = useState('');
  const res = resultatSerie(s, f.valgtype);
  const alleAar = Object.keys(res).sort().filter((a) => a >= f.fra && a <= f.til);
  const partier = (f.partier.length ? f.partier : [...PARTI_REKKE, 'Andre']).filter((p) => alleAar.some((a) => res[a]?.[p]));
  const resSpec: GrafSpec = {
    id: `vh-res-${f.valgtype}-${f.fra}${f.til}${partier.join('')}`, tittel: `${VALGNAVN[f.valgtype]}: oppslutning ${alleAar[0] || ''}-${alleAar[alleAar.length - 1] || ''}`, undertittel: 'Prosent av godkjente stemmer, hele landet',
    kilde: `SSB, statistikkbanken, tabell ${f.valgtype === 'st' ? '08092' : f.valgtype === 'ko' ? '01180' : '14377 og 01181'}`, datatype: 'valgresultat', enhet: '%', form: 'linje', desimaler: 1,
    kategorier: alleAar, serier: partier.map((p) => ({ navn: partiNavn(p), farge: partiFargeV(p), data: alleAar.map((a) => res[a]?.[p] ?? null) })),
    merknad: 'Rødt inkluderer Rød Valgallianse. Felleslister og små partier er med i «Andre».' + (f.valgtype === 'ko' ? ' Andelene er summert fra kommunene.' : ''),
  };
  // Mandater og blokker
  const mand = s?.valg.stMandater || {};
  const mAar = Object.keys(mand).sort().filter((a) => a >= f.fra && a <= f.til);
  const mPartier = (rad: Record<string, number>) => Object.entries(rad).reduce((m, [k, v]) => { const p = ssbParti(k) || 'Andre'; m[p] = (m[p] || 0) + v; return m; }, {} as Record<string, number>);
  const mandSpec: GrafSpec = {
    id: `vh-mand-${f.fra}${f.til}`, tittel: 'Mandater på Stortinget', undertittel: 'Antall representanter per parti', kilde: 'SSB, statistikkbanken, tabell 08219', datatype: 'valgresultat', enhet: 'mandater', form: 'stolpe', stablet: true,
    kategorier: mAar, serier: [...PARTI_REKKE, 'Andre'].map((p) => ({ navn: partiNavn(p), farge: partiFargeV(p), data: mAar.map((a) => mPartier(mand[a])[p] ?? null) })).filter((x) => x.data.some((v) => v)),
  };
  const blokkRader = mAar.map((a) => {
    const m = mPartier(mand[a]);
    const sum = Object.values(m).reduce((x, y) => x + y, 0);
    const rg = BLOKK_RG.reduce((x, p) => x + (m[p] || 0), 0);
    const b = BLOKK_B.reduce((x, p) => x + (m[p] || 0), 0);
    return { a, sum, rg, b, flertall: Math.floor(sum / 2) + 1 };
  });
  const blokkSpec: GrafSpec = {
    id: `vh-blokk-${f.fra}${f.til}`, tittel: 'Mandater etter dagens blokker', undertittel: 'Rødgrønne: A, SV, Sp, R, MDG. Borgerlige: H, FrP, V, KrF', kilde: 'SSB, statistikkbanken, tabell 08219', datatype: 'egen', enhet: 'mandater', form: 'linje',
    kategorier: blokkRader.map((x) => x.a), serier: [{ navn: 'Rødgrønne', farge: '#E5402A', data: blokkRader.map((x) => x.rg) }, { navn: 'Borgerlige', farge: '#0B2F6B', data: blokkRader.map((x) => x.b) }, { navn: 'Flertall', farge: '#7D7A74', data: blokkRader.map((x) => x.flertall) }],
    merknad: 'Wergeland Apenes sin summering av SSBs mandattall. Blokkene er dagens. Senterpartiet var del av borgerlige regjeringer før 2005, så summene før 2005 viser ikke datidens regjeringsalternativer. Antall mandater var 150 til 1973, 155 til 1985, 157 i 1985, 165 til 2005 og 169 fra 2005.',
  };
  // Geografi
  const v: ValgSum | undefined = f.valgtype === 'st' ? s?.valg.st : f.valgtype === 'ko' ? s?.valg.ko : s?.valg.fy;
  const geoAar = Object.keys(v?.aar || {}).sort();
  const valgtAar = aar && geoAar.includes(aar) ? aar : geoAar[geoAar.length - 1];
  const fylker = Object.entries(v?.aar[valgtAar]?.fylker || {}).map(([fk, st]) => ({ fk, navn: s?.fylkesnavn?.[fk] || fk, a: andeler(st) || {} })).sort((x, y) => x.navn.localeCompare(y.navn, 'nb'));
  const geoPartier = (f.partier.length ? f.partier : PARTI_REKKE).filter((p) => fylker.some((x) => x.a[p]));
  // Valgtyper side om side for ett parti
  const [sammenParti, setSammenParti] = useState('A');
  const st = resultatSerie(s, 'st'); const ko = resultatSerie(s, 'ko'); const fy = resultatSerie(s, 'fy');
  const typeAar = [...new Set([...Object.keys(st), ...Object.keys(ko), ...Object.keys(fy)])].sort().filter((a) => a >= Math.max(1975, +f.fra).toString() && a <= f.til);
  const typeSpec: GrafSpec = {
    id: `vh-typer-${sammenParti}-${f.fra}${f.til}`, tittel: `${partiNavn(sammenParti)}: storting, fylke og kommune`, undertittel: 'Prosent av godkjente stemmer, hele landet', kilde: 'SSB, statistikkbanken, tabell 08092, 01180, 14377', datatype: 'valgresultat', enhet: '%', form: 'linje', desimaler: 1,
    kategorier: typeAar, serier: [
      { navn: 'Stortingsvalg', farge: '#0A0A0A', data: typeAar.map((a) => st[a]?.[sammenParti] ?? null) },
      { navn: 'Fylkestingsvalg', farge: '#3D99C7', data: typeAar.map((a) => fy[a]?.[sammenParti] ?? null) },
      { navn: 'Kommunestyrevalg', farge: '#E5402A', data: typeAar.map((a) => ko[a]?.[sammenParti] ?? null) },
    ],
    merknad: 'Stortingsvalg og lokalvalg holdes annethvert år, så linjene har punkter i ulike år.',
    kobleHull: true,
  };
  const ingenData = !s || !Object.keys(res).length;
  return (
    <>
      <FilterLinje vis={['valgtype', 'periode', 'partier']} />
      {ingenData && <p className="dempet">Valgresultatene fra SSB lastes inn ved neste dataoppdatering.</p>}
      <Seksjon tittel="Resultater over tid"><Graf spec={resSpec} hoyde={380} /></Seksjon>
      {f.valgtype === 'st' && mAar.length > 0 && <Seksjon tittel="Mandater og blokker">
        <div className="rutenett-2"><Graf spec={mandSpec} hoyde={360} /><Graf spec={blokkSpec} hoyde={360} /></div>
      </Seksjon>}
      <Seksjon tittel="Valgdeltakelse">
        <div className="rutenett-2">
          <KubeGraf id="vh-delt" kube={s?.kuber['deltakelse-valgtype']} x="Tid" serie="Valgtype" startSerier={['2', '1']} startvalg={{ Kjonn: '0' }} tittel="Valgdeltakelse etter valgtype" undertittel="Prosent av de stemmeberettigede" />
          <KubeGraf id="vh-delt-alder" kube={s?.kuber['deltakelse-kjonn-alder']} x="Tid" serie="Alder" startSerier={['18-19', '20-24', '25-44', '45-66', '67-79']} startvalg={{ Kjonn: '0' }} tittel="Valgdeltakelse ved stortingsvalg etter alder" undertittel="Prosent" merknad="Valgdeltakelsesundersøkelsen: manntall koblet til registre for et utvalg velgere." />
        </div>
        <div className="rutenett-2">
          <KubeGraf id="vh-delt-utd" kube={s?.kuber['deltakelse-utdanning']} x="UtdNivaa" serie="Tid" startvalg={{ Kjonn: '0', Alder: '999' }} tittel="Valgdeltakelse etter utdanning" undertittel="Prosent, stortingsvalg" />
          <KubeGraf id="vh-delt-innv" kube={s?.kuber['deltakelse-arbeid-innvandring']} x="InnvandrKat" serie="Tid" tittel="Valgdeltakelse etter innvandringsbakgrunn" undertittel="Prosent" />
        </div>
        <TabellVelger etikett="Valgdeltakelse i valgforskningen" tabeller={medTema(t, 'deltakelse')} />
      </Seksjon>
      <Seksjon tittel="Geografi" hoyre={geoAar.length > 0 ? <label className="velger-etikett">Valgår<select className="sesjonvelger" value={valgtAar} onChange={(e) => setAar(e.target.value)}>{geoAar.slice().reverse().map((a) => <option key={a}>{a}</option>)}</select></label> : undefined}>
        {fylker.length > 0 && <>
          <div className="tabell-rull">
            <table className="tall-tabell">
              <thead><tr><th>Fylke ({VALGNAVN[f.valgtype].toLowerCase()} {valgtAar})</th>{geoPartier.map((p) => <th key={p} className="tall"><i className="prikk" style={{ background: partiFargeV(p) }} />{partiNavn(p)}</th>)}</tr></thead>
              <tbody>{fylker.map((x) => <tr key={x.fk}><td>{x.navn}</td>{geoPartier.map((p) => { const val = x.a[p]; const maks = Math.max(...fylker.map((y) => y.a[p] || 0)); return <td key={p} className="tall" style={val && maks ? { background: `rgba(61,153,199,${Math.min(0.75, (val / maks) * 0.6)})` } : undefined}>{val != null ? val.toLocaleString('nb-NO') : '–'}</td>; })}</tr>)}</tbody>
            </table>
          </div>
          <p className="dempet liten-tekst">Prosent av godkjente stemmer, summert fra kommunene etter fylkesinndelingen på valgtidspunktet. Kilde: SSB, statistikkbanken. {f.valgtype === 'fy' ? 'Oslo har ikke fylkesting og er ikke med.' : ''}</p>
        </>}
        <KubeGraf id="vh-endr" kube={s?.kuber['endring-valgdistrikt']} x="Region" tittel="Endring i oppslutning per valgdistrikt" undertittel="Prosentpoeng fra forrige stortingsvalg" enhet="pp" startvalg={{ PartiValgliste: '01' }} />
      </Seksjon>
      <Seksjon tittel="Storting, fylke og kommune" hoyre={<label className="velger-etikett">Parti<select className="sesjonvelger" value={sammenParti} onChange={(e) => setSammenParti(e.target.value)}>{PARTI_REKKE.map((p) => <option key={p} value={p}>{partiNavn(p)}</option>)}</select></label>}>
        <Graf spec={typeSpec} />
        <div className="rutenett-2">
          <KubeGraf id="vh-interesse" kube={s?.kuber['lokal-interesse']} x="ContentsCode" serie="Tid" startvalg={{ Kjonn: '0', Alder: '999', UtdanNivaa: 'TOT', Stemt: '0' }} tittel="Interesse for kommune-, fylkes- og rikspolitikk" undertittel="Prosent som er interessert" />
          <TabellVelger etikett="Lokalpolitikk i valgforskningen" tabeller={[...medTema(t, 'lokal'), ...medTema(t, 'interesse').filter((x) => x.kilde === 'LV2023')]} />
        </div>
        <div className="rutenett-2">
          <KubeGraf id="vh-ikke" kube={s?.kuber['lokal-ikke-stemt']} x="ContentsCode" startvalg={{ Kjonn: '0', Alder: '999', UtdanNivaa: 'TOT' }} tittel="Hvorfor stemte de ikke? Lokalvalget" undertittel="Prosent av dem som ikke stemte" />
          <KubeGraf id="vh-grunnlag" kube={s?.kuber['lokal-grunnlag-kommune']} x="ContentsCode" startvalg={{ Kjonn: '0', Alder: '999', UtdanNivaa: 'TOT' }} tittel="Grunnlag for partivalget ved kommunestyrevalget" undertittel="Prosent" />
        </div>
        <TabellVelger etikett="Valgresultater i valgforskningen" tabeller={medTema(t, 'valgresultat')} />
      </Seksjon>
    </>
  );
}

// ---------- Kilder og bruksvilkår ----------
function KilderBoks({ t, s }: P) {
  return (
    <details className="metodeboks velger-kilder">
      <summary>Kilde og metode</summary>
      <Datatyper />
      <ul className="funn-liste liten-tekst">
        {Object.entries(t?.kilder || {}).map(([id, k]) => <li key={id}><strong>{KILDEKORT[id] || k.navn}</strong>. {k.ref} <span className="dempet">Lisens: {k.lisens}.</span></li>)}
        <li><strong>Statistisk sentralbyrå</strong>, statistikkbanken ({Object.keys(s?.kuber || {}).length || 'flere'} tabeller om valg). <span className="dempet">{SSB_LISENS}.{s?.hentet ? ` Hentet ${new Date(s.hentet).toLocaleDateString('nb-NO')}.` : ''}</span></li>
        <li><strong>Valgforskningsprogrammet</strong>, faktaark om nettovandringer 1989-2021.</li>
      </ul>
      <p className="dempet liten-tekst">Bøkene fra valgforskningen (Konflikt og mobilisering, Lokalvalgene 2023) er lisensiert CC BY-NC-ND 4.0: fri bruk med kildeangivelse, men ikke kommersielt og ikke bearbeidet. Grafer fra disse tallene i betalte kundeleveranser bør avklares med forlaget eller forfatterne. SSB-tallene (CC BY 4.0) kan brukes fritt med kildeangivelse.</p>
      <p className="dempet liten-tekst" style={{ color: FARGER[7] }}>Tall som bare finnes i figurer uten oppgitte verdier i rapportene er ikke tatt med.</p>
      <p className="dempet liten-tekst">Valgundersøkelsene er tverrsnitt gjennomført etter hvert valg; de viser velgernes svar ved det valget, ikke løpende holdninger. Siste stortingsvalgundersøkelse er fra 2025, siste lokalvalgundersøkelse fra 2023. Tidsserier vises bare der spørsmål og kategorier er de samme over tid; der de er endret, står det i merknaden til grafen.</p>
    </details>
  );
}
