'use client';
// Nøkkeltall ordnet etter tema: offentlige finanser, husholdninger, arbeidsmarked, næringsliv, langsiktige utviklingstrekk,
// internasjonale sammenligninger og prognoser. Pris, rente og vekst (den opprinnelige nøkkeltallsvisningen) ligger i
// Okonomi.tsx. Observasjoner og prognoser holdes adskilt: prognoser er skyggelagt og merket.
import { useMemo } from 'react';
import { Stat, Seksjon } from '../../../felles';
import { useNokkel, useOkonomi, TidsGraf, BegrepLinje, KildeNote, fmt, pst, siste, ettAarFor, tidLang, endringPst, FARGER, type Punkt, type NokkelFil, type NSerie } from './felles';
import { useBudsjettposter } from './felles';
import { total } from './budsjettdata';

export type NTema = 'noff' | 'nhus' | 'narbeid' | 'nnaering' | 'nlang' | 'nint' | 'nprognose';
const kilde = (s?: NSerie) => `${s?.tabell || 'SSB'}${s?.tittel ? `: ${s.tittel}` : ''}. Bearbeidet av Wergeland Apenes.`;
const S = (n: NokkelFil | null | undefined, id: string, k: string) => n?.serier?.[id]?.serier?.[k] || [];
const mrdS = (s: Punkt[]) => s.map((p) => ({ t: p.t, v: Math.round(p.v / 100) / 10 }));
/** Endring fra samme periode året før i prosent. */
const aarsvekst = (s: Punkt[]) => s.map((p) => { const f = ettAarFor(s, p.t); return f ? { t: p.t, v: Math.round(((p.v - f.v) / f.v) * 1000) / 10 } : null; }).filter((x): x is Punkt => !!x);
const NAVN: Record<string, string> = { NO: 'Norge', SE: 'Sverige', DK: 'Danmark', FI: 'Finland', EU27_2020: 'EU' };
const LAND_FARGE: Record<string, string> = { NO: '#E5402A', SE: '#2F86B8', DK: '#DDA21A', FI: '#2E9E6E', EU27_2020: '#7D7A74' };

function Mangler({ n }: { n: NokkelFil | null | undefined }) {
  if (n === null) return <p className="dempet"><span className="spinner" /> Laster nøkkeltallene …</p>;
  return <p className="tomt">Nøkkeltallene er ikke hentet ennå. De hentes ved neste dataoppdatering.</p>;
}

export function Nokkeltall({ tema }: { tema: NTema }) {
  const n = useNokkel();
  if (!n?.serier) return <Mangler n={n} />;
  return (
    <>
      {tema === 'noff' && <Offentlig n={n} />}
      {tema === 'nhus' && <Husholdninger n={n} />}
      {tema === 'narbeid' && <Arbeid n={n} />}
      {tema === 'nnaering' && <NaeringTall n={n} />}
      {tema === 'nlang' && <Langsiktig n={n} />}
      {tema === 'nint' && <Internasjonalt n={n} />}
      {tema === 'nprognose' && <Prognoser n={n} />}
      <KildeNote kilde="SSB (statistikkbanken, CC BY 4.0) og Eurostat. Hver graf viser tabellen tallene kommer fra" oppdatert={n.oppdatert} />
    </>
  );
}

