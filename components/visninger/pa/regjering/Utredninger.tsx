'use client';
// Utredninger og strategier: hvilke prosesser som pågår og hvordan de utvikler seg. Status og oppfølging bygger bare på
// dokumenterte koblinger (dokumentnummer i senere dokumenter eller Stortingets saker), aldri på antakelser.
import { useEffect, useMemo, useState } from 'react';
import { useData, Segment, Stat } from '../../../felles';
import type { Element } from '@/lib/types';
import { FilterRad, useRegFilter, usePubliseringer, grupper, dokNr, iPeriode, sokTreff, depTreff, Laster, Kilde, CsvKnapp, lastNedCsv, depAvRss, datoKort, forsteSetning, ord, likhet, horingsfrist, type Pub } from './felles';
import { usePaStart } from '../oversikt/felles';
import { FolgKnapp } from '../overvaking/felles';

type Del = 'utvalg' | 'nou' | 'rapport' | 'meld' | 'strategi' | 'handlingsplan';
const HANDLINGSPLAN = /handlingsplan|opptrappingsplan|tiltaksplan|aksjonsplan/i;
const DELER: { id: Del; navn: string; test: (p: Pub) => boolean }[] = [
  { id: 'utvalg', navn: 'Utvalg og ekspertgrupper', test: (p) => erUtvalgNyhet(p) },
  { id: 'nou', navn: 'NOU-er', test: (p) => p.type === 'NOU' },
  { id: 'rapport', navn: 'Andre utredninger og rapporter', test: (p) => p.type === 'Rapport' },
  { id: 'meld', navn: 'Stortingsmeldinger', test: (p) => p.type === 'Stortingsmelding' },
  { id: 'strategi', navn: 'Strategier', test: (p) => p.type === 'Strategi/plan' && !HANDLINGSPLAN.test(p.tittel) },
  { id: 'handlingsplan', navn: 'Handlingsplaner', test: (p) => p.type === 'Strategi/plan' && HANDLINGSPLAN.test(p.tittel) },
];

// ---------- Prosessen rundt et dokument ----------
export interface Steg { navn: string; dato?: string; url?: string; tekst?: string; intern?: boolean; frist?: string | null }

/** Dokumenterte steg i prosessen rundt et dokument: høringer, proposisjoner, meldinger og Stortingets behandling. */
export function useProsess() {
  const { data } = useData();
  const { liste } = usePubliseringer();
  return useMemo(() => {
    const perNr = new Map<string, Pub[]>();
    for (const p of liste) for (const n of dokNr(`${p.tittel} ${p.beskrivelse || ''}`)) perNr.set(n, [...(perNr.get(n) || []), p]);
    const saker = new Map<string, Element>();
    for (const e of data.elementer) if (e.type === 'sak') for (const n of dokNr(e.henvisning || '')) saker.set(n, e);
    return (p: Pub): Steg[] => {
      const egne = dokNr(p.tittel);
      const steg: Steg[] = [];
      const sett = new Set<string>([p.id]);
      const leggTil = (q: Pub, navn: string) => { if (sett.has(q.id)) return; sett.add(q.id); steg.push({ navn, dato: q.dato, url: q.url, tekst: q.tittel, frist: navn === 'Høring' ? horingsfrist(q) : undefined }); };
      for (const n of egne) for (const q of perNr.get(n) || []) {
        if (q.type === 'Høring') leggTil(q, 'Høring');
        else if (q.type === 'Proposisjon' && !dokNr(q.tittel).includes(n)) leggTil(q, 'Proposisjon');
        else if (q.type === 'Stortingsmelding' && !dokNr(q.tittel).includes(n)) leggTil(q, 'Melding til Stortinget');
        else if (q.nyhet && q.dato > p.dato) leggTil(q, 'Omtalt av regjeringen');
      }
      const nr = [...egne, ...steg.filter((s) => s.navn === 'Proposisjon' || s.navn === 'Melding til Stortinget').flatMap((s) => dokNr(s.tekst || ''))];
      for (const n of nr) {
        const e = saker.get(n);
        if (e && !sett.has(e.id)) { sett.add(e.id); steg.push({ navn: /behandlet|vedtatt/i.test(e.status || '') ? 'Behandlet i Stortinget' : `Stortinget: ${(e.status || 'til behandling').toLowerCase()}`, dato: e.dato, url: `#stortinget/saker/${e.id}`, tekst: `${e.henvisning || ''} ${e.tittel}`.trim(), intern: true, frist: e.frister?.avgivelsesfrist || null }); }
      }
      return steg.sort((a, b) => String(a.dato).localeCompare(String(b.dato)));
    };
  }, [liste, data.elementer]);
}

