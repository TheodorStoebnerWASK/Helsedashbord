'use client';
// Utredninger og strategier: tidlig politikkutvikling (utvalg, NOU-er, rapporter) og langsiktige prioriteringer
// (stortingsmeldinger, strategier og handlingsplaner). Dokumentene kobles bare når de viser til hverandre med
// dokumentnummer (NOU 2025: 3, Prop. 12 L (2025–2026), Meld. St. 5 (2025–2026)) eller Stortinget har saken.
import { useMemo, useState } from 'react';
import { useData, Segment } from '../../../felles';
import type { Element } from '@/lib/types';
import { FilterRad, useRegFilter, usePubliseringer, grupper, dokNr, iPeriode, sokTreff, depTreff, Laster, Kilde, CsvKnapp, lastNedCsv, depAvRss, datoKort, type Pub, type Gruppe } from './felles';
import { Utvalg as UtvalgForklaring, PropOgMelding, Gjennomforing } from './laering';

type Del = 'utvalg' | 'nou' | 'rapport' | 'meld' | 'strategi' | 'handlingsplan';
const DELER: { id: Del; navn: string; test: (p: Pub) => boolean }[] = [
  { id: 'utvalg', navn: 'Utvalg og ekspertgrupper', test: (p) => p.nyhet && /\b(utvalg|ekspertgrupp|ekspertutval|granskingskommisjon|arbeidsgrupp)/i.test(p.tittel) && !/EU-kommisjon/i.test(p.tittel) && /(oppnev|setter ned|set ned|nedsett|etabler|nytt|ny |mandat|leverte|leverer|overleverte|overrakt|la fram|legger fram|utredning|rapport)/i.test(`${p.tittel} ${p.beskrivelse || ''}`) },
  { id: 'nou', navn: 'NOU-er', test: (p) => p.type === 'NOU' },
  { id: 'rapport', navn: 'Andre utredninger og rapporter', test: (p) => p.type === 'Rapport' },
  { id: 'meld', navn: 'Stortingsmeldinger', test: (p) => p.type === 'Stortingsmelding' },
  { id: 'strategi', navn: 'Strategier', test: (p) => p.type === 'Strategi/plan' && !/handlingsplan|opptrappingsplan|tiltaksplan|aksjonsplan/i.test(p.tittel) },
  { id: 'handlingsplan', navn: 'Handlingsplaner', test: (p) => p.type === 'Strategi/plan' && /handlingsplan|opptrappingsplan|tiltaksplan|aksjonsplan/i.test(p.tittel) },
];

export interface Steg { navn: string; dato?: string; url?: string; tekst?: string; intern?: boolean }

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
      const leggTil = (q: Pub, navn: string) => { if (sett.has(q.id)) return; sett.add(q.id); steg.push({ navn, dato: q.dato, url: q.url, tekst: q.tittel }); };
      for (const n of egne) for (const q of perNr.get(n) || []) {
        if (q.type === 'Høring') leggTil(q, 'Høring');
        else if (q.type === 'Proposisjon' && !dokNr(q.tittel).includes(n)) leggTil(q, 'Proposisjon');
        else if (q.type === 'Stortingsmelding' && !dokNr(q.tittel).includes(n)) leggTil(q, 'Melding til Stortinget');
        else if (q.nyhet && q.dato > p.dato) leggTil(q, 'Omtalt av regjeringen');
      }
      // Stortingets behandling av dokumentet selv eller av proposisjoner/meldinger som viser til det
      const nr = [...egne, ...steg.filter((s) => s.navn === 'Proposisjon' || s.navn === 'Melding til Stortinget').flatMap((s) => dokNr(s.tekst || ''))];
      for (const n of nr) {
        const e = saker.get(n);
        if (e && !sett.has(e.id)) { sett.add(e.id); steg.push({ navn: /behandlet|vedtatt/i.test(e.status || '') ? 'Behandlet i Stortinget' : `Stortinget: ${e.status || 'til behandling'}`, dato: e.dato, url: `#stortinget/saker/${e.id}`, tekst: `${e.henvisning || ''} ${e.tittel}`.trim(), intern: true }); }
      }
      return steg.sort((a, b) => String(a.dato).localeCompare(String(b.dato)));
    };
  }, [liste, data.elementer]);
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

