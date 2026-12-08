'use client';
// Delt kundestatus, møter og notater (lagret privat i Vercel Blob via /api/kunder).
import { S, api } from '@/lib/sektor';
import { useCallback, useEffect, useState } from 'react';
import { datoKort } from '@/lib/analyse';
import { team } from '@/lib/team';
import type { KundeData, KundeInfo, KundeKontakt, KundeMote, KundeStatus, PitchFase, Selskap } from '@/lib/types';

export const STATUS_NAVN: Record<KundeStatus, string> = { kunde: 'Kunde', prospekt: 'Prospekt', tidligere: 'Tidligere kunde' };
export const STATUS_FARGE: Record<KundeStatus, string> = { kunde: '#2E9E6E', prospekt: '#2F86B8', tidligere: '#8A877F' };
const NAVN = 'wa-helse-navn';
export const mittNavn = () => { try { return localStorage.getItem(NAVN) || ''; } catch { return ''; } };

let delt: KundeData | null = null;
const lyttere = new Set<(d: KundeData) => void>();
const sett = (d: KundeData) => { delt = d; lyttere.forEach((f) => f(d)); };
const hent = () => fetch(api('kunder'), { cache: 'no-store' }).then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then(sett);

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
  felt?: Partial<Pick<KundeInfo, 'kontakt' | 'ansvarlig' | 'kommentar' | 'nesteSteg' | 'nesteDato' | 'sistKontakt' | 'avtaltMote' | 'navn' | 'sektor' | 'vinkel' | 'merknad' | 'iRegisteret'>> & { status?: KundeStatus | ''; fase?: PitchFase | '' };
  kontaktperson?: Partial<KundeKontakt>; slettKontakt?: string; fjernPitch?: boolean; flyttTil?: string;
  notat?: string; slettNotat?: string;
  mote?: Partial<KundeMote> & { kommentar?: string }; slettMote?: string;
  mulighet?: { id: string; s: 'vurdert' | 'avvist' | '' };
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
    let r: Response;
    try { r = await fetch(api('kunder'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ nokkel, av, ...endring }) }); }
    catch { setFeil('Fikk ikke kontakt med serveren. Sjekk nettet og prøv igjen.'); return false; }
    const svar = await r.json().catch(() => ({}));
    if (!r.ok) { setFeil(svar.feil || `Kunne ikke lagre (feil ${r.status}). Prøv igjen.`); return false; }
    setFeil('');
    if (delt) { const kunder = { ...delt.kunder }; if (svar.kunde) kunder[nokkel] = svar.kunde; else delete kunder[nokkel]; if (endring.flyttTil && svar.flyttet) kunder[endring.flyttTil] = svar.flyttet; sett({ ...delt, kunder }); }
    return true;
  }, []);
  /** Lagrer mange selskaper på én gang (import fra newbiz-arket). Fyller bare tomme felt. */
  const importer = useCallback(async (rader: (Endring & { nokkel: string })[]) => {
    let av = '';
    try { av = localStorage.getItem(NAVN) || ''; } catch { /* ok */ }
    const r = await fetch(api('kunder'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ import: rader, av }) });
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
  const navn = new Map<string, string>(team().map((p) => [p.navn.toLowerCase(), p.navn]));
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

/** Én møterad. Selskapet vises bare når listen blander selskaper. */
export function MoteRad({ m, selskap, slett }: { m: KundeMote; selskap?: React.ReactNode; slett?: () => void }) {
  return (
    <li className="mote-rad">
      <span className="mote-tid">{m.tid || 'Hele dagen'}</span>
      <div>
        {selskap && <div className="mote-selskap">{selskap}</div>}
        <b>{m.tema}</b>
        <div className="dempet liten-tekst">{[m.deltakere && `Fra WA: ${m.deltakere}`, m.sted].filter(Boolean).join(' · ')}{slett && <> <button className="lenkeknapp liten" onClick={() => confirm(`Er du sikker på at du vil slette møtet «${m.tema}» ${datoKort(m.dato)}?\n\nMøtet forsvinner for hele teamet og kan ikke hentes tilbake.`) && slett()}>Slett</button></>}</div>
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
        <textarea id={`notat-${nokkel}`} value={notat} rows={2} placeholder={S().id === 'helse' ? 'Nytt notat, for eksempel «Referat: de vurderer ny pris før neste møte i Beslutningsforum»' : 'Nytt notat, for eksempel «Referat: de vil ha hjelp med høringsinnspill til neste melding»'} onChange={(e) => setNotat(e.target.value)} />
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
      ) : <p className="dempet liten-tekst">Ingen notater ennå. Notatene er synlige for alle som er logget inn på {S().navn}.</p>}
    </>
  );
}

// ---------- Kunder og salg: felles regler og filtre ----------
const dagerMellom = (fra: string, til: string) => Math.round((new Date(til + 'T12:00').getTime() - new Date(fra + 'T12:00').getTime()) / 864e5);

