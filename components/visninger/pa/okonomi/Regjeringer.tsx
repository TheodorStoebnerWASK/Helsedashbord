'use client';
// Regjeringenes budsjetter 2013-2027: hovedbudskap, prioriteringer, innsparinger og finanspolitisk begrunnelse
// (med ordrette sitater fra Gul bok og Nasjonalbudsjettet), satsinger og kutt i tall fra forslag til forslag,
// nye og avviklede tilskuddsordninger, søk i alle årene og departementsstrukturen slik Gul bok viste den.
import { useMemo, useState } from 'react';
import { Seksjon, Segment, Stat } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { useBudsjettposter, regjeringForBudsjett, regjeringerAar, fmt, kr, pst, BegrepLinje, FARGER, type BFil } from './felles';
import { endringer, total, summer, postNr, OMRADER, omradeFor, type Endring } from './budsjettdata';
import { usePrioriteringer, useFinans, Sitat, DOK, type PrioAar, type Begrunnelse } from './Finanspolitikk';

// Temaer som går igjen i regjeringenes egne prioriteringer, for sammenligning over tid
const TEMAER: { id: string; navn: string; rx: RegExp }[] = [
  { id: 'forsvar', navn: 'Forsvar og beredskap', rx: /forsvar|beredskap|sikkerhet/i },
  { id: 'ukraina', navn: 'Ukraina og flyktninger', rx: /ukraina|flyktning|asyl/i },
  { id: 'helse', navn: 'Helse og sykehus', rx: /helse|sykehus|eldre|omsorg|fastleg/i },
  { id: 'arbeid', navn: 'Arbeid og inkludering', rx: /arbeid|sysselset|jobb|ledighet|trygd/i },
  { id: 'skatt', navn: 'Skatt og avgift', rx: /skatt|avgift/i },
  { id: 'kommune', navn: 'Kommuneøkonomi og velferd', rx: /kommune|velferd/i },
  { id: 'kunnskap', navn: 'Skole, utdanning og forskning', rx: /skole|utdanning|forskning|kunnskap|barnehage|lærer/i },
  { id: 'klima', navn: 'Klima og grønn omstilling', rx: /klima|grønn|utslipp|miljø/i },
  { id: 'naering', navn: 'Næring og omstilling', rx: /nærings|industri|omstilling|innovasjon|bedrift/i },
  { id: 'samferdsel', navn: 'Samferdsel', rx: /samferdsel|vei|jernbane|transport|ferge/i },
  { id: 'politi', navn: 'Politi og kriminalitet', rx: /politi|kriminal/i },
  { id: 'distrikt', navn: 'Distrikt og hele landet', rx: /distrikt|hele landet|geografisk/i },
  { id: 'strom', navn: 'Strøm og levekostnader', rx: /strøm|prisstigning|levekost|lommebok|bedre råd/i },
];
const tekstAv = (b: Begrunnelse) => `${b.tema || ''} ${b.tekst} ${b.sitat || ''}`;

export function Regjeringer() {
  const f = useBudsjettposter();
  const p = usePrioriteringer();
  if (!f?.poster || !p) return f === null || p === null ? <p className="dempet"><span className="spinner" /> Laster budsjettene …</p> : <p className="tomt">Budsjettdataene er ikke hentet ennå.</p>;
  return <Innhold f={f} p={[...p].sort((a, b) => a.aar - b.aar)} />;
}

function Innhold({ f, p }: { f: BFil; p: PrioAar[] }) {
  const forslag = useMemo(() => f.forslagAar.map(String).sort(), [f]);
  const [vis, setVis] = useState<'aar' | 'tema' | 'sok' | 'struktur'>('aar');
  const [aar, setAar] = useState(forslag[forslag.length - 1]);
  return (
    <>
      <div className="lokale-filtre">
        <Segment etikett="Vis" verdi={vis} sett={setVis} valg={[{ id: 'aar', navn: 'Ett budsjettår' }, { id: 'tema', navn: 'Temaer over tid' }, { id: 'sok', navn: 'Søk i satsinger' }, { id: 'struktur', navn: 'Departementer over tid' }]} />
        {vis === 'aar' && <label className="velger"><span className="eyebrow">Budsjettår</span>
          <select value={aar} onChange={(e) => setAar(e.target.value)}>{[...forslag].reverse().map((a) => <option key={a} value={a}>{a}{regjeringForBudsjett(+a) ? ` (${regjeringForBudsjett(+a)!.navn.replace(/ \(.*$/, '')})` : ''}</option>)}</select>
        </label>}
      </div>
      {vis === 'aar' && <EttAar f={f} p={p} aar={aar} />}
      {vis === 'tema' && <Temaer p={p} />}
      {vis === 'sok' && <Sok p={p} f={f} />}
      {vis === 'struktur' && <Struktur f={f} />}
    </>
  );
}

