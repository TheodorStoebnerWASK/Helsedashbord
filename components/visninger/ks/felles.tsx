'use client';
// WA Helse › Kunder og salg: felles regler, navn og snarveier. Alt leses og lagres i de samme kundedataene som før
// (privat Vercel Blob via /api/kunder), så ingenting registreres to ganger.
import { useEffect, useState } from 'react';
import { finnTeam, team, type TeamPerson } from '@/lib/team';
import type { KundeInfo, KundeStatus, PitchFase } from '@/lib/types';
import { FASE_NAVN, FASE_FARGE } from '../KundeKontakter';
import { iso } from '../kunder';

export { FASE_NAVN, FASE_FARGE };

/** Salgsfasene som tilbys. «Avslag» er lagret som «ikke-na» fra før. */
export const FASER_SALG: PitchFase[] = ['aktuell', 'kontaktet', 'mote', 'avholdt', 'tilbud', 'ikke-na'];
/** Eldre faser som fortsatt kan stå på enkelte selskaper. De vises som de er, men tilbys ikke for nye registreringer. */
const ELDRE: Partial<Record<PitchFase, string>> = { vunnet: 'Vunnet (eldre registrering)', vent: 'På vent (eldre registrering)' };
export const faseNavn = (f?: PitchFase) => (f ? ELDRE[f] || FASE_NAVN[f] : '');
export const faseValg = (na?: PitchFase) => [...FASER_SALG, ...(na && !FASER_SALG.includes(na) ? [na] : [])];

/** Kundestatus. «Øvrig selskap» betyr at selskapet ikke har noen status. */
export const STATUSER: { id: KundeStatus | ''; navn: string }[] = [
  { id: 'kunde', navn: 'Kunde' }, { id: 'prospekt', navn: 'Prospekt' }, { id: 'tidligere', navn: 'Tidligere kunde' }, { id: '', navn: 'Øvrig selskap' },
];

// ---------- Hvem er jeg ----------
const NAVN = 'wa-helse-navn';
const les = () => { try { return localStorage.getItem(NAVN) || ''; } catch { return ''; } };
/** Den som bruker dashbordet (valgt én gang, huskes i nettleseren). Brukes som forhåndsvalg, aldri som filter. */
export function useMeg(): [TeamPerson | undefined, (navn: string) => void, string] {
  const [navn, setNavn] = useState('');
  useEffect(() => {
    setNavn(les());
    const f = () => setNavn(les());
    window.addEventListener('wa-meg', f);
    return () => window.removeEventListener('wa-meg', f);
  }, []);
  const sett = (n: string) => { try { localStorage.setItem(NAVN, n); } catch { /* ok */ } setNavn(n); window.dispatchEvent(new Event('wa-meg')); };
  const p = finnTeam(navn);
  return [p && team().some((x) => x.id === p.id) ? p : undefined, sett, navn];
}

// ---------- Snarveier ----------
/** Selskapsprofilen (én for alle selskaper, uansett hvor man klikker). */
export const profilLenke = (nokkel: string) => `#kunder/profil/${encodeURIComponent(nokkel)}`;
export function apneProfil(nokkel: string) { location.hash = profilLenke(nokkel).slice(1); }
export const minLenke = (id?: string) => (id ? `#kunder/mitt/${id}` : '#kunder/mitt');

export type RegType = 'mote' | 'selskap' | 'prospekt';
export interface RegValg { type: RegType; nokkel?: string; navn?: string }
/** Åpner registreringen (nytt møte, nytt selskap eller nytt prospekt) fra hvor som helst. */
export function registrer(type: RegType, valg: Omit<RegValg, 'type'> = {}) {
  window.dispatchEvent(new CustomEvent<RegValg>('ks-registrer', { detail: { type, ...valg } }));
}

