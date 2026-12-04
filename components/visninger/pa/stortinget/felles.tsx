'use client';
// Felles for Stortinget-fanen i WA Public Affairs: lokale filtre per underfane, datalastere for biografier,
// historikk, debatter og høringsinnspill, og visning av spørsmål med svar og saksdetaljer som hentes ved behov.
import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { DataCtx, useData, type Filtre } from '../../../felles';
import { sok, sesjonKort, sesjonerI } from '@/lib/analyse';
import type { DebattData, Element, InnspillData } from '@/lib/types';

// ---------- Datatyper fra data/pa/stortinget.json ----------
export interface Verv { k?: string; n?: string; t?: string; v?: string; per?: string }
export interface Bio {
  ansiennitet?: number;
  utdanning?: { n: string; fra?: number; til?: number }[];
  yrke?: { n: string; fra?: number; til?: number }[];
  sverv?: Verv[];
  verv?: { type?: string; v?: string; org: string; fra?: number; til?: number }[];
  perioder?: { per: string; fylke?: string; parti?: string; verv?: string }[];
}
export interface SesjonTall {
  sp: Record<string, number>; spParti: Record<string, Record<string, number>>; spKat: Record<string, number>;
  svar: number | null; ubesvart: number; saker: number; behandlet: number; sakKomite: Record<string, number>; sakKat: Record<string, number>;
  sakDok: Record<string, number>; rfParti: Record<string, number>; rf: number; horinger: number; horKomite: Record<string, number>; horKat: Record<string, number>;
  komplett: boolean;
}
export interface StortingData { oppdatert: string; bio: Record<string, Bio>; historikk: Record<string, SesjonTall>; seter: Record<string, Record<string, number>>; feil?: string[] }

// Store filer lastes én gang per økt og deles mellom underfanene
const lager = new Map<string, Promise<unknown>>();
function useFil<T>(url: string) {
  const [d, setD] = useState<T | null>(null);
  const [feil, setFeil] = useState('');
  useEffect(() => {
    if (!lager.has(url)) lager.set(url, fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))));
    lager.get(url)!.then((x) => setD(x as T)).catch((e) => { lager.delete(url); setFeil(`Kunne ikke hente data (${(e as Error).message}).`); });
  }, [url]);
  return { d, feil };
}
export const useStortinget = () => useFil<StortingData>('/api/pa/stortinget');
export const useDebatterPa = () => useFil<DebattData>('/api/pa/debatter');
export const useInnspillPa = () => useFil<InnspillData>('/api/pa/innspill');

/** Skiller mellom «laster», «feil ved henting» og «ingen data ennå». */
export function DataStatus({ laster, feil, tom, tomTekst }: { laster: boolean; feil?: string; tom?: boolean; tomTekst?: string }) {
  if (feil) return <p className="advarsel">Feil ved datainnhenting: {feil}</p>;
  if (laster) return <p className="laster"><span className="spinner" /> Henter data …</p>;
  if (tom) return <p className="tomt">{tomTekst || 'Ingen data er hentet ennå. Dataene hentes ved neste daglige oppdatering.'}</p>;
  return null;
}

// ---------- Verv ----------
export const PERIODE = '2025-2029';
/** Gjeldende verv i en komité eller partigruppe for inneværende periode. */
export const vervNa = (b?: Bio) => (b?.sverv || []).filter((v) => v.per === PERIODE);
export const ROLLE_REKKE = ['Leder', 'Første nestleder', 'Andre nestleder', 'Nestleder', 'Sekretær', 'Medlem', 'Varamedlem'];
export const rolleRang = (v?: string) => { const i = ROLLE_REKKE.findIndex((r) => (v || '').toLowerCase() === r.toLowerCase()); return i < 0 ? 50 : i; };
/** Rollen i en bestemt komité, f.eks. «Leder» eller «Medlem». */
export function komiteRolle(b: Bio | undefined, komite: string) {
  const v = vervNa(b).filter((x) => x.k === komite && x.t !== 'PART').sort((a, c) => rolleRang(a.v) - rolleRang(c.v));
  return v[0]?.v;
}
/** Verv i partigruppen (gruppestyret), f.eks. «Leder gruppestyret» (parlamentarisk leder) eller «Innpisker». */
export const gruppeVerv = (b?: Bio) => vervNa(b).filter((x) => x.t === 'PART' && x.v && !/^medlem$/i.test(x.v)).map((x) => x.v!.replace(/^Leder gruppestyret$/i, 'Parlamentarisk leder'));
export const presidentVerv = (b?: Bio) => vervNa(b).filter((x) => x.t === 'PRES').map((x) => x.v!).filter(Boolean);
export const erLedelse = (v?: string) => /leder|nestleder/i.test(v || '');

