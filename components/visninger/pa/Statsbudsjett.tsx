'use client';
// WA Public Affairs: statsbudsjettet. Budsjettsakene i Stortinget og hvor de står, budsjettåret, bevilgninger per
// departement (fra config/pa/statsbudsjett.json) og statsregnskapet måned for måned (SSB).
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/sektor';
import { useData, Seksjon, ElementListe, Segment, Stat } from '../../felles';
import { Graf } from '../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { useBudsjettposter, useNokkel, VERSJONER, fmt, pst as pstF, kr, mrd as mrdT, endringPst, type BFil, type Versjon } from './okonomi/felles';
import { aarMed, summer, total, endringer, kpiIndeks, fastPris, postNr, type Endring } from './okonomi/budsjettdata';
import { useFinans } from './okonomi/Finanspolitikk';

interface Regnskap { oppdatert: string; kilde: string; tittel?: string; dimensjoner: string[]; rader: Record<string, string | number>[] }
interface Kapittel { nr: number; navn: string; kat: string; omr: string; b: number; poster: { nr: number; navn: string; b: number; stikkord?: string }[] }
interface Budsjett { aar: number; navn: string; departementer: { navn: string; utgifter: number; inntekter: number; utgifterUtenLan: number; kapitler: Kapittel[] }[]; omrader: { navn: string; utgifter: number }[] }
interface BudsjettFil { kilde: string; forklaring?: string; budsjetter: Budsjett[] }
const mrd = (mill: number) => `${(mill / 1000).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} mrd.`;

const BUDSJETT_RX = /statsbudsjett|nasjonalbudsjett|prop\. 1 s|tilleggsbevilgning|omprioritering|nysaldering|skatter?,? avgifter og toll|rammeområde/i;
const mndKort = (t: string) => { const m = /^(\d{4})M(\d{2})$/.exec(t); return m ? `${['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'][Number(m[2]) - 1]} ${m[1].slice(2)}` : t; };

