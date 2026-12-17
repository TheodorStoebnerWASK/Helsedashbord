'use client';
// Felles byggeklosser for WA Helse › Politikk: periodevalg, følg, teamets markeringer, kompakte rader og selskapskoblinger.
import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useData, PartiMerke, Portrett } from '../../felles';
import { useLat } from '../Innspill';
import { useKunder, mittNavn } from '../kunder';
import { datoKort } from '@/lib/analyse';
import { S, api } from '@/lib/sektor';
import { perioder, sakStatus, SAK_STATUS_NAVN, type PolTeam } from '@/lib/politikk';
import { selskapsOrd, ordRegex } from '@/lib/selskapsanalyse';
import type { Element, MarkedData, Selskap } from '@/lib/types';
import { SPORSMAL_TYPER } from '@/lib/types';
import { horingStatus } from '@/lib/horing';

// ---------- Typer og farger ----------
export type PolType = 'sak' | 'horing' | 'sporsmal' | 'debatt' | 'regjering';
export const POL_TYPE_NAVN: Record<PolType, string> = { sak: 'Stortingssak', horing: 'Høring', sporsmal: 'Spørsmål', debatt: 'Debatt', regjering: 'Regjeringen' };
export const polType = (e: Element): PolType => (SPORSMAL_TYPER.includes(e.type) ? 'sporsmal' : (e.type as PolType));
/** Kort navn på dokumenttypen, med undertypen der den finnes (Representantforslag, Proposisjon, NOU …). */
export function typeTekst(e: Element) {
  if (e.type === 'skriftlig') return 'Skriftlig spørsmål';
  if (e.type === 'muntlig') return 'Spørretimen';
  if (e.type === 'interpellasjon') return 'Interpellasjon';
  if (e.type === 'horing') return 'Høring i Stortinget';
  if (e.type === 'regjering') return `Regjeringen${e.dokType ? ` · ${e.dokType}` : ''}`;
  return e.dokType || 'Stortingssak';
}

export function TypeMerke({ e, type }: { e?: Element; type?: PolType }) {
  const t = type || (e ? polType(e) : 'sak');
  return <span className={`pol-type pol-type-${t}`}>{e ? typeTekst(e) : POL_TYPE_NAVN[t]}</span>;
}

export function StatusMerke({ e }: { e: Element }) {
  const st = sakStatus(e);
  if (st) return <span className={`pol-status pol-status-${st}`}>{SAK_STATUS_NAVN[st]}</span>;
  if (e.type === 'horing') return <span className="pol-status">{horingStatus(e) || 'Høring'}</span>;
  if (SPORSMAL_TYPER.includes(e.type)) return <span className={`pol-status${e.besvartDato ? ' pol-status-behandlet' : ' pol-status-til'}`}>{e.besvartDato ? 'Besvart' : 'Ubesvart'}</span>;
  return null;
}

/** Merker hvor opplysningen kommer fra: hentet fra kilden, automatisk vurdert eller lagt inn av teamet. */
export function KildeMerke({ type, tittel }: { type: 'kilde' | 'auto' | 'manuell'; tittel?: string }) {
  const navn = type === 'kilde' ? 'Fra kilden' : type === 'auto' ? 'Automatisk' : 'Lagt inn av teamet';
  return <span className={`kilde-merke kilde-${type}`} title={tittel}>{navn}</span>;
}

// ---------- Periode (lokalt per side, starter alltid på inneværende periode) ----------
export function usePeriode(): [string, (v: string) => void] {
  const { data } = useData();
  return useState<string>(data.meta.periode);
}
export function PeriodeVelger({ verdi, sett, merknad }: { verdi: string; sett: (v: string) => void; merknad?: ReactNode }) {
  const { data } = useData();
  const l = perioder(data).slice().reverse();
  if (l.length < 2) return null;
  return (
    <label className="velger periodevelger">
      <span className="eyebrow">Stortingsperiode</span>
      <select value={verdi} onChange={(e) => sett(e.target.value)}>
        {l.map((p) => <option key={p.id} value={p.id}>{p.navn}{p.pagar ? ' (nå)' : ''}</option>)}
      </select>
      {merknad}
    </label>
  );
}

