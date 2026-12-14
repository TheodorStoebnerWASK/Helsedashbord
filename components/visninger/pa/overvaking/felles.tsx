'use client';
// Overvåking i WA Public Affairs: felles tilstand (hentes én gang og deles av fanen, forsiden og varslene),
// personlig innlogging, knappene «Følg sak» og «Fest nøkkelord», og kompakte treffrader.
import { useEffect, useMemo, useReducer, useRef, useState, type ReactNode } from 'react';
import { ALLE_PERSONER, TEAMS } from '@/lib/team';
import type { SektorId } from '@/lib/sektor';
import { FELT_NAVN, TILGANG_NAVN, MAPPE_ART, type DokKort, type Mappe, type SakArt, type Tilgang, type Tilstand, type Treff } from '@/lib/overvaking/typer';

// ---------- Tilstand ----------
let cache: Tilstand | null = null;
let feilmelding = '';
let henter: Promise<void> | null = null;
const lyttere = new Set<() => void>();
const varsle = () => lyttere.forEach((f) => f());

export function lastOvervaking(): Promise<void> {
  henter ??= fetch('/api/pa/overvaking', { cache: 'no-store' })
    .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.feil || `Feil ${r.status}`); cache = j; feilmelding = ''; })
    .catch((e) => { feilmelding = (e as Error).message; })
    .finally(() => { henter = null; varsle(); });
  return henter;
}

/** Tilstanden for den innloggede rådgiveren. Oppdateres hvert femte minutt mens siden er åpen. */
export function useOvervaking() {
  const [, tving] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    lyttere.add(tving);
    if (!cache && !henter) lastOvervaking();
    const t = setInterval(() => { if (document.visibilityState === 'visible') lastOvervaking(); }, 5 * 60_000);
    return () => { lyttere.delete(tving); clearInterval(t); };
  }, []);
  return { t: cache, feil: feilmelding, laster: !cache && !feilmelding };
}

/** Sender en endring og henter tilstanden på nytt. Kaster feilmeldingen fra serveren. */
export async function gjor(handling: string, data: Record<string, unknown> = {}) {
  const r = await fetch('/api/pa/overvaking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handling, ...data }) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.feil || `Feil ${r.status}`);
  await lastOvervaking();
  return j as { ok: boolean; id?: string };
}

/** Antall nye treff (uten dubletter) og oppdaterte saker. */
export function telling(t: Tilstand | null) {
  if (!t?.meg) return { treff: 0, saker: 0, frister: 0 };
  const saker = Object.values(t.sakStatus).filter((s) => s.nye > 0 || s.statusEndret).length;
  const om30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
  return { treff: t.strom.filter((x) => x.ny).length, saker, frister: t.frister.filter((f) => f.dato <= om30).length };
}

// ---------- Navigasjon ----------
const START = 'wa-ov-start';
export function tilOvervaking(side: 'ovmin' | 'ovsaker' | 'ovsok' | 'ovfelles', valg?: Record<string, string>) {
  try { sessionStorage.setItem(START, JSON.stringify({ side, valg: valg || {} })); } catch { /* ok */ }
  location.hash = `kunder/${side}`;
  window.scrollTo({ top: 0 });
}
export function useStartValg(side: string): Record<string, string> | null {
  const [v, setV] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    try { const s = JSON.parse(sessionStorage.getItem(START) || 'null'); if (s?.side === side) { sessionStorage.removeItem(START); setV(s.valg || {}); } } catch { /* ok */ }
  }, [side]);
  return v;
}

// ---------- Hjelpere ----------
export const dato = (s?: string) => (s ? new Date(s.length === 10 ? `${s}T12:00:00` : s).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: new Date(s).getFullYear() === new Date().getFullYear() ? undefined : 'numeric' }) : '');
export const personNavn = (id: string) => ALLE_PERSONER.find((p) => p.id === id)?.fullt || id;
export const fornavn = (id: string) => ALLE_PERSONER.find((p) => p.id === id)?.navn || id;
export const dagerTil = (iso: string) => Math.round((new Date(`${iso.slice(0, 10)}T12:00:00`).getTime() - Date.now()) / 864e5);

