'use client';
// Delt kundestatus, møter og notater (lagret privat i Vercel Blob via /api/kunder).
import { useCallback, useEffect, useState } from 'react';
import { datoKort } from '@/lib/analyse';
import { TEAM } from '@/lib/team';
import type { KundeData, KundeInfo, KundeKontakt, KundeMote, KundeStatus, PitchFase, Selskap } from '@/lib/types';

export const STATUS_NAVN: Record<KundeStatus, string> = { kunde: 'Kunde', prospekt: 'Prospekt', tidligere: 'Tidligere kunde' };
export const STATUS_FARGE: Record<KundeStatus, string> = { kunde: '#2E9E6E', prospekt: '#2F86B8', tidligere: '#8A877F' };
const NAVN = 'wa-helse-navn';
export const mittNavn = () => { try { return localStorage.getItem(NAVN) || ''; } catch { return ''; } };

let delt: KundeData | null = null;
const lyttere = new Set<(d: KundeData) => void>();
const sett = (d: KundeData) => { delt = d; lyttere.forEach((f) => f(d)); };
const hent = () => fetch('/api/kunder', { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then(sett);

// Flere kan jobbe samtidig: hent endringer fra de andre hvert halve minutt mens siden er åpen, og når man kommer tilbake til fanen.
let oppfrisker = false;
function startOppfrisking() {
  if (oppfrisker || typeof window === 'undefined') return;
  oppfrisker = true;
  const kanskje = () => { if (document.visibilityState === 'visible' && lyttere.size > 0) hent().catch(() => {}); };
  setInterval(kanskje, 30000);
  window.addEventListener('focus', kanskje);
  document.addEventListener('visibilitychange', kanskje);
}

type Endring = {
  felt?: Partial<Pick<KundeInfo, 'kontakt' | 'ansvarlig' | 'kommentar' | 'sistKontakt' | 'avtaltMote' | 'navn' | 'sektor'>> & { status?: KundeStatus | ''; fase?: PitchFase | '' };
  kontaktperson?: Partial<KundeKontakt>; slettKontakt?: string; fjernPitch?: boolean; flyttTil?: string;
  notat?: string; slettNotat?: string;
  mote?: Partial<KundeMote>; slettMote?: string;
};

/** Henter kundedataene én gang og deler dem mellom alle visningene. */
export function useKunder() {
  const [data, setData] = useState<KundeData | null>(delt);
  const [feil, setFeil] = useState('');
  useEffect(() => {
    lyttere.add(setData);
    if (!delt) hent().catch(() => setFeil('Kunne ikke hente kundedata.'));
    startOppfrisking();
    return () => { lyttere.delete(setData); };
  }, []);
  const lagre = useCallback(async (nokkel: string, endring: Endring) => {
    let av = '';
    try { av = localStorage.getItem(NAVN) || ''; } catch { /* ok */ }
    const r = await fetch('/api/kunder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nokkel, av, ...endring }) });
    const svar = await r.json().catch(() => ({}));
    if (!r.ok) { setFeil(svar.feil || 'Kunne ikke lagre.'); return false; }
    setFeil('');
    if (delt) { const kunder = { ...delt.kunder }; if (svar.kunde) kunder[nokkel] = svar.kunde; else delete kunder[nokkel]; if (endring.flyttTil && svar.flyttet) kunder[endring.flyttTil] = svar.flyttet; sett({ ...delt, kunder }); }
    return true;
  }, []);
  /** Lagrer mange selskaper på én gang (import fra newbiz-arket). Fyller bare tomme felt. */
  const importer = useCallback(async (rader: (Endring & { nokkel: string })[]) => {
    let av = '';
    try { av = localStorage.getItem(NAVN) || ''; } catch { /* ok */ }
    const r = await fetch('/api/kunder', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ import: rader, av }) });
    const svar = await r.json().catch(() => ({}));
    if (!r.ok) { setFeil(svar.feil || 'Kunne ikke importere.'); return 0; }
    if (delt) sett({ ...delt, kunder: svar.kunder });
    return svar.antall as number;
  }, []);
  return { data, lagre, importer, feil };
}