/** Er selskapet i en aktiv salgsprosess (eller en kunde vi følger opp)? */
export const iAktivProsess = (k?: KundeInfo) => !!k && (k.status === 'kunde' || k.status === 'prospekt' || !!k.fase) && k.status !== 'tidligere' && k.fase !== 'ikke-na' && k.fase !== 'vent';

export interface Behov { prio: number; type: 'mote' | 'tilbud' | 'kontakt' | 'ny' | 'ansvarlig' | 'kunde'; tekst: string }
/**
 * Hva krever oppfølging for ett selskap, ut fra det teamet har registrert (fase, datoer, ansvarlig og møter).
 * Lavere prio er viktigere. Returnerer null når ingenting haster.
 */
export function oppfolgingsbehov(k: KundeInfo | undefined, idag = iso(new Date())): Behov | null {
  if (!k || !iAktivProsess(k)) return null;
  const sisteMote = [...(k.moter || [])].reverse().find((m) => m.dato < idag)?.dato;
  const sist = [k.sistKontakt, sisteMote].filter(Boolean).sort().pop();
  const siden = sist ? dagerMellom(sist, idag) : null;
  if (k.avtaltMote && k.avtaltMote < idag && (!sist || sist < k.avtaltMote) && k.fase !== 'vunnet')
    return { prio: 1, type: 'mote', tekst: `Møtet ${datoKort(k.avtaltMote)} er passert. Oppdater fase og siste kontakt.` };
  if (k.fase === 'tilbud' && (siden == null || siden > 14))
    return { prio: 2, type: 'tilbud', tekst: siden == null ? 'Tilbud sendt, ingen kontakt registrert etterpå.' : `Tilbud sendt, ingen kontakt på ${siden} dager.` };
  const kommende = (k.moter || []).some((m) => m.dato >= idag) || (k.avtaltMote && k.avtaltMote >= idag);
  if (kommende) return null;
  if (k.fase === 'aktuell') return { prio: 3, type: 'ny', tekst: 'Skal kontaktes.' };
  if (k.status === 'kunde' && siden != null && siden > 90) return { prio: 4, type: 'kunde', tekst: `Kunde uten kontakt på ${siden} dager.` };
  if (k.status !== 'kunde' && (siden == null ? !!k.fase : siden > 60)) return { prio: 4, type: 'kontakt', tekst: siden == null ? 'Ingen kontakt registrert.' : `Ingen kontakt på ${siden} dager.` };
  if (!k.ansvarlig) return { prio: 5, type: 'ansvarlig', tekst: 'Mangler ansvarlig rådgiver hos WA.' };
  return null;
}

export type StatusFilter = '' | 'kunde' | 'prospekt' | 'tidligere' | 'folger' | 'uten';
export const STATUS_FILTER: { id: StatusFilter; navn: string }[] = [
  { id: '', navn: 'Alle' }, { id: 'folger', navn: 'Kunder og prospekter' }, { id: 'kunde', navn: 'Kunder' }, { id: 'prospekt', navn: 'Prospekter' }, { id: 'tidligere', navn: 'Tidligere kunder' }, { id: 'uten', navn: 'Uten status' },
];
export const statusPasser = (f: StatusFilter, k?: KundeInfo) =>
  !f || (f === 'folger' ? k?.status === 'kunde' || k?.status === 'prospekt' : f === 'uten' ? !k?.status : k?.status === f);

/**
 * Sektor- og statusfilteret gjelder bare fanen der det velges. Det huskes ikke mellom fanene eller mellom besøk,
 * slik at et filter valgt ett sted aldri skjuler selskaper et annet sted. Gamle lagrede valg ryddes bort.
 */
function useHusket<T extends string>(nokkel: string, start: T) {
  useEffect(() => { try { localStorage.removeItem(nokkel); } catch { /* ok */ } }, [nokkel]);
  return useState<T>(start);
}
export const useSektorFilter = () => useHusket<string>('wa-helse-ks-sektor', '');
export const useStatusFilter = () => useHusket<StatusFilter>('wa-helse-ks-status', '');

export function SektorVelger({ verdi, sett, sektorer }: { verdi: string; sett: (v: string) => void; sektorer: { id: string; navn: string }[] }) {
  return (
    <label className="velger">
      <span className="eyebrow">Sektor</span>
      <select value={verdi} onChange={(e) => sett(e.target.value)}>
        <option value="">Alle sektorer</option>
        {sektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}
      </select>
    </label>
  );
}
export function StatusVelger({ verdi, sett }: { verdi: StatusFilter; sett: (v: StatusFilter) => void }) {
  return (
    <label className="velger">
      <span className="eyebrow">Kundestatus</span>
      <select value={verdi} onChange={(e) => sett(e.target.value as StatusFilter)}>
        {STATUS_FILTER.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}
      </select>
    </label>
  );
}

/** Merke som skiller automatisk innhentet markedsinformasjon fra det teamet har registrert selv. */
export function KildeMerke({ auto }: { auto?: boolean }) {
  return <span className={`kilde-merke${auto ? ' auto' : ''}`}>{auto ? 'Automatisk oppdatert' : 'Manuelt registrert'}</span>;
}
