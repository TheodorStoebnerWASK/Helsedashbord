'use client';
// Regjeringens offentlige høringer (departementenes høringer på regjeringen.no), adskilt fra Stortingets komitéhøringer.
// Frist og status vises bare når fristen står i kilden. Organisasjonssøket viser Stortingets komitéhøringer, fordi
// høringssvarene på regjeringen.no ikke kan hentes automatisk.
import { useMemo, useState } from 'react';
import { useData, Seksjon } from '../../../felles';
import { useInnspillPa } from '../stortinget/felles';
import { FilterRad, useRegFilter, usePubliseringer, grupper, horingsfrist, iPeriode, sokTreff, depTreff, Laster, Kilde, CsvKnapp, lastNedCsv, depAvRss, datoKort, dokNr, type Pub, type Gruppe } from './felles';
import { Horinger as HoringerForklaring } from './laering';

export type HStatus = 'apen' | 'ny' | 'avsluttet' | 'eldre';
export const STATUS_NAVN: Record<HStatus, string> = { apen: 'Åpen, frist oppgitt', ny: 'Sendt siste 3 måneder, frist ikke oppgitt', avsluttet: 'Frist passert', eldre: 'Eldre enn 3 måneder, frist ikke oppgitt' };
export interface Horing { g: Gruppe; p: Pub; frist: string | null; status: HStatus; art: string; lov?: string }

const ART: [RegExp, string][] = [[/forordning|direktiv|eøs|kommisjonen/i, 'EU/EØS-regelverk'], [/forskrift/i, 'Forskrift'], [/\blov(en|a)?\b|loven|lova\b|lovendring|lovforslag/i, 'Lov'], [/nou\b|utredning|rapport|ekspertutvalg|utvalg/i, 'Utredning eller rapport'], [/strategi|plan|veileder|retningslinje|rundskriv/i, 'Strategi, plan eller veileder']];
const lovIT = (t: string) => /\b([\wæøåÆØÅ-]{4,}(?:loven|lova))\b/i.exec(t)?.[1]?.toLowerCase();

export function useHoringer() {
  const { liste, laster, feil } = usePubliseringer();
  const horinger = useMemo(() => {
    const idag = new Date().toISOString().slice(0, 10);
    const tre = new Date(Date.now() - 91 * 86400000).toISOString();
    return grupper(liste.filter((p) => p.type === 'Høring')).map((g): Horing => {
      const alle = [g.hoved, ...g.andre];
      const frist = alle.map(horingsfrist).filter(Boolean).sort().pop() || null;
      const status: HStatus = frist ? (frist >= idag ? 'apen' : 'avsluttet') : g.hoved.dato >= tre ? 'ny' : 'eldre';
      const tekst = alle.map((x) => `${x.tittel} ${x.beskrivelse || ''}`).join(' ');
      return { g, p: g.hoved, frist, status, art: ART.find(([rx]) => rx.test(tekst))?.[1] || 'Annet', lov: lovIT(tekst) };
    });
  }, [liste]);
  return { horinger, liste, laster, feil };
}