// ---------- Ett budsjettår ----------
function EttAar({ f, p, aar }: { f: BFil; p: PrioAar[]; aar: string }) {
  const fin = useFinans();
  const pr = p.find((x) => String(x.aar) === aar);
  const reg = regjeringForBudsjett(+aar);
  const fo = String(+aar - 1);
  const gb = (f as BFil & { gulbok?: Record<string, { dok: string; merknad?: string; utgifter: number }> }).gulbok?.[aar];
  // Forslag mot forslag året før: samme dokumenttype, tilgjengelig for alle årene
  const e = useMemo(() => endringer(f, { aar: fo, v: 'forslag' }, { aar, v: 'forslag' }, 'sammenlignbar'), [f, aar, fo]);
  const tA = total(f, fo, 'forslag'); const tB = total(f, aar, 'forslag');
  const opp = e.filter((x) => x.status === 'endret' && !x.omlegging).sort((a, b) => b.diff - a.diff).slice(0, 10);
  const ned = e.filter((x) => x.status === 'endret' && !x.omlegging).sort((a, b) => a.diff - b.diff).slice(0, 10);
  const tilskudd = (x: Endring) => { const post = +x.id.slice(4); return post >= 60 && post <= 85; };
  const nye = e.filter((x) => x.status === 'ny' && tilskudd(x) && !x.omlegging).sort((a, b) => (b.til || 0) - (a.til || 0));
  const borte = e.filter((x) => x.status === 'borte' && tilskudd(x) && !x.omlegging).sort((a, b) => (b.fra || 0) - (a.fra || 0));
  const omrGraf: GrafSpec | null = useMemo(() => {
    if (tA == null || tB == null) return null;
    const a = summer(f, fo, 'forslag', (_, q) => omradeFor(q.omr)); const b = summer(f, aar, 'forslag', (_, q) => omradeFor(q.omr));
    const r = OMRADER.map((o) => ({ n: o.navn, d: (b[o.id] || 0) - (a[o.id] || 0), pst: a[o.id] ? ((b[o.id] || 0) / a[o.id] - 1) * 100 : null })).sort((x, y) => y.d - x.d);
    return {
      id: `pa-reg-omr-${aar}`, tittel: `Endring per politikkområde, forslag ${aar} mot forslag ${fo}`, undertittel: 'Milliarder kroner, løpende priser',
      kilde: 'Finansdepartementet, Gul bok. Bearbeidet av Wergeland Apenes.', form: 'liggende', datatype: 'egen', desimaler: 1, kategorier: r.map((x) => x.n),
      merknad: 'Løpende kroner: en del av økningen er pris- og lønnsvekst. Endringer kan skyldes omlegginger mellom poster.',
      serier: [{ navn: 'Endring', data: r.map((x) => Math.round(x.d / 1e5) / 10), fargerPerPunkt: r.map((x) => (x.d < 0 ? '#C8102E' : '#2E9E6E')) }],
    };
  }, [f, aar, fo, tA, tB]);
  const s = fin?.serie?.[aar];
  return (
    <>
      <div className="stats kompakt">
        <Stat tall={reg ? reg.navn.replace(/ \(.*$/, '') : '–'} etikett="la fram forslaget" hint={reg?.navn.match(/\((.*)\)/)?.[1] || (reg ? 'Ap, SV, Sp' : undefined)} />
        <Stat tall={tB != null ? kr(tB) : '–'} etikett="sammenlignbare utgifter" hint={`forslaget for ${aar}`} />
        <Stat tall={tA && tB ? pst((tB / tA - 1) * 100) : '–'} etikett="nominell vekst" hint={`fra forslaget for ${fo}`} />
        <Stat tall={s?.pstFond != null ? `${fmt(s.pstFond)} %` : '–'} etikett="oljepengebruk av fondet" hint="siste tall" />
      </div>
      {gb?.merknad && <p className="advarsel">{gb.merknad}</p>}
      {pr ? <>
        <Seksjon tittel={`Hovedbudskap: ${pr.regjering}`}><p>{pr.hovedbudskap}</p></Seksjon>
        <div className="rutenett-2">
          <Seksjon tittel="Regjeringens prioriteringer"><BegrunnelseListe liste={pr.prioriteringer} aar={pr.aar} /></Seksjon>
          <Seksjon tittel="Innsparinger og omprioriteringer"><BegrunnelseListe liste={pr.innsparinger} aar={pr.aar} tom="Regjeringen omtalte ingen konkrete innsparinger i hovedkapitlet." /></Seksjon>
        </div>
        {pr.finanspolitikk && <Seksjon tittel="Finanspolitikken"><p>{pr.finanspolitikk.tekst}</p><Sitat b={pr.finanspolitikk} aar={pr.aar} /><p className="dempet liten-tekst">Mer under <a href="#okonomi/finanspolitikk">Finanspolitikk</a>.</p></Seksjon>}
      </> : <p className="dempet">Vi har ikke dokumentene for budsjettåret {aar} i tekstform ennå. Tallene under kommer fra Gul bok.</p>}
      {omrGraf ? <Graf spec={omrGraf} hoyde={420} /> : <p className="tomt">Det finnes ikke forslag for {fo} å sammenligne med.</p>}
      {tA != null && <div className="rutenett-2">
        <Seksjon tittel="Største økninger (poster)"><PostListe liste={opp} /></Seksjon>
        <Seksjon tittel="Største reduksjoner (poster)"><PostListe liste={ned} /></Seksjon>
        <Seksjon tittel={`Nye tilskuddsordninger (${nye.length})`}><PostListe liste={nye.slice(0, 15)} ny tom="Ingen nye tilskuddsposter." /></Seksjon>
        <Seksjon tittel={`Avviklede tilskuddsordninger (${borte.length})`}><PostListe liste={borte.slice(0, 15)} tom="Ingen tilskuddsposter falt bort." /></Seksjon>
      </div>}
      <p className="dempet liten-tekst">Tallene sammenligner regjeringens forslag ({gb?.dok || DOK(+aar)}) med forslaget året før, i løpende kroner og for sammenlignbare utgifter. Poster som trolig bare er flyttet (omlegginger), er holdt utenfor listene. Tilskuddsordninger er poster 60-85 (overføringer til kommuner, bedrifter, organisasjoner og husholdninger). Hva Stortinget vedtok og hva som ble brukt, finner du under <a href="#okonomi/budsjett/bendring">Endringer og historikk</a>.</p>
      <BegrepLinje ider={['kapittelpost', 'sammenlignbar', 'omlegging', 'saldert']} />
    </>
  );
}

function BegrunnelseListe({ liste, aar, tom }: { liste: Begrunnelse[]; aar: number; tom?: string }) {
  if (!liste.length) return <p className="dempet">{tom || 'Ingen.'}</p>;
  return <ul className="budsjett-begrunnelser">{liste.map((b, i) => <li key={i}><strong>{b.tema}</strong> {b.tekst}<Sitat b={b} aar={aar} /></li>)}</ul>;
}

function PostListe({ liste, ny, tom }: { liste: Endring[]; ny?: boolean; tom?: string }) {
  if (!liste.length) return <p className="dempet">{tom || 'Ingen.'}</p>;
  return (
    <div className="tabell-rull"><table className="pa-tabell kompakt post-liste"><tbody>{liste.map((x) => (
      <tr key={x.id}><td style={{ textAlign: 'left' }}><a href={`#okonomi/budsjett/bpost?post=${x.id}`}>{postNr(x.id)}</a> {x.p.kn}{x.p.n ? `: ${x.p.n}` : ''}</td>
        <td>{ny ? kr(x.til) : x.status === 'borte' ? kr(x.fra) : `${x.diff > 0 ? '+' : ''}${kr(x.diff)}`}</td>
        {!ny && x.status !== 'borte' && <td className="dempet">{pst(x.pst, 0)}</td>}</tr>
    ))}</tbody></table></div>
  );
}

// ---------- Temaer over tid ----------
function Temaer({ p }: { p: PrioAar[] }) {
  const [type, setType] = useState<'prioriteringer' | 'innsparinger'>('prioriteringer');
  const treff = (y: PrioAar, t: (typeof TEMAER)[number]) => (y[type] || []).filter((b) => t.rx.test(tekstAv(b)));
  const [apen, setApen] = useState<string | null>(null);
  return (
    <>
      <div className="lokale-filtre"><Segment etikett="Type" verdi={type} sett={setType} valg={[{ id: 'prioriteringer', navn: 'Satsinger' }, { id: 'innsparinger', navn: 'Innsparinger' }]} /></div>
      <p className="dempet liten-tekst">Hvilke temaer regjeringen trakk fram blant de viktigste {type === 'prioriteringer' ? 'satsingene' : 'innsparingene'} i Gul bok kapittel 1, år for år. En prikk betyr at temaet var nevnt. Klikk på en prikk for å lese hva regjeringen skrev.</p>
      <div className="tabell-rull">
        <table className="pa-tabell tema-matrise">
          <thead><tr><th style={{ textAlign: 'left' }}>Tema</th>{p.map((y) => <th key={y.aar} title={y.regjering}>{String(y.aar).slice(2)}</th>)}</tr></thead>
          <tbody>{TEMAER.map((t) => (
            <tr key={t.id}><td style={{ textAlign: 'left' }}>{t.navn}</td>{p.map((y) => { const n = treff(y, t).length; const k = `${t.id}-${y.aar}`; return (
              <td key={y.aar}>{n ? <button type="button" className={`tema-prikk${apen === k ? ' aktiv' : ''}`} style={{ background: (regjeringForBudsjett(y.aar)?.partier[0] === 'H' ? FARGER[0] : FARGER[1]) }} onClick={() => setApen(apen === k ? null : k)} aria-label={`${t.navn} ${y.aar}`} /> : ''}</td>
            ); })}</tr>
          ))}</tbody>
        </table>
      </div>
      <p className="dempet liten-tekst">Blå: Solberg-regjeringene. Rød: Stoltenberg II og Støre-regjeringene. Budsjettåret regnes til regjeringen som la fram Gul bok (2014: Stoltenberg II, 2022: Solberg).</p>
      {apen && (() => { const [tid, a] = apen.split('-'); const y = p.find((x) => String(x.aar) === a)!; const t = TEMAER.find((x) => x.id === tid)!; return (
        <Seksjon tittel={`${t.navn}, ${a} (${y.regjering})`}><BegrunnelseListe liste={treff(y, t)} aar={y.aar} /></Seksjon>
      ); })()}
    </>
  );
}

// ---------- Søk ----------
function Sok({ p, f }: { p: PrioAar[]; f: BFil }) {
  const [q, setQ] = useState('');
  const ord = q.trim().toLowerCase();
  const tekst = useMemo(() => (ord.length < 3 ? [] : p.flatMap((y) => [
    ...y.prioriteringer.map((b) => ({ y, b, type: 'Satsing' })), ...y.innsparinger.map((b) => ({ y, b, type: 'Innsparing' })),
    ...(y.finanspolitikk ? [{ y, b: { tema: 'Finanspolitikk', ...y.finanspolitikk }, type: 'Finanspolitikk' }] : []),
  ].filter((x) => tekstAv(x.b).toLowerCase().includes(ord)))), [p, ord]);
  // Poster med navn som passer, med forslaget for hvert år
  const aar = useMemo(() => f.forslagAar.map(String).sort(), [f]);
  const poster = useMemo(() => (ord.length < 3 ? [] : Object.entries(f.poster).filter(([id, x]) => +id.slice(0, 4) < 3000 && `${x.kn} ${x.n}`.toLowerCase().includes(ord))
    .sort((a, b) => Math.abs(b[1].v[aar[aar.length - 1]]?.[0] || 0) - Math.abs(a[1].v[aar[aar.length - 1]]?.[0] || 0)).slice(0, 8)), [f, ord, aar]);
  const graf: GrafSpec | null = poster.length ? {
    id: `pa-reg-sok-${ord}`, tittel: `Regjeringens forslag for poster som inneholder «${q.trim()}»`, undertittel: 'Millioner kroner, løpende priser', kilde: 'Finansdepartementet, Gul bok. Bearbeidet av Wergeland Apenes.',
    form: 'linje', datatype: 'registerdata', kategorier: aar, desimaler: 0, kobleHull: true, omrader: regjeringerAar(aar),
    merknad: 'De åtte største postene med treff i navnet. Poster som er flyttet eller har skiftet nummer, vises som egne linjer.',
    serier: poster.map(([id, x], i) => ({ navn: `${postNr(id)} ${x.n || x.kn}`, farge: FARGER[i % FARGER.length], data: aar.map((a) => (x.v[a]?.[0] != null ? Math.round(x.v[a][0]! / 1000) : null)) })),
  } : null;
  return (
    <>
      <div className="lokale-filtre"><label className="velger bred"><span className="eyebrow">Søk</span><input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="For eksempel ungdomsgaranti, Enova, sykehus, politi …" /></label></div>
      {ord.length < 3 ? <p className="dempet">Skriv minst tre bokstaver. Søket går i regjeringens begrunnelser 2013-{p[p.length - 1]?.aar} og i navnene på alle budsjettposter.</p> : <>
        <Seksjon tittel={`I regjeringens begrunnelser (${tekst.length})`}>
          {tekst.length ? <ul className="budsjett-begrunnelser">{tekst.map(({ y, b, type }, i) => <li key={i}><span className="eyebrow">{y.aar} · {y.regjering} · {type}</span><br /><strong>{b.tema}</strong> {b.tekst}<Sitat b={b} aar={y.aar} /></li>)}</ul> : <p className="dempet">Ingen treff i begrunnelsene.</p>}
        </Seksjon>
        {graf ? <Graf spec={graf} hoyde={400} /> : <p className="dempet">Ingen budsjettposter med «{q.trim()}» i navnet.</p>}
        {poster.length > 0 && <p className="dempet liten-tekst">Se vedtatt budsjett og regnskap for hver post under <a href="#okonomi/budsjett/bpost">Søk i poster</a>.</p>}
      </>}
    </>
  );
}

// ---------- Departementsstrukturen ----------
export function Struktur({ f }: { f: BFil }) {
  const gb = (f as BFil & { gulbok?: Record<string, { dok: string; dep: Record<string, number> }> }).gulbok;
  if (!gb) return <p className="tomt">Gul bok-historikken mangler.</p>;
  const aar = Object.keys(gb).sort();
  const IKKE = /^(Folketrygden|Statens pensjonsfond|Statsbankene|Statens forretningsdrift|Ymse|Statlig petroleum|Statens forvaltningsbedrifter|Det kongelige hus|Regjering|Stortinget|Høyesterett)/;
  const dep = [...new Set(aar.flatMap((a) => Object.keys(gb[a].dep)))].filter((d) => !IKKE.test(d));
  const forst = (d: string) => aar.find((a) => gb[a].dep[d] != null)!; const sist = (d: string) => [...aar].reverse().find((a) => gb[a].dep[d] != null)!;
  dep.sort((x, y) => (gb[aar[aar.length - 1]].dep[y] || 0) - (gb[aar[aar.length - 1]].dep[x] || 0) || sist(y).localeCompare(sist(x)));
  const endret = dep.filter((d) => forst(d) !== aar[0] || sist(d) !== aar[aar.length - 1]);
  return (
    <>
      <p>Departementene har skiftet navn og oppgaver flere ganger siden 2013. Tabellen viser utgiftene per departement slik de sto i hver Gul bok (milliarder kroner, løpende priser, utenom folketrygden, statsgjelden og lånetransaksjoner). Når et departement forsvinner og et nytt dukker opp, er det som regel en omorganisering og ikke en kutt eller satsing.</p>
      <div className="stats kompakt"><Stat tall={endret.length} etikett="departementer opprettet, omdøpt eller nedlagt" hint={`${aar[0]}-${aar[aar.length - 1]}`} /></div>
      <div className="tabell-rull">
        <table className="pa-tabell">
          <thead><tr><th style={{ textAlign: 'left' }}>Departement</th>{aar.map((a) => <th key={a}>{a.slice(2)}</th>)}</tr></thead>
          <tbody>{dep.map((d) => <tr key={d} className={endret.includes(d) ? 'dempet-rad' : undefined}><td style={{ textAlign: 'left' }}>{d}</td>{aar.map((a) => <td key={a}>{gb[a].dep[d] != null ? fmt(gb[a].dep[d] / 1000, 1) : ''}</td>)}</tr>)}</tbody>
        </table>
      </div>
      <Seksjon tittel="Endringer i departementsstrukturen">
        <ul className="enkel-liste">{endret.sort((x, y) => forst(x).localeCompare(forst(y))).map((d) => <li key={d}><strong>{d}</strong>: {forst(d) !== aar[0] ? `første gang i Gul bok for ${forst(d)}` : ''}{forst(d) !== aar[0] && sist(d) !== aar[aar.length - 1] ? ', ' : ''}{sist(d) !== aar[aar.length - 1] ? `siste gang i Gul bok for ${sist(d)}` : ''}.</li>)}</ul>
        <p className="dempet liten-tekst">DFØ fører alle år på dagens departementsstruktur, så under Statsbudsjettet og Politiske prioriteringer er tallene allerede justert for omorganiseringene. Tabellen viser strukturen slik den faktisk var. Kilde: Finansdepartementet, Gul bok {aar[0]}-{aar[aar.length - 1]}.</p>
      </Seksjon>
    </>
  );
}
