'use client';
import { useHusk } from '../husk';
import { S } from '@/lib/sektor';
import { useEffect, useMemo, useState } from 'react';
import { useData, Seksjon, ElementListe, Chips, Segment } from '../felles';
import { Graf } from '../Graf';
import { perParti, perRepresentant, perTema, sammenlignOverTid, sammenlignPerSesjon, type Enhet } from '@/lib/byggere';
import { PARTIER, PARTI_REKKEFOLGE, partiFarge, partiKort } from '@/lib/parti';
import { SPORSMAL_TYPER, TYPE_NAVN, type ElementType } from '@/lib/types';
import { filterNavn } from '@/lib/analyse';

// Fast rekkefølge for sammenligningsfarger (validert for fargeblindhet i parvise naboer)
const SAMMENLIGN_FARGER = ['#2F86B8', '#E5402A', '#2E9E6E', '#DDA21A', '#8A5AB0', '#B5651D'];

type Dim = 'parti' | 'representant' | 'tema' | 'kategori';

export function Sporsmal({ statistikk = false }: { statistikk?: boolean }) {
  const c = useData();
  const { data, filtrert } = c;
  const [typer, setTyper] = useHusk<ElementType[]>('sp.typer', ['skriftlig', 'muntlig', 'interpellasjon']);
  const [kunKomite, setKunKomite] = useHusk('sp.kunKomite', false);
  const [andre, setAndre] = useHusk('sp.andre', true);
  const [partier, setPartier] = useHusk<string[]>('sp.partier', []);
  const [etterKat, setEtterKat] = useState(false);
  const [utvidTema, setUtvidTema] = useState(false);
  // WA Public Affairs: spørsmålene følger komiteen for området til statsråden de er stilt til
  const erPa = S().id === 'pa';
  const komiteKat = (data.taksonomi.kategorier as { id: string; navn: string; komite?: string }[]).filter((k) => k.komite);
  const [komite, setKomite] = useHusk('sp.komite', '');
  const [sortering, setSortering] = useState<'dato' | 'komite'>('dato');
  // WA Public Affairs: flere filtre (representant, statsråd, besvart, tidsrom og tema)
  const [rep, setRep] = useState('');
  const [statsrad, setStatsrad] = useState('');
  const [besvart, setBesvart] = useState<'' | 'ja' | 'nei'>('');
  const [fraDato, setFraDato] = useState('');
  const [tilDato, setTilDato] = useState('');
  const [tema, setTema] = useState('');
  useEffect(() => {
    // «Flere fra samme representant» og «samme tema» fra spørsmålsvisningen
    const f = (ev: Event) => { const d = (ev as CustomEvent<{ fra?: string; tema?: string }>).detail; if (d.fra) setRep(d.fra); if (d.tema) setTema(d.tema); window.scrollTo({ top: 0, behavior: 'smooth' }); };
    window.addEventListener('sp-filter', f);
    return () => window.removeEventListener('sp-filter', f);
  }, []);

  const liste = useMemo(() => filtrert.filter((e) =>
    SPORSMAL_TYPER.includes(e.type) && typer.includes(e.type) &&
    (andre || e.direkte) &&
    (!kunKomite || (e.fra && data.komite.medlemmer.includes(e.fra))) &&
    (!partier.length || (e.fra && partier.includes(data.personer[e.fra]?.parti || ''))) &&
    (!komite || e.kategori === komite) &&
    (!rep || e.fra === rep) && (!statsrad || e.til === statsrad) && (!besvart || (besvart === 'ja') === !!e.besvartDato) &&
    (!fraDato || (e.dato || '') >= fraDato) && (!tilDato || (e.dato || '').slice(0, 10) <= tilDato) && (!tema || e.temaer.includes(tema))
  ), [filtrert, typer, kunKomite, andre, partier, data, komite, rep, statsrad, besvart, fraDato, tilDato, tema]);
  const spAlle = useMemo(() => filtrert.filter((e) => SPORSMAL_TYPER.includes(e.type)), [filtrert]);
  const repValg = useMemo(() => [...new Set(spAlle.map((e) => e.fra).filter(Boolean) as string[])].sort((a, b) => (data.personer[a]?.navn || '').localeCompare(data.personer[b]?.navn || '', 'nb')), [spAlle, data]);
  const statsradValg = useMemo(() => [...new Set(spAlle.map((e) => e.til).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'nb')), [spAlle]);
  const ekstra = [rep, statsrad, besvart, fraDato, tilDato, tema].filter(Boolean).length;

  const utvalg = [
    typer.length < 3 ? typer.map((t) => TYPE_NAVN[t]).join(', ') : 'Skriftlige spørsmål, spørretimen og interpellasjoner',
    filterNavn(c.filtre.sesjon, data),
    kunKomite ? 'kun komiteens medlemmer' : null,
    komite ? data.komiteNavn[komiteKat.find((k) => k.id === komite)?.komite || ''] : null,
  ].filter(Boolean).join(' · ');

  const sParti = useMemo(() => perParti(liste, c, { id: `sp-parti-${etterKat}`, tittel: `${S().Sp} per parti`, undertittel: utvalg, etterKategori: etterKat }), [liste, c, utvalg, etterKat]);
  const sRep = useMemo(() => perRepresentant(liste, c, { id: 'sp-rep', tittel: `Mest aktive representanter i ${S().sp}`, undertittel: utvalg, topp: 20, kunKomite: true }), [liste, c, utvalg]);
  const temaTopp = Math.max(8, sParti.kategorier.length);
  const sTemaAlle = useMemo(() => perTema(liste, c, { id: 'sp-tema', tittel: `${S().Sp} per tema`, undertittel: utvalg, topp: 40 }), [liste, c, utvalg]);
  const sTema = useMemo(() => utvidTema ? sTemaAlle : { ...sTemaAlle, kategorier: sTemaAlle.kategorier.slice(0, temaTopp), serier: sTemaAlle.serier.map((x) => ({ ...x, data: x.data.slice(0, temaTopp), fargerPerPunkt: x.fargerPerPunkt?.slice(0, temaTopp) })) }, [sTemaAlle, utvidTema, temaTopp]);
  const flereTema = sTemaAlle.kategorier.length - temaTopp;

  return (
    <>
      <div className="lokale-filtre">
        <Chips valg={SPORSMAL_TYPER.map((t) => ({ id: t, navn: TYPE_NAVN[t] }))} valgt={typer} sett={(v) => setTyper(v.length ? v : typer)} />
        {erPa ? (
          <select className="sesjonvelger" value={komite} onChange={(e) => setKomite(e.target.value)} aria-label="Komité">
            <option value="">Alle komiteene</option>
            {komiteKat.map((k) => <option key={k.id} value={k.id}>{data.komiteNavn[k.komite!] || k.navn} ({filtrert.filter((e) => SPORSMAL_TYPER.includes(e.type) && e.kategori === k.id).length})</option>)}
          </select>
        ) : <>
        <label className="bryter"><input type="checkbox" checked={kunKomite} onChange={(e) => setKunKomite(e.target.checked)} /> Kun komiteens medlemmer</label>
        <label className="bryter"><input type="checkbox" checked={andre} onChange={(e) => setAndre(e.target.checked)} /> Ta med {S().sp} til andre statsråder</label>
        </>}
        {erPa && !statistikk && <Segment etikett="Sorter" verdi={sortering} sett={setSortering} valg={[{ id: 'dato', navn: 'Nyeste først' }, { id: 'komite', navn: 'Etter komité' }]} />}
        <div className="chips-med-etikett"><span className="eyebrow">Parti</span><Chips valg={PARTI_REKKEFOLGE.map((p) => ({ id: p, navn: partiKort(p) }))} valgt={partier} sett={setPartier} farge={partiFarge} /></div>
      </div>
      {erPa && (
        <div className="st-filter">
          <label className="velger"><span className="eyebrow">Representant</span>
            <select value={rep} onChange={(e) => setRep(e.target.value)}><option value="">Alle</option>{repValg.map((id) => <option key={id} value={id}>{data.personer[id]?.navn} ({partiKort(data.personer[id]?.parti)})</option>)}</select>
          </label>
          <label className="velger"><span className="eyebrow">Statsråd</span>
            <select value={statsrad} onChange={(e) => setStatsrad(e.target.value)}><option value="">Alle</option>{statsradValg.map((t) => <option key={t} value={t}>{t.charAt(0).toUpperCase() + t.slice(1)}</option>)}</select>
          </label>
          <label className="velger"><span className="eyebrow">Besvart</span>
            <select value={besvart} onChange={(e) => setBesvart(e.target.value as '' | 'ja' | 'nei')}><option value="">Alle</option><option value="ja">Besvart</option><option value="nei">Ubesvart</option></select>
          </label>
          <label className="velger"><span className="eyebrow">Stilt fra</span><input type="date" value={fraDato} onChange={(e) => setFraDato(e.target.value)} /></label>
          <label className="velger"><span className="eyebrow">til</span><input type="date" value={tilDato} onChange={(e) => setTilDato(e.target.value)} /></label>
          {tema && <button className="st-chip" onClick={() => setTema('')}>Tema: {c.temaNavn(tema)} ×</button>}
          {ekstra > 0 && <button className="knapp knapp--stille" onClick={() => { setRep(''); setStatsrad(''); setBesvart(''); setFraDato(''); setTilDato(''); setTema(''); }}>Nullstill ({ekstra})</button>}
        </div>
      )}
      <p className="dempet liten-tekst">{liste.length} spørsmål i utvalget</p>

      {statistikk ? <>
      <div className="rutenett-2">
        <Graf spec={sParti} kontroller={<label className="bryter"><input type="checkbox" checked={etterKat} onChange={(e) => setEtterKat(e.target.checked)} /> Fordel på kategori</label>} />
        <Graf spec={sTema} kontroller={flereTema > 0 ? <button type="button" className="lenkeknapp" onClick={() => setUtvidTema(!utvidTema)}>{utvidTema ? '− Vis færre' : `+ Utvid (${flereTema} temaer til)`}</button> : undefined} />
      </div>
      <Graf spec={sRep} />

      <Sammenligning liste={filtrert.filter((e) => SPORSMAL_TYPER.includes(e.type) && typer.includes(e.type) && (andre || e.direkte) && (!kunKomite || (e.fra && data.komite.medlemmer.includes(e.fra))))} />

      </> : (
      sortering === 'komite' && erPa ? <>
        {komiteKat.map((k) => ({ k, l: liste.filter((e) => e.kategori === k.id) })).filter((x) => x.l.length).sort((a, b) => b.l.length - a.l.length).map(({ k, l }) => (
          <Seksjon key={k.id} tittel={`${data.komiteNavn[k.komite!] || k.navn} (${l.length})`}><ElementListe liste={l} side={5} /></Seksjon>
        ))}
        {liste.some((e) => !komiteKat.some((k) => k.id === e.kategori)) && <Seksjon tittel="Uten komité"><ElementListe liste={liste.filter((e) => !komiteKat.some((k) => k.id === e.kategori))} side={5} /></Seksjon>}
      </> :
      <Seksjon tittel={S().id === 'helse' ? 'Helsespørsmål på Stortinget' : 'Alle spørsmål i utvalget'}>
        <ElementListe liste={liste} />
      </Seksjon>
      )}
    </>
  );
}