export function TilgangMerke({ tilgang, eier, meg }: { tilgang: Tilgang; eier?: string; meg?: string | null }) {
  return <span className={`ov-tilgang ov-tilgang-${tilgang}`} title={tilgang === 'personlig' ? 'Bare synlig for deg' : tilgang === 'delt' ? 'Synlig for dem det er delt med' : 'Synlig for alle i Wergeland Apenes'}>{TILGANG_NAVN[tilgang]}{eier && eier !== meg ? ` · ${fornavn(eier)}` : ''}</span>;
}

// ---------- Innlogging ----------
export function Innlogging({ t, kort = false }: { t: Tilstand; kort?: boolean }) {
  const [id, setId] = useState('');
  const [kode, setKode] = useState('');
  const [kode2, setKode2] = useState('');
  const [feil, setFeil] = useState('');
  const [sender, setSender] = useState(false);
  const p = t.brukere.find((b) => b.id === id);
  const ny = !!p && !p.harKode;
  const send = async () => {
    if (ny && kode !== kode2) { setFeil('Kodene er ikke like.'); return; }
    setSender(true); setFeil('');
    const r = await fetch('/api/pa/overvaking/bruker', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handling: ny ? 'ny' : 'inn', id, kode }) });
    const j = await r.json().catch(() => ({}));
    setSender(false);
    if (!r.ok) { setFeil(j.feil || 'Noe gikk galt.'); return; }
    setKode(''); setKode2('');
    await lastOvervaking();
  };
  return (
    <div className={`ov-inn${kort ? ' ov-inn--kort' : ''}`}>
      {!kort && <p className="ov-inn-tekst">Overvåking er personlig. Logg inn med navnet ditt, så ser du dine egne søk, saker og hva som er nytt for deg.</p>}
      <form className="ov-inn-skjema" onSubmit={(e) => { e.preventDefault(); if (id && kode) send(); }}>
        <label className="velger liten"><span className="eyebrow">Hvem er du?</span>
          <select value={id} onChange={(e) => { setId(e.target.value); setFeil(''); }}>
            <option value="">Velg navn …</option>
            {t.brukere.map((b) => <option key={b.id} value={b.id}>{b.fullt}</option>)}
          </select>
        </label>
        {id && <label className="velger liten"><span className="eyebrow">{ny ? 'Lag din kode (minst 8 tegn)' : 'Din kode'}</span><input type="password" autoComplete={ny ? 'new-password' : 'current-password'} value={kode} onChange={(e) => setKode(e.target.value)} /></label>}
        {ny && <label className="velger liten"><span className="eyebrow">Gjenta koden</span><input type="password" autoComplete="new-password" value={kode2} onChange={(e) => setKode2(e.target.value)} /></label>}
        {id && <button className="knapp" disabled={sender || !kode || (ny && kode.length < 8)}>{ny ? 'Lag kode og logg inn' : 'Logg inn'}</button>}
      </form>
      {ny && <p className="dempet liten-tekst">Første gang lager du din egen kode. Den lagres kryptert og brukes bare til Overvåking.</p>}
      {feil && <p className="advarsel">{feil}</p>}
    </div>
  );
}