// ---------- Lokale filtre per underfane ----------
// Hver underfane har sine egne filtre. De lagres per underfane i økten, så et filter i én underfane aldri
// påvirker en annen, og globale filtre fra andre deler av dashbordet slår ikke inn her.
const START: Filtre = { sesjon: 'p:2025-2029', kategorier: [], sok: '', kunStore: false };
const minne = new Map<string, Filtre>();

interface FilterCtx { filtre: Filtre; sett: (f: Partial<Filtre>) => void; nullstill: () => void; aktive: number }
const LokalCtx = createContext<FilterCtx | null>(null);
export const useLokaltFilter = () => useContext(LokalCtx);

/**
 * Gir underfanen egne filtre: søk, stortingsperiode/sesjon og politikkområde. Komponentene inni bruker useData()
 * som før, men får elementene filtrert etter underfanens egne valg.
 */
export function LokaltFilter({ id, children, flere, skjulSesjon }: { id: string; children: ReactNode; flere?: ReactNode; skjulSesjon?: boolean }) {
  const c = useData();
  const [filtre, setFiltre] = useState<Filtre>(() => minne.get(id) || START);
  const [visFlere, setVisFlere] = useState(false);
  const sett = (f: Partial<Filtre>) => setFiltre((g) => { const n = { ...g, ...f }; minne.set(id, n); return n; });
  const nullstill = () => { minne.set(id, START); setFiltre(START); };
  const filtrert = useMemo(() => {
    let l = c.data.elementer;
    const ses = new Set(sesjonerI(filtre.sesjon, c.data));
    l = l.filter((e) => ses.has(e.sesjon));
    if (filtre.kategorier.length) l = l.filter((e) => filtre.kategorier.includes(e.kategori));
    if (filtre.kunStore) l = l.filter((e) => e.storEndring);
    if (filtre.sok) l = sok(l, filtre.sok, c.data);
    return l;
  }, [c.data, filtre]);
  const ctx = useMemo(() => ({ ...c, filtre, filtrert, sesjoner: sesjonerI(filtre.sesjon, c.data), setFiltre: sett }), [c, filtre, filtrert]); // eslint-disable-line react-hooks/exhaustive-deps
  const aktive = (filtre.sesjon !== START.sesjon ? 1 : 0) + filtre.kategorier.length + (filtre.sok ? 1 : 0) + (filtre.kunStore ? 1 : 0);
  const kat = c.data.taksonomi.kategorier;
  const per = c.data.meta.perioder || [];
  return (
    <LokalCtx.Provider value={{ filtre, sett, nullstill, aktive }}>
      <div className="st-filter">
        <label className="velger st-sok">
          <span className="eyebrow">Søk</span>
          <input type="search" value={filtre.sok} placeholder="For eksempel «formuesskatt», «NATO» eller et navn" onChange={(e) => sett({ sok: e.target.value })} />
        </label>
        {!skjulSesjon && (
          <label className="velger">
            <span className="eyebrow">Stortingsperiode</span>
            <select value={filtre.sesjon} onChange={(e) => sett({ sesjon: e.target.value })}>
              {per.map((p) => <option key={p.id} value={`p:${p.id}`}>{p.navn} (hele perioden)</option>)}
              {c.data.meta.sesjoner.map((s) => <option key={s} value={s}>Sesjonen {sesjonKort(s)}{s === c.data.meta.innevaerende ? ' (pågår)' : ''}</option>)}
            </select>
          </label>
        )}
        <label className="velger">
          <span className="eyebrow">Politikkområde</span>
          <select value={filtre.kategorier[0] || ''} onChange={(e) => sett({ kategorier: e.target.value ? [e.target.value] : [] })}>
            <option value="">Alle områder</option>
            {kat.map((k) => <option key={k.id} value={k.id}>{k.navn}</option>)}
          </select>
        </label>
        {flere !== undefined && <button className={`knapp knapp--stille${visFlere ? ' aktiv' : ''}`} aria-expanded={visFlere} onClick={() => setVisFlere(!visFlere)}>{visFlere ? 'Færre filtre' : 'Flere filtre'}</button>}
        {aktive > 0 && <button className="knapp knapp--stille" onClick={nullstill}>Nullstill</button>}
      </div>
      {visFlere && flere && <div className="st-filter st-filter-flere">{flere}</div>}
      {aktive > 0 && (
        <p className="st-aktive">
          <span className="eyebrow">Aktive filtre</span>
          {filtre.sok && <button className="st-chip" onClick={() => sett({ sok: '' })}>Søk: «{filtre.sok}» ×</button>}
          {filtre.sesjon !== START.sesjon && <button className="st-chip" onClick={() => sett({ sesjon: START.sesjon })}>{filtre.sesjon.startsWith('p:') ? `Periode ${filtre.sesjon.slice(2)}` : `Sesjonen ${sesjonKort(filtre.sesjon)}`} ×</button>}
          {filtre.kategorier.map((k) => <button key={k} className="st-chip" onClick={() => sett({ kategorier: [] })}>{c.katNavn(k)} ×</button>)}
          {filtre.kunStore && <button className="st-chip" onClick={() => sett({ kunStore: false })}>Kun store endringer ×</button>}
        </p>
      )}
      <DataCtx.Provider value={ctx}>{children}</DataCtx.Provider>
    </LokalCtx.Provider>
  );
}