export function Sammenligning({ liste, standardDim = 'parti', etikett = S().Sp, enhet = 'spørsmål' }: { liste: ReturnType<typeof useData>['filtrert']; standardDim?: Dim; etikett?: string; enhet?: string }) {
  const c = useData();
  const { data } = c;
  const [dim, setDim] = useState<Dim>(standardDim);
  const [valgt, setValgt] = useState<Record<Dim, string[]>>({
    parti: ['A', 'H', 'FrP', 'SV'],
    representant: [],
    tema: ['legemiddeltilgang', 'kreft', 'sykehus', 'psykisk-rus'],
    kategori: data.taksonomi.kategorier.map((k) => k.id),
  });
  const [visning, setVisning] = useState<'tid' | 'kumulativ' | 'sesjon' | 'samme'>('tid');

  const repValg = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of liste) if (e.fra) m.set(e.fra, (m.get(e.fra) || 0) + 1);
    return [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 40).map(([id]) => ({ id, navn: `${data.personer[id]?.navn} (${partiKort(data.personer[id]?.parti)})` }));
  }, [liste, data]);
  const valg = {
    parti: PARTI_REKKEFOLGE.map((p) => ({ id: p, navn: PARTIER[p].kort })),
    representant: repValg,
    tema: data.taksonomi.temaer.filter((t) => t.id !== 'annet').map((t) => ({ id: t.id, navn: t.navn })),
    kategori: data.taksonomi.kategorier.map((k) => ({ id: k.id, navn: k.navn })),
  }[dim];
  const aktive = dim === 'representant' && !valgt.representant.length ? repValg.slice(0, 4).map((r) => r.id) : valgt[dim];

  // Partier i fast rekkefølge (venstre til høyre), ellers i valgt rekkefølge
  const sortert = dim === 'parti' ? PARTI_REKKEFOLGE.filter((p) => aktive.includes(p)) : aktive;
  const enheter: Enhet[] = sortert.map((id, i) => {
    if (dim === 'parti') return { id, navn: PARTIER[id]?.kort || id, farge: partiFarge(id), treff: (e) => !!e.fra && data.personer[e.fra]?.parti === id };
    if (dim === 'representant') return { id, navn: data.personer[id]?.navn || id, farge: SAMMENLIGN_FARGER[i % 6], treff: (e) => e.fra === id };
    if (dim === 'tema') return { id, navn: c.temaNavn(id), farge: SAMMENLIGN_FARGER[i % 6], treff: (e) => e.temaer.includes(id) };
    return { id, navn: c.katNavn(id), farge: c.katFarge(id), treff: (e) => e.kategori === id };
  });
  const dimNavn = { parti: 'partier', representant: 'representanter', tema: 'temaer', kategori: 'kategorier' }[dim];
  const spec = useMemo(() => {
    const base = { id: `sammenlign-${dim}-${visning}-${aktive.join('_')}`, tittel: `${etikett}: sammenligning av ${dimNavn}` };
    if (visning === 'sesjon' || visning === 'samme')
      return sammenlignPerSesjon(liste, enheter, c.sesjoner, { ...base, enhet, sammePeriode: visning === 'samme', undertittel: visning === 'samme' ? `Antall ${enhet} per sesjon, like mange dager inn i hver sesjon` : `Antall ${enhet} per sesjon` });
    return sammenlignOverTid(liste, enheter, { ...base, kumulativ: visning === 'kumulativ', undertittel: visning === 'kumulativ' ? `Kumulativt antall ${enhet}` : `Antall ${enhet} per måned` });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [liste, dim, visning, aktive.join(','), data]);

  return (
    <Seksjon tittel="Sammenlign">
      <div className="sammenlign-kontroller">
        <div className="velger-gruppe"><span className="eyebrow">Sammenlign</span>
          <Segment etikett="Sammenlign" verdi={dim} sett={setDim} valg={[{ id: 'parti', navn: 'Partier' }, { id: 'representant', navn: 'Representanter' }, { id: 'tema', navn: 'Temaer' }, { id: 'kategori', navn: 'Kategorier' }]} />
        </div>
        <div className="velger-gruppe"><span className="eyebrow">Vis</span>
          <Segment etikett="Visning" verdi={visning} sett={setVisning} valg={[{ id: 'tid', navn: 'Per måned' }, { id: 'kumulativ', navn: 'Kumulativt' }, { id: 'sesjon', navn: 'Per sesjon' }, { id: 'samme', navn: 'Samme periode i fjor' }]} />
        </div>
      </div>
      <div className="sammenlign-valg">
        <span className="eyebrow">Velg {dimNavn} <span className="dempet">({aktive.length} av maks {dim === 'parti' || dim === 'kategori' ? 10 : 6})</span></span>
        <Chips valg={valg} valgt={aktive} sett={(v) => setValgt({ ...valgt, [dim]: v })} maks={dim === 'parti' || dim === 'kategori' ? 10 : 6} farge={dim === 'parti' ? partiFarge : dim === 'kategori' ? c.katFarge : undefined} />
      </div>
      <Graf spec={spec} hoyde={340} />
    </Seksjon>
  );
}