function Offentlig({ n }: { n: NokkelFil }) {
  const o = n.serier.offentlig; const b = n.serier.bnpNivaa;
  const f = useBudsjettposter();
  const utgAndel = useMemo(() => S(n, 'offentlig', 'utgifter').map((p) => { const x = S(n, 'bnpNivaa', 'bnpFastland').find((q) => q.t === p.t); return x ? { t: p.t, v: Math.round((p.v / x.v) * 1000) / 10 } : null; }).filter((x): x is Punkt => !!x), [n]);
  const petro = useMemo(() => { const a = S(n, 'offentlig', 'petroleumsskatt'); const s = S(n, 'offentlig', 'sdoe'); return a.map((p) => { const x = s.find((q) => q.t === p.t); return { t: p.t, v: Math.round((p.v + (x?.v || 0)) / 100) / 10 }; }); }, [n]);
  const bud = useMemo(() => {
    if (!f?.poster) return [];
    const aar = [...new Set(Object.values(f.poster).flatMap((p) => Object.keys(p.v)))].sort();
    return aar.map((a) => ({ t: a, v: total(f, a, 'saldert') })).filter((x) => x.v != null).map((x) => ({ t: x.t, v: Math.round(x.v! / 1e5) / 10 }));
  }, [f]);
  const sU = siste(S(n, 'offentlig', 'utgifter')); const sO = siste(S(n, 'offentlig', 'overskudd')); const sA = siste(utgAndel);
  return (
    <>
      <div className="stats kompakt">
        <Stat tall={sU ? `${fmt(sU.v / 1000, 0)} mrd.` : '–'} etikett={`offentlige utgifter ${sU?.t || ''}`} hint="stat og kommuner" />
        <Stat tall={sA ? `${fmt(sA.v)} %` : '–'} etikett="av BNP Fastlands-Norge" hint="egen beregning" />
        <Stat tall={sO ? `${fmt(sO.v / 1000, 0)} mrd.` : '–'} etikett={`overskudd ${sO?.t || ''}`} hint="inkludert petroleumsinntektene" />
        <Stat tall={petro.length ? `${fmt(siste(petro)!.v, 0)} mrd.` : '–'} etikett="petroleumsskatter og SDØE" hint={siste(petro)?.t} />
      </div>
      <div className="rutenett-2">
        <TidsGraf id="pa-n-off" tittel="Offentlig forvaltning: inntekter og utgifter" undertittel="Milliarder kroner, løpende priser" kilde={kilde(o)}
          linjer={[{ navn: 'Inntekter', serie: mrdS(S(n, 'offentlig', 'inntekter')) }, { navn: 'Utgifter', serie: mrdS(S(n, 'offentlig', 'utgifter')) }]} standard="20" begreper={['finanspolitikk']} />
        <TidsGraf id="pa-n-offandel" tittel="Offentlige utgifter i prosent av BNP Fastlands-Norge" undertittel="Prosent" kilde={`${kilde(o)} BNP: ${b?.tabell}.`} datatype="egen"
          linjer={[{ navn: 'Utgifter / BNP Fastlands-Norge', serie: utgAndel }]} standard="20" desimaler={1} begreper={['fastlandbnp']} />
        <TidsGraf id="pa-n-petro" tittel="Statens inntekter fra petroleumsvirksomheten" undertittel="Skatt på utvinning og uttak fra SDØE, milliarder kroner" kilde={kilde(o)} stolpe
          linjer={[{ navn: 'Petroleumsskatter og SDØE', serie: petro }]} standard="20" begreper={['handlingsregelen', 'spu']} />
        {bud.length > 0 && <TidsGraf id="pa-n-bud" tittel="Statsbudsjettet: sammenlignbare utgifter" undertittel="Saldert budsjett, milliarder kroner" kilde={`${f?.kilde} Bearbeidet av Wergeland Apenes.`} stolpe
          linjer={[{ navn: 'Saldert budsjett', serie: bud }]} standard="alle" begreper={['sammenlignbar', 'saldert']} />}
      </div>
      <div className="infoboks bred">
        <h3>Tall som ikke hentes automatisk</h3>
        <p>Oljepengebruken, det strukturelle oljekorrigerte underskuddet, budsjettimpulsen og Finansdepartementets prognoser publiseres i Nasjonalbudsjettet og revidert nasjonalbudsjett. Dokumentene ligger på regjeringen.no, som stenger for automatisk henting, og tallene finnes ikke som åpne data. De kan legges inn fra dokumentene ved hvert budsjett. Oljefondets markedsverdi publiseres av NBIM uten åpent grensesnitt.</p>
        <BegrepLinje ider={['oljepengebruk', 'budsjettimpuls', 'handlingsregelen']} />
      </div>
    </>
  );
}