/** Underfanens forklaring øverst. */
export function Ingress({ children }: { children: ReactNode }) {
  return <p className="visning-intro">{children}</p>;
}

export { SporsmalSvar } from './SporsmalSvar';

// ---------- Saksdetaljer, hentet ved behov ----------
export interface SakDetalj {
  id: number; tittel?: string; korttittel?: string; henvisning?: string; ferdig?: boolean; saksgang?: string; feil?: string;
  steg: { navn?: string; hendelser: { id?: string; navn?: string; dato?: string; dok?: string; url?: string }[] }[];
  dokumenter: { tekst?: string; url?: string; type?: string }[]; emner: string[];
  kortvedtak?: string; vedtak?: string; innstilling?: string; parentes?: string; relaterte: { id: number; tittel?: string }[];
}
const sakLager = new Map<string, Promise<SakDetalj>>();
export function useSak(id: string) {
  const [d, setD] = useState<SakDetalj | null>(null);
  useEffect(() => {
    if (!id) return;
    if (!sakLager.has(id)) sakLager.set(id, fetch(`/api/pa/sak?id=${id}`).then((r) => r.json()).catch(() => ({ feil: 'Ingen kontakt med serveren' })));
    sakLager.get(id)!.then(setD);
  }, [id]);
  return d;
}

/** Åpne en side i Stortinget-fanen, f.eks. gaTil('saker', 'sak-200381'). */
export const gaTil = (under: string, side = '') => { location.hash = `stortinget/${under}${side ? '/' + encodeURIComponent(side) : ''}`; };

export const iDag = () => new Date().toISOString().slice(0, 10);
export const dagerTil = (iso?: string) => (iso ? Math.round((new Date(iso.slice(0, 10)).getTime() - new Date(iDag()).getTime()) / 864e5) : NaN);
