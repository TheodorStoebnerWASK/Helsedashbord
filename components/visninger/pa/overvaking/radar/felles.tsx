'use client';
// Politisk radar: felles tilstand, signalrader og signaldetalj. Skiller alltid mellom hva kilden sier (utdrag, sted,
// avsender) og radarens vurdering (regelbasert eller KI), og viser hvorfor et selskap er koblet til et signal.
import { useEffect, useReducer, useState, type ReactNode } from 'react';
import { DIMNAVN, KILDENAVN, KOBLINGNAVN, TYPENAVN, type DokInfo, type KildeInfo, type Kjoring, type Kobling, type MulighetTilstand, type SignalType, type SignalVurdering, type Varsling, type Vurdering } from '@/lib/radar/typer';
import type { KortSignal } from '@/lib/radar/visning';
import { KATEGORINAVN, type Kategori } from '@/lib/radar/kvalitet';
import { dato, dagerTil } from '../felles';
import type { Sak } from '@/lib/radar/sak';

export type RSignal = KortSignal & { vurdering?: Vurdering; koblinger?: { dokumentert: number; sannsynlig: number; mulig: number; kunder: string[] } };
export interface RMulighet { id: string; signal: string; orgnr: string; navn: string; niva: Kobling['niva']; grunn: string[]; kunde: boolean; ansvarligKunde?: string; manuell?: boolean; flere?: string[]; prosess?: string; tilstand: MulighetTilstand | null }
export interface RKunde { id: string; signal: string; orgnr: string; navn: string; niva: Kobling['niva']; grunn: string[]; ansvarlig?: string; sektorer: string[] }
export interface RTilstand {
  meg: string | null; oppdatert?: string; kilder: Record<string, KildeInfo>; logg: Kjoring[]; dokStat: { analysert: number; feilet: number; venter: number; iKo: number };
  ikkeAnalysert: { id: string; tittel: string; kilde: string; dokType: string; dato?: string; url?: string; status: string; grunn?: string; forsok?: number }[];
  totalt: number; analyseStat?: { ratreff: number; politisk: number; kommersiell: number; kiAnalysert: number; venterPaKi: number; fulltekst: number; bareMetadata: number; kiKostnadMnd?: number; kiGrunn?: string };
  signaler: RSignal[]; muligheter: RMulighet[]; kunder: RKunde[]; varsling: Varsling | null;
  rapportLogg: { id: string; art: string; periode: string; laget: string; av: string; mottakere: string[]; antall: number }[];
  radgivere: { id: string; navn: string; fullt: string; pa: boolean }[]; lagring: boolean;
  sektorer: { id: string; navn: string; beskrivelse: string }[];
  hovedsektorer: { id: string; navn: string }[];
  selskapInfo: Record<string, { logo?: string; hoved: string[] }>;
  /** Den felles saksmodellen: én rad per politisk sak (prosess eller dokument) */
  saker: Sak[];
  /** Alle eksisterende kunder (status «kunde» i Kunder og salg), med temaene som følges */
  kundeliste: RKundeRad[];
  /** Saks-id-er rådgiveren følger */
  folger: string[];
}
export interface RKundeRad { orgnr: string; navn: string; logo?: string; ansvarlig?: string; sektorer: string[]; temaer: { prosesser: string[]; begreper: string[]; lover: string[]; ordninger: string[]; myndigheter: string[] }; harProfil: boolean; profilAnsvarlig?: string }
export type RSak = Sak;

// Hele signallisten (inntil 2500) hentes bare når en visning trenger den, og deles mellom visningene
let alle: RSignal[] | null = null;
let alleHenter: Promise<void> | null = null;
const alleLyttere = new Set<() => void>();
export function useAlleSignaler() {
  const [, tving] = useReducer((x: number) => x + 1, 0);
  useEffect(() => {
    alleLyttere.add(tving);
    if (!alle && !alleHenter) alleHenter = fetch('/api/pa/radar?del=signaler').then((r) => (r.ok ? r.json() : { signaler: [] })).then((j) => { alle = j.signaler || []; })
      .catch(() => { alle = []; }).finally(() => { alleHenter = null; alleLyttere.forEach((f) => f()); });
    return () => { alleLyttere.delete(tving); };
  }, []);
  return alle;
}