/** Status ut fra dokumenterte steg. «Ingen dokumentert oppfølging» betyr at vi ikke har funnet en henvisning, ikke at saken er stanset. */
export function prosessStatus(p: Pub, steg: Steg[]): { status: string; klasse: string } {
  const idag = new Date().toISOString().slice(0, 10);
  const har = (rx: RegExp) => steg.some((s) => rx.test(s.navn));
  // Proposisjoner og meldinger er selv oppfølgingen: status er Stortingets behandling
  if (p.type === 'Proposisjon' || p.type === 'Stortingsmelding') {
    if (har(/^Behandlet i Stortinget/)) return { status: 'Behandlet i Stortinget', klasse: 'fulgt' };
    if (har(/^Stortinget/)) return { status: 'Til behandling i Stortinget', klasse: 'videre' };
    return { status: 'Lagt fram for Stortinget', klasse: 'levert' };
  }
  if (har(/^Behandlet i Stortinget/)) return { status: 'Fulgt opp og behandlet i Stortinget', klasse: 'fulgt' };
  if (har(/^Proposisjon|^Melding|^Stortinget/)) return { status: 'Fulgt opp gjennom proposisjon eller melding', klasse: 'fulgt' };
  const horing = steg.filter((s) => s.navn === 'Høring');
  if (horing.some((s) => s.frist && s.frist >= idag)) return { status: 'På høring', klasse: 'horing' };
  // Uten kjent frist: en høring de siste tre månedene kan fortsatt være åpen
  if (horing.some((s) => !s.frist && s.dato && Date.now() - Date.parse(s.dato) < 91 * 864e5)) return { status: 'Sendt på høring (frist ikke oppgitt)', klasse: 'horing' };
  if (horing.length) return { status: 'Under videre behandling etter høring', klasse: 'videre' };
  if (p.type === 'NOU' || p.type === 'Rapport') return Date.now() - Date.parse(p.dato) < 183 * 864e5 ? { status: 'Utredning levert', klasse: 'levert' } : { status: 'Ingen dokumentert oppfølging', klasse: 'ingen' };
  return { status: 'Publisert', klasse: 'levert' };
}

const FASER = ['Utredning', 'Høring', 'Proposisjon eller melding', 'Stortinget', 'Vedtatt'];
/** Hvilke faser som er dokumentert. Ikke-dokumenterte faser vises hule, uten å anta at de kommer. */
export function faserFor(p: Pub, steg: Steg[]) {
  const d = new Set<string>();
  if (p.type === 'NOU' || p.type === 'Rapport') d.add('Utredning');
  if (p.type === 'Høring' || steg.some((s) => s.navn === 'Høring')) d.add('Høring');
  if (p.type === 'Proposisjon' || p.type === 'Stortingsmelding' || steg.some((s) => /^Proposisjon|^Melding/.test(s.navn))) d.add('Proposisjon eller melding');
  if (steg.some((s) => /Stortinget/.test(s.navn))) d.add('Stortinget');
  if (steg.some((s) => s.navn === 'Behandlet i Stortinget')) d.add('Vedtatt');
  return FASER.map((f) => ({ f, ok: d.has(f) }));
}
export function MiniTidslinje({ faser }: { faser: { f: string; ok: boolean }[] }) {
  const sist = faser.map((x) => x.ok).lastIndexOf(true);
  return (
    <span className="mini-tidslinje" aria-label={`Dokumenterte faser: ${faser.filter((x) => x.ok).map((x) => x.f).join(', ') || 'ingen'}`}>
      {faser.map((x, i) => <i key={x.f} className={`${x.ok ? 'ok' : ''}${i === sist ? ' na' : ''}`} title={`${x.f}: ${x.ok ? 'dokumentert' : 'ikke dokumentert'}`} />)}
    </span>
  );
}

