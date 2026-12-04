'use client';
// Statsbudsjettet, nye deler: endringer mellom år og versjoner (forslag, saldert, revidert, endelig, regnskap),
// søk i alle poster og virksomheter med postdetaljer, og behandlingen og kalenderen. Grunnlag: DFØs åpne data
// (bevilgninger og statsregnskap 2014-) og Gul bok der vi har datagrunnlaget.
import { useEffect, useMemo, useState } from 'react';
import { useData, Seksjon, Segment, Stat, ElementListe } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import {
  useBudsjettposter, useNokkel, VERSJONER, K, mrd, kr, pst, datoNorsk, regjeringerAar, Begrep, BegrepLinje, KildeNote,
  type BFil, type BPost, type Versjon,
} from './felles';
import { aarMed, endringer, summer, total, postNr, postNavn, verdi, kpiIndeks, fastPris, UTVALG, type Utvalg, type Endring } from './budsjettdata';

const kildeTekst = (f: BFil) => `${f.kilde} Bearbeidet av Wergeland Apenes.`;
const tilMrd = (t: number | null) => (t == null ? null : Math.round(t / 1e5) / 10);
const kortDep = (n?: string) => (n || '').replace('departementet', 'dep.');

function Laster({ f }: { f: BFil | null }) {
  if (f === null) return <p className="dempet"><span className="spinner" /> Laster budsjettpostene …</p>;
  return <p className="tomt">Budsjettpostene fra DFØ er ikke hentet ennå. De hentes ved neste dataoppdatering.</p>;
}

// =====================================================================
// Endringer og utvikling
// =====================================================================
export function BudsjettEndringer() {
  const f = useBudsjettposter();
  const n = useNokkel();
  if (!f?.poster) return <Laster f={f ?? null} />;
  return <Endringer f={f} idx={kpiIndeks(n)} />;
}