export function BrukerLinje({ t }: { t: Tilstand }) {
  if (!t.meg) return null;
  return (
    <p className="ov-bruker dempet liten-tekst">
      Innlogget som <strong>{personNavn(t.meg)}</strong> ·{' '}
      <button className="lenkeknapp" onClick={async () => { await fetch('/api/pa/overvaking/bruker', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{"handling":"ut"}' }); await lastOvervaking(); }}>Bytt bruker</button>
    </p>
  );
}

/** Viser innholdet bare for innloggede; ellers innloggingen. */
export function KreverBruker({ children }: { children: (t: Tilstand & { meg: string }) => ReactNode }) {
  const { t, feil, laster } = useOvervaking();
  if (laster) return <p className="laster"><span className="spinner" /> Henter overvåkingen …</p>;
  if (!t) return <p className="advarsel">Kunne ikke hente overvåkingen: {feil}</p>;
  if (!t.meg) return <Innlogging t={t} />;
  return <>{children(t as Tilstand & { meg: string })}</>;
}

// ---------- Følg sak ----------
export function FolgKnapp({ art, nr: id, liten = true }: { art: SakArt; nr: string | number; liten?: boolean }) {
  const { t } = useOvervaking();
  const [jobber, setJobber] = useState(false);
  const [feil, setFeil] = useState('');
  const fulgt = t?.saker.find((s) => s.art === art && s.ref === String(id) && s.aktiv);
  const klasse = `ov-folg${liten ? ' liten' : ''}${fulgt ? ' på' : ''}`;
  if (!t?.meg) return <button className={klasse} onClick={(e) => { e.stopPropagation(); tilOvervaking('ovsaker'); }} title="Logg inn i Overvåking for å følge saker">Følg sak</button>;
  if (fulgt) return <button className={klasse} onClick={(e) => { e.stopPropagation(); tilOvervaking('ovsaker', { sak: fulgt.id }); }} title="Du følger denne saken. Åpne i Overvåking">✓ Følger</button>;
  return (
    <>
      <button className={klasse} disabled={jobber} onClick={async (e) => {
        e.stopPropagation(); setJobber(true); setFeil('');
        try { await gjor('folgSak', { art, ref: String(id) }); } catch (x) { setFeil((x as Error).message); }
        setJobber(false);
      }}>{jobber ? 'Følger …' : 'Følg sak'}</button>
      {feil && <span className="advarsel liten-tekst"> {feil}</span>}
    </>
  );
}

// ---------- Fest nøkkelord ----------
export function FestKnapp({ ord, liten = true }: { ord: string; liten?: boolean }) {
  const { t } = useOvervaking();
  const [jobber, setJobber] = useState(false);
  const o = ord.trim();
  if (!t?.meg || o.length < 2) return null;
  const festet = t.festet.some((f) => f.ord.toLowerCase() === o.toLowerCase());
  return (
    <button className={`ov-folg${liten ? ' liten' : ''}${festet ? ' på' : ''}`} disabled={jobber} title={festet ? 'Festet under Min overvåking' : 'Fest som nøkkelord under Min overvåking'}
      onClick={async (e) => { e.stopPropagation(); setJobber(true); try { await gjor(festet ? 'fjernOrd' : 'festOrd', { ord: o }); } finally { setJobber(false); } }}>
      {festet ? `✓ «${o}» er festet` : `Fest «${o}» som nøkkelord`}
    </button>
  );
}

// ---------- Treff ----------
export function TreffRad({ x, lagret, visKilder = true, merkLest = true }: { x: Treff; lagret?: boolean; visKilder?: boolean; merkLest?: boolean }) {
  const [jobber, setJobber] = useState(false);
  const d = x.dok;
  const handling = async (h: string, data: Record<string, unknown>) => { setJobber(true); try { await gjor(h, data); } finally { setJobber(false); } };
  const frist = d.frist && d.frist.slice(0, 10) >= new Date().toISOString().slice(0, 10) ? d.frist : undefined;
  return (
    <li className={`ov-treff${x.ny ? ' ny' : ''}`}>
      <div className="ov-treff-meta">
        <time>{dato(d.dato)}</time>
        <span className={`ov-kilde ov-kilde-${d.kilde}`}>{d.utgiver}</span>
        <span className="dempet">{d.typeNavn}</span>
        {x.ny && <span className="ov-ny">Ny</span>}
        {frist && <span className="ov-frist">Frist {dato(frist)}</span>}
      </div>
      <a className="ov-treff-tittel" href={d.url} target="_blank" rel="noreferrer">{d.tittel.length > 240 ? `${d.tittel.slice(0, 237)} …` : d.tittel}</a>
      {visKilder && x.kilder.length > 0 && (
        <div className="ov-treff-hvorfor">
          {x.kilder.map((k) => (
            <span key={k.mal || k.navn} className="ov-hvorfor">
              <strong>{k.navn}</strong>{k.ord.length > 0 && <> · {k.ord.slice(0, 4).join(', ')} i {k.felt.map((f) => FELT_NAVN[f]).join(' og ')}</>}
            </span>
          ))}
        </div>
      )}
      <div className="ov-treff-handling">
        {x.ny && merkLest && <button className="lenkeknapp" disabled={jobber} onClick={() => handling('lest', { dok: d.id })}>Marker som lest</button>}
        {lagret !== undefined && (lagret
          ? <button className="lenkeknapp" disabled={jobber} onClick={() => handling('fjernTreff', { dok: d.id })}>Fjern fra lagrede</button>
          : <button className="lenkeknapp" disabled={jobber} onClick={() => handling('lagreTreff', { dok: d.id })}>Lagre</button>)}
        {d.intern && <a className="lenkeknapp" href={d.intern}>I dashbordet</a>}
        <a className="lenkeknapp" href={d.url} target="_blank" rel="noreferrer">Åpne kilden ↗</a>
      </div>
    </li>
  );
}

export function LagretRad({ dok, mappe, mapper }: { dok: DokKort; mappe?: string; mapper: Mappe[] }) {
  const [jobber, setJobber] = useState(false);
  return (
    <li className="ov-treff">
      <div className="ov-treff-meta"><time>{dato(dok.dato)}</time><span className={`ov-kilde ov-kilde-${dok.kilde}`}>{dok.utgiver}</span><span className="dempet">{dok.typeNavn}</span></div>
      <a className="ov-treff-tittel" href={dok.url} target="_blank" rel="noreferrer">{dok.tittel}</a>
      <div className="ov-treff-handling">
        <MappeVelger mapper={mapper} verdi={mappe} sett={(m) => gjor('flyttTilMappe', { dok: dok.id, mappe: m })} />
        <button className="lenkeknapp" disabled={jobber} onClick={async () => { setJobber(true); try { await gjor('fjernTreff', { dok: dok.id }); } finally { setJobber(false); } }}>Fjern</button>
        <a className="lenkeknapp" href={dok.url} target="_blank" rel="noreferrer">Åpne kilden ↗</a>
      </div>
    </li>
  );
}

// ---------- Tilgang og mapper ----------
const TEAM_NAVN: Record<SektorId, string> = { helse: 'WA Helse', maritim: 'WA Maritim', kritisk: 'WA Kritisk infrastruktur', pa: 'WA Public Affairs' };
export function TilgangValg({ tilgang, medlemmer, meg, sett }: { tilgang: Tilgang; medlemmer: string[]; meg: string; sett: (t: Tilgang, m: string[]) => void }) {
  const andre = ALLE_PERSONER.filter((p) => p.id !== meg);
  return (
    <div className="ov-tilgangvalg">
      <div className="segment" role="radiogroup" aria-label="Hvem kan se">
        {(['personlig', 'delt', 'felles'] as Tilgang[]).map((x) => (
          <button key={x} type="button" role="radio" aria-checked={tilgang === x} className={tilgang === x ? 'på' : ''} onClick={() => sett(x, medlemmer)}>{TILGANG_NAVN[x]}</button>
        ))}
      </div>
      <p className="dempet liten-tekst">{tilgang === 'personlig' ? 'Bare du ser dette.' : tilgang === 'delt' ? 'Synlig for kollegene du velger. Hver person har sin egen lesestatus.' : 'Synlig for alle i Wergeland Apenes, som kan abonnere i stedet for å lage et likt søk.'}</p>
      {tilgang === 'delt' && (
        <>
          <div className="chips">
            {andre.map((p) => { const på = medlemmer.includes(p.id); return <button type="button" key={p.id} className={`chip${på ? ' på' : ''}`} aria-pressed={på} onClick={() => sett(tilgang, på ? medlemmer.filter((m) => m !== p.id) : [...medlemmer, p.id])}>{p.fullt}</button>; })}
          </div>
          <p className="dempet liten-tekst">Legg til et team: {(Object.keys(TEAMS) as SektorId[]).map((s, i) => <span key={s}>{i > 0 && ' · '}<button type="button" className="lenkeknapp" onClick={() => sett(tilgang, [...new Set([...medlemmer, ...TEAMS[s].map((p) => p.id).filter((id) => id !== meg)])])}>{TEAM_NAVN[s]}</button></span>)}</p>
        </>
      )}
    </div>
  );
}

export function MappeVelger({ mapper, verdi, sett, etikett }: { mapper: Mappe[]; verdi?: string; sett: (m: string) => void; etikett?: string }) {
  if (!mapper.length) return null;
  return (
    <label className="ov-mappevelger">
      {etikett && <span className="eyebrow">{etikett}</span>}
      <select value={verdi || ''} onChange={(e) => sett(e.target.value)} onClick={(e) => e.stopPropagation()} aria-label="Arbeidsområde">
        <option value="">Ingen mappe</option>
        {mapper.map((m) => <option key={m.id} value={m.id}>{MAPPE_ART[m.art]}: {m.navn}</option>)}
      </select>
    </label>
  );
}

/** Utvidbar boks for innstillinger uten å fylle skjermen. */
export function Utvid({ tittel, children, apen = false }: { tittel: ReactNode; children: ReactNode; apen?: boolean }) {
  return <details className="ov-utvid" open={apen}><summary>{tittel}</summary><div>{children}</div></details>;
}

// ---------- Varsler i toppen ----------
export function Varsler() {
  const { t } = useOvervaking();
  const [apen, setApen] = useState(false);
  const boks = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const lukk = (e: MouseEvent) => { if (boks.current && !boks.current.contains(e.target as Node)) setApen(false); };
    document.addEventListener('mousedown', lukk);
    return () => document.removeEventListener('mousedown', lukk);
  }, []);
  const n = telling(t);
  const saker = useMemo(() => (t?.saker || []).filter((s) => s.aktiv && (t?.sakStatus[s.id]?.nye || t?.sakStatus[s.id]?.statusEndret)), [t]);
  const nye = useMemo(() => (t?.strom || []).filter((x) => x.ny).slice(0, 6), [t]);
  if (!t) return null;
  const sum = n.treff + n.saker;
  return (
    <div className="ov-varsler" ref={boks}>
      <button className="knapp knapp--stille" aria-expanded={apen} onClick={() => setApen(!apen)} title="Nytt i overvåkingen din">
        Overvåking{sum > 0 && <span className="teller ov-teller">{sum > 99 ? '99+' : sum}</span>}
      </button>
      {apen && (
        <div className="ov-varsler-panel" role="dialog" aria-label="Nytt i overvåkingen">
          {!t.meg ? <p className="liten-tekst">Logg inn i <button className="lenkeknapp" onClick={() => { setApen(false); tilOvervaking('ovmin'); }}>Overvåking</button> for å se nye treff.</p> : sum === 0 ? <p className="liten-tekst dempet">Ingen nye treff eller oppdateringer.</p> : (
            <>
              {saker.length > 0 && <><p className="eyebrow">Oppdaterte saker</p><ul className="ov-varsel-liste">{saker.slice(0, 4).map((s) => { const st = t.sakStatus[s.id]; return <li key={s.id}><button className="lenkeknapp" onClick={() => { setApen(false); tilOvervaking('ovsaker', { sak: s.id }); }}>{s.tittel}</button><span className="dempet liten-tekst"> {st.statusEndret ? `Ny status: ${st.statusEndret.til}` : ''}{st.statusEndret && st.nye ? ' · ' : ''}{st.nye ? `${st.nye} nye dokumenter` : ''}</span></li>; })}</ul></>}
              {nye.length > 0 && <><p className="eyebrow">Nye treff</p><ul className="ov-varsel-liste">{nye.map((x) => <li key={x.dok.id}><a href={x.dok.url} target="_blank" rel="noreferrer">{x.dok.tittel.slice(0, 120)}</a><span className="dempet liten-tekst"> {x.dok.utgiver} · {x.kilder.map((k) => k.navn).join(', ')}</span></li>)}</ul></>}
            </>
          )}
          {t.meg && <button className="knapp knapp--stille" onClick={() => { setApen(false); tilOvervaking('ovmin'); }}>Gå til Min overvåking</button>}
        </div>
      )}
    </div>
  );
}

// ---------- Profilmeny i toppen (WA Public Affairs) ----------
/** Profilikon med nytt i overvåkingen, personlige innstillinger og utlogging. Erstatter egen Overvåking-knapp. */
export function ProfilMeny() {
  const { t } = useOvervaking();
  const [apen, setApen] = useState(false);
  const boks = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const lukk = (e: MouseEvent) => { if (boks.current && !boks.current.contains(e.target as Node)) setApen(false); };
    document.addEventListener('mousedown', lukk);
    return () => document.removeEventListener('mousedown', lukk);
  }, []);
  const n = telling(t);
  const sum = n.treff + n.saker;
  const meg = t?.brukere.find((b) => b.id === t.meg);
  const init = meg ? meg.fullt.split(/\s+/).map((x) => x[0]).slice(0, 2).join('').toUpperCase() : '';
  const gaa = (side: string) => { setApen(false); location.hash = `kunder/${side}`; window.scrollTo({ top: 0 }); };
  return (
    <div className="profilmeny" ref={boks}>
      <button className="profil-ikon" aria-expanded={apen} aria-haspopup="menu" onClick={() => setApen(!apen)} title={meg ? meg.fullt : 'Profil'}>
        {init || <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden><circle cx="8" cy="5.5" r="3" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M2.5 14c.8-3 3-4.3 5.5-4.3s4.7 1.3 5.5 4.3" fill="none" stroke="currentColor" strokeWidth="1.3" /></svg>}
        {sum > 0 && <span className="profil-prikk" aria-label={`${sum} nye i overvåkingen`} />}
      </button>
      {apen && (
        <div className="profilmeny-panel" role="menu">
          <p className="profilmeny-navn">{meg ? meg.fullt : 'Ikke innlogget i Overvåking'}</p>
          <button role="menuitem" onClick={() => gaa('ovmin')}>{meg ? 'Min overvåking' : 'Logg inn i Overvåking'}{sum > 0 && <span className="teller">{sum > 99 ? '99+' : sum}</span>}</button>
          {meg && <button role="menuitem" onClick={() => gaa('ovsaker')}>Saker jeg følger</button>}
          <button role="menuitem" onClick={() => gaa('ovrapporter')}>Ukesrapport</button>
          {meg && <button role="menuitem" onClick={() => gaa('ovvarsling')}>Varsling</button>}
          <button role="menuitem" onClick={() => gaa('ovkilder')}>Innstillinger: kilder og kjøringer</button>
          <button role="menuitem" onClick={() => gaa('ovki')}>Innstillinger: KI-forbruk</button>
          <button role="menuitem" className="profilmeny-ut" onClick={async () => { await fetch('/api/logout', { method: 'POST' }); location.href = '/login'; }}>Logg ut</button>
        </div>
      )}
    </div>
  );
}