// ---------- Følg (huskes i nettleseren) ----------
const FOLG_HENDELSE = 'wa-folg-endret';
/** Hvert dashbord følger sine egne saker og temaer. WA Helse beholder de gamle nøklene, så ingenting forsvinner. */
export const folgNokkel = (navn: string) => (S().id === 'helse' ? navn : navn.replace(/^wa-helse-/, `wa-${S().id}-`));
export function useFolger(navn: string): [string[], (v: string[]) => void] {
  const [v, setV] = useState<string[]>([]);
  useEffect(() => {
    const les = () => { try { setV(JSON.parse(localStorage.getItem(folgNokkel(navn)) || '[]')); } catch { /* ok */ } };
    les();
    const lytt = (e: Event) => { if ((e as CustomEvent).detail === navn) les(); };
    window.addEventListener(FOLG_HENDELSE, lytt);
    return () => window.removeEventListener(FOLG_HENDELSE, lytt);
  }, [navn]);
  const sett = useCallback((x: string[]) => {
    setV(x);
    try { localStorage.setItem(folgNokkel(navn), JSON.stringify(x)); } catch { /* ok */ }
    window.dispatchEvent(new CustomEvent(FOLG_HENDELSE, { detail: navn }));
  }, [navn]);
  return [v, sett];
}
export const FOLG_SAKER = 'wa-helse-folg-saker';
export const FOLG_TEMAER = 'wa-helse-folg-temaer';
/** Når du begynte å følge en sak (for å vise hva som er nytt siden). */
export const FOLG_SAKER_TID = 'wa-helse-folg-saker-tid';

export function FolgKnapp({ id, navn, hva = 'saken' }: { id: string; navn: string; hva?: string }) {
  const [liste, sett] = useFolger(navn);
  const folger = liste.includes(id);
  return (
    <button className={`knapp ${folger ? 'knapp--folger' : 'knapp--stille'}`} aria-pressed={folger}
      onClick={() => {
        sett(folger ? liste.filter((x) => x !== id) : [...liste, id]);
        if (navn === FOLG_SAKER && !folger) { try { const t = JSON.parse(localStorage.getItem(folgNokkel(FOLG_SAKER_TID)) || '{}'); t[id] = new Date().toISOString(); localStorage.setItem(folgNokkel(FOLG_SAKER_TID), JSON.stringify(t)); } catch { /* ok */ } }
      }}
      title={folger ? `Du følger ${hva}. Den vises i Min oversikt.` : `Følg ${hva}: nye hendelser vises i Min oversikt (huskes i denne nettleseren).`}>
      {folger ? `✓ Følger ${hva}` : `Følg ${hva}`}
    </button>
  );
}

// ---------- Teamets markeringer og koblinger (delt, lagret privat) ----------
let teamDelt: (PolTeam & { aktivert?: boolean }) | null = null;
const teamLyttere = new Set<(d: PolTeam & { aktivert?: boolean }) => void>();
const settTeam = (d: PolTeam & { aktivert?: boolean }) => { teamDelt = d; teamLyttere.forEach((f) => f(d)); };
export function usePolTeam() {
  const [d, setD] = useState(teamDelt);
  useEffect(() => {
    teamLyttere.add(setD);
    if (!teamDelt) fetch(api('politikk'), { cache: 'no-store' }).then((r) => r.json()).then(settTeam).catch(() => {});
    return () => { teamLyttere.delete(setD); };
  }, []);
  const send = useCallback(async (b: Record<string, unknown>) => {
    const r = await fetch(api('politikk'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...b, av: mittNavn() || 'Ukjent' }) });
    if (r.ok) settTeam(await r.json());
    else throw new Error((await r.json().catch(() => ({}))).feil || 'Kunne ikke lagre');
  }, []);
  return { team: d, send };
}

export function MerkKnapp({ id }: { id: string }) {
  const { team, send } = usePolTeam();
  const [feil, setFeil] = useState('');
  if (team && team.aktivert === false) return null;
  const m = team?.merket[id];
  return (
    <span className="merk-knapp">
      <button className={`knapp ${m ? 'knapp--merket' : 'knapp--stille'}`} aria-pressed={!!m}
        title={m ? `Markert som relevant for teamet av ${m.av} ${datoKort(m.tid.slice(0, 10))}` : 'Marker saken som særlig relevant for teamet (deles med alle)'}
        onClick={() => send({ id, handling: m ? 'avmerk' : 'merk' }).catch((e) => setFeil(e.message))}>
        {m ? '★ Relevant for teamet' : '☆ Marker som relevant'}
      </button>
      {m && <span className="dempet liten-tekst"> {m.av}, {datoKort(m.tid.slice(0, 10))}</span>}
      {feil && <span className="feil liten-tekst"> {feil}</span>}
    </span>
  );
}