export function Tidslinje({ start, steg }: { start: Steg; steg: Steg[] }) {
  return (
    <ol className="prosess">
      {[start, ...steg].map((s, i) => (
        <li key={i} className="prosess-steg">
          <span className="eyebrow">{s.navn}</span>
          <span className="liten-tekst">{datoKort(s.dato)}</span>
          {s.url && i > 0 && <a className="liten-tekst" href={s.url} target={s.intern ? undefined : '_blank'} rel="noreferrer">{(s.tekst || '').slice(0, 90)}{(s.tekst || '').length > 90 ? ' …' : ''}</a>}
        </li>
      ))}
      {!steg.length && <li className="prosess-steg ukjent"><span className="eyebrow">Videre behandling</span><span className="liten-tekst dempet">Ikke dokumentert i kildene</span></li>}
    </ol>
  );
}

// ---------- Utvalg ----------
const UTVALG = /\b(utvalg|ekspertgrupp|ekspertutval|granskingskommisjon|arbeidsgrupp|kommisjon)/i;
export const erUtvalgNyhet = (p: Pub) => p.nyhet && UTVALG.test(p.tittel) && !/EU-kommisjon|utvalgte\b/i.test(p.tittel);
const LEVERT = /overlever|overrek|mottok|mottar|rapport fra|leverte|legger fram (sin|si) |la fram|har utredet|har evaluert|har vurdert|har gjennomgått|foreslår|nou\b/i;
const OPPNEVNT = /oppnevn|setter ned|satt ned|set ned|nytt utvalg|nytt offentlig|skal (utrede|vurdere|foreslå|gjennomgå|se|gi)|i gang/i;
export interface Utvalg { navn: string; dep?: number; oppnevnt?: Pub; levert?: Pub; nou?: Pub; status: 'pagar' | 'levert' }
/** Utvalg fra regjeringens nyheter: oppnevning og leveranse koblet på navn og departement. */
export function useUtvalg() {
  const { liste } = usePubliseringer();
  return useMemo(() => {
    const nyh = liste.filter(erUtvalgNyhet).sort((a, b) => a.dato.localeCompare(b.dato));
    const nouer = liste.filter((p) => p.type === 'NOU' && p.dato >= '2020');
    const ut: Utvalg[] = [];
    const ordAv = (p: Pub) => ord(`${p.tittel} ${forsteSetning(p.beskrivelse)}`);
    for (const p of nyh) {
      const levert = LEVERT.test(`${p.tittel} ${p.beskrivelse || ''}`) && !OPPNEVNT.test(p.tittel);
      const finn = ut.find((u) => u.dep === p.dep && likhet(ordAv(u.oppnevnt || u.levert!), ordAv(p)) >= 0.4);
      if (finn) { if (levert) finn.levert = finn.levert || p; continue; }
      ut.push({ navn: p.tittel.replace(/^Presseinvitasjon:\s*/i, ''), dep: p.dep, oppnevnt: levert ? undefined : p, levert: levert ? p : undefined, status: 'pagar' });
    }
    for (const u of ut) {
      const ref = u.levert || u.oppnevnt!;
      u.nou = nouer.find((n) => n.dep === u.dep && n.dato >= (u.oppnevnt?.dato || '2000') && (Math.abs(Date.parse(n.dato) - Date.parse(ref.dato)) < 30 * 864e5 || likhet(ordAv(n), ordAv(ref)) >= 0.5));
      u.status = u.levert || u.nou ? 'levert' : 'pagar';
    }
    return ut.sort((a, b) => (b.levert || b.oppnevnt)!.dato.localeCompare((a.levert || a.oppnevnt)!.dato));
  }, [liste]);
}