function Husholdninger({ n }: { n: NokkelFil }) {
  const ok = useOkonomi();
  const bolig = S(n, 'boligpris', 'indeks');
  const boligVekst = useMemo(() => aarsvekst(bolig), [bolig]);
  const rl = siste(S(n, 'reallonn', 'reallonn')); const gj = siste(S(n, 'gjeld', 'gjeldsrate')); const bv = siste(boligVekst); const kpi = siste(ok?.serier?.kpi?.serie);
  return (
    <>
      <div className="stats kompakt">
        <Stat tall={rl ? pst(rl.v) : '–'} etikett={`reallønnsvekst ${rl?.t || ''}`} />
        <Stat tall={kpi ? `${fmt(kpi.v)} %` : '–'} etikett="prisvekst (KPI)" hint={tidLang(kpi?.t)} />
        <Stat tall={bv ? pst(bv.v) : '–'} etikett="boligpriser siste år" hint={tidLang(bv?.t)} />
        <Stat tall={gj ? `${fmt(gj.v, 0)} %` : '–'} etikett="gjeldsrate" hint={tidLang(gj?.t)} />
      </div>
      <div className="rutenett-2">
        <TidsGraf id="pa-n-lonn" tittel="Lønnsvekst og reallønnsvekst" undertittel="Prosent endring i årslønn fra året før" kilde={kilde(n.serier.reallonn)} stolpe
          linjer={[{ navn: 'Årslønn', serie: S(n, 'reallonn', 'lonn') }, { navn: 'Reallønn', serie: S(n, 'reallonn', 'reallonn') }]} standard="20" desimaler={1} begreper={['frontfag', 'kpi']} />
        <TidsGraf id="pa-n-bolig" tittel="Boligpriser" undertittel="Prosent endring fra samme kvartal året før, hele landet" kilde={kilde(n.serier.boligpris)} datatype="egen"
          linjer={[{ navn: 'Boligpriser, årsvekst', serie: boligVekst }]} standard="10" desimaler={1} merknad="Årsveksten er beregnet fra SSBs prisindeks for brukte boliger." />
        <TidsGraf id="pa-n-gjeld" tittel="Husholdningenes gjeldsrate" undertittel="Gjeld i prosent av disponibel inntekt" kilde={kilde(n.serier.gjeld)}
          linjer={[{ navn: 'Gjeldsrate', serie: S(n, 'gjeld', 'gjeldsrate') }]} standard="20" begreper={['gjeldsrate']} />
        <TidsGraf id="pa-n-konsum" tittel="Konsum i husholdningene" undertittel="Prosent volumendring fra samme kvartal året før" kilde={kilde(n.serier.konsum)} stolpe
          linjer={[{ navn: 'Konsum', serie: S(n, 'konsum', 'volum') }]} standard="5" desimaler={1} />
      </div>
    </>
  );
}

function Arbeid({ n }: { n: NokkelFil }) {
  // AKU-seriene hentes av den eksisterende Økonomi-hentingen (okonomi.json), så de ikke hentes to ganger
  const ok = useOkonomi();
  const akuL = ok?.serier?.ledighet?.serie || []; const akuS = ok?.serier?.sysselsatte?.serie || [];
  const akuKilde = `SSB, tabell 13760. Bearbeidet av Wergeland Apenes.`;
  const l = siste(akuL); const sy = siste(S(n, 'sykefravaer', 'sykefravaer')); const uf = S(n, 'ufore', 'ufore'); const ls = siste(S(n, 'ledigeStillinger', 'andel'));
  return (
    <>
      <div className="stats kompakt">
        <Stat tall={l ? `${fmt(l.v)} %` : '–'} etikett="arbeidsledighet (AKU)" hint={tidLang(l?.t)} />
        <Stat tall={sy ? `${fmt(sy.v)} %` : '–'} etikett="sykefravær" hint={tidLang(sy?.t)} />
        <Stat tall={siste(uf) ? fmt(siste(uf)!.v, 0) : '–'} etikett={`uføretrygdede ${siste(uf)?.t || ''}`} hint={uf.length > 1 ? `${pst(endringPst(siste(uf)!.v, uf[uf.length - 2].v))} fra året før` : undefined} />
        <Stat tall={ls ? `${fmt(ls.v)} %` : '–'} etikett="ledige stillinger" hint={tidLang(ls?.t)} />
      </div>
      <div className="rutenett-2">
        <TidsGraf id="pa-n-aku" tittel="Arbeidsledighet (AKU)" undertittel="Prosent, sesongjustert" kilde={akuKilde}
          linjer={[{ navn: 'Arbeidsledige, % av arbeidsstyrken', serie: akuL }]} standard="10" desimaler={1} begreper={['aku']} />
        <TidsGraf id="pa-n-syss" tittel="Sysselsatte i prosent av befolkningen 15-74 år" undertittel="Prosent, sesongjustert" kilde={akuKilde}
          linjer={[{ navn: 'Sysselsatte', serie: akuS }]} standard="10" desimaler={1} />
        <TidsGraf id="pa-n-syk" tittel="Sykefravær" undertittel="Prosent av avtalte dagsverk, sesong- og influensajustert" kilde={kilde(n.serier.sykefravaer)}
          linjer={[{ navn: 'Sykefravær', serie: S(n, 'sykefravaer', 'sykefravaer') }]} standard="10" desimaler={2} begreper={['trepart']} />
        <TidsGraf id="pa-n-ufore" tittel="Uføretrygdede" undertittel="Antall personer ved utgangen av året" kilde={kilde(n.serier.ufore)} stolpe
          linjer={[{ navn: 'Uføretrygdede', serie: uf }]} standard="alle" />
        <TidsGraf id="pa-n-ledige" tittel="Ledige stillinger" undertittel="Prosent av alle stillinger, sesongjustert" kilde={kilde(n.serier.ledigeStillinger)}
          linjer={[{ navn: 'Ledige stillinger', serie: S(n, 'ledigeStillinger', 'andel') }]} standard="10" desimaler={1} />
      </div>
      <p className="dempet liten-tekst">Utenforskap (personer utenfor arbeid, utdanning og opplæring) og NAVs registrerte ledighet er ikke hentet automatisk ennå.</p>
    </>
  );
}

