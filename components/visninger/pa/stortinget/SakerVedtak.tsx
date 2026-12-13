'use client';
// Saker og vedtak: saksoversikt med filtre, en egen side per sak med tidslinje for saksgangen, dokumenter, vedtak og
// voteringer, en oversikt over siste vedtak og en forklaring av anmodningsvedtak.
import { useEffect, useMemo, useState } from 'react';
import { usePaStart } from '../oversikt/felles';
import { useData, Seksjon, ElementListe, Segment, PersonLenke, PartiMerke, useUnderside } from '../../../felles';
import { PARTIER, PARTI_REKKEFOLGE, partiKort } from '@/lib/parti';
import { datoKort } from '@/lib/analyse';
import type { Element, Votering } from '@/lib/types';
import { useSak, useDebatterPa, dagerTil } from './felles';
import { FolgKnapp } from '../overvaking/felles';
import { useHusk } from '../../../husk';

const SPESIELLE = new Set(['KOR', 'EOS', 'UUFK', 'FULLMAKT', 'PRES', 'VALG']);
const STATUS = ['Til behandling', 'Varslet', 'Behandlet', 'Trukket/bortfalt'];

export function SakerVedtak() {
  const [side, setSide] = useUnderside();
  if (side.startsWith('sak-')) return <SakSide id={side.slice(4)} tilbake={() => setSide('')} />;
  return <SakListe />;
}

