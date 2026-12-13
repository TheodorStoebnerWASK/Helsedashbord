'use client';
// Partiutvikling: partienes oppslutning med felles filtre (periode, beregningsmetode, partier, institutt, oppdragsgiver og
// politisk tidslinje), endringer over 30, 90, 180 og 365 dager, historisk høyeste og laveste, ett partis samlede historikk,
// sammenligning av to partier, spredning mellom målingene, institutter og sperregrensen.
import { useMemo, useState } from 'react';
import { Seksjon, Segment, Stat } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { Enkeltmalinger } from '../Malinger';
import { Byraer, Sperregrensen } from '../MalingAnalyse';
import { PopKommentarer } from '../PopKommentarer';
import {
  useMalinger, Laster, lagTidsserie, kontekst, usePeriode, PeriodeFilter, MetodeFilter, PartiVelger, ByraFilter, KontekstFilter,
  vinduSnitt, resultatFor, maalt, utvalg, kortNavn, farge, fmt, pp, rund, dato, mndNavn, leggTilDager, idag, snittAv,
  POP, KILDE_EGEN, VALGDIR, SISTE_VALG, REGJERINGER, VALGDAGER, partiId, type Metode, type MalingData, type Maling,
} from './felles';

export function Partiutvikling() {
  const { d, feil } = useMalinger();
  const partier = useMemo(() => (d?.partier || []).filter((p) => p !== 'Andre'), [d]);
  if (!d?.snitt?.length) return <Laster d={d} feil={feil} />;
  return (
    <>
      <PartiGraf d={d} partier={partier} />
      <Endringer d={d} partier={partier} />
      <Partiprofil d={d} partier={partier} />
      <ToPartier d={d} partier={partier} />
      <Spredning d={d} partier={partier} />
      <ByraPerParti d={d} partier={partier} />
      <Byraer d={d} partier={partier} />
      <Sperregrensen d={d} partier={partier} />
      <PopKommentarer kommentarer={d.kommentarer} antall={5} />
    </>
  );
}

// ---------- Hovedgrafen ----------
function PartiGraf({ d, partier }: { d: MalingData; partier: string[] }) {
  const per = usePeriode('valg');
  const [metode, setMetode] = useState<Metode>('mnd');
  const [valgte, setValgte] = useState<string[]>(partier);
  const [byra, setByra] = useState('');
  const [oppdrag, setOppdrag] = useState('');
  const [typer, setTyper] = useState<string[]>(['valg', 'regjering']);
  const [visReg, setVisReg] = useState(false);
  const aktive = partier.filter((p) => !valgte.length || valgte.includes(p));
  const t = useMemo(() => lagTidsserie(d, aktive, { fra: per.fra, til: per.til, byra, oppdrag, metode: metode === 'enkelt' ? 'mnd' : metode }), [d, aktive, per.fra, per.til, byra, oppdrag, metode]);
  const k = useMemo(() => kontekst(t, typer, visReg), [t, typer, visReg]);
  const svake = t.kat.filter((_, i) => t.svake[i]);
  const utvalgTekst = [byra && `målinger fra ${byra}`, oppdrag && `for ${oppdrag}`].filter(Boolean).join(' ');
  const spec: GrafSpec = {
    id: `pa-m-parti-${per.periode}-${metode}-${byra}-${oppdrag}-${aktive.length}-${typer.join('')}${visReg ? 'r' : ''}`,
    tittel: `Partioppslutning ${per.navn}`, undertittel: `${t.enhetTekst}${utvalgTekst ? `, ${utvalgTekst}` : ', alle nasjonale stortingsmålinger'}. ${dato(per.fra)} til ${dato(per.til)}`,
    kilde: t.kilde, datatype: t.datatype, form: 'linje', enhet: '%', desimaler: 1, skraEtiketter: t.kat.length > 14, kobleHull: true,
    kategorier: t.kat, serier: aktive.map((p) => ({ navn: kortNavn(p), farge: farge(p), data: t.verdier[p] })),
    markeringer: k.markeringer, omrader: k.omrader,
    merknad: `${t.metode}${k.markeringer.length ? ' Hendelsene viser bare når noe skjedde, ikke at det forklarer endringene.' : ''}`,
  };
  const antallSpec: GrafSpec = {
    id: `pa-m-antall-${per.periode}-${metode}-${byra}-${oppdrag}`, tittel: 'Antall målinger bak hvert punkt', undertittel: metode === 'mnd' ? 'Nasjonale målinger publisert i måneden' : 'Målinger publisert de siste 30 dagene',
    kilde: POP, datatype: 'maling', form: 'stolpe', enhet: 'antall', skraEtiketter: t.kat.length > 14, kategorier: t.kat,
    serier: [{ navn: 'Målinger', data: t.antall, fargerPerPunkt: t.svake.map((s) => (s ? '#E5402A' : '#C9C5BB')) }], skjulLegende: true,
    merknad: 'Røde stolper: færre enn fire målinger, eller en måned som ikke er ferdig. Tallene er mer usikre der.',
  };
  return (
    <Seksjon tittel="Partioppslutning over tid">
      <div className="lokale-filtre">
        <PeriodeFilter verdi={per.periode} sett={per.setPeriode} egen={per.egen} settEgen={per.setEgen} />
        <MetodeFilter verdi={metode} sett={setMetode} />
        <ByraFilter ms={d.malinger.filter((m) => m.d >= per.fra && m.d <= per.til)} byra={byra} settByra={setByra} oppdrag={oppdrag} settOppdrag={setOppdrag} />
      </div>
      {metode !== 'enkelt' && <div className="lokale-filtre"><PartiVelger partier={partier} valgt={valgte} sett={setValgte} /></div>}
      {metode !== 'enkelt' && <KontekstFilter typer={typer} settTyper={setTyper} visReg={visReg} settVisReg={setVisReg} />}
      {metode === 'enkelt'
        ? <Enkeltmalinger malinger={utvalg(d.malinger, { fra: per.fra, til: per.til, oppdrag })} partier={partier} tittel={`stortingsvalg, ${per.navn}`} />
        : <>
          <Graf spec={spec} hoyde={440} />
          {svake.length > 0 && <p className="dempet liten-tekst">Usikre punkter ({svake.length} av {t.kat.length}): {svake.slice(0, 12).join(', ')}{svake.length > 12 ? ' med flere' : ''}. Se antall målinger under.</p>}
          <details className="metodeboks"><summary>Antall målinger per punkt</summary><Graf spec={antallSpec} hoyde={200} /></details>
        </>}
    </Seksjon>
  );
}