function NaeringTall({ n }: { n: NokkelFil }) {
  const k = S(n, 'konkurser', 'alle');
  const k12 = useMemo(() => k.map((p, i) => (i >= 11 ? { t: p.t, v: k.slice(i - 11, i + 1).reduce((s, x) => s + x.v, 0) } : null)).filter((x): x is Punkt => !!x), [k]);
  const vol = n.serier.bransjeVolum;
  return (
    <>
      <div className="stats kompakt">
        <Stat tall={siste(k12) ? fmt(siste(k12)!.v, 0) : '–'} etikett="foretakskonkurser siste 12 mnd." hint={siste(k12) && ettAarFor(k12, siste(k12)!.t) ? `${pst(endringPst(siste(k12)!.v, ettAarFor(k12, siste(k12)!.t)!.v), 0)} fra året før` : undefined} />
        <Stat tall={siste(S(n, 'produktivitet', 'fastland')) ? pst(siste(S(n, 'produktivitet', 'fastland'))!.v) : '–'} etikett="produktivitetsvekst" hint={`Fastlands-Norge ${siste(S(n, 'produktivitet', 'fastland'))?.t || ''}`} />
        <Stat tall={siste(S(n, 'bransjeVolum', 'fastland')) ? pst(siste(S(n, 'bransjeVolum', 'fastland'))!.v) : '–'} etikett="BNP-vekst Fastlands-Norge" hint={siste(S(n, 'bransjeVolum', 'fastland'))?.t} />
      </div>
      <div className="rutenett-2">
        <TidsGraf id="pa-n-konk" tittel="Foretakskonkurser" undertittel="Antall siste 12 måneder (rullerende sum), uten enkeltpersonforetak" kilde={kilde(n.serier.konkurser)} datatype="egen"
          linjer={[{ navn: 'Konkurser siste 12 måneder', serie: k12 }]} standard="10" />
        <TidsGraf id="pa-n-prod" tittel="Arbeidsproduktivitet" undertittel="Prosent endring i produksjon per utførte timeverk" kilde={kilde(n.serier.produktivitet)} stolpe
          linjer={[{ navn: 'Fastlands-Norge', serie: S(n, 'produktivitet', 'fastland') }, { navn: 'Industri', serie: S(n, 'produktivitet', 'industri') }]} standard="20" desimaler={1} begreper={['produktivitet']} />
        <TidsGraf id="pa-n-bnpvekst" tittel="Vekst i bruttoproduktet" undertittel="Prosent volumendring fra året før" kilde={kilde(vol)} stolpe
          linjer={[{ navn: 'Fastlands-Norge', serie: S(n, 'bransjeVolum', 'fastland') }, { navn: 'Petroleum', serie: S(n, 'bransjeVolum', 'petroleum') }]} standard="alle" desimaler={1} begreper={['fastlandbnp']} />
        <TidsGraf id="pa-n-inv" tittel="Investeringer" undertittel="Bruttoinvestering i fast realkapital, milliarder kroner, løpende priser" kilde={kilde(n.serier.bransjeInv)} stolpe
          linjer={[{ navn: 'Fastlands-Norge', serie: mrdS(S(n, 'bransjeInv', 'fastland')) }, { navn: 'Petroleum', serie: mrdS(S(n, 'bransjeInv', 'petroleum')) }]} standard="alle" />
      </div>
      <p className="dempet liten-tekst">Tall per bransje står under Næringsliv. Nyetableringer og eksport per vare er ikke hentet automatisk ennå.</p>
    </>
  );
}