/** Varighet fra tittelen, for eksempel «2024–2030» eller «(2025-2028)». */
const varighet = (t: string) => { const m = /\b(20\d\d)\s*[-–]\s*(20\d\d|\d\d)\b/.exec(t); return m ? `${m[1]}–${m[2].length === 2 ? '20' + m[2] : m[2]}` : ''; };

export function Utredninger() {
  const { data } = useData();
  const fl = useRegFilter('rutredninger', { periode: '5y' });
  const { f, sett } = fl;
  const start = usePaStart('regjering/rutredninger');
  const [del, setDel] = useState<Del>('nou');
  useEffect(() => { if (start?.del) setDel(start.del as Del); }, [start]);
  const { liste, laster, feil } = usePubliseringer();
  const prosess = useProsess();
  const utvalg = useUtvalg();
  const [flere, setFlere] = useState(false);
  const test = DELER.find((d) => d.id === del)!.test;
  const filtrert = useMemo(() => liste.filter((p) => test(p) && iPeriode(p.dato, f.periode) && depTreff(f, p.dep) && (!f.omrade || p.kategori === f.omrade) && sokTreff(`${p.tittel} ${p.beskrivelse || ''}`, f.sok)), [liste, test, f]);
  const rader = useMemo(() => grupper(filtrert).map((g) => { const steg = prosess(g.hoved); return { g, steg, st: prosessStatus(g.hoved, steg) }; }), [filtrert, prosess]);
  const vis = f.status ? rader.filter((r) => r.st.klasse === f.status) : rader;
  const antall = (d: typeof DELER[number]) => (d.id === 'utvalg' ? utvalg.length : liste.filter((p) => d.test(p) && iPeriode(p.dato, f.periode) && depTreff(f, p.dep)).length);
  const aar = useMemo(() => [...new Set(liste.map((p) => p.dato.slice(0, 4)))].sort().reverse(), [liste]);
  const [antallVist, setAntallVist] = useState(25);
  // Nøkkeltall
  const ar = new Date(Date.now() - 365 * 864e5).toISOString();
  const tall = useMemo(() => {
    const nouer = liste.filter((p) => p.type === 'NOU' && p.dato >= ar);
    const nouTre = grupper(liste.filter((p) => p.type === 'NOU' && p.dato >= new Date(Date.now() - 3 * 365 * 864e5).toISOString()));
    const fulgt = nouTre.filter((g) => prosessStatus(g.hoved, prosess(g.hoved)).klasse !== 'ingen' && prosessStatus(g.hoved, prosess(g.hoved)).klasse !== 'levert').length;
    return { pagar: utvalg.filter((u) => u.status === 'pagar'), levert12: utvalg.filter((u) => u.status === 'levert' && (u.levert || u.nou)!.dato >= ar).length, nouer: grupper(nouer).length, fulgt, nouTre: nouTre.length };
  }, [liste, utvalg, prosess, ar]);

  return (
    <>
      <div className="stats kompakt">
        <Stat tall={tall.pagar.length} etikett="utvalg uten dokumentert leveranse" hint="Oppnevnt ifølge regjeringens nyheter" onClick={() => setDel('utvalg')} />
        <Stat tall={tall.levert12} etikett="utvalg som har levert siste 12 mnd." onClick={() => setDel('utvalg')} />
        <Stat tall={tall.nouer} etikett="nye NOU-er siste 12 mnd." onClick={() => { setDel('nou'); sett({ periode: '1y' }); }} />
        <Stat tall={`${tall.fulgt} av ${tall.nouTre}`} etikett="NOU-er siste 3 år med dokumentert oppfølging" hint="Høring, proposisjon, melding eller Stortinget" onClick={() => { setDel('nou'); sett({ periode: '5y' }); }} />
      </div>
      <div className="lokale-filtre"><Segment etikett="Vis" verdi={del} sett={(v) => { setDel(v); setAntallVist(25); }} valg={DELER.map((d) => ({ id: d.id, navn: `${d.navn} (${antall(d)})` }))} /></div>
      <FilterRad fl={fl} felt={flere ? ['sok', 'dep', 'omrade', 'periode'] : ['sok', 'dep']} aar={aar} sokTekst="Tema, tittel eller nummer (for eksempel «NOU 2025: 3»)" ekstra={<>
        {flere && del !== 'utvalg' && <label className="velger"><span className="eyebrow">Status</span>
          <select value={f.status} onChange={(e) => sett({ status: e.target.value })}>
            <option value="">Alle</option><option value="levert">Utredning levert</option><option value="horing">På høring</option><option value="videre">Under videre behandling</option><option value="fulgt">Fulgt opp</option><option value="ingen">Ingen dokumentert oppfølging</option>
          </select></label>}
        <button className="lenkeknapp" onClick={() => setFlere(!flere)}>{flere ? 'Færre filtre' : 'Flere filtre'}</button>
      </>} />
      <Laster laster={laster} feil={feil} tekst="Henter dokumentene …" />
      {!laster && del === 'utvalg' && <UtvalgListe utvalg={utvalg.filter((u) => depTreff(f, u.dep) && sokTreff(u.navn, f.sok))} />}
      {!laster && del !== 'utvalg' && (
        <>
          <div className="rad-hoyre"><span className="dempet liten-tekst">{vis.length} dokumenter</span> <CsvKnapp onClick={() => lastNedCsv(`utredninger-${del}`, ['Dato', 'Departement', 'Tittel', 'Nummer', 'Status', 'Dokumenterte steg', 'Lenke'], vis.map(({ g, steg, st }) => [g.hoved.dato.slice(0, 10), depAvRss(g.hoved.dep)?.rent, g.hoved.tittel, dokNr(g.hoved.tittel).join(', '), st.status, steg.map((s) => `${s.navn} ${s.dato?.slice(0, 10) || ''}`).join(' | '), g.hoved.url]))} /></div>
          {!vis.length && <p className="tomt">Ingen dokumenter med disse filtrene.</p>}
          {vis.length > 0 && (
            <div className="tabell-rull">
              <table className="tabell kompakt reg-dok">
                <thead><tr><th>Dato</th><th>Dokument</th><th>Departement</th>{(del === 'strategi' || del === 'handlingsplan') && <th>Periode</th>}<th>Status</th><th>Prosess</th></tr></thead>
                <tbody>{vis.slice(0, antallVist).map((r) => <DokRad key={r.g.hoved.id} {...r} varig={del === 'strategi' || del === 'handlingsplan'} />)}</tbody>
              </table>
            </div>
          )}
          {antallVist < vis.length && <button className="knapp knapp--stille vis-flere" onClick={() => setAntallVist(antallVist + 50)}>Se flere ({vis.length - antallVist} til)</button>}
          {(del === 'strategi' || del === 'handlingsplan') && <p className="dempet liten-tekst">Viser publiseringen av strategien eller planen. Gjennomføring av tiltak og finansiering er bare med der den er dokumentert i senere dokumenter.</p>}
        </>
      )}
      <Kilde kilde="regjeringen.no (RSS-strømmer for NOU-er, meldinger, proposisjoner, rapporter, planer, høringer og nyheter) og Stortingets åpne data" oppdatert={data.meta.oppdatert}
        merknad="Status bygger på dokumenterte koblinger med dokumentnummer. «Ingen dokumentert oppfølging» betyr at vi ikke har funnet en henvisning, ikke at saken er stanset. Utvalgenes mandat, medlemmer og leveransefrist står på utvalgets side på regjeringen.no, som ikke kan hentes automatisk." />
    </>
  );
}