function SakListe() {
  const { data, filtrert } = useData();
  const [vis, setVis] = useHusk<'saker' | 'vedtak' | 'anmodning'>('stortinget/SakerVedtak:vis', 'saker');
  const [komite, setKomite] = useHusk('stortinget/SakerVedtak:komite', '');
  const [type, setType] = useHusk('stortinget/SakerVedtak:type', '');
  const [status, setStatus] = useHusk('stortinget/SakerVedtak:status', '');
  // Nøkkeltall på Oversikt kan sende hit med et ferdig statusfilter
  const start = usePaStart('stortinget/saker');
  useEffect(() => { if (start?.status) { setVis('saker'); setStatus(String(start.status)); } }, [start]);
  const [ordforer, setOrdforer] = useState('');
  const [fra, setFra] = useState('');
  const [til, setTil] = useState('');
  const alle = useMemo(() => filtrert.filter((e) => e.type === 'sak'), [filtrert]);
  const typer = useMemo(() => [...new Set(alle.map((e) => e.dokType || e.sakType || 'Annet'))].sort(), [alle]);
  const ordforere = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of alle) for (const id of e.saksordforere || []) m.set(id, (m.get(id) || 0) + 1);
    return [...m.entries()].sort((a, b) => (data.personer[a[0]]?.navn || '').localeCompare(data.personer[b[0]]?.navn || '', 'nb'));
  }, [alle, data]);
  const saker = alle.filter((e) => (!komite || e.komite === komite) && (!type || (e.dokType || e.sakType || 'Annet') === type) && (!status || e.status === status)
    && (!ordforer || e.saksordforere?.includes(ordforer)) && (!fra || (e.dato || '') >= fra) && (!til || (e.dato || '').slice(0, 10) <= til));
  const tilBeh = saker.filter((e) => e.status === 'Til behandling' || e.status === 'Varslet')
    .sort((a, b) => (a.frister?.avgivelsesfrist || a.frister?.avgitt || '9999').localeCompare(b.frister?.avgivelsesfrist || b.frister?.avgitt || '9999'));
  const aktive = [komite, type, status, ordforer, fra, til].filter(Boolean).length;
  return (
    <>
      <div className="lokale-filtre">
        <Segment etikett="Vis" verdi={vis} sett={setVis} valg={[{ id: 'saker', navn: `Saker (${saker.length})` }, { id: 'vedtak', navn: 'Siste vedtak og voteringer' }, { id: 'anmodning', navn: 'Anmodningsvedtak' }]} />
      </div>
      {vis === 'saker' && <>
        <div className="st-filter">
          <label className="velger"><span className="eyebrow">Komité</span>
            <select value={komite} onChange={(e) => setKomite(e.target.value)}><option value="">Alle komiteer</option>{Object.entries(data.komiteNavn).filter(([k]) => !SPESIELLE.has(k) || k === 'PRES').map(([k, n]) => <option key={k} value={k}>{n} ({alle.filter((e) => e.komite === k).length})</option>)}</select>
          </label>
          <label className="velger"><span className="eyebrow">Sakstype</span>
            <select value={type} onChange={(e) => setType(e.target.value)}><option value="">Alle</option>{typer.map((t) => <option key={t} value={t}>{t}</option>)}</select>
          </label>
          <label className="velger"><span className="eyebrow">Status</span>
            <select value={status} onChange={(e) => setStatus(e.target.value)}><option value="">Alle</option>{STATUS.map((t) => <option key={t} value={t}>{t}</option>)}</select>
          </label>
          <label className="velger"><span className="eyebrow">Saksordfører</span>
            <select value={ordforer} onChange={(e) => setOrdforer(e.target.value)}><option value="">Alle</option>{ordforere.map(([id, n]) => <option key={id} value={id}>{data.personer[id]?.navn} ({partiKort(data.personer[id]?.parti)}), {n}</option>)}</select>
          </label>
          <label className="velger"><span className="eyebrow">Oppdatert fra</span><input type="date" value={fra} onChange={(e) => setFra(e.target.value)} /></label>
          <label className="velger"><span className="eyebrow">til</span><input type="date" value={til} onChange={(e) => setTil(e.target.value)} /></label>
          {aktive > 0 && <button className="knapp knapp--stille" onClick={() => { setKomite(''); setType(''); setStatus(''); setOrdforer(''); setFra(''); setTil(''); }}>Nullstill ({aktive})</button>}
        </div>
        <Seksjon tittel={`Til behandling (${tilBeh.length})`}>
          {tilBeh.length ? <ul className="elementer">{tilBeh.slice(0, 12).map((e) => <SakKort key={e.id} e={e} />)}</ul> : <p className="tomt">Ingen saker til behandling i utvalget.</p>}
          {tilBeh.length > 12 && <p className="dempet liten-tekst">Viser de 12 med nærmeste frist for innstilling. Alle står i listen under.</p>}
        </Seksjon>
        <Seksjon tittel={`Alle saker i utvalget (${saker.length})`}><ElementListe liste={saker} tom={alle.length ? 'Ingen saker passer med filtrene.' : 'Ingen saker i valgt periode og område.'} /></Seksjon>
        <p className="dempet liten-tekst">Datoen er når saken sist ble oppdatert hos Stortinget. Klikk «Åpne saken» for saksgang, dokumenter, innstilling, vedtak og voteringer.</p>
      </>}
      {vis === 'vedtak' && <SisteVedtak />}
      {vis === 'anmodning' && <Anmodning />}
    </>
  );
}

function SakKort({ e }: { e: Element }) {
  const { data } = useData();
  const frist = e.frister?.avgivelsesfrist;
  const d = dagerTil(frist);
  return (
    <li className="element">
      <div className="element-meta"><span className="type type-sak">{e.dokType || 'Sak'}</span>{frist && <time className={d >= 0 && d <= 14 ? 'haster' : ''}>Innstilling {datoKort(frist)}{d >= 0 ? ` (om ${d} d)` : ''}</time>}</div>
      <div className="element-innhold">
        <p className="element-tittel"><a href={`#stortinget/saker/${e.id}`}>{e.tittel}</a></p>
        <div className="element-detaljer">
          <span className="dempet">{data.komiteNavn[e.komite || ''] || 'Ikke fordelt'}</span>
          {e.saksordforere?.length ? <span className="dempet">Saksordfører: {e.saksordforere.map((id) => <span key={id} className="navn-parti">{data.personer[id]?.navn} <PartiMerke parti={data.personer[id]?.parti} /></span>)}</span> : null}
          {e.frister?.horingsfrist && <span className="dempet">Høringsfrist {datoKort(e.frister.horingsfrist)}</span>}
          <FolgKnapp art="sak" nr={e.id.replace('sak-', '')} />
        </div>
      </div>
    </li>
  );
}