// ---------- Endringer ----------
type Horisont = '30' | '90' | '180' | '365' | 'valg';
function Endringer({ d, partier }: { d: MalingData; partier: string[] }) {
  const [h, setH] = useState<Horisont>('90');
  const t = idag();
  const valgAar = SISTE_VALG[0];
  const rader = useMemo(() => partier.map((p) => {
    const naa = vinduSnitt(d.malinger, t, p);
    const for_ = (n: number) => { const f = vinduSnitt(d.malinger, leggTilDager(t, -n), p); return { e: naa.v != null && f.v != null ? rund(naa.v - f.v) : null, n: f.n }; };
    const res = resultatFor(d.valg?.[valgAar], p);
    const mnd = d.snitt.map((s) => ({ k: s.mnd, v: maalt(s.p[p]) })).filter((x): x is { k: string; v: number } => x.v != null);
    const enk = d.malinger.map((m) => ({ m, v: maalt(m.p[p]) })).filter((x): x is { m: Maling; v: number } => x.v != null);
    const maks = (l: { v: number }[]) => l.reduce((a, b) => (b.v > a.v ? b : a), l[0]);
    const min = (l: { v: number }[]) => l.reduce((a, b) => (b.v < a.v ? b : a), l[0]);
    return { p, naa, e30: for_(30), e90: for_(90), e180: for_(180), e365: for_(365), valg: naa.v != null && res != null ? rund(naa.v - res) : null, res, mMaks: maks(mnd) as { k: string; v: number }, mMin: min(mnd) as { k: string; v: number }, eMaks: maks(enk) as { m: Maling; v: number }, eMin: min(enk) as { m: Maling; v: number } };
  }), [d, partier, t, valgAar]);
  const felt = (r: typeof rader[number]) => (h === 'valg' ? r.valg : r[`e${h}` as 'e30'].e);
  const navn: Record<Horisont, string> = { '30': 'siste 30 dager', '90': 'siste 90 dager', '180': 'siste seks måneder', '365': 'siste år', valg: `siden valget ${valgAar}` };
  const sortert = [...rader].sort((a, b) => (felt(b) ?? -99) - (felt(a) ?? -99));
  const spec: GrafSpec = {
    id: `pa-m-endring-${h}`, tittel: `Endring ${navn[h]}`,
    undertittel: h === 'valg' ? `Snittet av målingene de siste 30 dagene minus valgresultatet ${dato(SISTE_VALG[1])}. Prosentpoeng` : `Snittet av målingene de siste 30 dagene minus snittet i 30-dagersperioden for ${h} dager siden. Prosentpoeng`,
    kilde: h === 'valg' ? `${KILDE_EGEN}. ${VALGDIR}` : KILDE_EGEN, datatype: 'egen', form: 'liggende', enhet: 'pp', desimaler: 1,
    kategorier: sortert.map((r) => kortNavn(r.p)), serier: [{ navn: 'Endring', data: sortert.map(felt), fargerPerPunkt: sortert.map((r) => farge(r.p)) }],
    merknad: `Snittet nå bygger på ${rader[0]?.naa.n ?? 0} målinger. Endringer på 1-2 prosentpoeng er innenfor det målingene vanligvis varierer, særlig for små partier. Endringen er ikke en statistisk test.`,
  };
  return (
    <Seksjon tittel="Endringer og historiske ytterpunkter" hoyre={<Segment etikett="Endring" verdi={h} sett={setH} valg={[{ id: '30', navn: '30 dager' }, { id: '90', navn: '90 dager' }, { id: '180', navn: '6 mnd' }, { id: '365', navn: '1 år' }, { id: 'valg', navn: 'Siden valget' }]} />}>
      <Graf spec={spec} />
      <div className="tabell-rull">
        <table className="pa-tabell partioversikt">
          <thead><tr><th>Parti</th><th>Siste 30 dager</th><th>30 d</th><th>90 d</th><th>6 mnd</th><th>1 år</th><th>Valget {valgAar}</th><th>Mot valget</th><th>Høyeste månedssnitt</th><th>Laveste månedssnitt</th><th>Høyeste enkeltmåling</th><th>Laveste enkeltmåling</th></tr></thead>
          <tbody>{rader.map((r) => (
            <tr key={r.p}>
              <td><i className="prikk" style={{ background: farge(r.p) }} /> {kortNavn(r.p)}</td>
              <td className="tall"><strong>{fmt(r.naa.v)}</strong></td>
              {[r.e30, r.e90, r.e180, r.e365].map((e, i) => <td key={i} className={`tall ${e.e == null ? '' : e.e > 0 ? 'opp' : e.e < 0 ? 'ned' : ''}`} title={`${e.n} målinger i sammenligningsperioden`}>{pp(e.e)}</td>)}
              <td className="tall">{fmt(r.res)}</td>
              <td className={`tall ${r.valg == null ? '' : r.valg > 0 ? 'opp' : 'ned'}`}>{pp(r.valg)}</td>
              <td className="tall">{r.mMaks ? <>{fmt(r.mMaks.v)} <span className="dempet">({mndNavn(r.mMaks.k)})</span></> : '–'}</td>
              <td className="tall">{r.mMin ? <>{fmt(r.mMin.v)} <span className="dempet">({mndNavn(r.mMin.k)})</span></> : '–'}</td>
              <td className="tall">{r.eMaks ? <>{fmt(r.eMaks.v)} <span className="dempet">({r.eMaks.m.b}, {dato(r.eMaks.m.d)})</span></> : '–'}</td>
              <td className="tall">{r.eMin ? <>{fmt(r.eMin.v)} <span className="dempet">({r.eMin.m.b}, {dato(r.eMin.m.d)})</span></> : '–'}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="dempet liten-tekst">Prosent og prosentpoeng. Snittene er enkle gjennomsnitt av alle nasjonale målinger publisert i 30-dagersperioden (hold musen over et tall for antall målinger). Høyeste og laveste gjelder hele perioden siden januar 2008. Måneder og målinger der partiet ikke var med, er holdt utenfor. Kilde: {POP}, egne beregninger. {VALGDIR}.</p>
    </Seksjon>
  );
}

// ---------- Ett parti ----------
function Partiprofil({ d, partier }: { d: MalingData; partier: string[] }) {
  const [p, setP] = useState(partier[0]);
  const id = partiId(p) || '';
  const mnd = d.snitt.map((s) => ({ k: s.mnd, v: maalt(s.p[p]), m: s.m[p] }));
  const sist12 = d.malinger.filter((m) => m.d > leggTilDager(idag(), -365));
  const under4 = sist12.filter((m) => (maalt(m.p[p]) ?? 99) < 4).length;
  const naa = vinduSnitt(d.malinger, idag(), p);
  const iReg = REGJERINGER.filter((r) => r.partier.includes(id));
  const t = { kat: mnd.map((x) => mndNavn(x.k)), dager: mnd.map((x) => `${x.k}-15`) };
  const k = kontekst(t, ['valg', 'regjering', 'partileder'], true);
  const valgAar = Object.keys(d.valg || {}).sort();
  const hist: GrafSpec = {
    id: `pa-m-profil-${id}`, tittel: `${kortNavn(p)} siden 2008`, undertittel: 'Prosent. Poll of polls sitt månedssnitt, med valg, regjeringsskifter og partilederbytter og regjeringsperiodene',
    kilde: POP, datatype: 'maling', form: 'linje', enhet: '%', desimaler: 1, skraEtiketter: true, kobleHull: true,
    kategorier: t.kat, serier: [{ navn: kortNavn(p), farge: farge(p), data: mnd.map((x) => x.v) }],
    markeringer: k.markeringer, omrader: k.omrader, referanselinjer: [{ verdi: 4, tekst: 'Sperregrensen' }],
    merknad: 'Hendelsene viser bare når noe skjedde, ikke at det forklarer endringene.',
  };
  const mandat: GrafSpec = {
    id: `pa-m-profil-man-${id}`, tittel: `${kortNavn(p)}: beregnede mandater`, undertittel: 'Mandater med månedssnittet, beregnet av Poll of polls',
    kilde: `${POP} (mandatberegning)`, datatype: 'maling', form: 'linje', enhet: 'mandater', skraEtiketter: true,
    kategorier: t.kat, serier: [{ navn: 'Mandater', farge: farge(p), data: mnd.map((x) => (x.v == null ? null : x.m ?? null)) }],
  };
  const valg: GrafSpec = {
    id: `pa-m-profil-valg-${id}`, tittel: `${kortNavn(p)}: siste måned før valget og valgresultatet`, undertittel: 'Prosent. Snitt av målingene de siste 30 dagene før valgdagen',
    kilde: `${KILDE_EGEN}. ${VALGDIR}`, datatype: 'egen', form: 'stolpe', enhet: '%', desimaler: 1, kategorier: valgAar,
    serier: [
      { navn: 'Målingene', farge: '#C9C5BB', data: valgAar.map((a) => (VALGDAGER[a] ? vinduSnitt(d.malinger, leggTilDager(VALGDAGER[a], -1), p).v : null)) },
      { navn: 'Valgresultat', farge: farge(p), data: valgAar.map((a) => resultatFor(d.valg[a], p) ?? null) },
    ],
  };
  const perByra = useMemo(() => {
    const ms = d.malinger.filter((m) => m.d > leggTilDager(idag(), -180));
    const g = new Map<string, number[]>();
    for (const m of ms) { const v = maalt(m.p[p]); if (v != null) g.set(m.b, [...(g.get(m.b) || []), v]); }
    return [...g.entries()].map(([b, v]) => ({ b, n: v.length, s: rund(snittAv(v)!) })).sort((a, b) => b.n - a.n);
  }, [d, p]);
  return (
    <Seksjon tittel="Ett parti samlet" hoyre={<Segment etikett="Parti" verdi={p} sett={setP} valg={partier.map((x) => ({ id: x, navn: kortNavn(x) }))} />}>
      <div className="stats kompakt">
        <Stat tall={`${fmt(naa.v)} %`} etikett="snitt siste 30 dager" hint={`${naa.n} målinger`} />
        <Stat tall={`${fmt(resultatFor(d.valg?.[SISTE_VALG[0]], p))} %`} etikett={`valget ${SISTE_VALG[0]}`} />
        <Stat tall={`${under4} av ${sist12.length}`} etikett="målinger under 4 % siste år" />
        <Stat tall={iReg.length ? iReg.map((r) => `${r.fra.slice(0, 4)}-${r.til ? r.til.slice(0, 4) : ''}`).join(', ') : 'Nei'} etikett="i regjering" hint={iReg.length ? iReg.map((r) => r.navn).join('; ') : 'ikke siden 2005'} />
      </div>
      <Graf spec={hist} hoyde={380} />
      <div className="rutenett-2">
        <Graf spec={valg} />
        <Graf spec={mandat} />
      </div>
      {perByra.length > 0 && <p className="dempet liten-tekst">Snitt per institutt siste seks måneder: {perByra.map((x) => `${x.b} ${fmt(x.s)} % (${x.n})`).join(', ')}.</p>}
    </Seksjon>
  );
}

// ---------- To partier ----------
function ToPartier({ d, partier }: { d: MalingData; partier: string[] }) {
  const per = usePeriode('alle');
  const [a, setA] = useState(partier.find((p) => partiId(p) === 'A') || partier[0]);
  const [b, setB] = useState(partier.find((p) => partiId(p) === 'FrP') || partier[1]);
  const [metode, setMetode] = useState<'mnd' | 'glidende'>('mnd');
  const t = useMemo(() => lagTidsserie(d, [a, b], { fra: per.fra, til: per.til, metode }), [d, a, b, per.fra, per.til, metode]);
  const diff = t.verdier[a].map((v, i) => (v != null && t.verdier[b][i] != null ? rund(v - t.verdier[b][i]!) : null));
  const spec: GrafSpec = {
    id: `pa-m-diff-${a}-${b}-${per.periode}-${metode}`, tittel: `Avstanden mellom ${kortNavn(a)} og ${kortNavn(b)}`,
    undertittel: `Prosentpoeng: ${kortNavn(a)} minus ${kortNavn(b)}. ${t.enhetTekst}, ${per.navn}`, kilde: KILDE_EGEN, datatype: 'egen', form: 'linje', enhet: 'pp', desimaler: 1,
    skraEtiketter: t.kat.length > 14, kategorier: t.kat, serier: [{ navn: `${kortNavn(a)} minus ${kortNavn(b)}`, farge: farge(a), data: diff }], referanselinjer: [{ verdi: 0, tekst: 'Like store' }],
    merknad: `Over null: ${kortNavn(a)} måles høyere. ${t.metode}`,
  };
  const begge: GrafSpec = {
    id: `pa-m-to-${a}-${b}-${per.periode}-${metode}`, tittel: `${kortNavn(a)} og ${kortNavn(b)}`, undertittel: `${t.enhetTekst}, ${per.navn}`,
    kilde: t.kilde, datatype: t.datatype, form: 'linje', enhet: '%', desimaler: 1, skraEtiketter: t.kat.length > 14, kategorier: t.kat,
    serier: [a, b].map((p) => ({ navn: kortNavn(p), farge: farge(p), data: t.verdier[p] })), merknad: t.metode,
  };
  const valg = partier.map((x) => ({ id: x, navn: kortNavn(x) }));
  return (
    <Seksjon tittel="Sammenlign to partier">
      <div className="lokale-filtre">
        <label className="velger-etikett">Parti <select className="sesjonvelger" value={a} onChange={(e) => setA(e.target.value)}>{valg.map((v) => <option key={v.id} value={v.id}>{v.navn}</option>)}</select></label>
        <label className="velger-etikett">mot <select className="sesjonvelger" value={b} onChange={(e) => setB(e.target.value)}>{valg.map((v) => <option key={v.id} value={v.id}>{v.navn}</option>)}</select></label>
        <PeriodeFilter verdi={per.periode} sett={per.setPeriode} egen={per.egen} settEgen={per.setEgen} />
        <Segment etikett="Beregning" verdi={metode} sett={setMetode} valg={[{ id: 'mnd', navn: 'Månedssnitt' }, { id: 'glidende', navn: 'Glidende 30 dager' }]} />
      </div>
      <div className="rutenett-2"><Graf spec={begge} /><Graf spec={spec} /></div>
      <p className="dempet liten-tekst">Flere partier sammenlignes i grafen øverst ved å velge partiene der.</p>
    </Seksjon>
  );
}

// ---------- Spredning ----------
function Spredning({ d, partier }: { d: MalingData; partier: string[] }) {
  const per = usePeriode('730');
  const [valgte, setValgte] = useState<string[]>(partier.slice(0, 3));
  const mnd = [...new Set(d.malinger.filter((m) => m.d >= per.fra && m.d <= per.til).map((m) => m.d.slice(0, 7)))].sort();
  const sd = (p: string, k: string) => {
    const v = d.malinger.filter((m) => m.d.startsWith(k)).map((m) => maalt(m.p[p])).filter((x): x is number => x != null);
    if (v.length < 4) return null;
    const s = snittAv(v)!; return rund(Math.sqrt(v.reduce((a, x) => a + (x - s) ** 2, 0) / (v.length - 1)));
  };
  const aktive = partier.filter((p) => valgte.includes(p));
  const spec: GrafSpec = {
    id: `pa-m-spredning-${per.periode}-${aktive.join('')}`, tittel: 'Hvor mye målingene spriker', undertittel: `Standardavvik mellom målingene i hver måned, prosentpoeng. ${per.navn[0].toUpperCase()}${per.navn.slice(1)}`,
    kilde: KILDE_EGEN, datatype: 'egen', form: 'linje', enhet: 'pp', desimaler: 1, skraEtiketter: mnd.length > 14, kobleHull: false,
    kategorier: mnd.map(mndNavn), serier: aktive.map((p) => ({ navn: kortNavn(p), farge: farge(p), data: mnd.map((k) => sd(p, k)) })),
    merknad: 'Bare måneder med minst fire målinger. Spredningen er en blanding av tilfeldig utvalgsfeil, forskjeller mellom instituttene og reelle endringer i løpet av måneden. For et parti på 20 prosent gir et utvalg på 1000 en feilmargin på omtrent 2,5 prosentpoeng.',
  };
  return (
    <Seksjon tittel="Variasjon mellom målingene">
      <div className="lokale-filtre"><PeriodeFilter verdi={per.periode} sett={per.setPeriode} egen={per.egen} settEgen={per.setEgen} /><PartiVelger partier={partier} valgt={valgte} sett={setValgte} /></div>
      <Graf spec={spec} />
    </Seksjon>
  );
}

// ---------- Institutter ----------
function ByraPerParti({ d, partier }: { d: MalingData; partier: string[] }) {
  const per = usePeriode('730');
  const [p, setP] = useState(partier[0]);
  const ms = d.malinger.filter((m) => m.d >= per.fra && m.d <= per.til);
  const byraer = [...new Set(ms.map((m) => m.b))].filter((b) => ms.filter((m) => m.b === b).length >= 4);
  const mnd = [...new Set(ms.map((m) => m.d.slice(0, 7)))].sort();
  const snittMnd = new Map(d.snitt.map((s) => [s.mnd, s]));
  const spec: GrafSpec = {
    id: `pa-m-byralinjer-${partiId(p)}-${per.periode}`, tittel: `${kortNavn(p)} målt av hvert institutt`, undertittel: `Prosent. Snitt av instituttets målinger per måned, ${per.navn}. Stiplet: Poll of polls sitt snitt`,
    kilde: KILDE_EGEN, datatype: 'egen', form: 'linje', enhet: '%', desimaler: 1, skraEtiketter: mnd.length > 14, kobleHull: true, kategorier: mnd.map(mndNavn),
    serier: [
      ...byraer.map((b, i) => ({ navn: b, farge: ['#0A0A0A', '#3D99C7', '#E5402A', '#2E9E6E', '#C9A227', '#7D5BA6', '#685048', '#A8A39A'][i % 8], data: mnd.map((k) => { const v = ms.filter((m) => m.b === b && m.d.startsWith(k)).map((m) => maalt(m.p[p])).filter((x): x is number => x != null); const s = snittAv(v); return s == null ? null : rund(s); }) })),
      { navn: 'Snitt (alle)', farge: '#C9C5BB', data: mnd.map((k) => maalt(snittMnd.get(k)?.p[p])) },
    ],
    merknad: 'Institutter med færre enn fire målinger i perioden er utelatt. De fleste institutter måler én til to ganger i måneden, så enkeltmåneder kan være én måling.',
  };
  return (
    <Seksjon tittel="Oppslutning per målingsinstitutt" hoyre={<Segment etikett="Parti" verdi={p} sett={setP} valg={partier.map((x) => ({ id: x, navn: kortNavn(x) }))} />}>
      <div className="lokale-filtre"><PeriodeFilter verdi={per.periode} sett={per.setPeriode} egen={per.egen} settEgen={per.setEgen} /></div>
      <Graf spec={spec} hoyde={380} />
    </Seksjon>
  );
}