export function Utredninger() {
  const { data } = useData();
  const fl = useRegFilter('rutredninger', { periode: '5y' });
  const { f, sett } = fl;
  const [del, setDel] = useState<Del>('nou');
  const { liste, laster, feil } = usePubliseringer();
  const prosess = useProsess();
  const test = DELER.find((d) => d.id === del)!.test;
  const filtrert = useMemo(() => liste.filter((p) => test(p) && iPeriode(p.dato, f.periode) && depTreff(f, p.dep) && (!f.omrade || p.kategori === f.omrade) && sokTreff(`${p.tittel} ${p.beskrivelse || ''}`, f.sok)), [liste, test, f]);
  const g = useMemo(() => grupper(filtrert), [filtrert]);
  const medSteg = useMemo(() => g.map((x) => ({ x, steg: del === 'utvalg' ? [] : prosess(x.hoved) })), [g, prosess, del]);
  const vis = f.status === 'k' ? medSteg.filter((m) => m.steg.length) : medSteg;
  const antall = (d: typeof DELER[number]) => liste.filter((p) => d.test(p) && iPeriode(p.dato, f.periode) && depTreff(f, p.dep)).length;
  const aar = useMemo(() => [...new Set(liste.map((p) => p.dato.slice(0, 4)))].sort().reverse(), [liste]);
  const [antallVist, setAntallVist] = useState(30);

  return (
    <>
      <div className="laer-rad"><UtvalgForklaring /><PropOgMelding /><Gjennomforing /></div>
      <FilterRad fl={fl} felt={['sok', 'dep', 'omrade', 'periode']} aar={aar} sokTekst="Tema, tittel eller nummer (for eksempel «NOU 2025: 3»)" ekstra={
        del !== 'utvalg' && <label className="bryter"><input type="checkbox" checked={f.status === 'k'} onChange={(e) => sett({ status: e.target.checked ? 'k' : '' })} /> Bare med dokumentert oppfølging</label>
      } />
      <div className="lokale-filtre"><Segment etikett="Vis" verdi={del} sett={(v) => { setDel(v); setAntallVist(30); }} valg={DELER.map((d) => ({ id: d.id, navn: `${d.navn} (${antall(d)})` }))} /></div>
      <Laster laster={laster} feil={feil} tekst="Henter dokumentene …" />
      {!laster && (
        <>
          {del === 'utvalg' && <p className="dempet liten-tekst">Nyheter fra departementene om nye utvalg og ekspertgrupper og om utredninger som er levert. Mandat, medlemmer og frist står på utvalgets side på regjeringen.no, som ikke kan hentes automatisk. Åpne nyheten for detaljene.</p>}
          {del === 'nou' && <p className="dempet liten-tekst">En NOU er et utvalgs forslag. Den viser ikke hva regjeringen vil gjøre. Tidslinjen viser bare steg som er dokumentert med NOU-nummeret i senere dokumenter eller i Stortingets saker.</p>}
          <div className="rad-hoyre"><CsvKnapp onClick={() => lastNedCsv(`utredninger-${del}`, ['Dato', 'Departement', 'Tittel', 'Nummer', 'Dokumentert oppfølging', 'Lenke'], vis.map(({ x, steg }) => [x.hoved.dato.slice(0, 10), depAvRss(x.hoved.dep)?.rent, x.hoved.tittel, dokNr(x.hoved.tittel).join(', '), steg.map((s) => `${s.navn} ${s.dato?.slice(0, 10) || ''}`).join(' | '), x.hoved.url]))} /></div>
          {!vis.length && <p className="tomt">Ingen dokumenter med disse filtrene.</p>}
          <ul className="elementer">{vis.slice(0, antallVist).map(({ x, steg }) => <DokRad key={x.hoved.id} g={x} steg={steg} visSteg={del !== 'utvalg'} />)}</ul>
          {antallVist < vis.length && <button className="knapp knapp-lys vis-flere" onClick={() => setAntallVist(antallVist + 60)}>Vis flere ({vis.length - antallVist} igjen)</button>}
          <Kilde kilde="regjeringen.no (RSS-strømmer for NOU-er, meldinger, proposisjoner, rapporter, planer, høringer og nyheter) og Stortingets åpne data (saker)" oppdatert={data.meta.oppdatert}
            merknad="NOU-er og meldinger går tilbake til 1990-tallet, rapporter og planer noen år. Koblingene er automatiske og bygger på dokumentnumre; mangler en kobling, betyr det at vi ikke har funnet en henvisning, ikke at saken er stanset." />
        </>
      )}
    </>
  );
}

function DokRad({ g, steg, visSteg }: { g: Gruppe; steg: Steg[]; visSteg: boolean }) {
  const { katNavn } = useData();
  const [apen, setApen] = useState(false);
  const p = g.hoved;
  const dep = depAvRss(p.dep);
  const nr = dokNr(p.tittel);
  return (
    <li className="element reg-pub">
      <div className="element-meta">
        <span className="type type-regjering">{nr[0] || p.type}</span>
        <time>{datoKort(p.dato)}</time>
        {visSteg && steg.length > 0 && <span className="dempet liten-tekst">{steg.length} dokumentert{steg.length > 1 ? 'e' : ''} steg etterpå</span>}
      </div>
      <div className="element-innhold">
        <p className="element-tittel"><a href={p.url} target="_blank" rel="noreferrer">{p.tittel}</a></p>
        {p.beskrivelse && <p className="dempet liten-tekst">{p.beskrivelse}</p>}
        <div className="element-detaljer">
          {dep && <a className="dempet" href={`#regjering/etater/${dep.nokkel}`}>{dep.rent}</a>}
          <span className="dempet">{katNavn(p.kategori)}</span>
          {visSteg && <button className="lenkeknapp liten" aria-expanded={apen} onClick={() => setApen(!apen)}>{apen ? 'Skjul prosessen' : 'Vis prosessen som tidslinje'}</button>}
          {g.andre.length > 0 && <span className="dempet">{g.andre.length} publisering{g.andre.length > 1 ? 'er' : ''} til samme dag</span>}
        </div>
        {apen && <Tidslinje start={{ navn: p.type === 'NOU' ? 'NOU levert' : p.type === 'Stortingsmelding' ? 'Melding lagt fram' : 'Publisert', dato: p.dato }} steg={steg} />}
      </div>
    </li>
  );
}