function DokRad({ g, steg, st, varig }: { g: { hoved: Pub; andre: Pub[] }; steg: Steg[]; st: { status: string; klasse: string }; varig: boolean }) {
  const [apen, setApen] = useState(false);
  const p = g.hoved;
  const dep = depAvRss(p.dep);
  return (
    <>
      <tr className="klikkbar" onClick={() => setApen(!apen)} aria-expanded={apen}>
        <td className="nowrap">{datoKort(p.dato)}</td>
        <td className="reg-h-tittel"><span>{p.tittel}</span></td>
        <td>{dep?.kort}</td>
        {varig && <td className="nowrap">{varighet(p.tittel) || <span className="dempet">ikke oppgitt</span>}</td>}
        <td><span className={`reg-pstatus reg-pstatus-${st.klasse}`}>{st.status}</span></td>
        <td><MiniTidslinje faser={faserFor(p, steg)} /></td>
      </tr>
      {apen && (
        <tr className="reg-h-detalj"><td colSpan={varig ? 6 : 5}>
          {p.beskrivelse && <p>{forsteSetning(p.beskrivelse, 400)}</p>}
          <Tidslinje start={{ navn: p.type === 'NOU' ? 'NOU levert' : p.type === 'Stortingsmelding' ? 'Melding lagt fram' : 'Publisert', dato: p.dato }} steg={steg} />
          <p className="liten-tekst"><a href={p.url} target="_blank" rel="noreferrer">Dokumentet på regjeringen.no ↗</a>{dep && <> · <a href={`#regjering/etater/${dep.nokkel}`}>{dep.rent}</a></>} <FolgKnapp art="regjering" nr={p.id} /></p>
        </td></tr>
      )}
    </>
  );
}