function Langsiktig({ n }: { n: NokkelFil }) {
  const e = S(n, 'forsorger', 'eldre'); const b = S(n, 'forsorger', 'barn');
  const f = e[0]; const l = siste(e);
  return (
    <>
      <div className="stats kompakt">
        <Stat tall={f ? fmt(f.v * 100, 0) : '–'} etikett={`eldre per 100 i yrkesaktiv alder, ${f?.t || ''}`} />
        <Stat tall={l ? fmt(l.v * 100, 0) : '–'} etikett={`eldre per 100 i yrkesaktiv alder, ${l?.t || ''}`} hint="framskrevet, hovedalternativet" />
      </div>
      <TidsGraf id="pa-n-fors" tittel="Framskrevne forsørgerbrøker" undertittel="Personer per 100 i yrkesaktiv alder, SSBs hovedalternativ" kilde={kilde(n.serier.forsorger)} prognoseFra={e[0]?.t}
        linjer={[{ navn: 'Eldre', serie: e.map((p) => ({ t: p.t, v: Math.round(p.v * 1000) / 10 })) }, { navn: 'Barn', serie: b.map((p) => ({ t: p.t, v: Math.round(p.v * 1000) / 10 })) }]} standard="alle" desimaler={1} begreper={['forsorgerbrok', 'perspektivmeldingen']}
        merknad="Hele perioden er framskrivinger. Se SSB for definisjonen av aldersgruppene." />
    </>
  );
}

function Internasjonalt({ n }: { n: NokkelFil }) {
  const linjer = (id: string) => Object.entries(n.serier[id]?.serier || {}).sort(([a], [b]) => (a === 'NO' ? -1 : b === 'NO' ? 1 : a.localeCompare(b))).map(([g, s]) => ({ navn: NAVN[g] || g, farge: LAND_FARGE[g], serie: s }));
  return (
    <div className="rutenett-2">
      <TidsGraf id="pa-n-int-led" tittel="Arbeidsledighet i Norden og EU" undertittel="Prosent av arbeidsstyrken, sesongjustert" kilde={`${n.serier.intLedighet?.tabell || 'Eurostat'}. Bearbeidet av Wergeland Apenes.`} linjer={linjer('intLedighet')} standard="10" desimaler={1} />
      <TidsGraf id="pa-n-int-kpi" tittel="Prisvekst i Norden og EU (HKPI)" undertittel="Prosent tolvmånedersvekst" kilde={`${n.serier.intInflasjon?.tabell || 'Eurostat'}. Bearbeidet av Wergeland Apenes.`} linjer={linjer('intInflasjon')} standard="10" desimaler={1} begreper={['hkpi']} />
      <TidsGraf id="pa-n-int-off" tittel="Offentlige utgifter i prosent av BNP" undertittel="Prosent av BNP" kilde={`${n.serier.intOffUtg?.tabell || 'Eurostat'}. Bearbeidet av Wergeland Apenes.`} linjer={linjer('intOffUtg')} standard="20" desimaler={1}
        merknad={n.serier.intOffUtg?.merknad} />
      <TidsGraf id="pa-n-int-bnp" tittel="BNP-vekst i Norden og EU" undertittel="Prosent volumendring fra året før" kilde={`${n.serier.intBnp?.tabell || 'Eurostat'}. Bearbeidet av Wergeland Apenes.`} linjer={linjer('intBnp')} standard="20" stolpe desimaler={1}
        merknad="For Norge inngår petroleumsvirksomheten, så tallet avviker fra BNP for Fastlands-Norge." />
    </div>
  );
}