// ---------- Selskaper i sakene (automatisk navnetreff, med teamets rettelser) ----------
export function useSelskapsKobling() {
  const { data: marked } = useLat<MarkedData>(api('marked'));
  const { data: kunder } = useKunder();
  const { team } = usePolTeam();
  const selskaper = useMemo(() => {
    const m = new Map<string, Selskap>((marked?.selskaper || []).map((x) => [x.nokkel, x]));
    for (const [n, k] of Object.entries(kunder?.kunder || {})) if (n.startsWith('egen-') && !m.has(n)) m.set(n, { nokkel: n, navn: k.navn || n.slice(5), sektor: 'egen' } as Selskap);
    return m;
  }, [marked, kunder]);
  const regler = useMemo(() => [...selskaper.values()].map((s) => {
    try { const ord = selskapsOrd(s, []).filter((o) => o.replace(/\\b/g, '').length >= 5); return ord.length ? { s, rx: ordRegex(ord) } : null; } catch { return null; }
  }).filter((x): x is { s: Selskap; rx: RegExp } => !!x), [selskaper]);
  const finn = useCallback((e: Element) => {
    const tekst = [e.tittel, e.fullTittel, e.beskrivelse].filter(Boolean).join(' ');
    const k = team?.koblinger[e.id];
    const auto = regler.filter((r) => r.rx.test(tekst) && !k?.fjern?.includes(r.s.nokkel)).map((r) => ({ s: r.s, kilde: 'auto' as const }));
    const manuelle = (k?.legg || []).map((n) => selskaper.get(n)).filter((s): s is Selskap => !!s && !auto.some((a) => a.s.nokkel === s.nokkel)).map((s) => ({ s, kilde: 'manuell' as const }));
    return [...manuelle, ...auto];
  }, [regler, team, selskaper]);
  return { finn, selskaper, kunder: kunder?.kunder || {}, klar: !!marked };
}

// ---------- Kompakt rad ----------
export const sakLenke = (id: string) => `#politikk/polalle/${encodeURIComponent(id)}`;

/** Én linje per sak: type, dato, tittel, kort beskrivelse, hvem (bilde og parti), status og høyst to temaer. */
export function PolRad({ e, ekstra, visTemaer = true }: { e: Element; ekstra?: ReactNode; visTemaer?: boolean }) {
  const { data, temaNavn } = useData();
  const { team } = usePolTeam();
  const hvem = e.fra || e.forslagstillere?.[0] || e.saksordforere?.[0];
  const p = hvem ? data.personer[hvem] : undefined;
  const beskr = e.type === 'regjering' ? e.beskrivelse : e.type === 'sak' ? [e.henvisning, e.fullTittel && e.fullTittel !== e.tittel ? e.fullTittel : ''].filter(Boolean).join(' · ') : SPORSMAL_TYPER.includes(e.type) ? (e.til ? `Til ${e.til}` : '') : e.type === 'horing' && e.frist ? `Frist for innspill ${datoKort(e.frist.slice(0, 10))}` : '';
  return (
    <li className={`pol-rad${team?.merket[e.id] ? ' merket' : ''}`}>
      <div className="pol-rad-meta">
        <TypeMerke e={e} />
        <time>{e.dato ? datoKort(String(e.dato).slice(0, 10)) : ''}</time>
      </div>
      <div className="pol-rad-innhold">
        <a className="pol-rad-tittel" href={sakLenke(e.id)}>{e.tittel}</a>
        {beskr && <p className="pol-rad-beskr">{beskr}</p>}
        <div className="pol-rad-bunn">
          {p && hvem && (
            <span className="pol-hvem">
              <Portrett id={hvem} str={20} />{p.navn} <PartiMerke parti={p.parti} />
              {e.forslagstillere && e.forslagstillere.length > 1 && <span className="dempet"> +{e.forslagstillere.length - 1}</span>}
            </span>
          )}
          <StatusMerke e={e} />
          {e.storEndring && <span className="flagg" title={e.begrunnelse ? `Automatisk vurdering: ${e.begrunnelse}` : 'Automatisk vurdert som mulig stor endring'}>Viktig sak</span>}
          {team?.merket[e.id] && <span className="flagg merket-flagg" title={`Markert av ${team.merket[e.id].av}`}>★ Teamet</span>}
          {visTemaer && e.temaer.filter((t) => t !== 'annet').slice(0, 2).map((t) => <span key={t} className="tema-merke stille">{temaNavn(t)}</span>)}
          {ekstra}
        </div>
      </div>
    </li>
  );
}

/** Viser de første N og en knapp for å se alle. */
export function KortListe<T>({ liste, start = 8, tom = 'Ingen treff.', render, klasse = 'pol-liste' }: { liste: T[]; start?: number; tom?: string; render: (x: T) => ReactNode; klasse?: string }) {
  const [n, setN] = useState(start);
  useEffect(() => setN(start), [liste, start]);
  if (!liste.length) return <p className="tomt">{tom}</p>;
  return (
    <>
      <ul className={klasse}>{liste.slice(0, n).map(render)}</ul>
      {n < liste.length && <button className="knapp knapp-lys vis-flere" onClick={() => setN(n < start * 2 ? Math.max(n + 25, start * 3) : n + 50)}>Se flere ({liste.length - n} til)</button>}
      {n > start && <button className="knapp knapp-lys vis-flere" onClick={() => setN(start)}>Vis færre</button>}
    </>
  );
}