function SisteVedtak() {
  const { data, filtrert } = useData();
  const ses = new Set(filtrert.map((e) => e.sesjon));
  const kat = new Set(filtrert.map((e) => e.kategori));
  const perSak = useMemo(() => {
    const m = new Map<number, Votering[]>();
    for (const v of data.voteringer || []) {
      const s = data.voteringSaker?.[v.s];
      if (!s || !ses.has(s.sesjon) || (s.kategori && !kat.has(s.kategori))) continue;
      m.set(v.s, [...(m.get(v.s) || []), v]);
    }
    return [...m.entries()].map(([s, v]) => ({ s, v: v.sort((a, b) => String(a.t).localeCompare(String(b.t))), t: v.reduce((a, x) => (String(x.t) > a ? String(x.t) : a), '') })).sort((a, b) => b.t.localeCompare(a.t));
  }, [data, filtrert]); // eslint-disable-line react-hooks/exhaustive-deps
  const [antall, setAntall] = useState(15);
  if (!perSak.length) return <p className="tomt">Ingen personlige voteringer i valgt periode og område.</p>;
  return (
    <>
      <p className="dempet liten-tekst">Saker med personlige voteringer (navneopprop), nyeste først. Vedtak uten personlig votering, ofte enstemmige, er ikke med. Partiets standpunkt er flertallet av partiets representanter som stemte.</p>
      <ul className="vedtak-liste">
        {perSak.slice(0, antall).map(({ s, v, t }) => (
          <li key={s}>
            <p><strong>{datoKort(t)}</strong> <a href={`#stortinget/saker/sak-${s}`}>{data.voteringSaker?.[s]?.tittel}</a> <span className="dempet">· {data.komiteNavn[data.voteringSaker?.[s]?.komite || ''] || ''} · {v.length} {v.length === 1 ? 'votering' : 'voteringer'}</span></p>
            <VoteringTabell v={v.slice(-4)} />
          </li>
        ))}
      </ul>
      {perSak.length > antall && <button className="knapp knapp--stille" onClick={() => setAntall(antall + 15)}>Vis flere ({perSak.length - antall} til)</button>}
    </>
  );
}

