'use client';
// Politisk radar: felles tilstand, signalrader og signaldetalj. Skiller alltid mellom hva kilden sier (utdrag, sted,
// avsender) og radarens vurdering (regelbasert eller KI), og viser hvorfor et selskap er koblet til et signal.
import { useEffect, useReducer, useState, type ReactNode } from 'react';
import { BRANSJENAVN, DIMNAVN, KILDENAVN, KOBLINGNAVN, TYPENAVN, type DokInfo, type KildeInfo, type Kjoring, type Kobling, type MulighetTilstand, type SignalType, type SignalVurdering, type Varsling, type Vurdering } from '@/lib/radar/typer';
import type { KortSignal } from '@/lib/radar/visning';
import { KATEGORINAVN, type Kategori } from '@/lib/radar/kvalitet';
import { dato, dagerTil } from '../felles';

export type RSignal = KortSignal & { vurdering?: Vurdering; koblinger?: { dokumentert: number; sannsynlig: number; mulig: number; kunder: string[] } };
export interface RMulighet { id: string; signal: string; orgnr: string; navn: string; niva: Kobling['niva']; grunn: string[]; kunde: boolean; ansvarligKunde?: string; manuell?: boolean; tilstand: MulighetTilstand | null }
export interface RKunde { id: string; signal: string; orgnr: string; navn: string; niva: Kobling['niva']; grunn: string[]; ansvarlig?: string; sektorer: string[] }
export interface RTilstand {
  meg: string | null; oppdatert?: string; kilder: Record<string, KildeInfo>; logg: Kjoring[]; dokStat: { analysert: number; feilet: number; venter: number; iKo: number };
  ikkeAnalysert: { id: string; tittel: string; kilde: string; dokType: string; dato?: string; url?: string; status: string; grunn?: string; forsok?: number }[];
  totalt: number; signaler: RSignal[]; muligheter: RMulighet[]; kunder: RKunde[]; varsling: Varsling | null;
  rapportLogg: { id: string; art: string; periode: string; laget: string; av: string; mottakere: string[]; antall: number }[];
  radgivere: { id: string; navn: string; fullt: string; pa: boolean }[]; lagring: boolean;
  sektorer: { id: string; navn: string; beskrivelse: string }[];
  hovedsektorer: { id: string; navn: string }[];
  selskapInfo: Record<string, { logo?: string; hoved: string[] }>;
}

// ---------- Tilstand (hentes én gang og deles av underfanene) ----------
let cache: RTilstand | null = null;
let feilmelding = '';
let henter: Promise<void> | null = null;
const lyttere = new Set<() => void>();
export function lastRadar() {
  henter ??= fetch('/api/pa/radar', { cache: 'no-store' })
    .then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.feil || `Feil ${r.status}`); cache = j; feilmelding = ''; })
    .catch((e) => { feilmelding = (e as Error).message; })
    .finally(() => { henter = null; lyttere.forEach((f) => f()); });
  return henter;
}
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
  if (!r) return <p className="advarsel">Kunne ikke hente radaren: {feil}</p>;
  return <>{children(r)}</>;
}