// ---------- Datoer ----------
export const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
const pluss = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const ukeStart = (d = new Date()) => { const x = new Date(d.getFullYear(), d.getMonth(), d.getDate()); return pluss(x, -((x.getDay() + 6) % 7)); };
export function ukenummer(d: Date) {
  const t = new Date(Date.UTC(d.getFullYear(), d.getMonth(), d.getDate()));
  t.setUTCDate(t.getUTCDate() + 4 - (t.getUTCDay() || 7));
  return Math.ceil(((t.getTime() - Date.UTC(t.getUTCFullYear(), 0, 1)) / 864e5 + 1) / 7);
}
export type Periode = 'uke' | 'nesteuke' | 'maned' | 'nestemaned' | 'kommende' | 'siste30';
/** Fra og med / til og med (YYYY-MM-DD) for en periode. */
export function periodeGrenser(p: Periode, na = new Date()): [string, string] {
  const u = ukeStart(na);
  switch (p) {
    case 'uke': return [iso(u), iso(pluss(u, 6))];
    case 'nesteuke': return [iso(pluss(u, 7)), iso(pluss(u, 13))];
    case 'maned': return [iso(new Date(na.getFullYear(), na.getMonth(), 1)), iso(new Date(na.getFullYear(), na.getMonth() + 1, 0))];
    case 'nestemaned': return [iso(new Date(na.getFullYear(), na.getMonth() + 1, 1)), iso(new Date(na.getFullYear(), na.getMonth() + 2, 0))];
    case 'kommende': return [iso(na), '9999-12-31'];
    case 'siste30': return [iso(pluss(na, -30)), iso(pluss(na, -1))];
  }
}
const UKEDAG = ['søndag', 'mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag'];
export const ukedag = (dato: string) => UKEDAG[new Date(dato + 'T12:00').getDay()];