function UtvalgListe({ utvalg }: { utvalg: Utvalg[] }) {
  const pagar = utvalg.filter((u) => u.status === 'pagar');
  const levert = utvalg.filter((u) => u.status === 'levert');
  const Rad = ({ u }: { u: Utvalg }) => {
    const dep = depAvRss(u.dep);
    const sist = u.levert || u.oppnevnt!;
    return (
      <tr>
        <td className="reg-h-tittel"><a href={sist.url} target="_blank" rel="noreferrer">{u.navn}</a>{sist.beskrivelse && <span className="dempet liten-tekst">{forsteSetning(sist.beskrivelse, 180)}</span>}</td>
        <td>{dep?.kort}</td>
        <td className="nowrap">{u.oppnevnt ? datoKort(u.oppnevnt.dato) : <span className="dempet">ikke i dataene</span>}</td>
        <td className="nowrap">{u.levert ? datoKort(u.levert.dato) : u.nou ? datoKort(u.nou.dato) : <span className="dempet">ikke dokumentert</span>}</td>
        <td>{u.nou ? <a href={u.nou.url} target="_blank" rel="noreferrer">{dokNr(u.nou.tittel)[0] || 'NOU'}</a> : ''}</td>
      </tr>
    );
  };
  const Tabell = ({ l }: { l: Utvalg[] }) => (
    <div className="tabell-rull"><table className="tabell kompakt reg-dok">
      <thead><tr><th>Utvalg</th><th>Departement</th><th>Oppnevnt</th><th>Levert</th><th>Utredning</th></tr></thead>
      <tbody>{l.map((u, i) => <Rad key={i} u={u} />)}</tbody>
    </table></div>
  );
  return (
    <>
      <h3 className="pa-kort-tittel">Oppnevnt, uten dokumentert leveranse ({pagar.length})</h3>
      {pagar.length ? <Tabell l={pagar} /> : <p className="tomt">Ingen.</p>}
      <h3 className="pa-kort-tittel" style={{ marginTop: 20 }}>Levert ({levert.length})</h3>
      {levert.length ? <Tabell l={levert} /> : <p className="tomt">Ingen.</p>}
      <p className="dempet liten-tekst">Bygger på departementenes nyheter om oppnevning og overlevering, som bare går noen måneder tilbake for departementer som publiserer mye. Utvalg oppnevnt før det er bare med hvis leveransen er omtalt.</p>
    </>
  );
}