// ---------- Navigasjon ----------
const START = 'wa-radar-start';
export function tilRadar(side: string, valg?: Record<string, string>) {
  try { sessionStorage.setItem(START, JSON.stringify({ side, valg: valg || {} })); } catch { /* ok */ }
  location.hash = `overvak/${side}`;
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
const KATFARGE: Record<Kategori, string> = { raskt: '#B0361A', oppfolging: '#C77D1A', folg: '#6F6B62' };
/** Kategori i stedet for poengsum: «Bør vurderes raskt», «Relevant for oppfølging», «Følg utviklingen» */
export function KategoriMerke({ k, tittel }: { k: Kategori; tittel?: string }) {
  return <span className={`rd-kat rd-kat-${k}`} style={{ ['--kf' as string]: KATFARGE[k] }} title={tittel}>{KATEGORINAVN[k]}</span>;
}
export const prioritetForklaring = (p: RSignal['prioritet']) => `Grunnlag: kommersiell betydning ${p.kommersiell}/40, konkrethet ${p.konkrethet}/20, tidskritikalitet ${p.tid}/20, nyhet ${p.nyhet}/20.`;
export const sted = (s: Pick<RSignal, 'sted'>) => [s.sted.del === 'tilråding' ? 'Komiteens tilråding' : '', s.sted.kapittel ? `kap. ${s.sted.kapittel}` : '', s.sted.side ? `s. ${s.sted.side}` : '', s.sted.avsnitt ? `avsnitt ${s.sted.avsnitt}` : ''].filter(Boolean).join(', ');
export const milepaelTekst = (m?: RSignal['milepael']) => (m ? `${m.tekst}${m.dato && !m.tekst.includes(m.dato.slice(0, 4)) ? ` (${dato(m.dato)})` : ''}` : '');

/** Kompakt rad i signallister. Klikk åpner detaljene under raden. */
export function SignalRad({ s, r, aapen, sett, ekstra }: { s: RSignal; r: RTilstand; aapen: boolean; sett: (id: string | null) => void; ekstra?: ReactNode }) {
  return (
    <li className={`rd-rad${aapen ? ' aapen' : ''}${s.vurdering === 'irrelevant' ? ' rd-irrelevant' : ''}`}>
      <button className="rd-rad-hode" onClick={() => sett(aapen ? null : s.id)} aria-expanded={aapen}>
        <span className="rd-rad-tekst">
          <span className="rd-rad-tittel">{s.tittel}</span>
          <span className="rd-rad-meta liten-tekst">
            <KategoriMerke k={s.kategori} tittel={prioritetForklaring(s.prioritet)} />
            <TypeMerke type={s.type} />
            <span className="dempet">{s.avsender}</span>
            {s.dato && <span className="dempet">{dato(s.dato)}</span>}
            <span className="dempet">{s.dokTittel || s.dok}</span>
            {s.hoved?.length ? <span className="rd-hovedsektor">{s.hoved.map((h) => r.hovedsektorer?.find((x) => x.id === h)?.navn || h).join(', ')}</span> : null}
            {s.hist && <span className="rd-flagg" title="Teksten viser til et eldre dokument eller forslag">historisk referanse</span>}
            {s.negert && <span className="rd-flagg">nektende</span>}
            {s.avvist && <span className="rd-flagg">avvist forslag</span>}
            {s.gjentakelse && <span className="rd-flagg dempet" title={`Ligner et signal fra ${dato(s.gjentakelse.dato)}`}>{s.gjentakelse.art === 'gjentatt' ? 'gjentatt' : 'videreført'}</span>}
            {s.nyIVersjon && <span className="rd-flagg">ny i versjon {s.nyIVersjon}</span>}
            {s.milepael && <span className="dempet">⏱ {milepaelTekst(s.milepael)}</span>}
            {s.koblinger && (s.koblinger.dokumentert + s.koblinger.sannsynlig > 0) && <span className="rd-kob">{s.koblinger.dokumentert + s.koblinger.sannsynlig} selskap{s.koblinger.dokumentert + s.koblinger.sannsynlig === 1 ? '' : 'er'}</span>}
            {s.koblinger?.kunder.length ? <span className="rd-kunde">Kunde: {s.koblinger.kunder.slice(0, 2).join(', ')}{s.koblinger.kunder.length > 2 ? ' …' : ''}</span> : null}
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
  signal: RSignal & { kontekst?: string; ki?: { dyp?: unknown } };
  dok: (DokInfo & { nevnte?: { orgnr: string; navn: string; side?: number; utdrag: string }[] }) | null;
  koblinger: Kobling[]; muligTotalt: number; opprinnelig: RSignal | null; fraSammeDok: RSignal[]; vurdering: SignalVurdering | null; muligheter: Record<string, MulighetTilstand>;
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
  return (
    <div className="rd-detalj">
      <div className="rd-to">
        <div>
          <h4>Hva kilden sier</h4>
          <blockquote className="rd-sitat">{sitér(s.utdrag)}</blockquote>
          <p className="liten-tekst dempet">
            {d.dok?.url ? <a href={d.dok.url} target="_blank" rel="noreferrer">{d.dok.tittel}</a> : d.dok?.tittel}
            {sted(s) ? ` · ${sted(s)}` : ''}{s.dato ? ` · ${dato(s.dato)}` : ''} · {KILDENAVN[s.kilde] || s.kilde}
          </p>
          <dl className="rd-felt">
            <dt>Avsender</dt><dd>{s.avsender}</dd>
            <dt>Datoer</dt><dd>Dokumentdato {s.dato ? dato(s.dato) : 'ukjent'} · funnet av radaren {dato(s.funnet)}{s.hist ? <> · <b>viser til {s.hist.dato ? dato(s.hist.dato) : `et dokument fra ${s.hist.aar}`}</b> (historisk referanse, ikke nytt signal)</> : null}{s.milepael?.dato ? ` · neste hendelse ${dato(s.milepael.dato)}` : ''}</dd>
            {s.prosess && <><dt>Politisk prosess</dt><dd>{s.prosess}</dd></>}
            <dt>Signaltype</dt><dd><TypeMerke type={s.type} />{s.metadata && <span className="dempet liten-tekst"> Bare metadata (tittel og ingress), ikke fulltekst</span>}</dd>
            {s.dagens && <><dt>Dagens ordning (fra kilden)</dt><dd>«{s.dagens}»</dd></>}
            {s.nytt && <><dt>Foreslått eller varslet (fra kilden)</dt><dd>«{s.nytt}»</dd></>}
            {s.milepael && <><dt>Neste milepæl (fra kilden)</dt><dd>{milepaelTekst(s.milepael)}{s.milepael.omtrentlig ? ' (omtrentlig)' : ''}{s.milepael.dato && dagerTil(s.milepael.dato) >= 0 ? <span className="dempet"> · om {dagerTil(s.milepael.dato)} dager</span> : null}</dd></>}
            {s.forbehold?.length ? <><dt>Forbehold i teksten</dt><dd>{s.forbehold.join('; ')}</dd></> : null}
            {(s.negert || s.avvist) && <><dt>Merk</dt><dd>{s.negert ? 'Setningen er nektende (noe skal ikke gjøres). ' : ''}{s.avvist ? 'Forslaget er avvist eller fikk ikke flertall.' : ''}</dd></>}
          </dl>
          {s.kontekst && <details className="liten-tekst"><summary>Sammenheng i dokumentet</summary><p className="dempet">{s.kontekst}</p></details>}
        </div>
        <div>
          <h4>Radarens vurdering <span className="dempet liten-tekst">{s.kiModell ? '(KI-vurdert, kontroller mot kilden)' : '(regelbasert, ut fra ord i teksten)'}</span></h4>
          <dl className="rd-felt">
            {s.endring && <><dt>Hva som endres</dt><dd>{s.endring}</dd></>}
            {s.dimensjoner.length > 0 && <><dt>Kommersielle områder som kan berøres</dt><dd>{s.dimensjoner.map((x) => DIMNAVN[x] || x).join(', ')}</dd></>}
            {s.retning.length > 0 && <><dt>Retning</dt><dd>{s.retning.join(', ')}</dd></>}
            {s.sektorer?.length ? <><dt>Sektorer (ord i kildeteksten)</dt><dd>{s.sektorer.map((x) => r.sektorer.find((y) => y.id === x)?.navn || x).join(', ')}</dd></> : null}
            {s.bransjer.length > 0 && <><dt>Bransjer som kan berøres</dt><dd>{s.bransjer.map((x) => BRANSJENAVN[x] || x).join(', ')}</dd></>}
            {s.konsekvenser?.length ? <><dt>Konsekvenser (KI)</dt><dd><ul className="rd-kons">{s.konsekvenser.map((k, i) => <li key={i} className={k.art}><b>{k.art === 'risiko' ? 'Risiko' : 'Mulighet'}:</b> {k.tekst}</li>)}</ul></dd></> : <><dt>Konsekvenser</dt><dd className="dempet">Ikke vurdert av KI. Rådgiver må vurdere konkrete konsekvenser.</dd></>}
            {s.radgivningsbehov && <><dt>Mulig rådgivningsbehov (KI)</dt><dd>{s.radgivningsbehov}</dd></>}
            {s.kiVurdering && <><dt>KI-kommentar</dt><dd>{s.kiVurdering}</dd></>}
            <dt>Oppfølging</dt><dd><KategoriMerke k={s.kategori} /> <span className="dempet liten-tekst">{prioritetForklaring(s.prioritet)}{s.budsjett ? ' Budsjettlinje uten regelendring.' : ''}</span></dd>
            <dt>Kildevurdering</dt><dd>{kildevurdering(s, d.dok)}</dd>
          </dl>
          {d.opprinnelig && <p className="liten-tekst rd-gjentatt">{s.gjentakelse?.art === 'gjentatt' ? 'Gjentar' : 'Viderefører'} en kjent intensjon fra {d.opprinnelig.dokTittel} ({dato(d.opprinnelig.dato)}): «{d.opprinnelig.utdrag.slice(0, 220)}»</p>}
          <Vurder id={s.id} v={d.vurdering} r={r} ferdig={last} />
        </div>
      </div>

      <h4>Selskaper som kan berøres</h4>
      {sterke.length === 0 ? <p className="dempet liten-tekst">Ingen dokumenterte eller sannsynlige koblinger. {d.muligTotalt ? `${d.muligTotalt} selskaper i registrene har bransjetilhørighet som treffer.` : ''}</p> : (
        <ul className="rd-koblinger">{sterke.map((k) => <KoblingRad key={k.orgnr} k={k} sid={s.id} r={r} tilstand={d.muligheter[`${s.id}~${k.orgnr}`]} ferdig={last} />)}</ul>
      )}
      {mulige.length > 0 && (
        <>
          <button className="lenkeknapp liten-tekst" onClick={() => setVisMulig(!visMulig)}>{visMulig ? 'Skjul' : 'Vis'} mulige koblinger ut fra bransje ({d.muligTotalt}{d.muligTotalt > mulige.length ? `, viser ${mulige.length}` : ''})</button>
          {visMulig && <ul className="rd-koblinger">{mulige.map((k) => <KoblingRad key={k.orgnr} k={k} sid={s.id} r={r} tilstand={d.muligheter[`${s.id}~${k.orgnr}`]} ferdig={last} />)}</ul>}
        </>
      )}
      {d.fraSammeDok.length > 0 && (
        <details className="liten-tekst"><summary>Andre signaler i samme dokument ({d.fraSammeDok.length})</summary>
          <ul className="rd-enkel">{d.fraSammeDok.map((x) => <li key={x.id}><KategoriMerke k={x.kategori} /> <TypeMerke type={x.type} /> {x.tittel}{sted(x) ? <span className="dempet"> · {sted(x)}</span> : null}</li>)}</ul>
        </details>
      )}
    </div>
  );
}

function kildevurdering(s: RSignal, d: Detalj['dok']) {
  const deler: string[] = [];
  if (s.type === 'vedtatt' || s.type === 'forslag') deler.push('Formelt dokument fra regjeringen eller Stortinget');
  else if (s.type === 'intensjon') deler.push('Uttrykt politisk intensjon');
  else if (s.type === 'anbefaling') deler.push('Faglig anbefaling (ikke regjeringens politikk)');
  else if (s.type === 'opposisjon') deler.push('Forslag fra opposisjonen (uten flertall)');
  else if (s.type === 'tidlig') deler.push('Tidlig signal fra journalpost; innholdet er ikke kjent');
  else if (s.type === 'komitemerknad') deler.push('Merknad i komiteen');
  if (s.metadata) deler.push('bare tittel og ingress er lest');
  else if (d?.sider) deler.push(`fulltekst lest (${d.sider} sider)`);
  return deler.join(', ') + '.';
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
      <span className={`rd-niva rd-niva-${k.niva}`} title={KOBLINGNAVN[k.niva]}>{k.niva === 'dokumentert' ? 'Dokumentert' : k.niva === 'sannsynlig' ? 'Sannsynlig' : 'Mulig'}</span>
      <b>{k.navn}</b>{k.kunde && <span className="rd-kunde"> Kunde</span>}{k.ansvarlig && <span className="dempet liten-tekst"> · ansvarlig {k.ansvarlig}</span>}
      <ul className="rd-grunn liten-tekst">{k.grunn.map((g, i) => <li key={i}>{g}</li>)}</ul>
      {r.meg && !k.kunde && (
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
  const [f, setF] = useState({ q: '', type: '', hoved: '', sektor: '', kategori: '', bransje: '', dimensjon: '', kilde: '', vurdering: 'skjul-irrelevante', gjentatt: false, historiske: false });
  return [f, (x: Partial<typeof f>) => setF({ ...f, ...x })] as const;
}
export function passerFilter(s: RSignal, f: ReturnType<typeof useFilter>[0]) {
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