const PROGNOSE: { k: string; navn: string; enhet: string; begrep?: string }[] = [
  { k: 'bnpFastland', navn: 'BNP Fastlands-Norge', enhet: '% volumvekst', begrep: 'fastlandbnp' },
  { k: 'kpi', navn: 'Konsumprisindeksen (KPI)', enhet: '% vekst', begrep: 'kpi' },
  { k: 'kpiJae', navn: 'KPI-JAE', enhet: '% vekst', begrep: 'kpijae' },
  { k: 'ledighet', navn: 'Arbeidsledighet (AKU)', enhet: 'nivå, %', begrep: 'aku' },
  { k: 'sysselsatte', navn: 'Sysselsatte personer', enhet: '% vekst' },
  { k: 'aarslonn', navn: 'Årslønn', enhet: '% vekst', begrep: 'frontfag' },
  { k: 'boligpris', navn: 'Boligpriser', enhet: '% vekst' },
  { k: 'rente', navn: 'Pengemarkedsrente', enhet: 'nivå, %', begrep: 'styringsrente' },
  { k: 'dispInntekt', navn: 'Husholdningenes disponible realinntekt', enhet: '% vekst' },
  { k: 'konsum', navn: 'Konsum i husholdninger', enhet: '% volumvekst' },
  { k: 'invPetroleum', navn: 'Investeringer i petroleumsvirksomheten', enhet: '% volumvekst' },
  { k: 'invFastland', navn: 'Investeringer Fastlands-Norge', enhet: '% volumvekst' },
  { k: 'eurokurs', navn: 'Kroner per euro', enhet: 'nivå' },
];

function Prognoser({ n }: { n: NokkelFil }) {
  const p = n.serier.prognoser;
  const fra = p?.prognoseFra || new Date().getFullYear();
  const aar = [String(fra - 2), String(fra - 1), String(fra), String(fra + 1), String(fra + 2)];
  const v = (k: string, a: string) => p?.serier?.[k]?.find((x) => x.t === a)?.v;
  if (!p) return <p className="tomt">SSBs prognoser er ikke hentet ennå.</p>;
  return (
    <>
      <Seksjon tittel="SSBs prognoser for norsk økonomi">
        <div className="tabell-rull">
          <table className="pa-tabell">
            <thead><tr><th style={{ textAlign: 'left' }}>Størrelse</th><th style={{ textAlign: 'left' }}>Enhet</th>{aar.map((a) => <th key={a} className={Number(a) >= fra ? 'prognose-kol' : ''}>{a}{Number(a) >= fra ? ' (prognose)' : ''}</th>)}</tr></thead>
            <tbody>{PROGNOSE.filter((x) => p.serier[x.k]).map((x) => <tr key={x.k}><td style={{ textAlign: 'left' }}>{x.navn}</td><td style={{ textAlign: 'left' }} className="dempet">{x.enhet}</td>{aar.map((a) => <td key={a} className={Number(a) >= fra ? 'prognose-kol' : ''}>{fmt(v(x.k, a), x.k === 'eurokurs' ? 2 : 1)}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <p className="dempet liten-tekst">{p.merknad} Kilde: {p.tabell}{p.oppdatertKilde ? `, sist oppdatert hos SSB ${new Date(p.oppdatertKilde).toLocaleDateString('nb-NO')}` : ''}. Tallene for tidligere år er regnskapstall og kan være revidert.</p>
      </Seksjon>
      <div className="rutenett-2">
        {(['bnpFastland', 'kpi', 'ledighet', 'aarslonn', 'boligpris', 'rente'] as const).map((k, i) => {
          const x = PROGNOSE.find((y) => y.k === k)!;
          return <TidsGraf key={k} id={`pa-n-prog-${k}`} tittel={`${x.navn}: regnskap og prognose`} undertittel={x.enhet} kilde={kilde(p)} prognoseFra={String(fra)} stolpe={!/nivå/.test(x.enhet)}
            linjer={[{ navn: x.navn, farge: FARGER[i], serie: p.serier[k] || [] }]} standard="10" desimaler={1} begreper={x.begrep ? [x.begrep, 'prognose'] : ['prognose']} datatype="registerdata" />;
        })}
      </div>
      <div className="infoboks bred">
        <h3>Andre prognosemakere</h3>
        <p>Norges Bank publiserer prognoser i pengepolitisk rapport fire ganger i året, og Finansdepartementet i Nasjonalbudsjettet og revidert nasjonalbudsjett. Ingen av dem tilbyr prognosene som åpne data, så de hentes ikke automatisk. Lenker: <a href="https://www.norges-bank.no/tema/pengepolitikk/" target="_blank" rel="noreferrer">Norges Bank</a>, <a href="https://www.statsbudsjettet.no/" target="_blank" rel="noreferrer">Nasjonalbudsjettet</a>.</p>
      </div>
    </>
  );
}