function VoteringTabell({ v }: { v: Votering[] }) {
  const partier = PARTI_REKKEFOLGE.filter((p) => v.some((x) => x.p[p]));
  return (
    <div className="tabell-rull">
      <table className="pa-tabell vot-tabell">
        <thead><tr><th style={{ textAlign: 'left' }}>Votering</th><th>Utfall</th>{partier.map((p) => <th key={p} title={PARTIER[p]?.navn}>{partiKort(p)}</th>)}</tr></thead>
        <tbody>{v.map((x) => (
          <tr key={x.id}>
            <td style={{ textAlign: 'left', whiteSpace: 'normal' }}>{x.tema || (x.ty === 'innstilling' ? 'Innstillingen' : 'Votering')}</td>
            <td>{x.v === undefined ? '–' : x.v === 1 ? <span className="opp">Vedtatt</span> : <span className="ned">Forkastet</span>}</td>
            {partier.map((p) => <td key={p} className={x.p[p] === 1 ? 'vot-for' : x.p[p] === -1 ? 'vot-mot' : ''}>{x.p[p] === 1 ? 'For' : x.p[p] === -1 ? 'Mot' : ''}</td>)}
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

function Anmodning() {
  return (
    <div className="infoboks bred">
      <h3>Anmodningsvedtak og oppfølging</h3>
      <p>Anmodningsvedtak er vedtak der Stortinget ber regjeringen gjøre noe, for eksempel «Stortinget ber regjeringen fremme forslag om …». Regjeringen rapporterer om oppfølgingen i de årlige budsjettproposisjonene, og Stortinget har en egen oversikt over vedtakene.</p>
      <p>Vedtakene og oppfølgingen finnes ikke som et eget datasett i Stortingets åpne data. Dashbordet viser derfor ikke en automatisk liste ennå. På sidene for enkeltsaker markeres vedtak som inneholder «ber regjeringen», med vedtaksteksten.</p>
      <p><a href="https://www.stortinget.no/no/Stortinget-og-demokratiet/Arbeidet/anmodningsvedtak/" target="_blank" rel="noreferrer">Om anmodningsvedtak på stortinget.no ↗</a></p>
      <p className="dempet liten-tekst">For en automatisk oversikt med status for oppfølgingen trengs en ny integrasjon, for eksempel ved å lese vedtakslistene fra stortinget.no eller rapporteringen i Prop. 1 S fra hvert departement.</p>
    </div>
  );
}

function SakSide({ id, tilbake }: { id: string; tilbake: () => void }) {
  const { data } = useData();
  const d = useSak(id);
  const { d: deb } = useDebatterPa();
  const e = data.elementer.find((x) => x.id === `sak-${id}`);
  const vot = (data.voteringer || []).filter((v) => v.s === Number(id)).sort((a, b) => String(a.t).localeCompare(String(b.t)));
  const horinger = data.elementer.filter((x) => x.type === 'horing' && x.saker?.includes(Number(id)));
  const innlegg = deb ? Object.values(deb).flatMap((r) => r.deler.filter((x) => x.sakId === Number(id)).map((x) => ({ dato: r.dato, n: x.innlegg.length, talere: [...new Set(x.innlegg.map((i) => i.p).filter(Boolean))] as string[] }))) : null;
  const anmodning = /ber regjeringen/i.test(`${d?.vedtak || ''} ${d?.kortvedtak || ''}`);
  // Tidslinjen: hendelser med dato i rekkefølge, fra forslag til vedtak
  const tidslinje = (d?.steg || []).flatMap((s) => s.hendelser.map((h) => ({ ...h, steg: s.navn }))).filter((h) => h.dato).sort((a, b) => a.dato!.localeCompare(b.dato!));
  const sett = new Set<string>();
  const unik = tidslinje.filter((h) => { const k = `${h.navn}|${h.dato}`; if (sett.has(k)) return false; sett.add(k); return true; });
  if (vot.length) for (const v of vot.slice(-1)) unik.push({ id: 'VOT', navn: v.v === undefined ? 'Votering i Stortinget' : v.v === 1 ? 'Vedtatt i Stortinget' : 'Forkastet i Stortinget', dato: String(v.t).slice(0, 10), steg: 'Votering', dok: undefined, url: undefined });
  unik.sort((a, b) => a.dato!.localeCompare(b.dato!));
  return (
    <>
      <div className="lokale-filtre"><button className="knapp knapp--naken" onClick={tilbake}>← Alle saker</button></div>
      <h2 className="pa-tittel">{e?.tittel || d?.korttittel || `Sak ${id}`}</h2>
      {(e?.fullTittel || (d?.tittel && d.tittel !== d.korttittel)) && <p className="dempet">{e?.fullTittel || d?.tittel}</p>}
      <div className="sak-fakta">
        {e?.dokType && <span><span className="eyebrow">Type</span> {e.dokType}</span>}
        <span><span className="eyebrow">Status</span> {e?.status || (d?.ferdig ? 'Behandlet' : 'Ukjent')}</span>
        {e?.komite && <span><span className="eyebrow">Komité</span> <a href={`#stortinget/komiteer/${e.komite.toLowerCase()}`}>{data.komiteNavn[e.komite]}</a></span>}
        {(e?.henvisning || d?.henvisning) && <span><span className="eyebrow">Henvisning</span> {e?.henvisning || d?.henvisning}</span>}
        {anmodning && <span className="merke-anmodning">Anmodningsvedtak</span>}
        <FolgKnapp art="sak" nr={id} liten={false} />
      </div>
      {e?.saksordforere?.length ? <p><span className="eyebrow">Saksordfører</span> {e.saksordforere.map((p) => <PersonLenke key={p} id={p} />)}</p> : null}
      {e?.forslagstillere?.length ? <p><span className="eyebrow">Forslagsstillere</span> {e.forslagstillere.map((p) => <PersonLenke key={p} id={p} bilde={false} />)}</p> : null}
      {!d ? <p className="laster"><span className="spinner" /> Henter saksgangen fra Stortinget …</p> : d.feil ? <p className="advarsel">Feil ved henting fra Stortinget: {d.feil}</p> : <>
        <Seksjon tittel="Saksgang">
          {unik.length ? (
            <ol className="sak-tidslinje">
              {unik.map((h, i) => <li key={i} className={h.dato! > new Date().toISOString().slice(0, 10) ? 'fremtid' : ''}><time>{datoKort(h.dato)}</time><strong>{h.navn}</strong>{h.dok && <> · {h.url ? <a href={h.url} target="_blank" rel="noreferrer">{h.dok}</a> : h.dok}</>}<span className="dempet liten-tekst"> {h.steg}</span></li>)}
            </ol>
          ) : <p className="dempet">Stortinget har ikke registrert datoer i saksgangen ennå.</p>}
          {d.saksgang && <p className="dempet liten-tekst">Saksgang: {d.saksgang}. Datoer frem i tid er planlagte.</p>}
        </Seksjon>
        {(d.kortvedtak || d.vedtak) && <Seksjon tittel="Vedtak"><Tekst tekst={d.vedtak || d.kortvedtak!} /></Seksjon>}
        {d.innstilling && <Seksjon tittel="Komiteens innstilling (tilråding)"><Tekst tekst={d.innstilling} /><p className="dempet liten-tekst">Flertalls- og mindretallsmerknader står i innstillingsdokumentet under Dokumenter.</p></Seksjon>}
        {d.dokumenter.length > 0 && <Seksjon tittel="Dokumenter"><ul className="enkel-liste">{d.dokumenter.map((x, i) => <li key={i}>{x.url ? <a href={x.url} target="_blank" rel="noreferrer">{x.tekst}</a> : x.tekst}{x.type ? <span className="dempet"> ({x.type})</span> : null}</li>)}</ul></Seksjon>}
        {d.emner.length > 0 && <p className="liten-tekst"><span className="eyebrow">Emner</span> {d.emner.join(', ')}</p>}
        {d.relaterte.length > 0 && <p className="liten-tekst"><span className="eyebrow">Relaterte saker</span> {d.relaterte.map((r, i) => <span key={r.id}>{i ? ' · ' : ''}<a href={`#stortinget/saker/sak-${r.id}`}>{r.tittel || r.id}</a></span>)}</p>}
      </>}
      <Seksjon tittel={`Voteringer (${vot.length})`}>
        {vot.length ? <VoteringTabell v={vot} /> : <p className="tomt">Ingen personlige voteringer registrert. Saken er ikke votert over ennå, eller den ble avgjort uten navneopprop.</p>}
      </Seksjon>
      {horinger.length > 0 && <Seksjon tittel="Høringer"><ElementListe liste={horinger} side={4} /></Seksjon>}
      {innlegg && innlegg.length > 0 && <Seksjon tittel="Debatt i salen"><ul className="enkel-liste">{innlegg.map((x, i) => <li key={i}><strong>{datoKort(x.dato)}</strong>: {x.n} innlegg og replikker fra {x.talere.length} talere. {x.talere.slice(0, 12).map((p) => <span key={p} className="navn-parti">{data.personer[p]?.navn || p} <PartiMerke parti={data.personer[p]?.parti} /></span>)}</li>)}</ul></Seksjon>}
      <p className="liten-tekst"><a href={`https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${id}`} target="_blank" rel="noreferrer">Saken på stortinget.no ↗</a></p>
    </>
  );
}

function Tekst({ tekst }: { tekst: string }) {
  const [alt, setAlt] = useState(false);
  const lang = tekst.length > 900;
  return <><p className="sak-tekst">{alt || !lang ? tekst : `${tekst.slice(0, 800).replace(/\s\S*$/, '')} …`}</p>{lang && <button className="lenkeknapp" onClick={() => setAlt(!alt)}>{alt ? 'Vis mindre' : 'Vis hele teksten'}</button>}</>;
}
