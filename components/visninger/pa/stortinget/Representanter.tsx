'use client';
// Representantene: søkbar oversikt over alle stortingsrepresentantene med filtre, en profil per representant
// (verv, bakgrunn, dokumentert aktivitet) og sammenligning av aktivitet innenfor selvvalgte politikkområder.
import { useMemo, useState } from 'react';
import { useData, Seksjon, Stat, Portrett, PartiMerke, ElementListe, Chips, useUnderside } from '../../../felles';
import { Graf } from '../../../Graf';
import { useSamling } from '../../../Samling';
import { perTema } from '@/lib/byggere';
import type { GrafSpec } from '@/lib/graf';
import { PARTIER, PARTI_REKKEFOLGE, partiFarge, partiKort, representantUrl } from '@/lib/parti';
import { SPORSMAL_TYPER } from '@/lib/types';
import { datoKort, maneder, mndNavn, mndNokkel, sesjonKort } from '@/lib/analyse';
import { useStortinget, useDebatterPa, vervNa, komiteRolle, gruppeVerv, presidentVerv, erLedelse, rolleRang, DataStatus, type Bio } from './felles';
import { useHusk } from '../../../husk';

const SPESIELLE = new Set(['KOR', 'EOS', 'UUFK', 'FULLMAKT', 'PRES', 'VALG']);
const KILDE = 'Stortinget (data.stortinget.no). Bearbeidet av Wergeland Apenes.';
const FORBEHOLD = 'Antall spørsmål, forslag og innlegg viser dokumentert aktivitet, ikke politisk innflytelse. Verv, forhandlinger og arbeid i partiet synes ikke i tallene.';

type Aktivitet = { sp: number; rf: number; so: number; inn: number };

function useAktivitet() {
  const { data, filtrert } = useData();
  const { d: deb } = useDebatterPa();
  return useMemo(() => {
    const m = new Map<string, Aktivitet>();
    const f = (id: string) => { if (!m.has(id)) m.set(id, { sp: 0, rf: 0, so: 0, inn: 0 }); return m.get(id)!; };
    for (const e of filtrert) {
      if (SPORSMAL_TYPER.includes(e.type) && e.fra) f(e.fra).sp++;
      if (e.type === 'sak' && e.dokType === 'Representantforslag') for (const id of e.forslagstillere || []) f(id).rf++;
      if (e.type === 'sak') for (const id of e.saksordforere || []) f(id).so++;
    }
    // Debattinnlegg: bare debatter om saker som er med i utvalget (følger filtrene), pluss spørretimen uten filtre
    const saker = new Set(filtrert.filter((e) => e.type === 'sak').map((e) => Number(e.id.replace('sak-', ''))));
    const ses = new Set(filtrert.map((e) => e.sesjon));
    if (deb) for (const r of Object.values(deb)) if (ses.has(r.sesjon)) for (const del of r.deler) {
      if (del.type === 'sak' && del.sakId && !saker.has(del.sakId)) continue;
      for (const i of del.innlegg) if (i.p && data.personer[i.p]) f(i.p).inn++;
    }
    return { m, harDebatter: !!deb && Object.keys(deb).length > 0 };
  }, [filtrert, deb, data]);
}

export function Representanter() {
  const [side, setSide] = useUnderside();
  if (side) return <RepProfil id={side} tilbake={() => setSide('')} />;
  return <RepListe apne={setSide} />;
}