export function Statsbudsjett() {
  const { filtrert } = useData();
  const saker = useMemo(() => filtrert.filter((e) => (e.type === 'sak' || e.type === 'horing') && BUDSJETT_RX.test(`${e.tittel} ${e.fullTittel || ''}`)), [filtrert]);
  const aapne = saker.filter((e) => e.type === 'sak' && (e.status === 'Til behandling' || e.status === 'Varslet'));
  const fraRegjeringen = useMemo(() => filtrert.filter((e) => e.type === 'regjering' && BUDSJETT_RX.test(`${e.tittel} ${e.beskrivelse || ''}`)), [filtrert]);
  const sporsmal = useMemo(() => filtrert.filter((e) => ['skriftlig', 'muntlig', 'interpellasjon'].includes(e.type) && /budsjett/i.test(e.tittel)), [filtrert]);
  const [r, setR] = useState<Regnskap | null>(null);
  useEffect(() => { fetch(api('statsregnskap')).then((x) => x.json()).then(setR).catch(() => {}); }, []);
  const [fil, setFil] = useState<BudsjettFil | null>(null);
  useEffect(() => { fetch(api('budsjett')).then((x) => x.json()).then(setFil).catch(() => {}); }, []);
  const budsjetter = fil?.budsjetter || [];
  const [aar, setAar] = useState('');
  const b = budsjetter.find((x) => String(x.aar) === aar) || budsjetter[0];
  const [utenLan, setUtenLan] = useState(false);
  const [q, setQ] = useState('');
  const deper = useMemo(() => (b ? [...b.departementer].filter((x) => x.navn !== 'Ymse').sort((x, y) => (utenLan ? y.utgifterUtenLan - x.utgifterUtenLan : y.utgifter - x.utgifter)) : []), [b, utenLan]);
  const sumUtg = b ? b.departementer.reduce((a, x) => a + (utenLan ? x.utgifterUtenLan : x.utgifter), 0) : 0;
  const sumInn = b ? b.departementer.reduce((a, x) => a + x.inntekter, 0) : 0;

  const depGraf: GrafSpec | null = useMemo(() => (b ? {
    id: `pa-budsjett-${b.aar}-${utenLan}`, tittel: `${b.navn}: utgifter per departement`, undertittel: `Milliarder kroner${utenLan ? ', uten lån, aksjer og fondsoverføringer (post 90–99)' : ''}`, kilde: fil?.kilde || 'Gul bok', form: 'liggende',
    kategorier: deper.map((x) => x.navn.replace('departementet', 'dep.')),
    serier: [{ navn: 'Utgifter', data: deper.map((x) => Math.round((utenLan ? x.utgifterUtenLan : x.utgifter) / 100) / 10), farge: '#2F86B8' }],
  } : null), [b, deper, utenLan, fil]);
  const innGraf: GrafSpec | null = useMemo(() => {
    if (!b) return null;
    const alle = b.departementer.flatMap((x) => x.kapitler.filter((k) => k.nr >= 3000)).sort((x, y) => y.b - x.b).slice(0, 15);
    return { id: `pa-budsjett-inn-${b.aar}`, tittel: 'De største inntektene', undertittel: 'Milliarder kroner per kapittel', kilde: fil?.kilde || 'Gul bok', form: 'liggende', kategorier: alle.map((k) => `${k.nr} ${k.navn}`), serier: [{ navn: 'Inntekter', data: alle.map((k) => Math.round(k.b / 100) / 10), farge: '#DDA21A' }] };
  }, [b, fil]);
  const treff = useMemo(() => {
    if (!b || q.trim().length < 3) return [];
    const ql = q.toLowerCase();
    return b.departementer.flatMap((dep) => dep.kapitler.flatMap((k) => k.poster.filter((p) => `${k.nr} ${k.navn} ${p.navn} ${k.kat}`.toLowerCase().includes(ql)).map((p) => ({ dep: dep.navn, k, p })))).slice(0, 80);
  }, [b, q]);

  // Statsregnskapet: én serie per kombinasjon av de andre dimensjonene (for eksempel inntekter og utgifter)
  const regnskapGraf: GrafSpec | null = useMemo(() => {
    if (!r?.rader?.length) return null;
    const andre = r.dimensjoner.filter((x) => !/tid/i.test(x) && new Set(r.rader.map((y) => y[x])).size > 1);
    const tider = [...new Set(r.rader.map((x) => String(x.tid)))].sort();
    const serier = new Map<string, Record<string, number>>();
    for (const x of r.rader) {
      const navn = andre.map((a) => { const t = String(x[a]).replace(/^[A-Z]\.\s*/, '').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1).replace(/statens pensjonsfond - utland/, 'Statens pensjonsfond utland'); }).join(' · ') || 'Verdi';
      if (!serier.has(navn)) serier.set(navn, {});
      serier.get(navn)![String(x.tid)] = Number(x.v);
    }
    const valgte = [...serier.entries()].slice(0, 6);
    return {
      id: 'pa-statsregnskap', tittel: 'Statsregnskapet måned for måned', undertittel: `${r.tittel || ''} (mill. kr)`.trim(), kilde: r.kilde, form: 'linje',
      kategorier: tider.map(mndKort),
      serier: valgte.map(([navn, v], i) => ({ navn, data: tider.map((t) => v[t] ?? 0), farge: ['#2F86B8', '#E5402A', '#2E9E6E', '#DDA21A', '#8A5AB0', '#685048'][i] })),
    };
  }, [r]);


  return (
    <>
      <Oversikt />
      <h2 className="pa-tittel">Gul bok: departementer, inntekter og søk</h2>
      {b ? (
        <>
          <div className="stats kompakt">
            <Stat tall={mrd(sumUtg)} etikett="utgifter" hint={utenLan ? 'uten lån og fondsoverføringer' : 'alle utgiftskapitler'} />
            <Stat tall={mrd(sumInn)} etikett="inntekter" hint="inkludert petroleumsinntektene" />
            <Stat tall={deper[0]?.navn.replace('departementet', 'dep.') || '–'} etikett="største departement" hint={deper[0] ? mrd(utenLan ? deper[0].utgifterUtenLan : deper[0].utgifter) : ''} />
            <Stat tall={b.departementer.reduce((a, x) => a + x.kapitler.length, 0)} etikett="budsjettkapitler" />
          </div>
          <div className="lokale-filtre">
            {budsjetter.length > 1 && <Segment etikett="Budsjett" verdi={String(b.aar)} sett={setAar} valg={budsjetter.map((x) => ({ id: String(x.aar), navn: x.navn }))} />}
            <label className="bryter"><input type="checkbox" checked={utenLan} onChange={(x) => setUtenLan(x.target.checked)} /> Uten lån, aksjer og fondsoverføringer</label>
          </div>
          <div className="rutenett-2 tett">
            {depGraf && <Graf spec={depGraf} />}
            {innGraf && <Graf spec={innGraf} />}
          </div>
          <Seksjon tittel="Departementene">
            <div className="tabell-rull">
              <table className="pa-tabell">
                <thead><tr><th>Departement</th><th style={{ textAlign: 'right' }}>Utgifter</th><th style={{ textAlign: 'right' }}>Uten lån og fond</th><th style={{ textAlign: 'right' }}>Inntekter</th><th style={{ textAlign: 'right' }}>Andel</th></tr></thead>
                <tbody>
                  {deper.map((x) => (
                    <tr key={x.navn}>
                      <td>{x.navn}</td><td style={{ textAlign: 'right' }}>{mrd(x.utgifter)}</td><td style={{ textAlign: 'right' }}>{mrd(x.utgifterUtenLan)}</td><td style={{ textAlign: 'right' }}>{mrd(x.inntekter)}</td>
                      <td style={{ textAlign: 'right' }}>{((utenLan ? x.utgifterUtenLan : x.utgifter) / sumUtg * 100).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} %</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="dempet liten-tekst">{fil?.forklaring} Detaljene kapittel for kapittel står på siden til hvert departement under Regjeringen › Departementene.</p>
          </Seksjon>
          <Seksjon tittel="Søk i budsjettet">
            <input className="sokefelt" type="search" placeholder="Søk etter kapittel eller post, for eksempel «politi», «barnetrygd» eller «1352»" value={q} onChange={(x) => setQ(x.target.value)} aria-label="Søk i budsjettet" />
            {treff.length > 0 && (
              <div className="tabell-rull">
                <table className="pa-tabell">
                  <thead><tr><th>Kap.</th><th>Post</th><th>Navn</th><th>Departement</th><th style={{ textAlign: 'right' }}>Mill. kr</th></tr></thead>
                  <tbody>{treff.map((t) => <tr key={`${t.k.nr}-${t.p.nr}`}><td>{t.k.nr}</td><td>{t.p.nr}</td><td>{t.k.navn}: {t.p.navn}{t.p.stikkord && <span className="dempet"> ({t.p.stikkord})</span>}</td><td className="dempet">{t.dep}</td><td style={{ textAlign: 'right' }}>{t.p.b.toLocaleString('nb-NO')}</td></tr>)}</tbody>
                </table>
              </div>
            )}
            {q.trim().length >= 3 && !treff.length && <p className="tomt">Ingen treff.</p>}
          </Seksjon>
        </>
      ) : (
        <p className="dempet"><span className="spinner" /> Laster budsjettet …</p>
      )}
      {regnskapGraf && <Graf spec={regnskapGraf} hoyde={360} />}
      <Seksjon tittel={`Budsjettsakene i Stortinget (${saker.length}, ${aapne.length} til behandling)`}><ElementListe liste={saker} side={15} /></Seksjon>
      <Seksjon tittel={`Fra departementene (${fraRegjeringen.length})`}><ElementListe liste={fraRegjeringen} side={10} /></Seksjon>
      <Seksjon tittel={`Spørsmål om budsjettet (${sporsmal.length})`}><ElementListe liste={sporsmal} side={10} /></Seksjon>
    </>
  );
}

// =====================================================================
// Budsjettoversikt: valgt år og versjon (DFØ), med nøkkeltall, fordeling og endringer
// =====================================================================
const REGELSTYRT = new Set(['28', '29', '30', '33']);
const tilPost = (id: string) => { try { sessionStorage.setItem('budsjettpost', id); } catch { /* */ } location.hash = '#okonomi/bpost'; };
const kortDep = (n?: string) => (n || '').replace('departementet', 'dep.');

function Oversikt() {
  const f = useBudsjettposter();
  const n = useNokkel();
  const fin = useFinans();
  if (!f?.poster) return f === null ? <p className="dempet"><span className="spinner" /> Laster budsjettpostene …</p> : null;
  return <OversiktInnhold f={f} idx={kpiIndeks(n)} fin={fin?.serie || null} />;
}

function OversiktInnhold({ f, idx, fin }: { f: BFil; idx: Record<string, number> | null; fin: Record<string, { strukturelt: number | null; pstFond: number | null }> | null }) {
  const alleAar = useMemo(() => [...new Set(Object.values(f.poster).flatMap((p) => Object.keys(p.v)))].sort(), [f]);
  const harVersjon = (a: string, v: Versjon) => aarMed(f, v).includes(a);
  const [aar, setAar] = useState(alleAar[alleAar.length - 1]);
  const versjoner = VERSJONER.filter((v) => harVersjon(aar, v.id));
  const [ver, setVer] = useState<Versjon>('forslag');
  const v: Versjon = versjoner.some((x) => x.id === ver) ? ver : versjoner[versjoner.length - 1]?.id || 'saldert';
  const fo = String(Number(aar) - 1);
  // Sammenligningsgrunnlag: saldert budsjett året før (slik Finansdepartementet sammenligner)
  const tU = total(f, aar, v); const tUf = total(f, fo, 'saldert');
  const tI = total(f, aar, v, 'inntekter');
  const nom = endringPst(tU, tUf);
  const real = nom != null && idx?.[aar] && idx?.[fo] ? ((1 + nom / 100) / (idx[aar] / idx[fo]) - 1) * 100 : null;
  const olje = fin?.[aar];
  const vNavn = VERSJONER.find((x) => x.id === v)!.navn;

  const fordeling = (type: 'dep' | 'omr'): GrafSpec => {
    const g = summer(f, aar, v, (_, p) => (type === 'dep' ? kortDep(f.navn.dep[p.d || ''] || 'Ukjent') : `${p.omr} ${f.navn.omr[p.omr || ''] || ''}`.trim()));
    const rader = Object.entries(g).sort((a, b) => b[1] - a[1]).slice(0, type === 'dep' ? 20 : 15);
    return {
      id: `pa-bo-${type}-${aar}-${v}`, tittel: type === 'dep' ? 'Utgifter per departement' : 'Utgifter per programområde', undertittel: `Milliarder kroner. Sammenlignbare utgifter, ${vNavn.toLowerCase()} ${aar}.`,
      kilde: `${f.kilde} Bearbeidet av Wergeland Apenes.`, form: 'liggende', datatype: 'registerdata', skjulLegende: true, desimaler: 1,
      kategorier: rader.map((r) => r[0]), serier: [{ navn: 'Utgifter', farge: type === 'dep' ? '#2F86B8' : '#2E9E6E', data: rader.map((r) => Math.round(r[1] / 1e5) / 10) }],
    };
  };
  const gDep = useMemo(() => fordeling('dep'), [f, aar, v]); // eslint-disable-line react-hooks/exhaustive-deps
  const gOmr = useMemo(() => fordeling('omr'), [f, aar, v]); // eslint-disable-line react-hooks/exhaustive-deps

  // Største endringer fra saldert året før, uten tekniske omlegginger og regelstyrte poster
  const e = useMemo(() => endringer(f, { aar: fo, v: 'saldert' }, { aar, v }, 'sammenlignbar'), [f, aar, fo, v]);
  const reelle = e.filter((x) => !x.omlegging && x.status === 'endret' && !REGELSTYRT.has(x.p.omr || ''));
  const opp = [...reelle].sort((a, b) => b.diff - a.diff).slice(0, 8).filter((x) => x.diff > 0);
  const ned = [...reelle].sort((a, b) => a.diff - b.diff).slice(0, 8).filter((x) => x.diff < 0);

  // Forslag mot vedtatt (saldert) for samme år: Stortingets endringer
  const fv = useMemo(() => (harVersjon(aar, 'forslag') && harVersjon(aar, 'saldert') ? endringer(f, { aar, v: 'forslag' }, { aar, v: 'saldert' }, 'sammenlignbar').filter((x) => Math.abs(x.diff) >= 1000) : null), [f, aar]); // eslint-disable-line react-hooks/exhaustive-deps
  const fvGraf: GrafSpec | null = useMemo(() => {
    if (!fv?.length) return null;
    const g = new Map<string, number>();
    for (const x of fv) { const k = kortDep(f.navn.dep[x.p.d || ''] || 'Ukjent'); g.set(k, (g.get(k) || 0) + x.diff); }
    const rader = [...g.entries()].filter((r) => Math.abs(r[1]) >= 1000).sort((a, b) => b[1] - a[1]);
    return {
      id: `pa-bo-fv-${aar}`, tittel: `Fra forslag til vedtatt budsjett ${aar}`, undertittel: 'Millioner kroner per departement: saldert budsjett minus regjeringens forslag (Prop. 1 S med tillegg).',
      kilde: `${f.kilde} Bearbeidet av Wergeland Apenes.`, form: 'liggende', datatype: 'registerdata', skjulLegende: true,
      merknad: 'Saldert budsjett omfatter også endringer regjeringen selv fremmet i tilleggsproposisjoner før vedtaket, ikke bare Stortingets omprioriteringer.',
      kategorier: rader.map((r) => r[0]), serier: [{ navn: 'Endring', farge: '#8A5AB0', data: rader.map((r) => Math.round(r[1] / 1e3)) }],
    };
  }, [fv, f, aar]);

  const Liste = ({ tittel, liste }: { tittel: string; liste: Endring[] }) => (
    <div>
      <h3 className="liten-overskrift">{tittel}</h3>
      <table className="pa-tabell kompakt"><tbody>{liste.map((x) => (
        <tr key={x.id}>
          <td style={{ textAlign: 'left', whiteSpace: 'normal' }}><button className="lenkeknapp" style={{ fontSize: 'inherit', textAlign: 'left' }} onClick={() => tilPost(x.id)}>{x.p.kn}{x.p.n ? `: ${x.p.n}` : ''}</button> <span className="dempet liten-tekst">{postNr(x.id)}</span></td>
          <td style={{ color: x.diff < 0 ? '#C8102E' : '#2E7D32', whiteSpace: 'nowrap' }}>{x.diff > 0 ? '+' : ''}{kr(x.diff)}</td>
          <td className="dempet" style={{ whiteSpace: 'nowrap' }}>{x.pst != null && Math.abs(x.pst) < 1000 ? pstF(x.pst, 0) : ''}</td>
        </tr>
      ))}</tbody></table>
    </div>
  );

  return (
    <>
      <div className="lokale-filtre">
        <label className="velger-etikett">Budsjettår<select className="sesjonvelger" value={aar} onChange={(x) => setAar(x.target.value)}>{[...alleAar].reverse().map((a) => <option key={a}>{a}</option>)}</select></label>
        <Segment etikett="Versjon" verdi={v} sett={setVer} valg={versjoner.map((x) => ({ id: x.id, navn: x.kort }))} />
      </div>
      <div className="stats kompakt">
        <Stat tall={mrdT(tU)} etikett="sammenlignbare utgifter" hint="uten lån, petroleum og fondsoverføringer" />
        <Stat tall={mrdT(tI)} etikett="inntekter" hint="alle inntektskapitler, inkl. petroleum" />
        <Stat tall={olje?.strukturelt != null ? `${fmt(olje.strukturelt / 1000, 0)} mrd.` : '–'} etikett="oljepengebruk" hint={olje?.pstFond != null ? `strukturelt, ${fmt(olje.pstFond)} % av fondet` : 'ikke tilgjengelig for året'} />
        <Stat tall={pstF(nom)} etikett="nominell utgiftsvekst" hint={`mot saldert ${fo}`} />
        <Stat tall={pstF(real)} etikett="reell utgiftsvekst" hint="deflatert med KPI (egen beregning)" />
      </div>
      <div className="rutenett-2 tett">
        <Graf spec={gDep} />
        <Graf spec={gOmr} />
      </div>
      <Seksjon tittel={`Største endringer fra saldert ${fo}`}>
        <div className="rutenett-2 tett">
          {opp.length ? <Liste tittel="Økninger" liste={opp} /> : <p className="tomt">Ingen sammenlignbare tall.</p>}
          {ned.length ? <Liste tittel="Reduksjoner" liste={ned} /> : <p className="tomt">Ingen sammenlignbare tall.</p>}
        </div>
        <p className="dempet liten-tekst">Løpende priser. Uten folketrygdens regelstyrte utgifter, nye og avviklede poster og trolig tekniske omlegginger. <a href="#okonomi/bendring">Alle endringer</a></p>
      </Seksjon>
      {fvGraf && <Graf spec={fvGraf} />}
      <p className="dempet liten-tekst">Sammenlignbare utgifter: alle utgifter unntatt lån, aksjer og fondsoverføringer (post 90-99), petroleumsvirksomheten og overføringen til Statens pensjonsfond utland. Oljepengebruk: strukturelt oljekorrigert underskudd (Nasjonalbudsjettet). Kilde: DFØ, hentet {f.oppdatert ? new Date(f.oppdatert).toLocaleDateString('nb-NO') : ''}.</p>
    </>
  );
}