export function RegHoringer() {
  const { data } = useData();
  const fl = useRegFilter('rhoringer', { periode: '1y' });
  const { f, sett } = fl;
  const { horinger, liste, laster, feil } = useHoringer();
  const [antallVist, setAntallVist] = useState(20);
  const filtrert = useMemo(() => {
    const rang: Record<HStatus, number> = { apen: 0, ny: 1, avsluttet: 2, eldre: 3 };
    return horinger.filter((h) => (h.status === 'apen' || iPeriode(h.p.dato, f.periode)) && depTreff(f, h.p.dep) && (!f.omrade || h.p.kategori === f.omrade) && (!f.type || h.art === f.type) && (!f.status || h.status === f.status) && sokTreff(`${h.p.tittel} ${h.p.beskrivelse || ''}`, f.sok))
      .sort((a, b) => rang[a.status] - rang[b.status] || (a.status === 'apen' ? a.frist!.localeCompare(b.frist!) : b.p.dato.localeCompare(a.p.dato)));
  }, [horinger, f]);
  const antall = (s: HStatus) => horinger.filter((h) => h.status === s && depTreff(f, h.p.dep)).length;
  // Senere proposisjoner og stortingssaker om samme lov (navnelikhet, ikke en bekreftet kobling)
  const oppfolging = (h: Horing) => {
    if (!h.lov) return [];
    const rx = new RegExp(`\\b${h.lov.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
    const regj = liste.filter((p) => (p.type === 'Proposisjon') && p.dato > h.p.dato && rx.test(p.tittel)).slice(0, 3).map((p) => ({ t: `${p.tittel}`, u: p.url, d: p.dato }));
    const st = data.elementer.filter((e) => e.type === 'sak' && (e.dato || '') > h.p.dato && rx.test(e.tittel)).slice(0, 3).map((e) => ({ t: `${e.henvisning ? e.henvisning + ': ' : ''}${e.tittel} (Stortinget, ${e.status || 'sak'})`, u: `#stortinget/saker/${e.id}`, d: e.dato || '' }));
    return [...regj, ...st];
  };
  const aar = useMemo(() => [...new Set(horinger.map((h) => h.p.dato.slice(0, 4)))].sort().reverse(), [horinger]);
  const kommende = filtrert.filter((h) => h.status === 'apen');
  const perMnd = new Map<string, Horing[]>();
  for (const h of kommende) { const k = h.frist!.slice(0, 7); perMnd.set(k, [...(perMnd.get(k) || []), h]); }

  return (
    <>
      <HoringerForklaring />
      <FilterRad fl={fl} felt={['sok', 'dep', 'omrade', 'periode']} aar={aar} sokTekst="Lov, forskrift eller tema" ekstra={<>
        <label className="velger"><span className="eyebrow">Status</span>
          <select value={f.status} onChange={(e) => sett({ status: e.target.value })}>
            <option value="">Alle</option>
            {(Object.keys(STATUS_NAVN) as HStatus[]).map((s) => <option key={s} value={s}>{STATUS_NAVN[s]} ({antall(s)})</option>)}
          </select>
        </label>
        <label className="velger"><span className="eyebrow">Gjelder</span>
          <select value={f.type} onChange={(e) => sett({ type: e.target.value })}>
            <option value="">Alle typer</option>
            {['Lov', 'Forskrift', 'EU/EØS-regelverk', 'Utredning eller rapport', 'Strategi, plan eller veileder', 'Annet'].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>
      </>} />
      <Laster laster={laster} feil={feil} tekst="Henter høringene …" />
      {!laster && (
        <>
          {perMnd.size > 0 && (
            <Seksjon tittel="Høringskalender: kommende frister" hoyre={<a className="lenkeknapp" href="#oversikt/kalender">Se alle frister i Kalender</a>}>
              <div className="reg-kalender">
                {[...perMnd.entries()].sort().map(([m, l]) => (
                  <div key={m}><span className="eyebrow">{new Date(`${m}-15`).toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' })}</span>
                    <ul className="enkel-liste">{l.map((h) => <li key={h.p.id}><strong>{new Date(h.frist!).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })}</strong> <a href={h.p.url} target="_blank" rel="noreferrer">{h.p.tittel.replace(/^Høring\s*[-:–]\s*/i, '')}</a> <span className="dempet">({depAvRss(h.p.dep)?.kort})</span></li>)}</ul>
                  </div>
                ))}
              </div>
            </Seksjon>
          )}
          <Seksjon tittel={`Høringer (${filtrert.length})`} hoyre={<CsvKnapp onClick={() => lastNedCsv('regjeringens-horinger', ['Sendt', 'Frist', 'Status', 'Departement', 'Gjelder', 'Tittel', 'Lenke'], filtrert.map((h) => [h.p.dato.slice(0, 10), h.frist, STATUS_NAVN[h.status], depAvRss(h.p.dep)?.rent, h.art, h.p.tittel, h.p.url]))} />}>
            {filtrert.length ? <ul className="elementer">{filtrert.slice(0, antallVist).map((h) => <HoringRad key={h.p.id} h={h} oppf={oppfolging(h)} />)}</ul> : <p className="tomt">Ingen høringer med disse filtrene.</p>}
            {filtrert.length > antallVist && <button className="knapp knapp-lys vis-flere" onClick={() => setAntallVist(antallVist + 40)}>Vis flere ({filtrert.length - antallVist} igjen)</button>}
          </Seksjon>
          <OrgSok />
          <Kilde kilde="regjeringen.no, høringsstrømmene per departement (RSS)" oppdatert={data.meta.oppdatert}
            merknad={<>Høringsfristen står ikke i RSS-strømmene, bare når departementet har skrevet den i ingressen ({horinger.filter((h) => h.frist).length} av {horinger.length} høringer). Høringssidene og høringssvarene på regjeringen.no kan ikke hentes automatisk, så status vises bare når fristen er dokumentert. Åpne høringen for frist, høringsliste og høringssvar.</>} />
        </>
      )}
    </>
  );
}

function HoringRad({ h, oppf }: { h: Horing; oppf: { t: string; u: string; d: string }[] }) {
  const { katNavn } = useData();
  const [apen, setApen] = useState(false);
  const dep = depAvRss(h.p.dep);
  const nr = dokNr(`${h.p.tittel} ${h.p.beskrivelse || ''}`);
  return (
    <li className="element reg-pub">
      <div className="element-meta">
        <span className={`type reg-status reg-status-${h.status}`}>{h.status === 'apen' ? `Frist ${datoKort(h.frist!)}` : h.status === 'avsluttet' ? `Frist var ${datoKort(h.frist!)}` : h.status === 'ny' ? 'Nylig sendt' : 'Frist ikke oppgitt'}</span>
        <time>Sendt {datoKort(h.p.dato)}</time>
        <span className="dempet liten-tekst">{h.art}</span>
      </div>
      <div className="element-innhold">
        <p className="element-tittel"><a href={h.p.url} target="_blank" rel="noreferrer">{h.p.tittel}</a></p>
        {h.p.beskrivelse && <p className="dempet liten-tekst">{h.p.beskrivelse}</p>}
        <div className="element-detaljer">
          {dep && <a className="dempet" href={`#regjering/etater/${dep.nokkel}`}>{dep.rent}</a>}
          <span className="dempet">{katNavn(h.p.kategori)}</span>
          {nr.map((x) => <span key={x} className="dempet">{x}</span>)}
          {(h.g.andre.length > 0 || oppf.length > 0) && <button className="lenkeknapp liten" aria-expanded={apen} onClick={() => setApen(!apen)}>{apen ? 'Skjul' : [h.g.andre.length && `${h.g.andre.length} publisering${h.g.andre.length > 1 ? 'er' : ''} om høringen`, oppf.length && 'senere saker om samme lov'].filter(Boolean).join(' og ')}</button>}
        </div>
        {apen && (
          <ul className="enkel-liste liten-tekst">
            {h.g.andre.map((q) => <li key={q.id}><span className="dempet">{datoKort(q.dato)}:</span> <a href={q.url} target="_blank" rel="noreferrer">{q.tittel}</a></li>)}
            {oppf.map((o) => <li key={o.u}><span className="dempet">Senere, {datoKort(o.d)}:</span> <a href={o.u} target={o.u.startsWith('#') ? undefined : '_blank'} rel="noreferrer">{o.t}</a></li>)}
            {oppf.length > 0 && <li className="dempet">Koblet fordi de gjelder samme lov ({h.lov}). Det er ikke sikkert at saken er oppfølgingen av akkurat denne høringen.</li>}
          </ul>
        )}
      </div>
    </li>
  );
}

/** Hvilke høringer har en organisasjon deltatt i? Bygger på Stortingets komitéhøringer (innspill og deltakere). */
function OrgSok() {
  const { data } = useData();
  const { d } = useInnspillPa();
  const [sok, setSok] = useState('');
  const treff = useMemo(() => {
    if (!d || sok.trim().length < 3) return [];
    const s = sok.toLowerCase();
    const ut = new Map<string, { org: string; h: { id: string; tittel: string; dato?: string; rolle: string }[] }>();
    for (const [hid, h] of Object.entries(d)) {
      const el = data.elementer.find((e) => e.id === `horing-${hid}`);
      const legg = (org: string, rolle: string, dato?: string) => {
        if (!org.toLowerCase().includes(s)) return;
        const x = ut.get(org) || { org, h: [] };
        if (!x.h.some((y) => y.id === hid)) x.h.push({ id: hid, tittel: el?.tittel || `Høring ${hid}`, dato: el?.tider?.[0]?.tid || el?.dato || dato, rolle });
        ut.set(org, x);
      };
      for (const i of h.innspill) legg(i.org, 'skriftlig innspill', i.dato);
      for (const x of h.deltakere) legg(x.org, 'muntlig deltakelse', x.tid);
    }
    return [...ut.values()].sort((a, b) => b.h.length - a.h.length).slice(0, 12);
  }, [d, sok, data.elementer]);
  return (
    <Seksjon tittel="Hvilke høringer har en organisasjon deltatt i?">
      <p className="dempet liten-tekst">Søket dekker Stortingets komitéhøringer i inneværende stortingsperiode, der innspill og deltakere er åpne data. Høringssvar til departementenes høringer ligger på høringssidene på regjeringen.no og kan ikke hentes automatisk.</p>
      <label className="velger st-sok"><span className="eyebrow">Organisasjon</span><input type="search" value={sok} placeholder="For eksempel «NHO», «LO» eller «Legeforeningen»" onChange={(e) => setSok(e.target.value)} /></label>
      {sok.trim().length >= 3 && !treff.length && <p className="tomt">Ingen treff i komitéhøringene.</p>}
      {treff.map((o) => (
        <div key={o.org} className="reg-org">
          <strong>{o.org}</strong> <span className="dempet">({o.h.length} høring{o.h.length > 1 ? 'er' : ''})</span>
          <ul className="enkel-liste liten-tekst">{o.h.sort((a, b) => String(b.dato).localeCompare(String(a.dato))).map((h) => <li key={h.id}><span className="dempet">{datoKort(h.dato)}, {h.rolle}:</span> <a href="#stortinget/horinger">{h.tittel}</a></li>)}</ul>
        </div>
      ))}
    </Seksjon>
  );
}