// ---------- Oppfølging ----------
/** Er selskapet i salgsoppfølgingen (har status kunde/prospekt eller en fase)? */
export const iOppfolging = (k?: KundeInfo) => !!k && (k.status === 'kunde' || k.status === 'prospekt' || !!k.fase);
/** Neste møte i kalenderen, ellers avtalt møte som ikke er passert. */
export function nesteMote(k?: KundeInfo, idag = iso(new Date())) {
  return (k?.moter || []).filter((m) => m.dato >= idag).sort((a, b) => (a.dato + (a.tid || '')).localeCompare(b.dato + (b.tid || '')))[0]?.dato
    || (k?.avtaltMote && k.avtaltMote >= idag ? k.avtaltMote : undefined);
}
/** Siste kontakt: registrert dato eller siste avholdte møte, det som er nyest. */
export function sisteKontakt(k?: KundeInfo, idag = iso(new Date())) {
  const mote = [...(k?.moter || [])].filter((m) => m.dato < idag).sort((a, b) => b.dato.localeCompare(a.dato))[0]?.dato;
  return [k?.sistKontakt, mote].filter(Boolean).sort().pop();
}
/** Avholdte møter uten registrert neste steg etterpå. */
export function moteUtenOppfolging(k?: KundeInfo, idag = iso(new Date())) {
  const siste = [...(k?.moter || [])].filter((m) => m.dato < idag).sort((a, b) => b.dato.localeCompare(a.dato))[0];
  if (!siste || !k) return undefined;
  const etter = (k.endret || '').slice(0, 10) > siste.dato && (!!k.nesteSteg || !!k.nesteDato);
  if (siste.nesteSteg || etter || (k.sistKontakt && k.sistKontakt > siste.dato) || nesteMote(k, idag)) return undefined;
  return siste;
}

/** Konkrete oppgaver for ett selskap, viktigst først (lavere prio er viktigere). */
export interface Oppgave { prio: number; type: 'etter-mote' | 'frist' | 'tilbud' | 'kontakt' | 'kunde' | 'ansvarlig'; tekst: string }
export const OPPGAVE_NAVN: Record<Oppgave['type'], string> = { 'etter-mote': 'Etter møtet', frist: 'Frist passert', tilbud: 'Tilbud sendt', kontakt: 'Skal kontaktes', kunde: 'Kundepleie', ansvarlig: 'Mangler ansvarlig' };
export const OPPGAVE_FARGE: Record<Oppgave['type'], string> = { 'etter-mote': '#C77D1A', frist: '#C0392B', tilbud: '#7A4FB0', kontakt: '#2F86B8', kunde: '#2E9E6E', ansvarlig: '#6F6B62' };
const dager = (fra: string, til: string) => Math.round((new Date(til + 'T12:00').getTime() - new Date(fra + 'T12:00').getTime()) / 864e5);
const kort = (d: string) => new Date(d + 'T12:00').toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' });

export function oppgave(k?: KundeInfo, idag = iso(new Date())): Oppgave | null {
  if (!k || !iOppfolging(k) || k.status === 'tidligere' || k.fase === 'ikke-na' || k.fase === 'vent') return null;
  const mote = moteUtenOppfolging(k, idag);
  if (mote) return { prio: 1, type: 'etter-mote', tekst: `Møtet ${kort(mote.dato)} er avholdt. Registrer neste steg.` };
  if (k.nesteDato && k.nesteDato <= idag) return { prio: 2, type: 'frist', tekst: `${k.nesteDato === idag ? 'Skal følges opp i dag' : `Oppfølgingsfristen ${kort(k.nesteDato)} er passert`}${k.nesteSteg ? `: ${k.nesteSteg}` : '.'}` };
  if (k.avtaltMote && k.avtaltMote < idag && !nesteMote(k, idag) && (!k.sistKontakt || k.sistKontakt < k.avtaltMote) && !(k.moter || []).some((m) => m.dato === k.avtaltMote))
    return { prio: 2, type: 'etter-mote', tekst: `Avtalt møte ${kort(k.avtaltMote)} er passert. Registrer hva som skjedde.` };
  if (nesteMote(k, idag) || (k.nesteDato && k.nesteDato > idag)) return null;
  const sist = sisteKontakt(k, idag);
  const siden = sist ? dager(sist, idag) : null;
  if (k.fase === 'tilbud' && (siden == null || siden > 14)) return { prio: 3, type: 'tilbud', tekst: siden == null ? 'Tilbud sendt, ingen kontakt registrert etterpå.' : `Tilbud sendt, ingen kontakt på ${siden} dager.` };
  if (k.fase === 'aktuell') return { prio: 4, type: 'kontakt', tekst: k.nesteSteg ? `Skal kontaktes: ${k.nesteSteg}` : 'Skal kontaktes.' };
  if (k.status === 'kunde' && siden != null && siden > 90) return { prio: 5, type: 'kunde', tekst: `Kunde uten kontakt på ${siden} dager.` };
  if (k.status !== 'kunde' && (siden == null ? !!k.fase : siden > 60)) return { prio: 5, type: 'kontakt', tekst: siden == null ? 'Ingen kontakt registrert.' : `Ingen kontakt på ${siden} dager.` };
  if (!k.ansvarlig) return { prio: 6, type: 'ansvarlig', tekst: 'Mangler ansvarlig rådgiver.' };
  return null;
}
