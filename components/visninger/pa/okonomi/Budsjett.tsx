'use client';
// Statsbudsjettet, nye deler: endringer mellom år og versjoner (forslag, saldert, revidert, endelig, regnskap),
// søk i alle poster og virksomheter med postdetaljer, og behandlingen og kalenderen. Grunnlag: DFØs åpne data
// (bevilgninger og statsregnskap 2014-) og Gul bok der vi har datagrunnlaget.
import { useEffect, useMemo, useState } from 'react';
import { useData, Seksjon, Segment, Stat, ElementListe } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import {
  useBudsjettposter, useNokkel, VERSJONER, K, mrd, kr, pst, datoNorsk, regjeringerAar, BegrepLinje, KildeNote,
  type BFil, type BPost, type Versjon,
} from './felles';
import { aarMed, endringer, summer, total, postNr, postNavn, verdi, kpiIndeks, fastPris, UTVALG, type Utvalg, type Endring } from './budsjettdata';
import { useHusk } from '../../../husk';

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
  const [visPst, setVisPst] = useState(false);
  const [fDep, setFDep] = useState('');
  const [fOmr, setFOmr] = useState('');
  const iFilter = (p: BPost) => (!fDep || p.d === fDep) && (!fOmr || p.omr === fOmr);
  const alleAar = useMemo(() => [...new Set(Object.values(f.poster).flatMap((p) => Object.keys(p.v)))].sort(), [f]);

  const filt = (aar: string, v: Versjon) => (fDep || fOmr ? summer(f, aar, v, (_, p) => (iFilter(p) ? 'alle' : null), utvalg).alle ?? null : total(f, aar, v, utvalg));
  const tA = filt(aarA, verA); const tB = filt(aarB, verB);
  const tAreal = real ? fastPris(tA, aarA, aarB, idx) : tA;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const e = useMemo(() => endringer(f, { aar: aarA, v: verA }, { aar: aarB, v: verB }, utvalg).filter((x) => iFilter(x.p)), [f, aarA, verA, aarB, verB, utvalg, fDep, fOmr]);
  const navnA = `${VERSJONER.find((x) => x.id === verA)?.kort} ${aarA}`; const navnB = `${VERSJONER.find((x) => x.id === verB)?.kort} ${aarB}`;
  const sml = `${navnB} mot ${navnA}`;
  const deflert = real && idx ? ` Faste ${aarB}-priser (deflatert med KPI, egen beregning).` : '';

  const gruppeGraf: GrafSpec = useMemo(() => {
    const g = (id: string, p: BPost) => (gruppe === 'dep' ? kortDep(f.navn.dep[p.d || ''] || 'Ukjent') : gruppe === 'omr' ? f.navn.omr[p.omr || ''] || 'Ukjent' : postNavn(id, p));
    const gf = (id: string, p: BPost) => (iFilter(p) ? g(id, p) : null);
    const a = summer(f, aarA, verA, gf, utvalg); const b = summer(f, aarB, verB, gf, utvalg);
    let rader = [...new Set([...Object.keys(a), ...Object.keys(b)])].map((k) => {
      const fra = real ? fastPris(a[k] ?? 0, aarA, aarB, idx) : a[k] ?? 0;
      const d = (b[k] ?? 0) - (fra ?? 0);
      return { k, d, p: fra ? (d / Math.abs(fra)) * 100 : null };
    });
    if (visPst) rader = rader.filter((r) => r.p != null && Math.abs(r.p) < 1000 && Math.abs(r.d) >= 10000);
    const mal = (r: { d: number; p: number | null }) => (visPst ? r.p ?? 0 : r.d);
    rader = rader.sort((x, y) => Math.abs(mal(y)) - Math.abs(mal(x))).slice(0, gruppe === 'post' ? 25 : 30).sort((x, y) => mal(y) - mal(x));
    return {
      id: `pa-bud-endr-${gruppe}-${aarA}${verA}-${aarB}${verB}-${utvalg}-${real}-${visPst}-${fDep}-${fOmr}`,
      tittel: `Endring per ${gruppe === 'dep' ? 'departement' : gruppe === 'omr' ? 'programområde' : 'post (de 25 største)'}: ${sml}`,
      undertittel: `${visPst ? 'Prosent endring' : 'Milliarder kroner'}. ${UTVALG.find((u) => u.id === utvalg)?.navn}${fDep ? `, ${f.navn.dep[fDep]}` : ''}${fOmr ? `, programområde ${fOmr}` : ''}.${deflert}`, kilde: kildeTekst(f), form: 'liggende', datatype: 'registerdata',
      merknad: 'Endringer kan skyldes tekniske omlegginger mellom poster og departementer, ikke bare politiske prioriteringer.',
      kategorier: rader.map((r) => r.k), desimaler: 1,
      serier: [{ navn: 'Endring', data: rader.map((r) => (visPst ? Math.round((r.p ?? 0) * 10) / 10 : Math.round(r.d / 1e5) / 10)), fargerPerPunkt: rader.map((r) => (r.d < 0 ? '#C8102E' : '#2E9E6E')) }],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, aarA, verA, aarB, verB, utvalg, gruppe, real, idx, sml, deflert, visPst, fDep, fOmr]);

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
        <Segment etikett="Mål" verdi={visPst ? 'pst' : 'kr'} sett={(x) => setVisPst(x === 'pst')} valg={[{ id: 'kr', navn: 'Kroner' }, { id: 'pst', navn: 'Prosent' }]} />
        <label className="bryter"><input type="checkbox" checked={real} onChange={(x) => setReal(x.target.checked)} disabled={!idx} /> Faste priser</label>
      </div>
      <div className="lokale-filtre">
        <label className="velger-etikett">Departement<select className="sesjonvelger" value={fDep} onChange={(x) => setFDep(x.target.value)}><option value="">Alle</option>{Object.entries(f.navn.dep).sort((a, b) => a[1].localeCompare(b[1])).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></label>
        <label className="velger-etikett">Programområde<select className="sesjonvelger" value={fOmr} onChange={(x) => setFOmr(x.target.value)}><option value="">Alle</option>{Object.entries(f.navn.omr).sort((a, b) => a[0].localeCompare(b[0])).map(([k, v]) => <option key={k} value={k}>{k} {v}</option>)}</select></label>
        <span className="dempet liten-tekst">Klikk på en post for å følge den over alle år.</span>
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
          <div className="rutenett-2">
            <EndringTabell tittel="Største økninger" liste={okning} f={f} />
            <EndringTabell tittel="Største reduksjoner" liste={kutt} f={f} />
          </div>
          <div className="rutenett-2">
            <EndringTabell tittel={`Nye poster (${nye.length})`} liste={nye.slice(0, 25)} f={f} />
            <EndringTabell tittel={`Avviklede poster (${borte.length})`} liste={borte.slice(0, 25)} f={f} />
          </div>
          <p className="dempet liten-tekst">Nominelle endringer med mindre faste priser er valgt. «Mulig omlegging»: en annen post i samme departement eller kapittel endret seg med nesten samme beløp i motsatt retning (automatisk vurdering, kontroller mot proposisjonen). «Regelstyrt»: folketrygdens utgifter, som følger av regelverk og antall mottakere. Endret strukturen (ny eller avviklet post) vises separat.</p>
        </>
      )}
      <Graf spec={histGraf} hoyde={380} />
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
                  {!x.omlegging && ['28', '29', '30', '33'].includes(x.p.omr || '') && <span className="merke-boks">Regelstyrt</span>}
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
  const [q, setQ] = useHusk('okonomi/Budsjett:q', '');
  const [dep, setDep] = useHusk('okonomi/Budsjett:dep', '');
  const [omr, setOmr] = useState('');
  const [type, setType] = useHusk<'alle' | 'drift' | 'invest' | 'kommune' | 'tilskudd' | 'inntekt'>('okonomi/Budsjett:type', 'alle');
  const [valgt, setValgt] = useState<string | null>(null);
  useEffect(() => { try { const id = sessionStorage.getItem('budsjettpost'); if (id) { setValgt(id); sessionStorage.removeItem('budsjettpost'); } } catch { /* */ } }, []);
  const alleAar = useMemo(() => [...new Set(Object.values(f.poster).flatMap((p) => Object.keys(p.v)))].sort(), [f]);
  const [aar, setAar] = useState(alleAar[alleAar.length - 1]);
  const versjoner = VERSJONER.filter((v) => aarMed(f, v.id).includes(aar));
  const [verValg, setVer] = useState<Versjon>('saldert');
  const ver: Versjon = versjoner.some((x) => x.id === verValg) ? verValg : versjoner[versjoner.length - 1]?.id || 'saldert';
  const fo = String(Number(aar) - 1);
  const [sort, setSort] = useState<{ k: 'kap' | 'navn' | 'til' | 'fra' | 'diff' | 'pst'; ned: boolean }>({ k: 'til', ned: true });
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
    const rader = Object.entries(f.poster).filter(([id, p]) => {
      if (dep && p.d !== dep) return false;
      if (omr && p.omr !== omr) return false;
      if (!typeOk(id)) return false;
      if (!ord.length) return true;
      const tekst = `${postNr(id)} ${id.slice(0, 4)} ${p.kn} ${p.n} ${f.navn.dep[p.d || ''] || ''} ${f.navn.omr[p.omr || ''] || ''} ${f.navn.kat[p.kat || ''] || ''} ${(virkPerPost.get(id) || []).join(' ')}`.toLowerCase();
      return ord.every((o) => tekst.includes(o));
    }).map(([id, p]) => {
      const til = verdi(p, aar, ver); const fra = verdi(p, fo, 'saldert');
      return { id, p, til, fra, diff: til != null || fra != null ? (til || 0) - (fra || 0) : null, pst: til != null && fra ? ((til - fra) / Math.abs(fra)) * 100 : null };
    }).filter((r) => r.til != null || r.fra != null);
    const v = (r: typeof rader[number]) => (sort.k === 'kap' ? r.id : sort.k === 'navn' ? `${r.p.kn} ${r.p.n}` : (r[sort.k] ?? -Infinity));
    return rader.sort((a, b) => { const x = v(a); const y = v(b); const c = typeof x === 'string' ? x.localeCompare(y as string, 'nb') : (x as number) - (y as number); return sort.ned ? -c : c; });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [f, q, dep, omr, type, virkPerPost, aar, ver, fo, sort]);
  const eksport = () => {
    const linjer = [['Kap', 'Post', 'Kapittel', 'Post', 'Departement', `${aar} ${ver} (1000 kr)`, `${fo} saldert (1000 kr)`, 'Endring (1000 kr)', 'Endring %'].join(';')]
      .concat(treff.map((r) => [r.id.slice(0, 4), r.id.slice(4), r.p.kn || '', r.p.n || '', f.navn.dep[r.p.d || ''] || '', r.til ?? '', r.fra ?? '', r.diff ?? '', r.pst == null ? '' : r.pst.toFixed(1).replace('.', ',')].map((x) => `"${String(x).replace(/"/g, '""')}"`).join(';')));
    const blob = new Blob(['\ufeff' + linjer.join('\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = `statsbudsjettet-poster-${aar}-${ver}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  const Th = ({ k, children, venstre }: { k: typeof sort.k; children: React.ReactNode; venstre?: boolean }) => (
    <th style={venstre ? { textAlign: 'left' } : undefined} aria-sort={sort.k === k ? (sort.ned ? 'descending' : 'ascending') : 'none'}>
      <button className="lenkeknapp sorter" onClick={() => setSort((x) => ({ k, ned: x.k === k ? !x.ned : k !== 'kap' && k !== 'navn' }))}>{children}{sort.k === k ? (sort.ned ? ' ▼' : ' ▲') : ''}</button>
    </th>
  );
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
        <label className="velger-etikett">År<select className="sesjonvelger" value={aar} onChange={(x) => setAar(x.target.value)}>{[...alleAar].reverse().map((a) => <option key={a}>{a}</option>)}</select></label>
        <Segment etikett="Versjon" verdi={ver} sett={setVer} valg={versjoner.map((x) => ({ id: x.id, navn: x.kort }))} />
      </div>
      <div className="lokale-filtre">
        <Segment etikett="Posttype" verdi={type} sett={setType} valg={[{ id: 'alle', navn: 'Alle' }, { id: 'drift', navn: 'Drift' }, { id: 'invest', navn: 'Investering' }, { id: 'kommune', navn: 'Til kommuner' }, { id: 'tilskudd', navn: 'Tilskudd' }, { id: 'inntekt', navn: 'Inntekter' }]} />
      </div>
      {valgt && f.poster[valgt] && <PostDetalj id={valgt} p={f.poster[valgt]} f={f} virk={virkPerPost.get(valgt) || []} lukk={() => setValgt(null)} />}
      {virkTreff.length > 0 && (
        <Seksjon tittel="Virksomheter">
          {virkTreff.map(([id, v]) => <Virksomhet key={id} id={id} v={v} f={f} velg={setValgt} />)}
        </Seksjon>
      )}
      <Seksjon tittel={`Kapitler og poster (${treff.length})`} hoyre={<button className="knapp knapp-lys" onClick={eksport} disabled={!treff.length}>Last ned CSV</button>}>
        {treff.length ? (
          <div className="tabell-rull">
            <table className="pa-tabell budsjett-poster">
              <thead><tr><Th k="kap" venstre>Kap.</Th><th style={{ textAlign: 'left' }}>Post</th><Th k="navn" venstre>Navn</Th><Th k="til">{VERSJONER.find((x) => x.id === ver)?.kort} {aar}</Th><Th k="fra">Saldert {fo}</Th><Th k="diff">Endring</Th><Th k="pst">Endring %</Th></tr></thead>
              <tbody>{treff.slice(0, 200).map((t) => (
                <tr key={t.id} className={valgt === t.id ? 'valgt' : ''}>
                  <td style={{ textAlign: 'left' }}>{Number(t.id.slice(0, 4))}</td>
                  <td style={{ textAlign: 'left' }}>{t.id.slice(4)}</td>
                  <td style={{ textAlign: 'left', whiteSpace: 'normal' }}><button className="lenkeknapp" style={{ fontSize: 'inherit', textAlign: 'left' }} onClick={() => { setValgt(t.id); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{t.p.kn}{t.p.n ? `: ${t.p.n}` : ''}</button> <span className="dempet liten-tekst">{kortDep(f.navn.dep[t.p.d || ''])}</span></td>
                  <td>{kr(t.til)}</td><td>{kr(t.fra)}</td>
                  <td style={{ color: (t.diff || 0) < 0 ? '#C8102E' : (t.diff || 0) > 0 ? '#2E7D32' : undefined }}>{t.diff == null ? '–' : `${t.diff > 0 ? '+' : ''}${kr(t.diff)}`}</td>
                  <td>{t.fra == null ? 'Ny' : t.til == null ? 'Avviklet' : t.pst != null && Math.abs(t.pst) < 1000 ? pst(t.pst) : '–'}</td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        ) : <p className="tomt">Ingen treff.</p>}
        {treff.length > 200 && <p className="dempet liten-tekst">Viser 200 av {treff.length}. Snevre inn søket, eller last ned alle som CSV.</p>}
        <p className="dempet liten-tekst">Beløp i løpende kroner. Endring er mot saldert budsjett {fo}. Klikk på navnet for historikk, alle versjoner, departement og dokumenter.</p>
      </Seksjon>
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
  { kort: 'Forberedelse og marskonferansen', mnd: [1, 2, 3], hva: 'Regjeringen forbereder neste års budsjett. Budsjettkonferanse i mars.', vindu: 'Innspill til departementene før marskonferansen.' },
  { kort: 'Revidert budsjett legges fram', mnd: [4, 5], hva: 'Revidert nasjonalbudsjett og kommuneproposisjonen legges fram i mai.', vindu: 'Høringer i finanskomiteen og fagkomiteene om revidert budsjett.' },
  { kort: 'Revidert vedtas', mnd: [6], hva: 'Stortinget vedtar revidert nasjonalbudsjett før sommeren.', vindu: 'Forhandlinger om revidert budsjett.' },
  { kort: 'Avsluttende konferanse', mnd: [7, 8, 9], hva: 'Regjeringens avsluttende budsjettkonferanse i august. Budsjettet er i praksis låst.', vindu: 'Siste mulighet for innspill til regjeringen.' },
  { kort: 'Prop. 1 S legges fram', mnd: [10], hva: 'Statsbudsjettet (Prop. 1 S, Gul bok og Nasjonalbudsjettet) legges fram dagen etter at Stortinget åpner. Fagkomiteene holder budsjetthøringer.', vindu: 'Skriftlige og muntlige innspill til fagkomiteenes høringer.' },
  { kort: 'Rammevedtak', mnd: [11], hva: 'Budsjettforhandlinger, finansinnstillingen (Innst. 2 S) med rammevedtak og partienes alternative budsjetter. Nysalderingen av årets budsjett.', vindu: 'Påvirkning av partiene i forhandlingene.' },
  { kort: 'Endelig vedtak', mnd: [12], hva: 'Fagkomiteenes innstillinger og vedtak per rammeområde. Skatte- og avgiftsvedtakene. Budsjettet er vedtatt før jul.', vindu: 'Endringer innenfor rammene i fagkomiteene.' },
];

const MND = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];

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
  const bekreftet = kommende.filter((k) => k.dato.slice(0, 4) === iAar);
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
      <Seksjon tittel={`Budsjettåret ${iAar}`}>
        <div className="budsjett-tidslinje" role="list">
          {FASER.map((x) => (
            <div key={x.mnd.join()} role="listitem" className={`budsjett-fase${x.mnd.includes(mnd) ? ' aktiv' : ''}`} style={{ gridColumn: `${x.mnd[0]} / span ${x.mnd.length}` }}>
              <strong>{x.mnd.map((m) => MND[m - 1]).filter((_, i, l) => i === 0 || i === l.length - 1).join('–')}</strong>
              <span>{x.kort}</span>
            </div>
          ))}
          <div className="budsjett-idag" style={{ left: `${((mnd - 1 + (new Date().getDate() - 1) / 31) / 12) * 100}%` }} aria-label="I dag"><span>I dag</span></div>
          {bekreftet.map((k, i) => <div key={i} className="budsjett-merke" title={`${datoNorsk(k.dato)}: ${k.tekst}`} style={{ left: `${((Number(k.dato.slice(5, 7)) - 1 + (Number(k.dato.slice(8, 10)) - 1) / 31) / 12) * 100}%` }} />)}
        </div>
        {(() => { const a = FASER.find((x) => x.mnd.includes(mnd)); return a ? <p className="liten-tekst"><strong>Nå:</strong> {a.hva} <span className="dempet">Påvirkning: {a.vindu}</span></p> : null; })()}
        <details className="liten-tekst"><summary>Alle faser</summary>
          <ul className="enkel-liste">{FASER.map((x) => <li key={x.mnd.join()}><strong>{x.mnd.map((m) => MND[m - 1]).join(', ')}:</strong> {x.hva} <span className="dempet">Påvirkning: {x.vindu}</span></li>)}</ul>
        </details>
        <p className="dempet liten-tekst">Fasene er omtrentlige og følger det faste mønsteret i budsjettprosessen. Prikkene på tidslinjen er bekreftede datoer fra Stortingets kalender. <a href="#oversikt/kalender">Kalender</a></p>
      </Seksjon>
      <Seksjon tittel={`Bekreftede datoer: frister, høringer og debatter (${kommende.length})`}>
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
          <p className="liten-tekst">Står i finanskomiteens innstilling (Innst. 2 S) og fagkomiteenes budsjettinnstillinger. Finnes ikke som åpne data, og sammenlignes derfor ikke automatisk.</p>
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
    </>
  );
}