function RepListe({ apne }: { apne: (id: string) => void }) {
  const c = useData();
  const { data } = c;
  const { d: st, feil } = useStortinget();
  const { m: akt, harDebatter } = useAktivitet();
  const [navn, setNavn] = useHusk('stortinget/Representanter:navn', '');
  const [parti, setParti] = useHusk<string[]>('stortinget/Representanter:parti', []);
  const [komite, setKomite] = useHusk('stortinget/Representanter:komite', '');
  const [fylke, setFylke] = useHusk('stortinget/Representanter:fylke', '');
  const [verv, setVerv] = useHusk('stortinget/Representanter:verv', '');
  const [hvem, setHvem] = useHusk<'faste' | 'alle'>('stortinget/Representanter:hvem', 'faste');
  const [sorter, setSorter] = useHusk<'navn' | 'parti' | 'sp' | 'rf' | 'so' | 'inn'>('stortinget/Representanter:sorter', 'parti');
  const [valgte, setValgte] = useState<string[]>([]);
  const [antall, setAntall] = useState(30);

  const fylker = useMemo(() => [...new Set(Object.values(data.personer).filter((p) => p.aktiv).map((p) => p.fylke).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'nb')), [data]);
  const komiteer = Object.entries(data.komiteNavn).filter(([id]) => !SPESIELLE.has(id)).sort((a, b) => a[1].localeCompare(b[1], 'nb'));
  const rader = useMemo(() => Object.entries(data.personer)
    .filter(([, p]) => (hvem === 'faste' ? p.aktiv && !p.vara : p.aktiv || !p.vara))
    .map(([id, p]) => ({ id, p, b: st?.bio[id], a: akt.get(id) || { sp: 0, rf: 0, so: 0, inn: 0 } }))
    .filter(({ p, b }) => {
      if (navn && !p.navn.toLowerCase().includes(navn.toLowerCase())) return false;
      if (parti.length && !parti.includes(p.parti || '')) return false;
      if (komite && !p.komiteer?.includes(komite)) return false;
      if (fylke && p.fylke !== fylke) return false;
      if (verv === 'komiteledelse' && !vervNa(b).some((v) => v.t === 'FAG' && erLedelse(v.v))) return false;
      if (verv === 'gruppe' && !gruppeVerv(b).length) return false;
      if (verv === 'president' && !presidentVerv(b).length) return false;
      return true;
    })
    .sort((x, y) => sorter === 'navn' ? x.p.navn.localeCompare(y.p.navn, 'nb')
      : sorter === 'parti' ? PARTI_REKKEFOLGE.indexOf(x.p.parti || '') - PARTI_REKKEFOLGE.indexOf(y.p.parti || '') || x.p.navn.localeCompare(y.p.navn, 'nb')
        : y.a[sorter] - x.a[sorter] || x.p.navn.localeCompare(y.p.navn, 'nb')),
  [data, st, akt, navn, parti, komite, fylke, verv, hvem, sorter]);

  const omrade = c.filtre.kategorier.length ? c.katNavn(c.filtre.kategorier[0]) : 'alle politikkområder';
  const sammenlign: GrafSpec | null = valgte.length ? {
    id: `rep-sammenlign-${valgte.join('-')}-${c.filtre.kategorier.join('')}`, tittel: 'Dokumentert aktivitet', undertittel: `${omrade}. ${c.filtre.sesjon.startsWith('p:') ? 'Hele stortingsperioden' : `Sesjonen ${sesjonKort(c.filtre.sesjon)}`}`,
    kilde: KILDE, datatype: 'egen', form: 'stolpe', kategorier: ['Spørsmål', 'Representantforslag', 'Saksordfører', ...(harDebatter ? ['Debattinnlegg'] : [])],
    serier: valgte.map((id) => { const a = akt.get(id) || { sp: 0, rf: 0, so: 0, inn: 0 }; return { navn: `${data.personer[id]?.navn} (${partiKort(data.personer[id]?.parti)})`, farge: partiFarge(data.personer[id]?.parti), data: [a.sp, a.rf, a.so, ...(harDebatter ? [a.inn] : [])] }; }),
    merknad: FORBEHOLD,
  } : null;

  return (
    <>
      <div className="st-filter">
        <label className="velger st-sok"><span className="eyebrow">Navn</span><input type="search" value={navn} placeholder="Søk etter representant" onChange={(e) => setNavn(e.target.value)} /></label>
        <label className="velger"><span className="eyebrow">Komité</span>
          <select value={komite} onChange={(e) => setKomite(e.target.value)}><option value="">Alle komiteer</option>{komiteer.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
        </label>
        <label className="velger"><span className="eyebrow">Valgdistrikt</span>
          <select value={fylke} onChange={(e) => setFylke(e.target.value)}><option value="">Alle</option>{fylker.map((f) => <option key={f} value={f}>{f}</option>)}</select>
        </label>
        <details className="flere-filtre">
          <summary>Flere filtre</summary>
          <div className="st-filter">
        <label className="velger"><span className="eyebrow">Verv</span>
          <select value={verv} onChange={(e) => setVerv(e.target.value)}>
            <option value="">Alle</option><option value="komiteledelse">Leder eller nestleder i komité</option><option value="gruppe">Verv i partigruppen</option><option value="president">Presidentskapet</option>
          </select>
        </label>
        <label className="velger"><span className="eyebrow">Hvem</span>
          <select value={hvem} onChange={(e) => setHvem(e.target.value as 'faste' | 'alle')}><option value="faste">Faste representanter nå</option><option value="alle">Alle i perioden, også vara</option></select>
        </label>
        <label className="velger"><span className="eyebrow">Sorter</span>
          <select value={sorter} onChange={(e) => setSorter(e.target.value as typeof sorter)}>
            <option value="parti">Parti</option><option value="navn">Navn</option><option value="sp">Flest spørsmål</option><option value="rf">Flest forslag</option><option value="so">Flest saksordførerskap</option>{harDebatter && <option value="inn">Flest debattinnlegg</option>}
          </select>
        </label>
          </div>
        </details>
      </div>
      <div className="chips-med-etikett"><span className="eyebrow">Parti</span><Chips valg={PARTI_REKKEFOLGE.map((p) => ({ id: p, navn: partiKort(p) }))} valgt={parti} sett={setParti} farge={partiFarge} /></div>
      <DataStatus laster={!st && !feil} feil={feil} />
      <p className="dempet liten-tekst">{rader.length} representanter. Aktivitet: {omrade.toLowerCase()}, valgt periode. Kryss av for å sammenligne.</p>
      <div className="tabell-rull">
        <table className="pa-tabell rep-tabell">
          <thead><tr><th aria-label="Sammenlign" /><th>Representant</th><th>Valgdistrikt</th><th>Komité og verv</th><th className="tall">Spørsmål</th><th className="tall">Forslag</th><th className="tall">Saksordfører</th>{harDebatter && <th className="tall">Innlegg</th>}</tr></thead>
          <tbody>
            {rader.slice(0, antall).map(({ id, p, b, a }) => (
              <tr key={id}>
                <td><input type="checkbox" aria-label={`Sammenlign ${p.navn}`} checked={valgte.includes(id)} disabled={!valgte.includes(id) && valgte.length >= 5} onChange={(e) => setValgte(e.target.checked ? [...valgte, id] : valgte.filter((x) => x !== id))} /></td>
                <td><button className="personlenke" onClick={() => apne(id)}><Portrett id={id} str={26} /><span>{p.navn}</span><PartiMerke parti={p.parti} />{p.vara && <span className="rolle-merke vara">Vara</span>}</button></td>
                <td>{p.fylke}</td>
                <td className="liten-tekst">
                  {(p.komiteer || []).filter((k) => !SPESIELLE.has(k) && data.komiteNavn[k]).map((k) => { const r = komiteRolle(b, k); return <span key={k} className="komite-verv">{data.komiteNavn[k].replace('komiteen', 'k.')}{r && r !== 'Medlem' ? <strong> ({r.toLowerCase()})</strong> : ''}</span>; })}
                  {[...gruppeVerv(b), ...presidentVerv(b)].map((v) => <span key={v} className="komite-verv"><strong>{v}</strong></span>)}
                </td>
                <td className="tall">{a.sp || ''}</td><td className="tall">{a.rf || ''}</td><td className="tall">{a.so || ''}</td>{harDebatter && <td className="tall">{a.inn || ''}</td>}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {antall < rader.length && <button className="knapp knapp--stille vis-flere" onClick={() => setAntall(rader.length)}>Vis alle ({rader.length})</button>}
      {sammenlign && <Seksjon tittel="Sammenligning" hoyre={<button className="lenkeknapp" onClick={() => setValgte([])}>Fjern alle</button>}><Graf spec={sammenlign} /></Seksjon>}
      <p className="dempet liten-tekst">{FORBEHOLD} {harDebatter ? '' : 'Debattinnlegg vises når referatene er hentet ved neste daglige oppdatering.'} Verv og komitéroller er fra Stortingets biografier{st ? `, sist hentet ${datoKort(st.oppdatert)}` : ''}.</p>
    </>
  );
}

function RepProfil({ id, tilbake }: { id: string; tilbake: () => void }) {
  const c = useData();
  const { data, filtrert } = c;
  const { d: st, feil } = useStortinget();
  const { d: deb } = useDebatterPa();
  const { leggTil, har } = useSamling();
  const p = data.personer[id];
  const b: Bio | undefined = st?.bio[id];
  const mine = useMemo(() => filtrert.filter((e) => e.fra === id || e.saksordforere?.includes(id) || e.forslagstillere?.includes(id)), [filtrert, id]);
  const sp = mine.filter((e) => SPORSMAL_TYPER.includes(e.type) && e.fra === id);
  const rf = mine.filter((e) => e.type === 'sak' && e.dokType === 'Representantforslag' && e.forslagstillere?.includes(id));
  const so = mine.filter((e) => e.type === 'sak' && e.saksordforere?.includes(id));
  const debatter = useMemo(() => {
    if (!deb) return [];
    const ut: { dato?: string; tittel: string; innlegg: number; replikker: number; sakId?: number }[] = [];
    for (const r of Object.values(deb)) for (const d of r.deler) {
      const mine = d.innlegg.filter((i) => i.p === id);
      if (mine.length) ut.push({ dato: r.dato, tittel: d.tittel, sakId: d.sakId, innlegg: mine.filter((i) => i.type === 'innlegg').length, replikker: mine.filter((i) => i.type === 'replikk').length });
    }
    return ut.sort((a, b2) => String(b2.dato).localeCompare(String(a.dato)));
  }, [deb, id]);
  const temaSpec = useMemo(() => perTema([...sp, ...rf], c, { id: `rep-tema-${id}`, tittel: `${p?.navn}: aktivitet per tema`, undertittel: 'Spørsmål og representantforslag', topp: 10 }), [sp, rf, c, id, p]);
  if (!p) return <><button className="knapp knapp--naken" onClick={tilbake}>← Alle representantene</button><p className="tomt">Fant ikke representanten «{id}».</p></>;
  const komiteVerv = vervNa(b).filter((v) => v.t !== 'PART' && v.t !== 'PRES').sort((x, y) => rolleRang(x.v) - rolleRang(y.v));
  const mnd = maneder().slice(-18);
  const tidGraf: GrafSpec = {
    id: `rep-tid-${id}`, tittel: `${p.navn}: aktivitet per måned`, form: 'stolpe', stablet: true, kilde: KILDE,
    kategorier: mnd.map(mndNavn),
    serier: [
      { navn: 'Spørsmål', farge: '#2F86B8', data: mnd.map((m) => sp.filter((e) => e.dato && mndNokkel(e.dato) === m).length) },
      { navn: 'Representantforslag', farge: '#E5402A', data: mnd.map((m) => rf.filter((e) => (e.frister?.sendt || e.dato || '').slice(0, 7) === m).length) },
    ],
    merknad: FORBEHOLD,
  };
  // Profilen som én side i presentasjonen: aktivitet per tema, med verv og bakgrunn i merknaden
  const profilSpec: GrafSpec = {
    ...temaSpec, id: `rep-profil-${id}`, tittel: `${p.navn} (${partiKort(p.parti)}), ${p.fylke}`,
    undertittel: [komiteVerv.map((v) => `${v.v} i ${v.n}`).join('; '), ...gruppeVerv(b)].filter(Boolean).join('. ') || 'Stortingsrepresentant',
    merknad: [`${sp.length} spørsmål, ${rf.length} representantforslag, ${so.length} saksordførerskap i valgt periode`, b?.utdanning?.length ? `Utdanning: ${b.utdanning.slice(-2).map((u) => u.n).join('; ')}` : '', b?.yrke?.length ? `Yrke: ${b.yrke.slice(-2).map((u) => u.n).join('; ')}` : '', FORBEHOLD].filter(Boolean).join('. '),
  };
  const tidligere = (b?.perioder || []).filter((x) => x.per !== '2025-2029');
  return (
    <>
      <div className="lokale-filtre"><button className="knapp knapp--naken" onClick={tilbake}>← Alle representantene</button></div>
      <div className="rep-hode">
        <Portrett id={id} str={120} />
        <div>
          <h2 className="pa-tittel">{p.navn}</h2>
          <p><PartiMerke parti={p.parti} /> {PARTIER[p.parti || '']?.navn} · {p.fylke}{p.vara ? ' · vararepresentant' : ''}{b?.ansiennitet ? ` · ${b.ansiennitet} år på Stortinget` : ''}</p>
          {komiteVerv.length > 0 && <p>{komiteVerv.map((v) => <span key={`${v.k}${v.v}`} className="komite-verv">{v.v} i {v.n}</span>)}</p>}
          {[...gruppeVerv(b), ...presidentVerv(b)].length > 0 && <p>{[...gruppeVerv(b), ...presidentVerv(b)].map((v) => <span key={v} className="komite-verv"><strong>{v}</strong></span>)}</p>}
          <p className="liten-tekst"><a href={representantUrl(id)} target="_blank" rel="noreferrer">Kontaktinformasjon og full biografi på stortinget.no ↗</a></p>
          <button className="knapp knapp--stille" disabled={har(profilSpec.id)} onClick={() => leggTil(profilSpec)}>{har(profilSpec.id) ? 'Lagt i presentasjonen' : '+ Legg profilen i presentasjonen'}</button>
        </div>
      </div>
      <DataStatus laster={!st && !feil} feil={feil} />
      <div className="stats kompakt">
        <Stat tall={sp.length} etikett="spørsmål til regjeringen" hint="valgt periode og område" />
        <Stat tall={rf.length} etikett="representantforslag" />
        <Stat tall={so.length} etikett="saksordfører" />
        <Stat tall={deb ? debatter.reduce((a, d) => a + d.innlegg + d.replikker, 0) : '…'} etikett="innlegg og replikker" hint="i salen, hele perioden" />
      </div>
      <p className="dempet liten-tekst">{FORBEHOLD}</p>
      <div className="rutenett-2">
        {sp.length + rf.length > 0 ? <Graf spec={temaSpec} /> : <p className="tomt">Ingen spørsmål eller forslag i utvalget.</p>}
        <Graf spec={tidGraf} />
      </div>
      <div className="rutenett-2">
        <Seksjon tittel="Utdanning og yrke">
          {b?.utdanning?.length || b?.yrke?.length ? <>
            {b.utdanning?.length ? <><h4>Utdanning</h4><ul className="enkel-liste">{b.utdanning.map((u, i) => <li key={i}>{u.n} <span className="dempet">{aarTekst(u)}</span></li>)}</ul></> : null}
            {b.yrke?.length ? <><h4>Yrke</h4><ul className="enkel-liste">{b.yrke.map((u, i) => <li key={i}>{u.n} <span className="dempet">{aarTekst(u)}</span></li>)}</ul></> : null}
          </> : <p className="dempet">{st ? 'Ikke registrert i Stortingets biografi.' : 'Henter …'}</p>}
        </Seksjon>
        <Seksjon tittel="Politisk bakgrunn">
          {b?.verv?.length ? <ul className="enkel-liste">{b.verv.filter((v) => v.type === 'parti' || v.type === 'offentlig').slice(0, 14).map((v, i) => <li key={i}>{v.v ? `${v.v}, ` : ''}{v.org} <span className="dempet">{aarTekst(v)}</span></li>)}</ul> : <p className="dempet">{st ? 'Ingen verv registrert.' : 'Henter …'}</p>}
          {tidligere.length > 0 && <><h4>Tidligere stortingsperioder</h4><ul className="enkel-liste">{tidligere.map((x) => <li key={x.per}>{x.per}: {x.verv || 'Representant'} for {x.fylke} ({partiKort(x.parti)}){komiteerI(b, x.per)}</li>)}</ul></>}
        </Seksjon>
      </div>
      <Seksjon tittel={`Spørsmål til regjeringen (${sp.length})`}><ElementListe liste={sp} side={8} tom="Ingen spørsmål i utvalget." /></Seksjon>
      <Seksjon tittel={`Representantforslag (${rf.length})`}><ElementListe liste={rf} side={6} tom="Ingen representantforslag i utvalget." /></Seksjon>
      <Seksjon tittel={`Saksordfører (${so.length})`}><ElementListe liste={so} side={6} tom="Ikke saksordfører i saker i utvalget." /></Seksjon>
      <Seksjon tittel={`Debattinnlegg (${debatter.length} debatter)`}>
        {!deb ? <p className="laster"><span className="spinner" /> Henter debatter …</p> : !Object.keys(deb).length ? <p className="tomt">Referatene fra salen er ikke hentet ennå. De hentes ved neste daglige oppdatering.</p> : debatter.length ? (
          <ul className="enkel-liste">{debatter.slice(0, 30).map((d, i) => <li key={i}><strong>{datoKort(d.dato)}</strong> {d.sakId ? <a href={`#stortinget/saker/sak-${d.sakId}`}>{d.tittel}</a> : d.tittel} <span className="dempet">{d.innlegg ? `${d.innlegg} innlegg` : ''}{d.innlegg && d.replikker ? ', ' : ''}{d.replikker ? `${d.replikker} replikker` : ''}</span></li>)}</ul>
        ) : <p className="tomt">Ingen innlegg i salen registrert.</p>}
      </Seksjon>
      <Seksjon tittel="Voteringer">
        <p>Stortinget publiserer hvordan hver representant stemmer, men dashbordet henter i dag bare partienes standpunkt i hver votering (flertallet av partiets representanter). Se <a href={`#stortinget/partier/${p.parti}`}>partiets voteringer</a> og <a href="#stortinget/analyse/avoteringer">voteringsmønstrene</a>. Avvik fra partilinjen per representant krever at personlige stemmer hentes i tillegg.</p>
      </Seksjon>
    </>
  );
}

const aarTekst = (x: { fra?: number; til?: number }) => (x.fra ? `(${x.fra}${x.til && x.til !== x.fra ? `–${x.til}` : x.til ? '' : '–'})` : '');
function komiteerI(b: Bio | undefined, per: string) {
  const k = (b?.sverv || []).filter((v) => v.per === per && v.t === 'FAG').map((v) => `${v.v?.toLowerCase() === 'medlem' ? '' : `${v.v} i `}${v.n}`);
  return k.length ? `. ${k.join(', ')}` : '';
}