// ---------- Tilstand (hentes én gang og deles av underfanene) ----------
let cache: RTilstand | null = null;
let feilmelding = '';
let henter: Promise<void> | null = null;
const lyttere = new Set<() => void>();
export function lastRadar() {
  if (henter) return henter;
  const ac = new AbortController();
  const t = setTimeout(() => ac.abort(), 90000);
  henter = fetch('/api/pa/radar', { cache: 'no-store', signal: ac.signal })
    .then(async (r) => { const j = await r.json().catch(() => ({})); if (!r.ok) throw new Error(j.feil || `Feil ${r.status}`); cache = j; feilmelding = ''; })
    .catch((e) => { feilmelding = ac.signal.aborted ? 'Overvåkingen svarte ikke innen 90 sekunder.' : (e as Error).message || 'Ukjent feil'; })
    .finally(() => { clearTimeout(t); henter = null; lyttere.forEach((f) => f()); });
  return henter;
}
/** Starter hentingen i bakgrunnen hvis den ikke allerede er hentet eller på vei */
export function forhandslastRadar() { if (!cache && !henter) void lastRadar(); }
export function useRadar() {
  const [, tving] = useReducer((x: number) => x + 1, 0);
  useEffect(() => { lyttere.add(tving); if (!cache && !henter) lastRadar(); return () => { lyttere.delete(tving); }; }, []);
  return { r: cache, feil: feilmelding };
}
export async function gjorRadar(handling: string, data: Record<string, unknown> = {}, { last = true } = {}) {
  const res = await fetch('/api/pa/radar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handling, ...data }) });
  const j = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(j.feil || `Feil ${res.status}`);
  if (last) await lastRadar();
  return j;
}
export function MedRadar({ children }: { children: (r: RTilstand) => ReactNode }) {
  const { r, feil } = useRadar();
  if (!r && !feil) return <p className="laster"><span className="spinner" /> Henter radaren …</p>;
  if (!r) return <p className="advarsel">Kunne ikke hente Overvåking: {feil} <button className="lenkeknapp" onClick={() => { feilmelding = ''; lyttere.forEach((f) => f()); lastRadar(); }}>Prøv igjen</button></p>;
  return <>{children(r)}</>;
}

// ---------- Navigasjon ----------
const START = 'wa-radar-start';
export function tilRadar(side: string, valg?: Record<string, string>) {
  try { sessionStorage.setItem(START, JSON.stringify({ side, valg: valg || {} })); } catch { /* ok */ }
  location.hash = `kunder/${side}`;
  window.scrollTo({ top: 0 });
}
/** Åpner saksprofilen (felles for Sammendrag, Politiske signaler, Salgsmuligheter og Kundeoppfølging) */
export function tilSak(id: string, side = 'ovsignaler') {
  location.hash = `kunder/${side}/${encodeURIComponent(id)}`;
  window.scrollTo({ top: 0 });
}
export function useRadarStart(side: string) {
  const [v, setV] = useState<Record<string, string> | null>(null);
  useEffect(() => {
    try { const x = JSON.parse(sessionStorage.getItem(START) || 'null'); if (x?.side === side) { setV(x.valg); sessionStorage.removeItem(START); } } catch { /* ok */ }
  }, [side]);
  return v;
}

// ---------- Små byggeklosser ----------
export const navnPaa = (r: RTilstand | null, id?: string) => (id === 'felles' ? 'WA Public Affairs' : id ? r?.radgivere.find((p) => p.id === id)?.navn || id : '');
const TYPEFARGE: Record<SignalType, string> = { intensjon: '#2F86B8', utredning: '#7A4FB0', anbefaling: '#5C6BC0', opposisjon: '#B0601A', komitemerknad: '#6F6B62', horing: '#C77D1A', forslag: '#2E9E6E', vedtatt: '#1F7A4D', administrativ: '#8A877F', tidlig: '#A0522D', innspill: '#8A877F' };
export function TypeMerke({ type }: { type: SignalType }) {
  return <span className="rd-type" style={{ borderColor: TYPEFARGE[type], color: TYPEFARGE[type] }}>{TYPENAVN[type] || type}</span>;
}
export function Prioritet({ p }: { p: RSignal['prioritet'] & { justert?: string[] } }) {
  const t = `Prioritet ${p.total} av 100. Kommersiell betydning ${p.kommersiell}/40, konkrethet ${p.konkrethet}/20, tidskritikalitet ${p.tid}/20, nyhet ${p.nyhet}/20.${p.justert?.length ? ` Justert fordi ${p.justert.join(' og ')}.` : ''}`;
  return <span className={`rd-pri${p.total >= 65 ? ' hoy' : p.total >= 45 ? ' middels' : ''}`} title={t}>{p.total}</span>;
}
const KATFARGE: Record<Kategori, string> = { raskt: '#7A2E12', oppfolging: '#2F5F8A', folg: '#6F6B62', venter: '#8A877F' };
/** Kategori i stedet for poengsum. Rødt brukes bare når saken faktisk er tidskritisk. */
export function KategoriMerke({ k, tittel, tidskritisk }: { k: Kategori; tittel?: string; tidskritisk?: boolean }) {
  return <span className={`rd-kat rd-kat-${k}${tidskritisk && k === 'raskt' ? ' rd-kat-raskt' : ''}`} style={{ ['--kf' as string]: tidskritisk && k === 'raskt' ? '#B0361A' : KATFARGE[k] }} title={tittel}>{KATEGORINAVN[k]}</span>;
}
export const prioritetForklaring = (s: Pick<RSignal, 'grunnlag'> | RSignal['prioritet']) => ('grunnlag' in s && s.grunnlag ? s.grunnlag.join(' · ') : '');
export const sted = (s: Pick<RSignal, 'sted'>) => [s.sted.del === 'tilråding' ? 'Komiteens tilråding' : '', s.sted.kapittel ? `kap. ${s.sted.kapittel}` : '', s.sted.side ? `s. ${s.sted.side}` : '', s.sted.avsnitt ? `avsnitt ${s.sted.avsnitt}` : ''].filter(Boolean).join(', ');
export const milepaelTekst = (m?: RSignal['milepael']) => (m ? `${m.tekst}${m.dato && !m.tekst.includes(m.dato.slice(0, 4)) ? ` (${dato(m.dato)})` : ''}` : '');
/** Frist-markering: rød bare ved faktisk tidskritiske forhold (45 dager eller mindre) */
export function Frist({ s }: { s: Pick<RSignal, 'tidskritisk' | 'dagerTilFrist'> }) {
  if (!s.tidskritisk || s.dagerTilFrist === undefined) return null;
  return <span className="rd-frist">{s.dagerTilFrist === 0 ? 'Frist i dag' : `Frist om ${s.dagerTilFrist} dager`}</span>;
}
/** Kort beskrivelse av endringen (fra kilden eller KI), ikke hele sitatet */
export const beskrivelse = (s: RSignal) => {
  const t = s.endring || s.nytt || '';
  return t && t.toLowerCase() !== s.tittel.toLowerCase() ? (t.length > 200 ? `${t.slice(0, t.lastIndexOf(' ', 200))} …` : t) : '';
};

/** Kompakt rad i signallister. Klikk åpner signalprofilen under raden. */
export function SignalRad({ s, r, aapen, sett, ekstra }: { s: RSignal; r: RTilstand; aapen: boolean; sett: (id: string | null) => void; ekstra?: ReactNode }) {
  const antall = s.begrunnede ?? ((s.koblinger?.dokumentert || 0) + (s.koblinger?.sannsynlig || 0));
  const besk = beskrivelse(s);
  return (
    <li className={`rd-rad${aapen ? ' aapen' : ''}${s.vurdering === 'irrelevant' ? ' rd-irrelevant' : ''}`}>
      <button className="rd-rad-hode" onClick={() => sett(aapen ? null : s.id)} aria-expanded={aapen}>
        <span className="rd-rad-tekst">
          <span className="rd-rad-tittel">{s.tittel}</span>
          {besk && <span className="rd-rad-besk liten-tekst">{besk}</span>}
          <span className="rd-rad-meta liten-tekst">
            <KategoriMerke k={s.kategori} tidskritisk={s.tidskritisk} tittel={prioritetForklaring(s)} />
            <Frist s={s} />
            <TypeMerke type={s.type} />
            {s.hoved?.length ? <span className="rd-hovedsektor">{s.hoved.map((h) => r.hovedsektorer?.find((x) => x.id === h)?.navn || h).join(', ')}</span> : null}
            {s.dato && <span className="dempet">{dato(s.dato)}</span>}
            <span className="dempet">{KILDENAVN[s.kilde] || s.kilde}{s.dokTittel ? `: ${s.dokTittel.length > 60 ? `${s.dokTittel.slice(0, 58)} …` : s.dokTittel}` : ''}</span>
            {antall > 0 && <span className="rd-kob">{antall} {antall === 1 ? 'begrunnet selskapskobling' : 'begrunnede selskapskoblinger'}</span>}
            {s.koblinger?.kunder.length ? <span className="rd-kunde">Kunde: {s.koblinger.kunder.slice(0, 2).join(', ')}{s.koblinger.kunder.length > 2 ? ' …' : ''}</span> : null}
            {s.milepael && !s.tidskritisk && <span className="dempet">Neste: {milepaelTekst(s.milepael)}</span>}
            {s.hist && <span className="rd-flagg" title="Teksten viser til et eldre dokument eller forslag">historisk referanse</span>}
            {s.avvist && <span className="rd-flagg">avvist forslag</span>}
            {s.gjentakelse?.art === 'videreført' && <span className="rd-flagg dempet" title={`Fører videre et signal fra ${dato(s.gjentakelse.dato)}`}>videreført</span>}
            {s.vurdering && <span className={`rd-vurd rd-vurd-${s.vurdering}`}>{VURDNAVN[s.vurdering]}</span>}
          </span>
        </span>
      </button>
      {ekstra}
      {aapen && <SignalDetalj id={s.id} r={r} />}
    </li>
  );
}
/** Setter anførselstegn rundt et utdrag, med mindre kildeteksten allerede har dem */
export const sitér = (t: string) => (/^[«"]/.test(t.trim()) ? t : `«${t}»`);
export const VURDNAVN: Record<Vurdering, string> = { relevant: 'Relevant', irrelevant: 'Ikke relevant', usikker: 'Usikker' };

interface Detalj {
  signal: RSignal & { kontekst?: string; ki?: { dyp?: unknown; behov?: string; hvordan?: string; berorer?: string[]; rammevilkar?: string } };
  dok: (DokInfo & { nevnte?: { orgnr: string; navn: string; side?: number; utdrag: string }[] }) | null;
  koblinger: Kobling[]; muligTotalt: number; opprinnelig: RSignal | null; fraSammeDok: RSignal[]; vurdering: SignalVurdering | null; muligheter: Record<string, MulighetTilstand>;
}
const NIVATEKST: Record<string, string> = { ratreff: 'Råtreff (lagres, vises ikke som relevant signal)', politisk: 'Politisk signal uten påvist kommersiell konsekvens', kommersiell: 'Kommersielt relevant signal' };

/** Radarens forslag til rådgivningsbehov ut fra hvor i prosessen saken er (brukes når KI-analysen ikke er gjort) */
function behovFraFase(s: RSignal): string {
  switch (s.type) {
    case 'tidlig': return 'Saken er under forberedelse i departementet. Vurder tidlig dialog før høringsnotatet er ferdig, og følg med på høringen.';
    case 'intensjon': return 'Politisk intensjon som ennå ikke er utformet. Vurder tidlig innspill til hvordan endringen bør utformes.';
    case 'utredning': return 'Utredning er bestilt. Vurder innspill til utredningen og mandatet mens premissene legges.';
    case 'anbefaling': return 'Faglig anbefaling som ikke er regjeringens politikk ennå. Vurder om anbefalingen bør støttes eller imøtegås før departementet konkluderer.';
    case 'horing': return 'Saken er på høring. Vurder høringssvar før fristen.';
    case 'forslag': return 'Regjeringen har lagt fram forslaget. Vurder innspill til komiteen før behandlingen i Stortinget.';
    case 'komitemerknad': return 'Saken behandles i Stortinget. Følg innstillingen og vurder dialog med komiteen.';
    case 'opposisjon': return 'Forslag fra opposisjonen. Følg om det får flertall.';
    case 'vedtatt': return 'Endringen er vedtatt. Vurder hva den betyr for drift og tilpasning, og om forskrifter gjenstår.';
    default: return 'Følg utviklingen.';
  }
}

export function SignalDetalj({ id, r }: { id: string; r: RTilstand }) {
  const [d, setD] = useState<Detalj | null>(null);
  const [feil, setFeil] = useState('');
  const [visMulig, setVisMulig] = useState(false);
  const last = () => fetch(`/api/pa/radar?del=signal&id=${encodeURIComponent(id)}`).then(async (x) => { const j = await x.json(); if (!x.ok) throw new Error(j.feil); setD(j); }).catch((e) => setFeil(e.message));
  useEffect(() => { last(); }, [id]); // eslint-disable-line react-hooks/exhaustive-deps
  if (feil) return <p className="advarsel">{feil}</p>;
  if (!d) return <p className="laster"><span className="spinner" /> Henter signalet …</p>;
  const s = d.signal;
  const sterke = d.koblinger.filter((k) => k.niva !== 'mulig');
  const mulige = d.koblinger.filter((k) => k.niva === 'mulig');
  const ki = !!s.kiModell;
  const nytt = s.endring || s.nytt;
  return (
    <div className="rd-detalj rd-signalprofil">
      <section>
        <h4>Hva er nytt?</h4>
        <p>{TYPENAVN[s.type]} fra {s.avsender || 'ukjent avsender'}{s.dato ? `, ${dato(s.dato)}` : ''}.{nytt ? <> {ki ? nytt : <>Kilden sier at det {s.type === 'vedtatt' ? 'er vedtatt' : 'gjelder'}: «{nytt}»</>}</> : null}</p>
        {s.dagens && <p className="liten-tekst dempet">Dagens ordning ifølge kilden: «{s.dagens}»</p>}
        {s.hist && <p className="liten-tekst advarsel">Teksten viser til {s.hist.dato ? dato(s.hist.dato) : `et dokument fra ${s.hist.aar}`}. Dette er en historisk referanse, ikke et nytt signal.</p>}
        <p className="liten-tekst"><b>Hvem:</b> {s.aktor}{s.forslagsstiller ? ` (${s.forslagsstiller})` : ''}{s.politiskStatus ? <> · <b>Status:</b> {s.politiskStatus}</> : null}{s.stortingsstatus ? <> · <b>I Stortinget:</b> {s.stortingsstatus.url ? <a href={s.stortingsstatus.url} target="_blank" rel="noreferrer">{s.stortingsstatus.tekst}</a> : s.stortingsstatus.tekst}</> : null}</p>
        {!s.analysert && <p className="liten-tekst dempet">Til vurdering, ikke analysert. Funnet er basert på søkeord i teksten og er ikke en ferdig vurdert salgsmulighet.</p>}
        {(s.negert || s.avvist) && <p className="liten-tekst dempet">{s.negert ? 'Setningen er nektende (noe skal ikke gjøres). ' : ''}{s.avvist ? 'Forslaget er avvist eller fikk ikke flertall.' : ''}</p>}
      </section>
      <section>
        <h4>Kommersiell betydning <span className="dempet liten-tekst">{ki ? 'radarens vurdering (KI), kontroller mot kilden' : 'radarens vurdering (regelbasert)'}</span></h4>
        {s.betydning ? <p>{s.betydning}</p> : <p className="dempet">Ingen konkret kommersiell konsekvens er funnet.</p>}
        {s.konsekvenser?.length ? <ul className="rd-kons">{s.konsekvenser.map((k, i) => <li key={i} className={k.art}><b>{k.art === 'risiko' ? 'Risiko' : 'Mulighet'}:</b> {k.tekst}</li>)}</ul> : null}
        {s.venter && <p className="liten-tekst dempet"><KategoriMerke k="venter" /> Signalet kan være viktig, men den kontekstuelle analysen er ikke gjort. Det merkes derfor ikke «Bør vurderes raskt» før det er analysert eller vurdert av en rådgiver.</p>}
      </section>
      <section>
        <h4>Virksomheter som kan berøres</h4>
        {sterke.length === 0 ? <p className="dempet liten-tekst">Ingen virksomheter med dokumentert eller begrunnet eksponering.</p> : (
          <ul className="rd-koblinger">{sterke.map((k) => <KoblingRad key={k.orgnr} k={k} sid={s.id} r={r} tilstand={d.muligheter[`${s.id}~${k.orgnr}`]} ferdig={last} />)}</ul>
        )}
        {d.muligTotalt > 0 && (
          <p className="liten-tekst dempet">Generell bransjerelevans: {d.muligTotalt} virksomheter i samme sektor. Det er ingen selskapsanalyse og gir ikke salgsmuligheter. {mulige.length > 0 && <button className="lenkeknapp" onClick={() => setVisMulig(!visMulig)}>{visMulig ? 'Skjul' : `Vis ${Math.min(mulige.length, d.muligTotalt)}`}</button>}</p>
        )}
        {visMulig && <ul className="rd-koblinger">{mulige.map((k) => <KoblingRad key={k.orgnr} k={k} sid={s.id} r={r} tilstand={d.muligheter[`${s.id}~${k.orgnr}`]} ferdig={last} />)}</ul>}
      </section>
      <section>
        <h4>Mulig rådgivningsbehov <span className="dempet liten-tekst">{s.radgivningsbehov || d.signal.ki?.behov ? 'KI' : 'ut fra fasen i prosessen'}</span></h4>
        <p>{s.radgivningsbehov || d.signal.ki?.behov || behovFraFase(s)}</p>
      </section>
      <section>
        <h4>Neste milepæl</h4>
        {s.milepael ? <p>{milepaelTekst(s.milepael)}{s.milepael.omtrentlig ? ' (omtrentlig)' : ''}{s.milepael.dato && dagerTil(s.milepael.dato) >= 0 ? <span className="dempet"> · om {dagerTil(s.milepael.dato)} dager</span> : null} <Frist s={s} /></p> : <p className="dempet">Ingen dokumentert milepæl i kilden.</p>}
      </section>
      <section>
        <h4>Kilde</h4>
        <blockquote className="rd-sitat">{sitér(s.utdrag)}</blockquote>
        <p className="liten-tekst dempet">
          {d.dok?.url ? <a href={d.dok.url} target="_blank" rel="noreferrer">{d.dok.tittel}</a> : d.dok?.tittel}
          {sted(s) ? ` · ${sted(s)}` : ''}{s.dato ? ` · ${dato(s.dato)}` : ''} · {KILDENAVN[s.kilde] || s.kilde} · {kildevurdering(s, d.dok)}
        </p>
        {s.kontekst && <details className="liten-tekst"><summary>Sammenheng i dokumentet</summary><p className="dempet">{s.kontekst}</p></details>}
      </section>
      <Vurder id={s.id} v={d.vurdering} r={r} ferdig={last} />
      <details className="rd-analysegrunnlag liten-tekst">
        <summary>Analysegrunnlag</summary>
        <dl className="rd-felt">
          <dt>Analysenivå</dt><dd>{NIVATEKST[s.niva] || s.niva}</dd>
          <dt>Kategori</dt><dd><KategoriMerke k={s.kategori} tidskritisk={s.tidskritisk} /> {s.grunnlag?.join(' · ')}</dd>
          <dt>KI-analyse</dt><dd>{ki ? `Gjort (${s.kiModell})` : 'Ikke gjort. KI-analysen kjører bare når den er slått på for radaren.'}{s.kiVurdering ? ` · ${s.kiVurdering}` : ''}</dd>
          <dt>Datoer</dt><dd>Dokumentdato {s.dato ? dato(s.dato) : 'ukjent'} · funnet av radaren {dato(s.funnet)}{s.hist ? ` · historisk referanse til ${s.hist.dato || s.hist.aar}` : ''}</dd>
          {s.prosess && <><dt>Politisk prosess</dt><dd>{s.prosess}</dd></>}
          {s.dimensjoner.length > 0 && <><dt>Kommersielle dimensjoner (ord i teksten)</dt><dd>{s.dimensjoner.map((x) => DIMNAVN[x] || x).join(', ')}</dd></>}
          {s.retning.length > 0 && <><dt>Retning</dt><dd>{s.retning.join(', ')}</dd></>}
          {s.sektorer?.length ? <><dt>Sektorer (ord i signalsetningen)</dt><dd>{s.sektorer.map((x) => r.sektorer.find((y) => y.id === x)?.navn || x).join(', ')}</dd></> : null}
          {s.forbehold?.length ? <><dt>Forbehold i teksten</dt><dd>{s.forbehold.join('; ')}</dd></> : null}
          <dt>Regel og dokument</dt><dd>Regel «{s.regel}»{s.metadata ? ' · bare metadata (tittel og ingress)' : ''}{s.budsjett ? ' · budsjettlinje uten regelendring' : ''}</dd>
          {d.opprinnelig && <><dt>{s.gjentakelse?.art === 'gjentatt' ? 'Gjentar' : 'Viderefører'}</dt><dd>{d.opprinnelig.dokTittel} ({dato(d.opprinnelig.dato)}): «{d.opprinnelig.utdrag.slice(0, 220)}»</dd></>}
        </dl>
        {d.fraSammeDok.length > 0 && (
          <>
            <p className="eyebrow">Andre signaler i samme dokument ({d.fraSammeDok.length})</p>
            <ul className="rd-enkel">{d.fraSammeDok.map((x) => <li key={x.id}><KategoriMerke k={x.kategori} /> {x.tittel}{sted(x) ? <span className="dempet"> · {sted(x)}</span> : null}</li>)}</ul>
          </>
        )}
      </details>
    </div>
  );
}

function kildevurdering(s: RSignal, d: Detalj['dok']) {
  const deler: string[] = [];
  if (s.type === 'vedtatt' || s.type === 'forslag') deler.push('formelt dokument fra regjeringen eller Stortinget');
  else if (s.type === 'intensjon') deler.push('uttrykt politisk intensjon');
  else if (s.type === 'anbefaling') deler.push('faglig anbefaling (ikke regjeringens politikk)');
  else if (s.type === 'opposisjon') deler.push(s.stortingsstatus ? `forslag fra opposisjonen; ${s.stortingsstatus.tekst.toLowerCase()}` : 'forslag fra opposisjonen (status ikke kontrollert)');
  else if (s.type === 'tidlig') deler.push('tidlig signal fra journalpost; innholdet er ikke kjent');
  else if (s.type === 'komitemerknad') deler.push('merknad i komiteen');
  if (s.metadata) deler.push('bare tittel og ingress er lest');
  else if (d?.sider) deler.push(`fulltekst lest (${d.sider} sider)`);
  return deler.join(', ');
}

function Vurder({ id, v, r, ferdig }: { id: string; v: SignalVurdering | null; r: RTilstand; ferdig: () => void }) {
  const [feil, setFeil] = useState('');
  const sett = async (status: Vurdering | null) => { setFeil(''); try { await gjorRadar('vurder', { id, status }); ferdig(); } catch (e) { setFeil((e as Error).message); } };
  return (
    <div className="rd-vurder">
      <span className="eyebrow">Vurdering</span>
      {(['relevant', 'usikker', 'irrelevant'] as Vurdering[]).map((x) => <button key={x} className={`chip${v?.status === x ? ' på' : ''}`} onClick={() => sett(v?.status === x ? null : x)}>{VURDNAVN[x]}</button>)}
      {v && <span className="dempet liten-tekst">Sist satt av {navnPaa(r, v.av)} {dato(v.dato)}</span>}
      {feil && <span className="advarsel liten-tekst">{feil}</span>}
      <p className="dempet liten-tekst">Vurderingene brukes til å justere prioriteringen av lignende signaler.</p>
    </div>
  );
}

function KoblingRad({ k, sid, r, tilstand, ferdig }: { k: Kobling; sid: string; r: RTilstand; tilstand?: MulighetTilstand; ferdig: () => void }) {
  const [feil, setFeil] = useState('');
  const lagre = async (status: string) => { setFeil(''); try { await gjorRadar('mulighet', { id: `${sid}~${k.orgnr}`, status, navn: k.navn, ansvarlig: r.meg }); ferdig(); } catch (e) { setFeil((e as Error).message); } };
  return (
    <li>
      <span className={`rd-niva rd-niva-${k.niva}`} title={KOBLINGNAVN[k.niva]}>{k.niva === 'dokumentert' ? 'Dokumentert' : k.niva === 'sannsynlig' ? 'Begrunnet' : 'Bransje'}</span>
      <b>{k.navn}</b>{k.kunde && <span className="rd-kunde"> Kunde</span>}{k.offentlig && <span className="dempet liten-tekst"> · offentlig aktør</span>}{k.ansvarlig && <span className="dempet liten-tekst"> · ansvarlig {k.ansvarlig}</span>}
      <ul className="rd-grunn liten-tekst">{k.grunn.map((g, i) => <li key={i}>{g}</li>)}</ul>
      {r.meg && !k.kunde && !k.offentlig && (
        tilstand ? <span className="liten-tekst dempet">Salgsmulighet: {MULIGHETNAVN[tilstand.status]}{tilstand.overfortTil ? ` til ${tilstand.overfortTil}` : ''}</span>
          : <button className="lenkeknapp liten-tekst" onClick={() => lagre('lagret')}>Lagre som salgsmulighet</button>
      )}
      {feil && <span className="advarsel liten-tekst"> {feil}</span>}
    </li>
  );
}
export const MULIGHETNAVN: Record<MulighetTilstand['status'], string> = { ny: 'Kandidat', lagret: 'Følges', vurdert: 'Vurdert av rådgiver', avvist: 'Avvist', overfort: 'Overført til salgsoppfølging' };

/** Filtre som brukes i flere lister */
export function useFilter() {
  const [f, setF] = useState({ q: '', niva: 'kommersiell', type: '', hoved: '', sektor: '', kategori: '', bransje: '', dimensjon: '', kilde: '', vurdering: 'skjul-irrelevante', gjentatt: false, historiske: false });
  return [f, (x: Partial<typeof f>) => setF({ ...f, ...x })] as const;
}
export function passerFilter(s: RSignal, f: ReturnType<typeof useFilter>[0]) {
  if (f.niva === 'kommersiell' && s.niva !== 'kommersiell') return false;
  if (f.type && s.type !== f.type) return false;
  if (f.bransje && !s.bransjer.includes(f.bransje)) return false;
  if (f.sektor && !s.sektorer?.includes(f.sektor)) return false;
  if (f.hoved && !s.hoved?.includes(f.hoved)) return false;
  if (f.kategori && s.kategori !== f.kategori) return false;
  if (!f.historiske && s.hist) return false;
  if (f.dimensjon && !s.dimensjoner.includes(f.dimensjon)) return false;
  if (f.kilde && s.kilde !== f.kilde) return false;
  if (f.vurdering === 'skjul-irrelevante' && s.vurdering === 'irrelevant') return false;
  if (f.vurdering && f.vurdering !== 'skjul-irrelevante' && (f.vurdering === 'ikke' ? !!s.vurdering : s.vurdering !== f.vurdering)) return false;
  if (!f.gjentatt && s.gjentakelse?.art === 'gjentatt') return false;
  if (f.q) { const q = f.q.toLowerCase(); if (!`${s.tittel} ${s.utdrag} ${s.dokTittel} ${s.avsender}`.toLowerCase().includes(q)) return false; }
  return true;
}
export function Filterlinje({ f, sett, typer = true, sektorer, hovedsektorer }: { f: ReturnType<typeof useFilter>[0]; sett: ReturnType<typeof useFilter>[1]; typer?: boolean; sektorer?: RTilstand['sektorer']; hovedsektorer?: RTilstand['hovedsektorer'] }) {
  return (
    <div className="rd-filter">
      <input value={f.q} onChange={(e) => sett({ q: e.target.value })} placeholder="Søk i signaler" aria-label="Søk i signaler" />
      <select value={f.niva} onChange={(e) => sett({ niva: e.target.value })} aria-label="Analysenivå"><option value="kommersiell">Kommersielt relevante</option><option value="">Alle politiske signaler</option></select>
      {typer && <select value={f.type} onChange={(e) => sett({ type: e.target.value })} aria-label="Signaltype"><option value="">Alle signaltyper</option>{Object.entries(TYPENAVN).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>}
      <select value={f.dimensjon} onChange={(e) => sett({ dimensjon: e.target.value })} aria-label="Fagområde"><option value="">Alle fagområder</option>{Object.entries(DIMNAVN).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
      {hovedsektorer ? <select value={f.hoved} onChange={(e) => sett({ hoved: e.target.value })} aria-label="Sektor"><option value="">Alle sektorer</option>{hovedsektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select> : null}
      {sektorer ? <select value={f.sektor} onChange={(e) => sett({ sektor: e.target.value })} aria-label="Undersektor"><option value="">Alle undersektorer</option>{sektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select>
        : null}
      <select value={f.kategori} onChange={(e) => sett({ kategori: e.target.value })} aria-label="Oppfølging"><option value="">Alle kategorier</option>{(Object.keys(KATEGORINAVN) as Kategori[]).map((k) => <option key={k} value={k}>{KATEGORINAVN[k]}</option>)}</select>
      <select value={f.kilde} onChange={(e) => sett({ kilde: e.target.value })} aria-label="Kilde"><option value="">Alle kilder</option>{Object.entries(KILDENAVN).map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select>
      <select value={f.vurdering} onChange={(e) => sett({ vurdering: e.target.value })} aria-label="Vurdering">
        <option value="skjul-irrelevante">Skjul ikke relevante</option><option value="">Alle vurderinger</option><option value="ikke">Ikke vurdert</option><option value="relevant">Relevante</option><option value="usikker">Usikre</option><option value="irrelevant">Ikke relevante</option>
      </select>
      <label className="liten-tekst"><input type="checkbox" checked={f.gjentatt} onChange={(e) => sett({ gjentatt: e.target.checked })} /> Vis gjentatte</label>
      <label className="liten-tekst"><input type="checkbox" checked={f.historiske} onChange={(e) => sett({ historiske: e.target.checked })} /> Vis historiske referanser</label>
    </div>
  );
}