export interface MoteMedSelskap extends KundeMote { nokkel: string; ansvarlig?: string }
/** Alle møter på tvers av selskaper, sortert etter tidspunkt. */
export function alleMoter(data?: KundeData | null): MoteMedSelskap[] {
  if (!data) return [];
  return Object.entries(data.kunder).flatMap(([nokkel, k]) => (k.moter || []).map((m) => ({ ...m, nokkel, ansvarlig: k.ansvarlig })))
    .sort((a, b) => (a.dato + (a.tid || '')).localeCompare(b.dato + (b.tid || '')));
}
/** Navn på alle som er ansvarlige eller deltar i møter, for filteret «Hvem hos WA». */
export function waPersoner(data?: KundeData | null) {
  const navn = new Map<string, string>(TEAM.map((p) => [p.navn.toLowerCase(), p.navn]));
  const legg = (t?: string) => t?.split(/,|\bog\b|&|\//).map((x) => x.trim()).filter((x) => x.length > 1).forEach((x) => navn.set(x.toLowerCase(), x));
  for (const k of Object.values(data?.kunder || {})) { legg(k.ansvarlig); for (const m of k.moter || []) legg(m.deltakere); }
  return [...navn.values()].sort((a, b) => a.localeCompare(b, 'nb'));
}
export const gjelder = (person: string, ...felt: (string | undefined)[]) => !person || felt.some((f) => f?.toLowerCase().includes(person.toLowerCase()));

// ---------- Felles skjemadeler ----------
export function IkkeAktivert() {
  return (
    <div className="forklaringsboks">
      <p className="eyebrow">Kundefunksjonen er ikke slått på ennå</p>
      <p>Kundestatus, møter og notater lagres privat i Vercel, ikke i det offentlige repoet. For å slå det på: åpne prosjektet i Vercel, gå til <b>Storage</b>, velg <b>Create</b> og <b>Blob</b>, velg <b>Private</b> og koble lagringen til prosjektet. Deretter en ny utrulling (Redeploy).</p>
    </div>
  );
}

export function Navnefelt() {
  const [navn, setNavn] = useState('');
  useEffect(() => { try { setNavn(localStorage.getItem(NAVN) || ''); } catch { /* ok */ } }, []);
  return (
    <label className="velger liten">
      <span className="eyebrow">Ditt navn</span>
      <input value={navn} placeholder="Vises på det du legger inn" onChange={(e) => { setNavn(e.target.value); try { localStorage.setItem(NAVN, e.target.value); } catch { /* ok */ } }} />
    </label>
  );
}

/** Skjema for nytt møte. Uten fast selskap kan man velge selskap fra listen. */
export function NyttMote({ nokkel, selskaper, ferdig }: { nokkel?: string; selskaper?: Selskap[]; ferdig?: () => void }) {
  const { lagre, feil } = useKunder();
  const [valgt, setValgt] = useState(nokkel || '');
  const [f, setF] = useState({ dato: iso(new Date()), tid: '', tema: '', deltakere: '', sted: '' });
  const [lagrer, setLagrer] = useState(false);
  const endre = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });
  const mal = nokkel || valgt;
  return (
    <form className="mote-skjema" onSubmit={async (e) => {
      e.preventDefault();
      if (!mal || !f.tema.trim()) return;
      setLagrer(true);
      if (await lagre(mal, { mote: f })) { setF({ ...f, tema: '', sted: '' }); ferdig?.(); }
      setLagrer(false);
    }}>
      {!nokkel && selskaper && (
        <label className="velger liten bred">
          <span className="eyebrow">Selskap</span>
          <select value={valgt} onChange={(e) => setValgt(e.target.value)} required>
            <option value="">Velg selskap …</option>
            {[...selskaper].sort((a, b) => a.navn.localeCompare(b.navn, 'nb')).map((s) => <option key={s.nokkel} value={s.nokkel}>{s.navn}</option>)}
          </select>
        </label>
      )}
      <label className="velger liten"><span className="eyebrow">Dato</span><input type="date" value={f.dato} onChange={endre('dato')} required /></label>
      <label className="velger liten kort"><span className="eyebrow">Klokken</span><input type="time" value={f.tid} onChange={endre('tid')} /></label>
      <label className="velger liten bred"><span className="eyebrow">Tema</span><input value={f.tema} onChange={endre('tema')} placeholder="For eksempel «Strategi før Beslutningsforum»" required /></label>
      <label className="velger liten"><span className="eyebrow">Fra WA</span><input value={f.deltakere} onChange={endre('deltakere')} placeholder="Navn, skill med komma" /></label>
      <label className="velger liten"><span className="eyebrow">Sted</span><input value={f.sted} onChange={endre('sted')} placeholder="Hos oss, hos dem, Teams …" /></label>
      <button className="knapp" disabled={lagrer || !mal || !f.tema.trim()}>{lagrer ? 'Lagrer …' : 'Legg inn møte'}</button>
      {feil && <p className="feilmelding">{feil}</p>}
    </form>
  );
}

/** Én møterad. Selskapet vises bare når listen blander selskaper. */
export function MoteRad({ m, selskap, slett }: { m: KundeMote; selskap?: React.ReactNode; slett?: () => void }) {
  return (
    <li className="mote-rad">
      <span className="mote-tid">{m.tid || 'Hele dagen'}</span>
      <div>
        {selskap && <div className="mote-selskap">{selskap}</div>}
        <b>{m.tema}</b>
        <div className="dempet liten-tekst">{[m.deltakere && `Fra WA: ${m.deltakere}`, m.sted].filter(Boolean).join(' · ')}{slett && <> <button className="lenkeknapp liten" onClick={() => confirm('Slette møtet?') && slett()}>Slett</button></>}</div>
      </div>
    </li>
  );
}