function Endringer({ f, idx }: { f: BFil; idx: Record<string, number> | null }) {
  const aarS = useMemo(() => aarMed(f, 'saldert'), [f]);
  const aarF = useMemo(() => aarMed(f, 'forslag'), [f]);
  const sisteForslag = aarF[aarF.length - 1];
  const sisteSaldert = aarS[aarS.length - 1];
  // Standard: regjeringens nyeste forslag mot saldert budsjett året før, ellers de to siste salderte budsjettene
  const [aarB, setAarB] = useState(sisteForslag && sisteForslag > sisteSaldert ? sisteForslag : sisteSaldert);
  const [verB, setVerB] = useState<Versjon>(sisteForslag && sisteForslag > sisteSaldert ? 'forslag' : 'saldert');
  const [aarA, setAarA] = useState(String(Number(aarB) - 1));
  const [verA, setVerA] = useState<Versjon>('saldert');
  const [utvalg, setUtvalg] = useState<Utvalg>('sammenlignbar');
  const [gruppe, setGruppe] = useState<'dep' | 'omr' | 'post'>('dep');
  const [real, setReal] = useState(false);
  const alleAar = useMemo(() => [...new Set(Object.values(f.poster).flatMap((p) => Object.keys(p.v)))].sort(), [f]);

  const tA = total(f, aarA, verA, utvalg); const tB = total(f, aarB, verB, utvalg);
  const tAreal = real ? fastPris(tA, aarA, aarB, idx) : tA;
  const e = useMemo(() => endringer(f, { aar: aarA, v: verA }, { aar: aarB, v: verB }, utvalg), [f, aarA, verA, aarB, verB, utvalg]);
  const navnA = `${VERSJONER.find((x) => x.id === verA)?.kort} ${aarA}`; const navnB = `${VERSJONER.find((x) => x.id === verB)?.kort} ${aarB}`;
  const sml = `${navnB} mot ${navnA}`;
  const deflert = real && idx ? ` Faste ${aarB}-priser (deflatert med KPI, egen beregning).` : '';

  const gruppeGraf: GrafSpec = useMemo(() => {
    const g = (id: string, p: BPost) => (gruppe === 'dep' ? kortDep(f.navn.dep[p.d || ''] || 'Ukjent') : gruppe === 'omr' ? f.navn.omr[p.omr || ''] || 'Ukjent' : postNavn(id, p));
    const a = summer(f, aarA, verA, g, utvalg); const b = summer(f, aarB, verB, g, utvalg);
    let rader = [...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => {
      const fra = real ? fastPris(a[k] ?? 0, aarA, aarB, idx) : a[k] ?? 0;
      return { k, d: (b[k] ?? 0) - (fra ?? 0) };
    });
    rader = rader.sort((x, y) => Math.abs(y.d) - Math.abs(x.d)).slice(0, gruppe === 'post' ? 25 : 30).sort((x, y) => y.d - x.d);
    return {
      id: `pa-bud-endr-${gruppe}-${aarA}${verA}-${aarB}${verB}-${utvalg}-${real}`,
      tittel: `Endring per ${gruppe === 'dep' ? 'departement' : gruppe === 'omr' ? 'programområde' : 'post (de 25 største)'}: ${sml}`,
      undertittel: `Milliarder kroner. ${UTVALG.find((u) => u.id === utvalg)?.navn}.${deflert}`, kilde: kildeTekst(f), form: 'liggende', datatype: 'registerdata',
      merknad: 'Endringer kan skyldes tekniske omlegginger mellom poster og departementer, ikke bare politiske prioriteringer.',
      kategorier: rader.map((r) => r.k), desimaler: 1,
      serier: [{ navn: 'Endring', data: rader.map((r) => Math.round(r.d / 1e5) / 10), fargerPerPunkt: rader.map((r) => (r.d < 0 ? '#C8102E' : '#2E9E6E')) }],
    };
  }, [f, aarA, verA, aarB, verB, utvalg, gruppe, real, idx, sml, deflert]);

  const okning = useMemo(() => e.filter((x) => x.status === 'endret').sort((a, b) => b.diff - a.diff).slice(0, 15), [e]);
  const kutt = useMemo(() => e.filter((x) => x.status === 'endret').sort((a, b) => a.diff - b.diff).slice(0, 15), [e]);
  const nye = useMemo(() => e.filter((x) => x.status === 'ny').sort((a, b) => Math.abs(b.til || 0) - Math.abs(a.til || 0)), [e]);
  const borte = useMemo(() => e.filter((x) => x.status === 'borte').sort((a, b) => Math.abs(b.fra || 0) - Math.abs(a.fra || 0)), [e]);

  // Historikk: sammenlignbare utgifter per år og versjon
  const histGraf: GrafSpec = useMemo(() => {
    const basis = alleAar.filter((a) => idx?.[a]).slice(-1)[0] || alleAar[alleAar.length - 1];
    const vers: Versjon[] = ['forslag', 'saldert', 'endelig', 'regnskap'];
    return {
      id: `pa-bud-hist-${utvalg}-${real}`, tittel: `${UTVALG.find((u) => u.id === utvalg)?.navn} per budsjettår`,
      undertittel: `Milliarder kroner${real && idx ? `, faste ${basis}-priser (deflatert med KPI, egen beregning)` : ', løpende priser'}. Regnskapet for ${f.regnskapDelvis} er ikke komplett.`,
      kilde: kildeTekst(f), form: 'stolpe', datatype: 'registerdata', kategorier: alleAar, desimaler: 0,
      omrader: regjeringerAar(alleAar), merknad: 'Skyggelagt: regjeringen som la fram budsjettforslaget.',
      serier: vers.map((v, i) => ({
        navn: VERSJONER.find((x) => x.id === v)!.kort, farge: ['#DDA21A', '#2F86B8', '#2E9E6E', '#685048'][i],
        data: alleAar.map((a) => { const t = total(f, a, v, utvalg); return tilMrd(real ? fastPris(t, a, basis, idx) : t); }),
      })),
    };
  }, [f, alleAar, utvalg, real, idx]);

  const vekstGraf: GrafSpec | null = useMemo(() => {
    if (!idx) return null;
    const aar = aarS.filter((a) => idx[a] && idx[String(Number(a) - 1)] && aarS.includes(String(Number(a) - 1)));
    const nom = aar.map((a) => { const t = total(f, a, 'saldert', utvalg); const fo = total(f, String(Number(a) - 1), 'saldert', utvalg); return t && fo ? ((t - fo) / fo) * 100 : null; });
    const re = aar.map((a, i) => (nom[i] == null ? null : ((1 + nom[i]! / 100) / (idx[a] / idx[String(Number(a) - 1)]) - 1) * 100));
    return {
      id: `pa-bud-vekst-${utvalg}`, tittel: 'Vekst i saldert budsjett fra året før: nominelt og reelt', undertittel: `Prosent. ${UTVALG.find((u) => u.id === utvalg)?.navn}. Reell vekst er deflatert med KPI (egen beregning).`,
      kilde: `${kildeTekst(f)} KPI: SSB tabell 12880.`, form: 'stolpe', datatype: 'egen', kategorier: aar, desimaler: 1, omrader: regjeringerAar(aar),
      merknad: 'Finansdepartementet bruker egne prisanslag for statsbudsjettet. Veksten påvirkes også av tekniske omlegginger.',
      serier: [{ navn: 'Nominell vekst', farge: '#2F86B8', data: nom.map((v) => (v == null ? null : Math.round(v * 10) / 10)) }, { navn: 'Reell vekst', farge: '#2E9E6E', data: re.map((v) => (v == null ? null : Math.round(v * 10) / 10)) }],
    };
  }, [f, aarS, idx, utvalg]);

  const velgAar = (v: string, sett: (x: string) => void) => <select className="sesjonvelger" value={v} onChange={(x) => sett(x.target.value)}>{alleAar.map((a) => <option key={a}>{a}</option>)}</select>;
  const velgVer = (v: Versjon, sett: (x: Versjon) => void) => <select className="sesjonvelger" value={v} onChange={(x) => sett(x.target.value as Versjon)}>{VERSJONER.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select>;

  return (
    <>
      <div className="lokale-filtre">
        <span className="velger-etikett">Fra {velgAar(aarA, setAarA)} {velgVer(verA, setVerA)}</span>
        <span className="velger-etikett">Til {velgAar(aarB, setAarB)} {velgVer(verB, setVerB)}</span>
      </div>
      <div className="lokale-filtre">
        <Segment etikett="Utvalg" verdi={utvalg} sett={setUtvalg} valg={UTVALG} />
        <Segment etikett="Gruppering" verdi={gruppe} sett={setGruppe} valg={[{ id: 'dep', navn: 'Departement' }, { id: 'omr', navn: 'Programområde' }, { id: 'post', navn: 'Post' }]} />
        <label className="bryter"><input type="checkbox" checked={real} onChange={(x) => setReal(x.target.checked)} disabled={!idx} /> Faste priser (reell endring)</label>
      </div>
      <div className="stats kompakt">
        <Stat tall={mrd(tA)} etikett={navnA} hint={UTVALG.find((u) => u.id === utvalg)?.navn} />
        <Stat tall={mrd(tB)} etikett={navnB} />
        <Stat tall={tA != null && tB != null ? mrd(tB - (tAreal ?? tA)) : '–'} etikett={real ? 'reell endring' : 'endring'} hint={tAreal ? pst(((tB ?? 0) - tAreal) / Math.abs(tAreal) * 100) : ''} />
        <Stat tall={nye.length + borte.length} etikett="nye og avviklede poster" hint={`${nye.length} nye, ${borte.length} avviklet`} />
      </div>
      {tA == null || tB == null ? <p className="tomt">Det finnes ikke tall for {tA == null ? navnA : navnB}. Regjeringens forslag har vi bare for årene vi har Gul bok-datagrunnlaget for ({f.forslagAar.join(', ') || 'ingen'}).</p> : (
        <>
          <Graf spec={gruppeGraf} hoyde={Math.max(380, gruppeGraf.kategorier.length * 24)} />
          <BegrepLinje ider={['sammenlignbar', 'omlegging', 'saldert', 'kapittelpost']} />
          <div className="rutenett-2">
            <EndringTabell tittel="Største økninger" liste={okning} f={f} />
            <EndringTabell tittel="Største kutt" liste={kutt} f={f} />
          </div>
          <div className="rutenett-2">
            <EndringTabell tittel={`Nye poster (${nye.length})`} liste={nye.slice(0, 25)} f={f} />
            <EndringTabell tittel={`Avviklede poster (${borte.length})`} liste={borte.slice(0, 25)} f={f} />
          </div>
          <p className="dempet liten-tekst">«Mulig omlegging» betyr at en annen post i samme departement eller kapittel endret seg med nesten samme beløp i motsatt retning. Det tyder på at pengene er flyttet, ikke kuttet eller økt. Vurderingen er automatisk og må kontrolleres mot budsjettproposisjonen.</p>
        </>
      )}
      <Graf spec={histGraf} hoyde={380} />
      <BegrepLinje ider={['saldert', 'rnb', 'nysaldering', 'realvekst']} />
      {vekstGraf && <Graf spec={vekstGraf} hoyde={340} />}
      <KildeNote kilde={`${f.kilde} ${f.avgrensning}`} oppdatert={f.oppdatert} />
    </>
  );
}

function EndringTabell({ tittel, liste, f }: { tittel: string; liste: Endring[]; f: BFil }) {
  return (
    <div className="infoboks">
      <h3>{tittel}</h3>
      {liste.length ? (
        <div className="tabell-rull">
          <table className="pa-tabell">
            <thead><tr><th style={{ textAlign: 'left' }}>Post</th><th>Fra</th><th>Til</th><th>Endring</th></tr></thead>
            <tbody>{liste.map((x) => (
              <tr key={x.id}>
                <td style={{ textAlign: 'left', whiteSpace: 'normal' }}>
                  <a href="#okonomi/bpost" onClick={() => { try { sessionStorage.setItem('budsjettpost', x.id); } catch { /* */ } }}>{postNr(x.id)}</a> {x.p.kn}{x.p.n ? `: ${x.p.n}` : ''}
                  <span className="dempet liten-tekst"> {kortDep(f.navn.dep[x.p.d || ''])}</span>
                  {x.omlegging && <span className="merke-boks" title={`Se post ${x.omlegging}`}>Mulig omlegging ({x.omlegging})</span>}
                </td>
                <td>{kr(x.fra)}</td><td>{kr(x.til)}</td>
                <td style={{ color: x.diff < 0 ? '#C8102E' : '#2E7D32' }}>{x.diff > 0 ? '+' : ''}{kr(x.diff)}{x.pst != null && Math.abs(x.pst) < 1000 ? <span className="dempet"> ({pst(x.pst, 0)})</span> : null}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      ) : <p className="tomt">Ingen.</p>}
    </div>
  );
}

// =====================================================================
// Søk og poster
// =====================================================================
export function BudsjettPoster() {
  const f = useBudsjettposter();
  if (!f?.poster) return <Laster f={f ?? null} />;
  return <Poster f={f} />;
}

function Poster({ f }: { f: BFil }) {
  const [q, setQ] = useState('');
  const [dep, setDep] = useState('');
  const [omr, setOmr] = useState('');
  const [type, setType] = useState<'alle' | 'drift' | 'invest' | 'kommune' | 'tilskudd' | 'inntekt'>('alle');
  const [valgt, setValgt] = useState<string | null>(null);
  useEffect(() => { try { const id = sessionStorage.getItem('budsjettpost'); if (id) { setValgt(id); sessionStorage.removeItem('budsjettpost'); } } catch { /* */ } }, []);
  const sisteAar = useMemo(() => [...new Set(Object.values(f.poster).flatMap((p) => Object.keys(p.v)))].sort().slice(-1)[0], [f]);
  const virkPerPost = useMemo(() => {
    const m = new Map<string, string[]>();
    for (const v of Object.values(f.virksomheter)) for (const p of v.poster) { if (!m.has(p)) m.set(p, []); m.get(p)!.push(v.n); }
    return m;
  }, [f]);
  const typeOk = (id: string) => {
    const p = Number(id.slice(4)); const k = Number(id.slice(0, 4));
    if (type === 'inntekt') return k >= 3000;
    if (k >= 3000) return type === 'alle';
    return type === 'alle' || (type === 'drift' && p < 30) || (type === 'invest' && p >= 30 && p < 50) || (type === 'kommune' && p >= 60 && p < 70) || (type === 'tilskudd' && ((p >= 50 && p < 60) || (p >= 70 && p < 90)));
  };
  const treff = useMemo(() => {
    const ord = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!ord.length && !dep && !omr && type === 'alle') return [];
    return Object.entries(f.poster).filter(([id, p]) => {
      if (dep && p.d !== dep) return false;
      if (omr && p.omr !== omr) return false;
      if (!typeOk(id)) return false;
      if (!ord.length) return true;
      const tekst = `${postNr(id)} ${id.slice(0, 4)} ${p.kn} ${p.n} ${f.navn.dep[p.d || ''] || ''} ${f.navn.omr[p.omr || ''] || ''} ${f.navn.kat[p.kat || ''] || ''} ${(virkPerPost.get(id) || []).join(' ')}`.toLowerCase();
      return ord.every((o) => tekst.includes(o));
    }).map(([id, p]) => ({ id, p, b: verdi(p, sisteAar, 'saldert') ?? verdi(p, sisteAar, 'forslag') ?? verdi(p, String(Number(sisteAar) - 1), 'saldert') }))
      .sort((a, b) => Math.abs(b.b || 0) - Math.abs(a.b || 0));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, q, dep, omr, type, virkPerPost, sisteAar]);
  const virkTreff = useMemo(() => (q.trim().length >= 3 ? Object.entries(f.virksomheter).filter(([, v]) => v.n.toLowerCase().includes(q.trim().toLowerCase())).slice(0, 8) : []), [f, q]);
  const depListe = Object.entries(f.navn.dep).sort((a, b) => a[1].localeCompare(b[1]));
  const omrListe = Object.entries(f.navn.omr).sort((a, b) => a[0].localeCompare(b[0]));

  return (
    <>
      <input className="sokefelt okonomi-sok" type="search" value={q} onChange={(x) => setQ(x.target.value)} aria-label="Søk i statsbudsjettet"
        placeholder="Søk etter kapittel, post, ordning, virksomhet eller departement, for eksempel «0732», «Enova», «barnetrygd» eller «NAV»" />
      <div className="lokale-filtre">
        <label className="velger-etikett">Departement<select className="sesjonvelger" value={dep} onChange={(x) => setDep(x.target.value)}><option value="">Alle</option>{depListe.map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="velger-etikett">Politikkområde<select className="sesjonvelger" value={omr} onChange={(x) => setOmr(x.target.value)}><option value="">Alle</option>{omrListe.map(([k, v]) => <option key={k} value={k}>{k} {v}</option>)}</select></label>
        <Segment etikett="Posttype" verdi={type} sett={setType} valg={[{ id: 'alle', navn: 'Alle' }, { id: 'drift', navn: 'Drift' }, { id: 'invest', navn: 'Investering' }, { id: 'kommune', navn: 'Til kommuner' }, { id: 'tilskudd', navn: 'Tilskudd' }, { id: 'inntekt', navn: 'Inntekter' }]} />
      </div>
      {valgt && f.poster[valgt] && <PostDetalj id={valgt} p={f.poster[valgt]} f={f} virk={virkPerPost.get(valgt) || []} lukk={() => setValgt(null)} />}
      {virkTreff.length > 0 && (
        <Seksjon tittel="Virksomheter">
          {virkTreff.map(([id, v]) => <Virksomhet key={id} id={id} v={v} f={f} velg={setValgt} />)}
        </Seksjon>
      )}
      {treff.length > 0 && (
        <Seksjon tittel={`Poster (${treff.length})`}>
          <div className="tabell-rull">
            <table className="pa-tabell">
              <thead><tr><th style={{ textAlign: 'left' }}>Post</th><th style={{ textAlign: 'left' }}>Departement</th><th>Saldert {sisteAar}</th><th /></tr></thead>
              <tbody>{treff.slice(0, 150).map((t) => (
                <tr key={t.id}>
                  <td style={{ textAlign: 'left', whiteSpace: 'normal' }}><button className="lenkeknapp" style={{ fontSize: 'inherit' }} onClick={() => { setValgt(t.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{postNr(t.id)}</button> {t.p.kn}{t.p.n ? `: ${t.p.n}` : ''}</td>
                  <td style={{ textAlign: 'left', whiteSpace: 'normal' }} className="dempet">{kortDep(f.navn.dep[t.p.d || ''])}</td>
                  <td>{kr(t.b)}</td>
                  <td><button className="lenkeknapp" onClick={() => { setValgt(t.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>Detaljer</button></td>
                </tr>
              ))}</tbody>
            </table>
          </div>
          {treff.length > 150 && <p className="dempet liten-tekst">Viser de 150 største. Snevre inn søket for å se flere.</p>}
        </Seksjon>
      )}
      {(q || dep || omr || type !== 'alle') && !treff.length && !virkTreff.length && <p className="tomt">Ingen treff.</p>}
      {!q && !dep && !omr && type === 'alle' && !valgt && <p className="dempet">Søk etter en post eller velg et departement eller politikkområde for å se postene. Klikk på en post for historikk, alle budsjettversjoner og regnskap.</p>}
      <BegrepLinje ider={['kapittelpost', 'programomrade', 'saldert']} />
      <KildeNote kilde={f.kilde} oppdatert={f.oppdatert} />
    </>
  );
}

function PostDetalj({ id, p, f, virk, lukk }: { id: string; p: BPost; f: BFil; virk: string[]; lukk: () => void }) {
  const aar = Object.keys(p.v).sort();
  const spec: GrafSpec = {
    id: `pa-post-${id}`, tittel: `Post ${postNr(id)} ${p.kn || ''}${p.n ? `: ${p.n}` : ''}`, undertittel: 'Millioner kroner per budsjettår og versjon',
    kilde: kildeTekst(f), form: 'stolpe', datatype: 'registerdata', kategorier: aar, omrader: regjeringerAar(aar),
    serier: (['forslag', 'saldert', 'endelig', 'regnskap'] as Versjon[]).map((v, i) => ({
      navn: VERSJONER.find((x) => x.id === v)!.kort, farge: ['#DDA21A', '#2F86B8', '#2E9E6E', '#685048'][i],
      data: aar.map((a) => { const b = verdi(p, a, v); return b == null ? null : Math.round(b / 100) / 10; }),
    })).filter((s) => s.data.some((x) => x != null)),
  };
  const pnr = Number(id.slice(4));
  const art = Number(id.slice(0, 4)) >= 3000 ? 'Inntektspost' : pnr < 30 ? 'Driftsutgifter' : pnr < 50 ? 'Nybygg, anlegg og investeringer' : pnr < 60 ? 'Overføringer til andre statsregnskap' : pnr < 70 ? 'Overføringer til kommuner' : pnr < 90 ? 'Overføringer til private og andre' : 'Utlån og lånetransaksjoner';
  return (
    <div className="infoboks bred">
      <div style={{ display: 'flex', justifyContent: 'space-between', gap: 12 }}>
        <h3>Post {postNr(id)}: {p.kn}{p.n ? `, ${p.n}` : ''}</h3>
        <button className="lenkeknapp" onClick={lukk}>Lukk</button>
      </div>
      <p className="dempet">{f.navn.dep[p.d || ''] || ''} · Programområde {p.omr} {f.navn.omr[p.omr || ''] || ''} · {f.navn.kat[p.kat || ''] ? `Programkategori ${p.kat} ${f.navn.kat[p.kat || '']} · ` : ''}{art}{p.x ? ' · Holdes utenfor sammenlignbare utgifter' : ''}</p>
      {virk.length > 0 && <p className="dempet">Regnskapsført av: {virk.slice(0, 6).join(', ')}</p>}
      <Graf spec={spec} hoyde={320} />
      <div className="tabell-rull">
        <table className="pa-tabell">
          <thead><tr><th style={{ textAlign: 'left' }}>År</th>{VERSJONER.map((v) => <th key={v.id}>{v.kort}</th>)}<th>Overført fra året før</th><th>Endring saldert mot året før</th></tr></thead>
          <tbody>{aar.map((a) => {
            const s = verdi(p, a, 'saldert'); const sf = verdi(p, String(Number(a) - 1), 'saldert');
            return (
              <tr key={a}><td style={{ textAlign: 'left' }}>{a}{a === f.regnskapDelvis ? ' *' : ''}</td>{VERSJONER.map((v) => <td key={v.id}>{kr(verdi(p, a, v.id))}</td>)}<td>{kr(p.v[a]?.[K.overfort])}</td>
                <td>{s != null && sf ? pst(((s - sf) / Math.abs(sf)) * 100) : '–'}</td></tr>
            );
          })}</tbody>
        </table>
      </div>
      <p className="dempet liten-tekst">* Regnskapet for {f.regnskapDelvis} er ikke komplett. Formål og omtale av posten står i departementets budsjettproposisjon (Prop. 1 S) på <a href="https://www.statsbudsjettet.no/" target="_blank" rel="noreferrer">statsbudsjettet.no</a>, og alle bevilgningsvedtak for posten finnes hos <a href="https://statsregnskapet.dfo.no/" target="_blank" rel="noreferrer">DFØ (statsregnskapet.no)</a>.</p>
    </div>
  );
}

function Virksomhet({ id, v, f, velg }: { id: string; v: BFil['virksomheter'][string]; f: BFil; velg: (id: string) => void }) {
  const aar = Object.keys(v.aar).sort();
  const spec: GrafSpec = {
    id: `pa-virk-${id}`, tittel: `${v.n}: regnskapsførte utgifter`, undertittel: 'Millioner kroner per år, sammenlignbare utgifter', kilde: kildeTekst(f), form: 'stolpe', datatype: 'registerdata',
    kategorier: aar, merknad: `Regnskapet for ${f.regnskapDelvis} er ikke komplett.`, serier: [{ navn: 'Utgifter', farge: '#2F86B8', data: aar.map((a) => Math.round(v.aar[a] / 100) / 10) }],
  };
  return (
    <div className="infoboks bred">
      <h3>{v.n} <span className="dempet liten-tekst">org.nr. {id} · {f.navn.dep[v.d || ''] || ''}</span></h3>
      <Graf spec={spec} hoyde={260} />
      <p className="dempet">Største poster: {v.poster.slice(0, 8).map((p, i) => <span key={p}>{i ? ', ' : ''}<button className="lenkeknapp" style={{ fontSize: 'inherit' }} onClick={() => velg(p)}>{postNr(p)}</button>{f.poster[p]?.n ? ` ${f.poster[p].n}` : ''}</span>)}</p>
    </div>
  );
}

// =====================================================================
// Behandling og kalender
// =====================================================================
const BUDSJETT_RX = /statsbudsjett|nasjonalbudsjett|prop\. 1 s|tilleggsbevilgning|omprioritering|nysaldering|skatter?,? avgifter og toll|rammeområde|revidert/i;
// Faste faser i budsjettåret. Datoene for inneværende år står i kalenderen når Stortinget har publisert dem.
const FASER = [
  { mnd: [1, 2, 3], hva: 'Regjeringen forbereder neste års budsjett. Budsjettkonferanse i mars.', vindu: 'Innspill til departementene før marskonferansen.' },
  { mnd: [4, 5], hva: 'Revidert nasjonalbudsjett og kommuneproposisjonen legges fram i mai.', vindu: 'Høringer i finanskomiteen og fagkomiteene om revidert budsjett.' },
  { mnd: [6], hva: 'Stortinget vedtar revidert nasjonalbudsjett før sommeren.', vindu: 'Forhandlinger om revidert budsjett.' },
  { mnd: [7, 8, 9], hva: 'Regjeringens avsluttende budsjettkonferanse i august. Budsjettet er i praksis låst.', vindu: 'Siste mulighet for innspill til regjeringen.' },
  { mnd: [10], hva: 'Statsbudsjettet (Prop. 1 S, Gul bok og Nasjonalbudsjettet) legges fram dagen etter at Stortinget åpner. Fagkomiteene holder budsjetthøringer.', vindu: 'Skriftlige og muntlige innspill til fagkomiteenes høringer.' },
  { mnd: [11], hva: 'Budsjettforhandlinger, finansinnstillingen (Innst. 2 S) med rammevedtak og partienes alternative budsjetter. Nysalderingen av årets budsjett.', vindu: 'Påvirkning av partiene i forhandlingene.' },
  { mnd: [12], hva: 'Fagkomiteenes innstillinger og vedtak per rammeområde. Skatte- og avgiftsvedtakene. Budsjettet er vedtatt før jul.', vindu: 'Endringer innenfor rammene i fagkomiteene.' },
];

export function BudsjettProsess() {
  const { filtrert, data } = useData();
  const f = useBudsjettposter();
  const mnd = new Date().getMonth() + 1;
  const iAar = String(new Date().getFullYear());
  const idag = new Date().toISOString().slice(0, 10);
  const saker = useMemo(() => filtrert.filter((e) => e.type === 'sak' && BUDSJETT_RX.test(`${e.tittel} ${e.fullTittel || ''}`)), [filtrert]);
  const aapne = saker.filter((e) => e.status === 'Til behandling' || e.status === 'Varslet');
  const kommende = useMemo(() => {
    const ut: { dato: string; tekst: string; url?: string; type: string }[] = [];
    for (const s of data.kalender?.salen || []) if (s.dato >= idag && BUDSJETT_RX.test(`${s.tekst} ${s.henvisning || ''}`)) ut.push({ dato: s.dato, tekst: s.tekst, type: 'Debatt i salen', url: s.sakId ? `https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${s.sakId}` : undefined });
    for (const e of saker) {
      const fr = e.frister || {};
      if (fr.avgivelsesfrist && fr.avgivelsesfrist >= idag) ut.push({ dato: fr.avgivelsesfrist, tekst: `Frist for innstilling: ${e.tittel}`, type: data.komiteNavn[e.komite || ''] || 'Komité', url: e.url });
      if (fr.horingsfrist && fr.horingsfrist >= idag) ut.push({ dato: fr.horingsfrist, tekst: `Høringsfrist: ${e.tittel}`, type: 'Høring', url: e.url });
      if (fr.horing && fr.horing >= idag) ut.push({ dato: fr.horing, tekst: `Høring: ${e.tittel}`, type: 'Høring', url: e.url });
    }
    return ut.sort((a, b) => a.dato.localeCompare(b.dato)).slice(0, 40);
  }, [data, saker, idag]);
  const vedtak = (f?.props?.[iAar] || []).filter((v) => /Prop|Innst/.test(v.t));
  const perKomite = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of aapne) { const k = data.komiteNavn[e.komite || ''] || 'Ikke fordelt'; m.set(k, (m.get(k) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1]);
  }, [aapne, data]);
  return (
    <>
      <div className="stats kompakt">
        <Stat tall={aapne.length} etikett="budsjettsaker til behandling" />
        <Stat tall={kommende.length} etikett="kommende frister og debatter" />
        <Stat tall={vedtak.length} etikett={`bevilgningsvedtak i ${iAar}`} hint="proposisjoner og innstillinger" />
      </div>
      <Seksjon tittel="Hvor vi er i budsjettåret">
        <ol className="budsjett-faser">
          {FASER.map((x) => (
            <li key={x.mnd.join()} className={x.mnd.includes(mnd) ? 'aktiv' : ''}>
              <strong>{x.mnd.map((m) => ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'][m - 1]).join('-')}</strong>
              <span>{x.hva}</span>
              <span className="dempet liten-tekst">Påvirkning: {x.vindu}</span>
            </li>
          ))}
        </ol>
        <BegrepLinje ider={['budsjettprosessen', 'saldert', 'rnb', 'nysaldering']} />
      </Seksjon>
      <Seksjon tittel={`Kommende frister, høringer og debatter (${kommende.length})`}>
        {kommende.length ? (
          <ul className="enkel-liste">{kommende.map((k, i) => <li key={i}><strong>{datoNorsk(k.dato)}</strong> <span className="merke-boks">{k.type}</span> {k.url ? <a href={k.url} target="_blank" rel="noreferrer">{k.tekst}</a> : k.tekst}</li>)}</ul>
        ) : <p className="tomt">Ingen publiserte frister eller debatter om budsjettet akkurat nå. Alle datoer står i Kalender under Oversikt.</p>}
      </Seksjon>
      <div className="rutenett-2">
        <div className="infoboks">
          <h3>Budsjettsaker til behandling, per komité</h3>
          {perKomite.length ? <ul className="enkel-liste">{perKomite.map(([k, n]) => <li key={k}>{k}: <strong>{n}</strong></li>)}</ul> : <p className="dempet">Ingen budsjettsaker til behandling akkurat nå.</p>}
        </div>
        <div className="infoboks">
          <h3>Partienes alternative budsjetter</h3>
          <p>Partiene som ikke står bak budsjettforliket, legger fram sine forslag i finanskomiteens innstilling (Innst. 2 S) og fagkomiteenes budsjettinnstillinger. Forslagene finnes bare som tekst og tabeller i innstillingene, ikke som åpne data, så de kan ikke sammenlignes automatisk her ennå.</p>
          <p><a href="https://www.stortinget.no/no/Saker-og-publikasjoner/Publikasjoner/Innstillinger/" target="_blank" rel="noreferrer">Innstillingene på stortinget.no</a></p>
        </div>
      </div>
      <Seksjon tittel={`Vedtak som har endret årets budsjett (${vedtak.length})`}>
        {vedtak.length ? (
          <div className="tabell-rull">
            <table className="pa-tabell">
              <thead><tr><th style={{ textAlign: 'left' }}>Dato</th><th style={{ textAlign: 'left' }}>Vedtak</th><th>Poster</th><th>Netto endring</th></tr></thead>
              <tbody>{[...vedtak].reverse().map((v, i) => <tr key={i}><td style={{ textAlign: 'left' }}>{v.dato ? datoNorsk(v.dato) : ''}</td><td style={{ textAlign: 'left', whiteSpace: 'normal' }}>{v.lenke ? <a href={v.lenke} target="_blank" rel="noreferrer">{v.t}</a> : v.t}</td><td>{v.antall}</td><td>{kr(v.sum)}</td></tr>)}</tbody>
            </table>
          </div>
        ) : <p className="tomt">{f ? 'Ingen vedtak registrert hos DFØ for i år ennå.' : 'Laster …'}</p>}
        <p className="dempet liten-tekst">Kilde: DFØ, bevilgningsvedtak per post. Lenken går til komiteens innstilling på stortinget.no. Summen gjelder alle utgifts- og inntektsposter vedtaket endret.</p>
      </Seksjon>
      <Seksjon tittel={`Budsjettsakene i Stortinget (${saker.length})`}><ElementListe liste={saker} side={10} /></Seksjon>
      <p className="dempet liten-tekst">Les også om <Begrep id="statsbudsjettet">statsbudsjettets oppbygging</Begrep> og <Begrep id="handlingsregelen">handlingsregelen</Begrep>.</p>
    </>
  );
}