/** Møter gruppert per dag. */
export function MoteDager({ moter, selskap, slett, tomt }: { moter: (KundeMote & { nokkel?: string })[]; selskap?: (m: KundeMote & { nokkel?: string }) => React.ReactNode; slett?: (m: KundeMote & { nokkel?: string }) => void; tomt: string }) {
  if (!moter.length) return <p className="tomt">{tomt}</p>;
  const dager = new Map<string, typeof moter>();
  for (const m of moter) dager.set(m.dato, [...(dager.get(m.dato) || []), m]);
  const idag = iso(new Date());
  return (
    <div className="motedager">
      {[...dager].map(([dato, liste]) => (
        <div key={dato} className={`motedag${dato === idag ? ' idag' : ''}`}>
          <h4><span className="ukedag">{dato === idag ? 'I dag' : ukedag(dato)}</span> {datoKort(dato)}</h4>
          <ul>{liste.map((m) => <MoteRad key={(m.nokkel || '') + m.id} m={m} selskap={selskap?.(m)} slett={slett ? () => slett(m) : undefined} />)}</ul>
        </div>
      ))}
    </div>
  );
}

/** Status, kontaktperson og ansvarlig hos WA for ett selskap. */
export function KundeFelt({ nokkel }: { nokkel: string }) {
  const { data, lagre, feil } = useKunder();
  const k = data?.kunder[nokkel];
  const [kontakt, setKontakt] = useState('');
  const [ansvarlig, setAnsvarlig] = useState('');
  useEffect(() => { setKontakt(k?.kontakt || ''); setAnsvarlig(k?.ansvarlig || ''); }, [nokkel, k?.kontakt, k?.ansvarlig]);
  const status = k?.status;
  return (
    <div className="kundekort-topp">
      <div className="segment" role="group" aria-label="Kundestatus">
        {(['kunde', 'prospekt', 'tidligere'] as KundeStatus[]).map((s) => (
          <button key={s} className={status === s ? 'på' : ''} style={status === s ? { background: STATUS_FARGE[s], color: '#fff' } : undefined}
            onClick={() => lagre(nokkel, { felt: { status: status === s ? '' : s } })}>{STATUS_NAVN[s]}</button>
        ))}
      </div>
      <label className="velger liten">
        <span className="eyebrow">Ansvarlig hos WA</span>
        <input value={ansvarlig} placeholder="Hvem følger opp" onChange={(e) => setAnsvarlig(e.target.value)} onBlur={() => ansvarlig !== (k?.ansvarlig || '') && lagre(nokkel, { felt: { ansvarlig } })} />
      </label>
      <label className="velger liten">
        <span className="eyebrow">Kontaktperson hos selskapet</span>
        <input value={kontakt} placeholder="Navn, rolle" onChange={(e) => setKontakt(e.target.value)} onBlur={() => kontakt !== (k?.kontakt || '') && lagre(nokkel, { felt: { kontakt } })} />
      </label>
      <Navnefelt />
      {feil && <p className="feilmelding">{feil}</p>}
    </div>
  );
}

/** Notater for ett selskap. */
export function Notater({ nokkel }: { nokkel: string }) {
  const { data, lagre } = useKunder();
  const k = data?.kunder[nokkel];
  const [notat, setNotat] = useState('');
  const [lagrer, setLagrer] = useState(false);
  return (
    <>
      <form className="notat-ny" onSubmit={async (e) => { e.preventDefault(); if (!notat.trim()) return; setLagrer(true); if (await lagre(nokkel, { notat })) setNotat(''); setLagrer(false); }}>
        <textarea value={notat} rows={2} placeholder="Nytt notat, for eksempel «Referat: de vurderer ny pris før neste møte i Beslutningsforum»" onChange={(e) => setNotat(e.target.value)} />
        <button className="knapp" disabled={lagrer || !notat.trim()}>{lagrer ? 'Lagrer …' : 'Legg til notat'}</button>
      </form>
      {k?.notater?.length ? (
        <ul className="notater">
          {k.notater.map((n) => (
            <li key={n.id}>
              <p>{n.tekst}</p>
              <span className="dempet liten-tekst">{n.av} · {datoKort(n.dato)} <button className="lenkeknapp liten" onClick={() => confirm('Slette notatet?') && lagre(nokkel, { slettNotat: n.id })}>Slett</button></span>
            </li>
          ))}
        </ul>
      ) : <p className="dempet liten-tekst">Ingen notater ennå. Notatene er synlige for alle som er logget inn på WA Helse.</p>}
    </>
  );
}
