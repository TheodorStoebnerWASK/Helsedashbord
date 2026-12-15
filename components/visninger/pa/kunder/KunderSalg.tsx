'use client';
// WA Public Affairs › Kunder og salg: Sammendrag, Politiske signaler, Salgsmuligheter og Kundeoppfølging.
// Alle visningene bygger på den felles saksmodellen fra serveren (lib/radar/sak.ts): én rad per politisk sak, med
// redaksjonell tittel, fase, vurdering og berørte selskaper (bekreftet, sannsynlig eller uavklart). Handlinger per
// selskap (tildel, notat, vurder, avvis, overfør) ligger i saksprofilen og skriver til de eksisterende registrene.
import { useEffect, useMemo, useState } from 'react';
import { Seksjon, Segment, useUnderside } from '../../../felles';
import { KATEGORINAVN, type Referansecase, type SakKorreksjon, type SelskapKategori } from '@/lib/radar/typer';
import { MedRadar, SignalDetalj, gjorRadar, lastRadar, tilRadar, tilSak, navnPaa, type RKundeRad, type RSak, type RTilstand } from '../overvaking/radar/felles';
import { MulighetRad, ProfilDetalj, RadarMuligheter } from '../overvaking/radar/Muligheter';
import { dato } from '../overvaking/felles';
import { Notater } from '../../kunder';
import { useHusk } from '../../../husk';

const FASE: Record<RSak['fase'], string> = { tidlig: 'Tidlig signal', forslag: 'Til behandling', vedtatt: 'Vedtatt' };
const STATUS: Record<string, string> = { bekreftet: 'Dokumentert kobling', sannsynlig: 'Sannsynlig kobling', uavklart: 'Mulig bransjetreff' };
/** Tre synlige prioritetsnivåer */
const PRIO: Record<string, string> = { høy: 'Høy prioritet', middels: 'Relevant for oppfølging', lav: 'Til orientering' };
const profil = (orgnr: string) => `#kunder/pprofil/${orgnr}`;
const kortNavn = (n: string) => n.replace(/\s+(?:AS|ASA|SA|ANS|DA|BA|SF|KF|IKS)$/u, '');
const grenseFor = (dager: number) => new Date(Date.now() - dager * 864e5).toISOString().slice(0, 10);
/** Siste reelle utvikling: datoen på det nyeste dokumentet i saken (ikke når systemet fant eller analyserte det) */
const nylig = (s: RSak, dager: number) => (s.dato || '') >= grenseFor(dager);
/** «Hvorfor nå?» uten KI-analyse: ut fra frist og hvor saken står. Ikrafttredelse er aldri en frist. */
function hvorforNaRegel(s: RSak): string {
  if (s.frist?.dato && (s.frist.dager ?? -1) >= 0) return `${s.frist.tekst}${s.frist.omtrentlig ? ' (omtrentlig)' : ''}. Innspill må komme før det.`;
  if (s.fase === 'tidlig') return 'Saken er i en tidlig fase. Innspill kan fortsatt påvirke hvordan et forslag utformes.';
  if (s.fase === 'vedtatt') return `Endringen er vedtatt${s.ikraft ? ` og gjelder fra ${s.ikraft.tekst}` : ''}. Virksomhetene må tilpasse seg, og gjennomføringen kan fortsatt påvirkes.`;
  if (s.type === 'Høringsforslag') return 'Høringen er trolig avsluttet. Departementet arbeider med endelig utforming, og posisjonene er ikke låst før vedtak.';
  return 'Saken er til behandling. Posisjonene er ikke låst før vedtak.';
}
const forsteSetning = (t: string) => (t.match(/^.+?[.!?](?=\s+\p{Lu}|$)/u)?.[0] || t).trim();

// ---------- Byggeklosser ----------
export function PaLogo({ navn, logo, str = 28 }: { navn: string; logo?: string; str?: number }) {
  const [feil, setFeil] = useState(false);
  if (logo && !feil) return <img className="logo" src={logo} alt="" width={str} height={str} loading="lazy" decoding="async" onError={() => setFeil(true)} />;
  const init = navn.replace(/\(.*?\)/g, '').replace(/\b(AS|ASA|SA)\b/g, '').trim().split(/\s+/).slice(0, 2).map((w) => w[0]).join('').toUpperCase();
  return <span className="logo logo-init" style={{ width: str, height: str, fontSize: Math.round(str * 0.38) }} aria-hidden>{init}</span>;
}

/** Inntil seks logoer med navn under; resten som «+ X flere». Logoen åpner selskapsprofilen. */
export function LogoRad({ selskaper, antall, max = 6, flere }: { selskaper: { orgnr: string; navn: string; logo?: string; kunde?: boolean; status?: string }[]; antall?: number; max?: number; flere?: () => void }) {
  const n = antall ?? selskaper.length;
  if (!selskaper.length) return null;
  return (
    <ul className="ks-logoer">
      {selskaper.slice(0, max).map((x) => (
        <li key={x.orgnr} className={x.status === 'sannsynlig' ? 'mulig' : ''} title={`${x.navn}${x.kunde ? ' (kunde)' : ''}${x.status ? ` · ${STATUS[x.status] || x.status}` : ''}`}>
          <a href={profil(x.orgnr)} onClick={(e) => e.stopPropagation()}><PaLogo navn={x.navn} logo={x.logo} /><span>{kortNavn(x.navn)}</span></a>
          {x.kunde && <i className="ks-kunde-prikk" aria-label="kunde" />}
        </li>
      ))}
      {n > max && <li className="ks-flere">{flere ? <button className="lenkeknapp" onClick={(e) => { e.stopPropagation(); flere(); }}>+ {n - max} selskaper</button> : <span>+ {n - max} selskaper</span>}</li>}
    </ul>
  );
}

function Frist({ s }: { s: RSak }) {
  if (!s.frist) return null;
  const d = s.frist.dager;
  return <span className={`ks-frist${d != null && d <= 14 ? ' snart' : ''}`}>{d != null && d >= 0 ? `${/frist/i.test(s.frist.tekst) ? 'Frist' : 'Neste steg'} om ${d} ${d === 1 ? 'dag' : 'dager'}` : s.frist.tekst}</span>;
}

/** Lite bokmerke for å følge saken (lagres per rådgiver) */
export function Bokmerke({ id, r }: { id: string; r?: RTilstand }) {
  const [pa, setPa] = useState(() => !!r?.folger.includes(id));
  useEffect(() => { setPa(!!r?.folger.includes(id)); }, [r?.folger, id]);
  if (!r?.meg) return null;
  const bytt = async (e: React.MouseEvent) => {
    e.stopPropagation();
    const ny = !pa; setPa(ny);
    try { await gjorRadar('folgSak', { id, pa: ny }, { last: false }); if (ny) r.folger.push(id); else r.folger.splice(r.folger.indexOf(id), 1); } catch { setPa(!ny); }
  };
  return (
    <button className={`ks-bokmerke${pa ? ' pa' : ''}`} onClick={bytt} aria-pressed={pa} aria-label={pa ? 'Slutt å følge saken' : 'Følg saken'} title={pa ? 'Du følger saken' : 'Følg saken'}>
      <svg viewBox="0 0 16 16" width="16" height="16" aria-hidden><path d="M4 2.5h8v11l-4-2.8-4 2.8z" /></svg>
    </button>
  );
}

/** Kompakt sakskort: redaksjonell tittel, én setning om hva som foreslås, logoer og diskret metadata */
export function SakKort({ s, side = 'ovsignaler', visBehov, bareSalg, merknad, r }: { s: RSak; side?: string; visBehov?: boolean; bareSalg?: boolean; merknad?: string; r?: RTilstand }) {
  const selskaper = bareSalg ? s.selskaper.filter((x) => !x.kunde && x.status !== 'uavklart') : s.selskaper.filter((x) => x.status !== 'uavklart');
  const direkte = selskaper.filter((x) => x.status === 'bekreftet').length;
  return (
    <li className={`ks-sak ks-fase-${s.fase}`} onClick={() => tilSak(s.id, side)}>
      <div className="ks-sak-hode">
        <h3 className={`ks-sak-tittel${s.tittelGod ? '' : ' ks-kildetittel'}`} title={s.tittelGod ? undefined : 'Kildesetning: saken har ikke fått en redaksjonell overskrift ennå'}><button className="lenkeknapp" onClick={(e) => { e.stopPropagation(); tilSak(s.id, side); }}>{s.tittel}</button></h3>
        <Bokmerke id={s.id} r={r} />
      </div>
      {visBehov ? (
        // Salgsmulighet: de fire spørsmålene, én kort linje hver
        <dl className="ks-fire">
          <dt>Hva skjer?</dt><dd>{forsteSetning(s.hva)}</dd>
          {s.betydning && <><dt>Hvorfor relevant?</dt><dd>{forsteSetning(s.betydning)}</dd></>}
          {s.behov && <><dt>Hva kan vi bistå med?</dt><dd>{forsteSetning(s.behov)}{s.ki?.tjenester?.length ? <span className="tilbud">{s.ki.tjenester.map((t) => <span key={t} className="tilbud-merke">{t}</span>)}</span> : null}</dd></>}
          <dt>Hvorfor nå?</dt><dd>{s.ki?.hvorforNaa ? forsteSetning(s.ki.hvorforNaa) : hvorforNaRegel(s)}</dd>
        </dl>
      ) : <p className="ks-sak-tekst ks-klipp">{forsteSetning(s.hva)}</p>}
      {merknad && <p className="ks-sak-tekst dempet liten-tekst">{merknad}</p>}
      <LogoRad selskaper={selskaper} />
      <p className="ks-sak-meta">
        <span className={`ks-fase ks-fase-${s.fase}`}><i aria-hidden />{FASE[s.fase]}</span>
        <span>{s.type}</span>
        {s.avsender && <span>{s.avsender}</span>}
        {s.dato && <span>{dato(s.dato)}</span>}
        <Frist s={s} />
        {s.prioritet === 'høy' && <span className="ks-prio">{PRIO.høy}</span>}
        {s.kildegrunnlag?.status === 'begrenset' && <span className="ks-ki-merke ks-ki-usikker" title="Originaldokumentet er ikke lest. Må kontrolleres før saken brukes som salgsmulighet.">Begrenset kildegrunnlag</span>}
        {s.ki?.varsle && <span className="ks-ki-merke ks-ki-varsel">Nytt vesentlig funn</span>}
        {s.ki && !s.ki.ingenFunn && s.ki.sikkerhet === 'lav' && <span className="ks-ki-merke ks-ki-usikker">Til rådgivervurdering</span>}
        {!bareSalg && !selskaper.length && (s.bransjetreff || 0) > 0 && <span>{s.bransjetreff} bransjetreff, ingen direkte koblet</span>}
        {!bareSalg && selskaper.length > 0 && !direkte && <span>Mulige koblinger</span>}
      </p>
    </li>
  );
}

function Mer({ n, vist, sett }: { n: number; vist: number; sett: (n: number) => void }) {
  return vist < n ? <button className="knapp knapp--stille vis-flere" onClick={() => sett(vist + 25)}>Vis flere ({n - vist} til)</button> : null;
}

// ---------- Saksprofil ----------
// Fast rekkefølge: overskrift, status og datoer, nøkkeltall, hva skjer, kommersiell betydning, bistand, hvorfor nå,
// virksomheter (logoer først), kompakt saksgang og kilder. Vurderinger, teknikk og tilbakemelding ligger sammenfoldet nederst.
type SakSvar = { sak: RSak; folger: boolean; vurdering: { status: string; art?: string; notat?: string; av: string; dato: string } | null; korreksjon: (SakKorreksjon & { av: string; dato: string }) | null; referansecase: Referansecase | null };
const NIVA: Record<string, string> = { høy: 'Høy', middels: 'Middels', lav: 'Lav' };

/** KI-analysen i standardformatet: status, prioritet med begrunnelse, betydning, hast og sikkerhet, og usikkerhet.
 *  Fakta, mulige konsekvenser og vurderinger holdes adskilt. */
function KiBoks({ s }: { s: RSak }) {
  const k = s.ki; if (!k) return null;
  return (
    <div className={`ks-ki${k.ingenFunn ? ' ks-ki-ingen' : ''}`}>
      <p className="ks-ki-hode">
        <b>Vurdering</b>
        {!k.ingenFunn && <span className="ks-ki-merke">{k.status[0].toUpperCase() + k.status.slice(1)}</span>}
        {!k.ingenFunn && <span className="ks-ki-merke">{k.aktor}</span>}
        {k.varsle && <span className="ks-ki-merke ks-ki-varsel">Nytt vesentlig funn</span>}
        {!k.ingenFunn && k.sikkerhet === 'lav' && <span className="ks-ki-merke ks-ki-usikker">Til rådgivervurdering</span>}
        <span className="dempet liten-tekst">{new Date(k.dato).toLocaleDateString('nb-NO')}{k.dyp ? ' · grundig analyse' : ''}</span>
      </p>
      {k.utdatert && <p className="advarsel liten-tekst">Saken har fått nye dokumenter etter analysen. Overskrift og vurdering kan være utdatert til neste kjøring.</p>}
      {k.grunnlag === 'ingress' && <p className="dempet liten-tekst">Fulltekst var ikke tilgjengelig. Bare tittel og ingress er lest.</p>}
      {k.ingenFunn ? <p className="liten-tekst">Ingen konkret, ny endring med betydning for næringslivet. {k.ingenFunnGrunn}</p> : <>
        <p className="liten-tekst"><b>{PRIO[s.prioritet]}.</b> {k.prioritetGrunn}</p>
        {k.salgsmulighet === false && <p className="dempet liten-tekst">Ikke fremmet som salgsmulighet: analysen fant ingen konkret konsekvens for navngitte virksomheter eller noe tydelig rådgivningsbehov.</p>}
        <ul className="ks-ki-niva"><li>Betydning: <b>{NIVA[k.betydning]}</b></li><li>Hast: <b>{NIVA[k.hast]}</b></li><li>Sikkerhet: <b>{NIVA[k.sikkerhet]}</b></li></ul>
        {k.tidspunkt && <p className="liten-tekst"><b>Følg opp:</b> {k.tidspunkt}</p>}
        {k.berorteTyper.length > 0 && <p className="liten-tekst"><b>Berørte typer virksomheter:</b> {k.berorteTyper.join(', ')}</p>}
        <details className="ks-detaljer">
          <summary>Grunnlag og usikkerhet</summary>
          <dl className="ki-dl">
            <dt>Dokumentert i kilden</dt><dd>{k.usikkerhet.fakta || '—'}</dd>
            <dt>Mulige konsekvenser (vurdering)</dt><dd>{k.usikkerhet.mulig || '—'}</dd>
            <dt>Agentens vurdering og uklarheter</dt><dd>{k.usikkerhet.vurdering || '—'}</dd>
            <dt>Kilde</dt><dd><blockquote className="ks-utdrag">{k.kilde.sitat}{kilde(k.kilde) && <cite>{kilde(k.kilde)}</cite>}</blockquote></dd>
          </dl>
        </details>
      </>}
    </div>
  );
}

/** Tilbakemeldingsvalg: [nøkkel, lagret status, utdyping, tekst]. Lagres uten KI-kall. */
const VALG = [
  ['relevant', 'relevant', '', 'Relevant'], ['irrelevant', 'irrelevant', '', 'Ikke relevant'],
  ['feilkobling', 'usikker', 'feilkobling', 'Feil selskapskobling'], ['feilvurdering', 'usikker', 'feilvurdering', 'Feil politisk status'],
  ['kjent', 'relevant', 'kjent', 'Allerede kjent'], ['godt', 'relevant', 'godt', 'God salgsmulighet'],
] as const;

/** Tilbakemelding, korrigeringer og casebank. Ingen KI-kall. */
function Tilbakemelding({ d, r, oppdater }: { d: SakSvar; r: RTilstand; oppdater: () => void }) {
  const s = d.sak;
  const [vis, setVis] = useState<'' | 'korriger' | 'case'>('');
  const [melding, setMelding] = useState('');
  const [grunn, setGrunn] = useState('');
  const [k, setK] = useState<Record<string, string | boolean | string[]>>({});
  const send = async (handling: string, data: Record<string, unknown>, tekst: string) => {
    try { await gjorRadar(handling, data, { last: false }); setMelding(tekst); setVis(''); setK({}); oppdater(); } catch (e) { setMelding(`Kunne ikke lagre: ${(e as Error).message}`); }
  };
  if (!r.meg) return null;
  const v = d.vurdering?.status;
  return (
    <div className="ks-tilbake">
      <p className="eyebrow">Din vurdering av funnet</p>
      <div className="knapperad">
        {VALG.map(([nøkkel, st, art, n]) => {
          const aktiv = v === st && (d.vurdering?.art || '') === art;
          return <button key={nøkkel} className={`knapp knapp-lys liten${aktiv ? ' aktiv' : ''}`} onClick={() => {
            if (aktiv) return send('vurder', { id: s.signal, status: null }, 'Vurderingen er fjernet.');
            send('vurder', { id: s.signal, status: st, art: art || undefined, notat: grunn || undefined }, `Registrert: ${n.toLowerCase()}.`);
            if (art === 'feilkobling' || art === 'feilvurdering') setVis('korriger');
          }}>{n}</button>;
        })}
      </div>
      <input className="ks-grunn" value={grunn} onChange={(e) => setGrunn(e.target.value)} placeholder="Kort begrunnelse (valgfritt), registreres sammen med vurderingen" />
      {d.vurdering?.notat && <p className="dempet liten-tekst">Begrunnelse: {d.vurdering.notat}</p>}
      <div className="knapperad">
        <button className="lenkeknapp liten-tekst" onClick={() => setVis(vis === 'korriger' ? '' : 'korriger')}>Korriger</button>
        <button className="lenkeknapp liten-tekst" onClick={() => setVis(vis === 'case' ? '' : 'case')}>{d.referansecase ? 'I casebanken ✓' : 'Legg i casebanken'}</button>
      </div>
      {d.korreksjon && <p className="dempet liten-tekst">Korrigert av {navnPaa(r, d.korreksjon.av)} {new Date(d.korreksjon.dato).toLocaleDateString('nb-NO')}{s.korrigert?.length ? `: ${s.korrigert.join(', ')}` : ''}. <button className="lenkeknapp liten-tekst" onClick={() => send('korriger', { id: s.id, nullstill: true }, 'Korrigeringen er fjernet.')}>Fjern</button></p>}
      {melding && <p className="liten-tekst">{melding}</p>}
      {vis === 'korriger' && (
        <div className="ks-skjema">
          <label>Politisk status<select value={String(k.fase || '')} onChange={(e) => setK({ ...k, fase: e.target.value })}><option value="">Uendret ({FASE[s.fase]})</option><option value="tidlig">Tidlig signal</option><option value="forslag">Forslag og behandling</option><option value="vedtatt">Vedtatt</option></select></label>
          <label>Prioritet<select value={String(k.prioritet || '')} onChange={(e) => setK({ ...k, prioritet: e.target.value })}><option value="">Uendret ({PRIO[s.prioritet]})</option><option value="høy">{PRIO.høy}</option><option value="middels">{PRIO.middels}</option><option value="lav">{PRIO.lav}</option></select></label>
          <label>Sektor<select value={String(k.sektor || '')} onChange={(e) => setK({ ...k, sektor: e.target.value })}><option value="">Uendret</option>{r.sektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select></label>
          <label className="hake"><input type="checkbox" checked={!!k.historisk} onChange={(e) => setK({ ...k, historisk: e.target.checked })} /> Historisk referanse, ikke ny utvikling</label>
          <label>Riktig konsekvensvurdering<textarea rows={2} value={String(k.konsekvens || '')} onChange={(e) => setK({ ...k, konsekvens: e.target.value })} placeholder="La stå tom for å beholde" /></label>
          {s.selskaper.length > 0 && <fieldset><legend>Feil selskapskobling</legend>{s.selskaper.slice(0, 20).map((x) => (
            <label key={x.orgnr} className="hake"><input type="checkbox" checked={((k.feil as string[]) || []).includes(x.orgnr)} onChange={(e) => setK({ ...k, feil: e.target.checked ? [...((k.feil as string[]) || []), x.orgnr] : ((k.feil as string[]) || []).filter((o) => o !== x.orgnr) })} /> {x.navn}</label>))}</fieldset>}
          <label>Notat<input value={String(k.notat || '')} onChange={(e) => setK({ ...k, notat: e.target.value })} /></label>
          <button className="knapp liten" onClick={() => send('korriger', { id: s.id, fase: k.fase || undefined, prioritet: k.prioritet || undefined, sektorer: k.sektor ? [k.sektor] : undefined, historisk: k.historisk ? true : undefined, konsekvens: k.konsekvens || undefined, feilKobling: k.feil, notat: k.notat }, 'Korrigeringen er lagret og brukes i saksmodellen.')}>Lagre korrigering</button>
        </div>
      )}
      {vis === 'case' && (
        <div className="ks-skjema">
          <label>Art<select value={String(k.art || d.referansecase?.art || 'godt funn')} onChange={(e) => setK({ ...k, art: e.target.value })}><option value="godt funn">Særlig godt funn</option><option value="feilaktig funn">Feilaktig funn</option><option value="feil selskapskobling">Feil selskapskobling</option></select></label>
          <label>Hvorfor var funnet relevant (eller feil)?<textarea rows={2} defaultValue={d.referansecase?.hvorfor} onChange={(e) => setK({ ...k, hvorfor: e.target.value })} /></label>
          <label>Selskaper som faktisk ble berørt<input defaultValue={d.referansecase?.selskaper?.join(', ')} onChange={(e) => setK({ ...k, selskaper: e.target.value })} /></label>
          <label>Hvorfor burde saken vært oppdaget tidligere?<textarea rows={2} defaultValue={d.referansecase?.burdeTidligere} onChange={(e) => setK({ ...k, burdeTidligere: e.target.value })} /></label>
          <label>Rådgivningsbehov som oppstod<textarea rows={2} defaultValue={d.referansecase?.behov} onChange={(e) => setK({ ...k, behov: e.target.value })} /></label>
          <label>Utfall<select value={String(k.utfall || d.referansecase?.utfall || 'ingen')} onChange={(e) => setK({ ...k, utfall: e.target.value })}><option value="ingen">Ingen kundedialog ennå</option><option value="kundedialog">Førte til kundedialog</option><option value="oppdrag">Førte til oppdrag</option></select></label>
          <div className="knapperad">
            <button className="knapp liten" onClick={() => send('referansecase', { id: s.id, tittel: s.tittel, art: k.art || d.referansecase?.art, hvorfor: k.hvorfor ?? d.referansecase?.hvorfor, selskaper: k.selskaper ?? d.referansecase?.selskaper, burdeTidligere: k.burdeTidligere ?? d.referansecase?.burdeTidligere, behov: k.behov ?? d.referansecase?.behov, utfall: k.utfall || d.referansecase?.utfall }, 'Referansecasen er lagret.')}>Lagre</button>
            {d.referansecase && <button className="lenkeknapp liten-tekst" onClick={() => send('referansecase', { id: s.id, fjern: true }, 'Referansecasen er fjernet.')}>Fjern</button>}
          </div>
          <p className="dempet liten-tekst">Lagres internt og kan inneholde kundedialog. Brukes til å forbedre filtrering og analyseprinsipper.</p>
        </div>
      )}
    </div>
  );
}
const kilde = (u: { side?: number; avsnitt?: number; kapittel?: string }) => [u.kapittel ? `kap. ${u.kapittel}` : '', u.side ? `s. ${u.side}` : '', u.avsnitt ? `avsnitt ${u.avsnitt}` : ''].filter(Boolean).join(', ');
export function SaksProfil({ id, r, side }: { id: string; r: RTilstand; side: string }) {
  const [d, setD] = useState<SakSvar | null>(null);
  const [feil, setFeil] = useState('');
  const [aapen, setAapen] = useState<string | null>(null);
  const [visSignal, setVisSignal] = useState(false);
  const [versjon, setVersjon] = useState(0);
  const [visAlle, setVisAlle] = useState(false);
  useEffect(() => {
    let av = false; if (!versjon) { setD(null); window.scrollTo({ top: 0 }); } setFeil('');
    fetch(`/api/pa/radar?del=sak&id=${encodeURIComponent(id)}`).then(async (x) => { const j = await x.json(); if (!x.ok) throw new Error(j.feil || `Feil ${x.status}`); if (!av) setD(j); })
      .catch((e) => { if (!av) setFeil((e as Error).message); });
    return () => { av = true; };
  }, [id, versjon]);
  const tilbake = <p className="tilbake"><a className="lenkeknapp" href={`#kunder/${side}`}>← Tilbake</a></p>;
  if (feil) return <>{tilbake}<p className="advarsel">Kunne ikke hente saken: {feil}</p></>;
  if (!d) return <>{tilbake}<p className="laster"><span className="spinner" /> Henter saken …</p></>;
  const s = d.sak;
  const perMulighet = new Map(r.muligheter.map((m) => [m.id, m]));
  const perSignal = new Map(r.signaler.map((x) => [x.id, x]));
  const k = s.ki;
  const kat = (x: RSak['selskaper'][number]): SelskapKategori => x.kategori || (x.status === 'bekreftet' ? 'omtalt' : x.status === 'sannsynlig' ? 'sannsynlig' : 'bransje');
  const ORDEN: SelskapKategori[] = ['omtalt', 'hoeringsinstans', 'dialog', 'regulatorisk', 'sannsynlig', 'bransje'];
  const sortert = [...s.selskaper].sort((a, b) => ORDEN.indexOf(kat(a)) - ORDEN.indexOf(kat(b)));
  const synlige = sortert.filter((x) => kat(x) !== 'bransje');
  const bransje = sortert.filter((x) => kat(x) === 'bransje');
  const siste = s.hendelser[s.hendelser.length - 1];
  const begrenset = s.kildegrunnlag?.status === 'begrenset';
  const gammelFunnet = s.funnet && s.dato && s.funnet > s.dato && (new Date(s.funnet).getTime() - new Date(s.dato).getTime()) / 864e5 > 14;
  const poster = [...(s.saksgang?.poster || [])].reverse();
  const RETNING: Record<string, string> = { inn: 'Inn', ut: 'Ut', intern: 'Internt', annet: 'Notat' };
  const selskapListe = (l: typeof s.selskaper) => (
    <ul className="ks-selskaper">{l.map((x) => {
      const m = x.mulighet ? perMulighet.get(x.mulighet) : undefined;
      return (
        <li key={x.orgnr}>
          <div className="ks-sel-rad">
            <a href={profil(x.orgnr)}><PaLogo navn={x.navn} logo={x.logo} /></a>
            <span className="ks-sel-navn"><a href={profil(x.orgnr)}><b>{x.navn}</b></a>{x.kunde && <span className="status-merke" style={{ ['--sf' as string]: '#2E9E6E' }}>Kunde</span>}<span className="dempet liten-tekst">{x.grunn}{x.ansvarlig ? ` · ansvarlig ${navnPaa(r, x.ansvarlig)}` : ''}</span></span>
            {m && r.meg && x.status !== 'uavklart' && <button className="lenkeknapp liten-tekst" onClick={() => setAapen(aapen === m.id ? null : m.id)}>{aapen === m.id ? 'Lukk' : 'Følg opp'}</button>}
          </div>
          {m && aapen === m.id && <ul className="rd-liste"><MulighetRad m={m} s={perSignal.get(m.signal)} r={r} aapen sett={() => setAapen(null)} /></ul>}
        </li>
      );
    })}</ul>
  );
  const grupper = ORDEN.filter((g) => g !== 'bransje').map((g) => [g, synlige.filter((x) => kat(x) === g)] as const).filter(([, l]) => l.length);
  return (
    <div className="ks ks-profil">
      {tilbake}
      {/* 1. Overskrift */}
      <div className="ks-profil-hode">
        <h2 className="sidetittel ks-profil-tittel">{s.tittel}</h2>
        <Bokmerke id={s.id} r={r} />
      </div>
      {/* 2. Politisk status, avsender og datoer */}
      <p className="ks-sak-meta">
        <span className={`ks-fase ks-fase-${s.fase}`}><i aria-hidden />{FASE[s.fase]}</span><span>{s.type}</span>{s.avsender && <span>{s.avsender}</span>}
        {s.publisert && <span>Publisert {dato(s.publisert)}</span>}
        {s.dato && s.dato !== s.publisert && <span>Siste utvikling {dato(s.dato)}</span>}
        {s.prioritet === 'høy' && <span className="ks-prio">{PRIO.høy}</span>}
      </p>
      <ul className="ks-datoer">
        <li><span>{s.frist?.dato ? 'Neste frist' : 'Frist / neste steg'}</span>{s.frist ? (s.frist.dato ? `${dato(s.frist.dato)}${s.frist.omtrentlig ? ' (omtrentlig)' : ''}` : s.frist.tekst) : <span className="dempet">Ikke funnet i kildene</span>}</li>
        {s.ikraft && <li><span>{s.ikraft.vedtatt ? 'Ikrafttredelse' : 'Foreslått ikrafttredelse'}</span>{s.ikraft.tekst}</li>}
        {s.funnet && <li className="dempet"><span>Funnet av systemet</span>{dato(s.funnet)}{gammelFunnet ? ' (eldre dokument)' : ''}</li>}
      </ul>
      {begrenset && <p className="ks-begrenset"><b>Begrenset kildegrunnlag.</b> {s.kildegrunnlag.tekst}</p>}

      {/* 3. Nøkkeltall */}
      {!!s.nokkeltall?.length && (
        <ul className="ks-nokkeltall" aria-label="Nøkkeltall">{s.nokkeltall.map((x) => (
          <li key={x.verdi + x.hva}><b>{x.verdi}</b><span>{x.hva}</span></li>
        ))}</ul>
      )}

      {/* 4-7. Analysen */}
      <div className="ks-deler">
        <section><h3>Hva skjer?</h3><p>{s.hva}</p>
          {!!k?.endringer?.length && <ul className="ks-endringer">{k.endringer.map((e, i) => <li key={i}><span className="ks-endring-type">{e.type[0].toUpperCase() + e.type.slice(1)}</span>{e.tekst}</li>)}</ul>}
        </section>
        <section><h3>Kommersiell betydning</h3><p>{s.betydning || <span className="dempet">Ikke vurdert. Kilden sier ikke noe konkret om konsekvenser for virksomheter.</span>}</p></section>
        <section><h3>Hva kan vi bistå med?</h3><p>{s.behov}{!s.behovAnalysert && <span className="dempet liten-tekst"> (typisk for denne fasen)</span>}</p>
          {!!k?.tjenester?.length && <p className="tilbud">{k.tjenester.map((t) => <span key={t} className="tilbud-merke">{t}</span>)}</p>}
        </section>
        <section><h3>Hvorfor nå?</h3><p>{k?.hvorforNaa || hvorforNaRegel(s)}</p></section>
      </div>
      {s.merknad && <p className="dempet liten-tekst">Merknad: {s.merknad}</p>}

      {/* 8. Virksomheter */}
      <Seksjon tittel="Relevante virksomheter">
        {!synlige.length && <p className="tomt">Ingen virksomheter er koblet til saken med god nok begrunnelse. Bransje eller næringskode alene gir ingen kobling.</p>}
        <LogoRad selskaper={synlige} max={6} flere={() => setVisAlle(true)} />
        {synlige.length > 0 && <p className="liten-tekst ks-kat-sum">{grupper.map(([g, l]) => `${KATEGORINAVN[g]}: ${l.length}`).join(' · ')}</p>}
        {synlige.length > 0 && (
          <details className="ks-detaljer" open={visAlle} onToggle={(e) => setVisAlle((e.target as HTMLDetailsElement).open)}>
            <summary>Vis alle virksomheter med begrunnelse ({synlige.length})</summary>
            {grupper.map(([g, l]) => <div key={g} className="ks-gruppe"><p className="eyebrow">{KATEGORINAVN[g]} ({l.length})</p>{selskapListe(l)}</div>)}
            <p className="dempet liten-tekst">En høringsinstans eller tidligere dialog med myndighetene er ikke i seg selv en salgsmulighet. Koblingen må vurderes av en rådgiver.</p>
          </details>
        )}
        {!!k?.foreslatteSelskaper?.length && <p className="liten-tekst"><b>Forslag utenfor selskapsregisteret</b> (må kontrolleres før de legges i pitchlisten): {k.foreslatteSelskaper.map((x) => `${x.navn} (${x.hvorfor})`).join('; ')}</p>}
        {bransje.length > 0 && (
          <details className="ks-detaljer">
            <summary>{KATEGORINAVN.bransje} ({s.antallSelskaper - synlige.length})</summary>
            <p className="dempet liten-tekst">Treff ut fra næringskode eller sektor alene. De gir ikke salgsmuligheter før en rådgiver har vurdert dem.</p>
            {selskapListe(bransje)}
          </details>
        )}
      </Seksjon>

      {/* 9. Tidslinje */}
      <Seksjon tittel="Saksgang">
        <ol className="ks-tidslinje ks-kompakt">
          {(s.relaterte || []).map((x) => (
            <li key={x.id} className="ks-steg ks-relatert">
              <span className="ks-steg-dato">{x.dato ? dato(x.dato) : ''}</span>
              <span className="ks-steg-innhold"><b>{x.type}</b> · <button className="lenkeknapp" onClick={() => tilSak(x.id, side)}>{x.tittel}</button></span>
            </li>
          ))}
          {s.hendelser.map((h) => (
            <li key={h.id} className={`ks-steg ks-fase-${h.fase}${h === siste ? ' na' : ''}`}>
              <span className="ks-steg-dato">{h.dato ? dato(h.dato) : ''}</span>
              <span className="ks-steg-innhold"><b>{h.type}</b>{h.avsender ? <span className="dempet"> · {h.avsender}</span> : null} · {h.url ? <a href={h.url} target="_blank" rel="noreferrer">{h.tittel}</a> : h.tittel}</span>
            </li>
          ))}
          <li className={`ks-steg ks-neste${s.frist ? '' : ' ukjent'}`}>
            <span className="ks-steg-dato">{s.frist?.dato ? dato(s.frist.dato) : ''}</span>
            <span className="ks-steg-innhold"><b>Neste steg</b> · {s.frist ? s.frist.tekst : 'Ikke dokumentert i kildene.'}</span>
          </li>
        </ol>
        {poster.length > 0 && (
          <details className="ks-detaljer">
            <summary>Journalposter i departementets saksmappe ({poster.length}{s.saksgang!.skjermet ? `, ${s.saksgang!.skjermet} skjermet` : ''})</summary>
            <ul className="ks-journal">{poster.map((p, i) => (
              <li key={i}><span className="ks-steg-dato">{p.dato ? dato(p.dato) : ''}</span><span><span className="ks-retning">{RETNING[p.retning]}</span> {p.tittel}{p.parter.length ? <span className="dempet"> · {p.parter.join(', ')}</span> : null}</span></li>
            ))}</ul>
            <p className="dempet liten-tekst">Fra offentlig journal (eInnsyn), hentet {dato(s.saksgang!.hentet.slice(0, 10))}. Saksmapper: {s.saksgang!.mapper.map((m, i) => <span key={m.id}>{i ? ', ' : ''}<a href={m.url} target="_blank" rel="noreferrer">{m.saksnummer || m.tittel}</a></span>)}.</p>
          </details>
        )}
      </Seksjon>

      {/* 10. Kilder */}
      <Seksjon tittel="Originaldokumenter og kildeutdrag">
        <ul className="ks-kilder">{[...s.hendelser].reverse().map((h) => (
          <li key={h.id}>
            <p className="ks-kilde-dok">{h.url ? <a href={h.url} target="_blank" rel="noreferrer"><b>{h.dok || h.tittel}</b></a> : <b>{h.dok || h.tittel}</b>}<span className="dempet liten-tekst"> · {h.type}{h.dato ? ` · ${dato(h.dato)}` : ''}</span>{h.fulltekstUrl && <> · <a className="liten-tekst" href={h.fulltekstUrl} target="_blank" rel="noreferrer">{h.fulltekstTittel || 'Høringsnotat'} (eInnsyn)</a></>}</p>
            {h.utdrag.length > 0 && (
              <details className="ks-detaljer"><summary>Kildeutdrag ({h.utdrag.length + h.flere})</summary>
                {h.utdrag.map((u) => <blockquote key={u.id} className="ks-utdrag">{u.tekst}{kilde(u) && <cite>{kilde(u)}</cite>}</blockquote>)}
                {h.flere > 0 && <p className="dempet liten-tekst">{h.flere} utdrag til i dokumentet.</p>}
              </details>
            )}
          </li>
        ))}</ul>
      </Seksjon>

      <details className="ks-detaljer">
        <summary>Vurdering, sikkerhet og grunnlag</summary>
        <KiBoks s={s} />
        <details className="ks-detaljer" open={visSignal} onToggle={(e) => setVisSignal((e.target as HTMLDetailsElement).open)}>
          <summary>Teknisk analyse av hovedsignalet</summary>
          {visSignal && <SignalDetalj id={s.signal} r={r} />}
        </details>
      </details>
      {r.meg && (
        <details className="ks-detaljer ks-handlinger">
          <summary>Tilbakemelding, korrigering og casebank</summary>
          <Tilbakemelding d={d} r={r} oppdater={() => setVersjon((x) => x + 1)} />
        </details>
      )}
    </div>
  );
}

// ---------- Sammendrag ----------
export function KsSammendrag() {
  return <MedRadar>{(r) => <Sammendrag r={r} />}</MedRadar>;
}
function Sammendrag({ r }: { r: RTilstand }) {
  const [id] = useUnderside();
  const m = useMemo(() => {
    const salg = r.saker.filter((s) => s.salg && s.tittelGod);
    const nye = r.saker.filter((s) => nylig(s, 14) && s.prioritert);
    // Tidlige signaler først blant de nye
    const nyeSortert = [...nye].sort((a, b) => b.vekt - a.vekt);
    const kundeSaker = new Map<string, RSak[]>();
    for (const s of r.saker) if (nylig(s, 14)) for (const x of s.selskaper) if (x.kunde && x.status !== 'uavklart') kundeSaker.set(x.orgnr, [...(kundeSaker.get(x.orgnr) || []), s]);
    const kunder = r.kundeliste.filter((k) => kundeSaker.has(k.orgnr)).sort((a, b) => kundeSaker.get(b.orgnr)![0].vekt - kundeSaker.get(a.orgnr)![0].vekt);
    const frister = r.saker.filter((s) => s.frist?.dager != null && s.frist.dager >= 0 && s.frist.dager <= 60 && s.tittelGod && s.prioritet !== 'lav').sort((a, b) => a.frist!.dager! - b.frist!.dager!);
    return { salg, nye: nyeSortert, kunder, kundeSaker, frister };
  }, [r]);
  if (id) return <SaksProfil id={id} r={r} side="ovsammendrag" />;
  // Ingen gjentakelse: en sak vises bare i den første delen den hører til
  const brukt = new Set<string>();
  const ta = (l: RSak[], n: number) => { const ut = l.filter((s) => !brukt.has(s.id)).slice(0, n); ut.forEach((s) => brukt.add(s.id)); return ut; };
  const salg = ta(m.salg, 5), nye = ta(m.nye, 5), frister = m.frister.filter((s) => !brukt.has(s.id)).slice(0, 5);
  return (
    <div className="ks">
      <Begreper n={{ signaler: m.nye.length, salg: m.salg.length, kunder: r.meg ? m.kunder.length : null, frister: m.frister.filter((s) => s.frist!.dager! <= 30).length }} />
      <Seksjon tittel="Aktuelle salgsmuligheter" hoyre={<a className="lenkeknapp" href="#kunder/ovmuligheter">Alle</a>}>
        {salg.length ? <ul className="ks-saker">{salg.map((s) => <SakKort key={s.id} s={s} side="ovsammendrag" bareSalg r={r} />)}</ul> : <p className="tomt">Ingen åpne salgsmuligheter.</p>}
      </Seksjon>
      <Seksjon tittel="Viktigste nye politiske signaler" hoyre={<a className="lenkeknapp" href="#kunder/ovsignaler">Alle</a>}>
        {nye.length ? <ul className="ks-saker">{nye.map((s) => <SakKort key={s.id} s={s} side="ovsammendrag" r={r} />)}</ul> : <p className="tomt">Ingen nye signaler de siste 14 dagene.</p>}
      </Seksjon>
      {r.meg && (
        <Seksjon tittel="Oppdateringer for eksisterende kunder" hoyre={<a className="lenkeknapp" href="#kunder/ovkunder">Kundeoppfølging</a>}>
          {m.kunder.length ? (
            <ul className="ks-kunder">{m.kunder.slice(0, 5).map((k) => { const l = m.kundeSaker.get(k.orgnr)!; return (
              <li key={k.orgnr}>
                <a href={profil(k.orgnr)}><PaLogo navn={k.navn} logo={k.logo} /></a>
                <span><a href={profil(k.orgnr)}><b>{k.navn}</b></a> <span className="dempet liten-tekst">{k.ansvarlig ? `ansvarlig ${k.ansvarlig}` : 'ingen ansvarlig'}</span><br />
                  <button className="lenkeknapp" onClick={() => tilSak(l[0].id, 'ovsammendrag')}>{l[0].tittel}</button>{l.length > 1 && <span className="dempet liten-tekst"> og {l.length - 1} til</span>}</span>
              </li>); })}</ul>
          ) : <p className="tomt">Ingen nye signaler som berører kundene.</p>}
        </Seksjon>
      )}
      <Seksjon tittel="Kommende relevante frister">
        {frister.length ? (
          <ul className="pa-funn">{frister.map((s) => (
            <li key={s.id}><span className="pa-dato">{s.frist!.dato ? dato(s.frist!.dato) : `${s.frist!.dager} d`}</span>
              <span><button className="lenkeknapp pa-funn-tittel" onClick={() => tilSak(s.id, 'ovsammendrag')}>{s.tittel}</button><span className="dempet liten-tekst pa-funn-meta">{s.frist!.tekst}</span></span></li>
          ))}</ul>
        ) : <p className="tomt">Ingen frister de neste 60 dagene.</p>}
      </Seksjon>
      <p className="ks-diskret"><button className="lenkeknapp" onClick={() => tilRadar('ovrapporter')}>Lag ukesrapport</button> · <button className="lenkeknapp" onClick={() => tilRadar('ovvarsling')}>Varsling</button></p>
    </div>
  );
}

/** Kort forklaring av begrepene i Kunder og salg, med lenke til fanen og hvor mange som er aktuelle nå */
function Begreper({ n }: { n: { signaler: number; salg: number; kunder: number | null; frister: number } }) {
  const B = [
    { t: 'Politisk signal', fane: 'ovsignaler', tall: n.signaler, enhet: 'nye siste 14 dager', tekst: 'En sak fra Stortinget, regjeringen, høringer eller offentlige dokumenter som kan endre rammene for en bransje: forslag, høringer, meldinger, budsjett og vedtak.' },
    { t: 'Salgsmulighet', fane: 'ovmuligheter', tall: n.salg, enhet: 'åpne nå', tekst: 'Et signal der kilden viser at bestemte selskaper berøres, og der det er tid til å påvirke. Kan tildeles en rådgiver og følges opp.' },
    { t: 'Kundeoppfølging', fane: 'ovkunder', tall: n.kunder, enhet: 'kunder med nye saker', tekst: 'Saker som berører eksisterende kunder, slik at ansvarlig rådgiver kan varsle kunden tidlig.' },
    { t: 'Pitchliste', fane: 'pselskaper', tall: null, enhet: '', tekst: 'Selskapsregisteret med status, ansvarlig, kontaktperson, fase, siste kontakt og neste møte. Her styres salgsarbeidet.' },
  ];
  return (
    <section className="ks-begreper" aria-label="Begreper i Kunder og salg">
      {B.map((b) => (
        <a key={b.t} className="ks-begrep" href={`#kunder/${b.fane}`}>
          <span className="ks-begrep-hode"><b>{b.t}</b>{b.tall != null && <span className="ks-begrep-tall">{b.tall} <span className="dempet">{b.enhet}</span></span>}</span>
          <span className="ks-begrep-tekst">{b.tekst}</span>
        </a>
      ))}
      <p className="ks-begrep-fase liten-tekst dempet"><b>Fase:</b> <i>Tidlig signal</i> betyr at saken er under utredning eller på høring, <i>Til behandling</i> at et forslag er lagt fram for Stortinget, og <i>Vedtatt</i> at endringen er besluttet. <b>Kobling til selskaper:</b> <i>Direkte berørt</i> betyr at kilden treffer selskapets egne produkter, konsesjoner eller ordninger, eller at en rådgiver eller KI-analysen har vurdert det som berørt. <i>Mulig berørt</i> betyr at selskapet eller et smalt bransjebegrep er nevnt i kilden, og <i>Bransjetreff</i> er bare treff på bransje eller næringskode og gir aldri salgsmulighet. {n.frister > 0 && <>{n.frister} relevante frister de neste 30 dagene.</>}</p>
    </section>
  );
}

// ---------- Politiske signaler ----------
// Prioriterte saker: de mest relevante endringene i perioden (7, 30 eller 90 dager etter siste reelle utvikling), og
// eldre saker som fortsatt er aktuelle fordi de har en kommende frist. Alle saker: hele databasen med filtre.
export function KsSignaler({ alle }: { alle?: boolean }) {
  return <MedRadar>{(r) => <Signaler r={r} alle={alle} />}</MedRadar>;
}
function Signaler({ r, alle }: { r: RTilstand; alle?: boolean }) {
  const [id] = useUnderside();
  const n = alle ? 'ks/alle' : 'ks/prio';
  const [q, setQ] = useHusk(`${n}:q`, '');
  const [periode, setPeriode] = useHusk(`${n}:periode`, alle ? '0' : '7');
  const [fase, setFase] = useHusk<'' | RSak['fase']>(`${n}:fase`, '');
  const [sektor, setSektor] = useHusk(`${n}:sektor`, '');
  const [type, setType] = useHusk(`${n}:type`, '');
  const [flere, setFlere] = useHusk(`${n}:flere`, false);
  const [prio, setPrio] = useHusk(`${n}:prio`, '');
  const [kun, setKun] = useHusk(`${n}:kun`, '');
  const [vist, setVist] = useState(25);
  const typer = useMemo(() => [...new Set(r.saker.map((s) => s.type))].sort(), [r.saker]);
  const folger = useMemo(() => new Set(r.folger), [r.folger]);
  const side = alle ? 'ovalle' : 'ovsignaler';
  const { liste, eldre } = useMemo(() => {
    const t = q.trim().toLowerCase();
    const grense = Number(periode) ? grenseFor(Number(periode)) : '';
    const passer = (s: RSak) => (!t || `${s.tittel} ${s.hva} ${s.avsender} ${s.dokTittel || ''}`.toLowerCase().includes(t)) && (!fase || s.fase === fase) && (!sektor || s.sektorer.includes(sektor)) && (!type || s.type === type)
      && (!prio || s.prioritet === prio) && (kun !== 'selskaper' || s.selskaper.some((x) => x.status !== 'uavklart')) && (kun !== 'folger' || folger.has(s.id)) && (kun !== 'kunder' || s.kunder > 0);
    const grunn = r.saker.filter((s) => (alle || s.prioritert) && passer(s));
    const iPerioden = grunn.filter((s) => !grense || (s.dato || '') >= grense);
    const sortert = alle ? [...iPerioden].sort((a, b) => String(b.dato || '').localeCompare(String(a.dato || '')) || b.vekt - a.vekt) : iPerioden;
    // Eldre prosesser som fortsatt er aktive: kommende frist innen 60 dager
    const eldre = alle || !grense ? [] : grunn.filter((s) => (s.dato || '') < grense && s.frist?.dager != null && s.frist.dager >= 0 && s.frist.dager <= 60).sort((a, b) => a.frist!.dager! - b.frist!.dager!).slice(0, 8);
    return { liste: sortert, eldre };
  }, [r.saker, q, periode, fase, sektor, type, prio, kun, folger, alle]);
  useEffect(() => { setVist(25); }, [q, periode, fase, sektor, type, prio, kun]);
  if (id) return <SaksProfil id={id} r={r} side={side} />;
  const antallFiltre = [fase, type, prio, kun].filter(Boolean).length;
  const perioder = [{ id: '7', navn: '7 dager' }, { id: '30', navn: '30 dager' }, { id: '90', navn: '90 dager' }, ...(alle ? [{ id: '0', navn: 'Alle' }] : [])];
  return (
    <div className="ks">
      <div className="lokale-filtre">
        <Segment etikett="Periode" verdi={periode} sett={setPeriode} valg={perioder} />
        <input className="sokefelt" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søk i sakene" aria-label="Søk i sakene" />
        <select value={sektor} onChange={(e) => setSektor(e.target.value)} aria-label="Sektor"><option value="">Alle sektorer</option>{r.hovedsektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select>
        <button className={`knapp knapp--stille${flere ? ' aktiv' : ''}`} onClick={() => setFlere(!flere)} aria-expanded={flere}>{flere ? 'Skjul filtre' : `Flere filtre${antallFiltre ? ` (${antallFiltre})` : ''}`}</button>
        <a className="knapp knapp--stille" href="#kunder/ovsok">+ Ny overvåking</a>
      </div>
      {flere && (
        <div className="filterrad-kompakt">
          <label className="velger"><span className="eyebrow">Fase</span><select value={fase} onChange={(e) => setFase(e.target.value as '' | RSak['fase'])}><option value="">Alle</option><option value="tidlig">Tidlige signaler</option><option value="forslag">Til behandling</option><option value="vedtatt">Vedtatt</option></select></label>
          <label className="velger"><span className="eyebrow">Sakstype</span><select value={type} onChange={(e) => setType(e.target.value)}><option value="">Alle</option>{typer.map((x) => <option key={x} value={x}>{x}</option>)}</select></label>
          <label className="velger"><span className="eyebrow">Prioritet</span><select value={prio} onChange={(e) => setPrio(e.target.value)}><option value="">Alle</option><option value="høy">{PRIO.høy}</option><option value="middels">{PRIO.middels}</option><option value="lav">{PRIO.lav}</option></select></label>
          <label className="velger"><span className="eyebrow">Vis</span><select value={kun} onChange={(e) => setKun(e.target.value)}><option value="">Alle saker</option><option value="selskaper">Med berørte virksomheter</option><option value="kunder">Berører kunder</option>{r.meg && <option value="folger">Saker jeg følger</option>}</select></label>
        </div>
      )}
      <p className="dempet liten-tekst">{alle ? `${liste.length} saker i databasen${Number(periode) ? ` med utvikling siste ${periode} dager` : ''}. Sortert etter siste utvikling.` : `${liste.length} prioriterte saker med ny utvikling siste ${periode} dager. Sortert etter politisk betydning og kommersiell relevans.`}</p>
      {liste.length ? <ul className="ks-saker">{liste.slice(0, vist).map((s) => <SakKort key={s.id} s={s} side={side} r={r} />)}</ul>
        : <p className="tomt">{alle ? 'Ingen saker med disse valgene.' : <>Ingen prioriterte saker med ny utvikling i perioden. {periode !== '90' && <button className="lenkeknapp" onClick={() => setPeriode(periode === '7' ? '30' : '90')}>Utvid til {periode === '7' ? '30' : '90'} dager</button>}</>}</p>}
      <Mer n={liste.length} vist={vist} sett={setVist} />
      {eldre.length > 0 && (
        <Seksjon tittel="Eldre saker som fortsatt er aktuelle">
          <p className="dempet liten-tekst">Ingen ny utvikling i perioden, men en kommende frist eller milepæl.</p>
          <ul className="ks-saker">{eldre.map((s) => <SakKort key={s.id} s={s} side={side} r={r} />)}</ul>
        </Seksjon>
      )}
      {!alle && <p className="ks-diskret">Hele databasen ligger under <a href="#kunder/ovalle">Alle saker</a>.</p>}
    </div>
  );
}

// ---------- Salgsmuligheter ----------
export function KsSalgsmuligheter() {
  return <MedRadar>{(r) => <Salg r={r} />}</MedRadar>;
}
function Salg({ r }: { r: RTilstand }) {
  const [id] = useUnderside();
  const [visning, setVisning] = useHusk<'sak' | 'selskap'>('ks/salg:visning', 'sak');
  const [sektor, setSektor] = useHusk('ks/salg:sektor', '');
  const [ansvarlig, setAnsvarlig] = useHusk('ks/salg:ansvarlig', '');
  const [uavklarte, setUavklarte] = useHusk('ks/salg:uavklarte', false);
  const [vist, setVist] = useState(25);
  const liste = useMemo(() => r.saker.filter((s) => {
    const kandidater = s.selskaper.filter((x) => !x.kunde && x.mulighet && (uavklarte || x.status !== 'uavklart') && !['avvist', 'overfort'].includes(x.tilstand || ''));
    return kandidater.length > 0 && (uavklarte || s.salg) && (!sektor || s.sektorer.includes(sektor)) && (!ansvarlig || kandidater.some((x) => (ansvarlig === 'uten' ? !x.ansvarlig : x.ansvarlig === ansvarlig)));
  }), [r.saker, sektor, ansvarlig, uavklarte]);
  useEffect(() => { setVist(25); }, [sektor, ansvarlig, uavklarte]);
  if (id) return <SaksProfil id={id} r={r} side="ovmuligheter" />;
  return (
    <div className="ks">
      <div className="lokale-filtre">
        <Segment etikett="Visning" verdi={visning} sett={setVisning} valg={[{ id: 'sak', navn: 'Per politisk sak' }, { id: 'selskap', navn: 'Per selskap' }]} />
      </div>
      {visning === 'selskap' ? <RadarMuligheter bareSelskap /> : <>
        <div className="lokale-filtre">
          <select value={sektor} onChange={(e) => setSektor(e.target.value)} aria-label="Sektor"><option value="">Alle sektorer</option>{r.hovedsektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select>
          <select value={ansvarlig} onChange={(e) => setAnsvarlig(e.target.value)} aria-label="Ansvarlig rådgiver"><option value="">Alle rådgivere</option><option value="uten">Uten ansvarlig</option>{r.radgivere.map((p) => <option key={p.id} value={p.id}>{p.fullt}</option>)}</select>
          <label className="liten-tekst ks-avkrysning"><input type="checkbox" checked={uavklarte} onChange={(e) => setUavklarte(e.target.checked)} /> Vis også saker med usikker kontekst</label>
        </div>
        <p className="dempet liten-tekst">{liste.length} saker. Åpne en sak for å tildele, vurdere, avvise eller overføre per selskap. Ingen kontaktes automatisk.</p>
        {liste.length ? <ul className="ks-saker">{liste.slice(0, vist).map((s) => <SakKort key={s.id} s={s} side="ovmuligheter" visBehov bareSalg={!uavklarte} r={r} />)}</ul> : <p className="tomt">Ingen salgsmuligheter med disse valgene.</p>}
        <Mer n={liste.length} vist={vist} sett={setVist} />
      </>}
    </div>
  );
}

// ---------- Kundeoppfølging ----------
export function KsKundeoppfolging() {
  return <MedRadar>{(r) => <Kunder r={r} />}</MedRadar>;
}
function Kunder({ r }: { r: RTilstand }) {
  const [id] = useUnderside();
  const [ansvarlig, setAnsvarlig] = useHusk('ks/kunder:ansvarlig', '');
  const [aapen, setAapen] = useState<string | null>(null);
  const perKunde = useMemo(() => {
    const m = new Map<string, RSak[]>();
    for (const s of r.saker) for (const x of s.selskaper) if (x.kunde && x.status !== 'uavklart') m.set(x.orgnr, [...(m.get(x.orgnr) || []), s]);
    return m;
  }, [r.saker]);
  if (id) return <SaksProfil id={id} r={r} side="ovkunder" />;
  if (!r.meg) return <p className="tomt">Kundeoppfølgingen er bare tilgjengelig for innloggede rådgivere. <button className="lenkeknapp" onClick={() => tilRadar('ovmin')}>Logg inn</button></p>;
  const ansvarlige = [...new Set(r.kundeliste.map((k) => k.ansvarlig).filter(Boolean) as string[])].sort();
  // Kunder med nye saker (siste 30 dager) først, deretter alfabetisk
  const nye = (k: RKundeRad) => (perKunde.get(k.orgnr) || []).filter((s) => nylig(s, 30)).length;
  const liste = r.kundeliste.filter((k) => !ansvarlig || k.ansvarlig === ansvarlig).sort((a, b) => Number(nye(b) > 0) - Number(nye(a) > 0) || nye(b) - nye(a) || a.navn.localeCompare(b.navn, 'nb'));
  return (
    <div className="ks">
      <div className="lokale-filtre">
        <select value={ansvarlig} onChange={(e) => setAnsvarlig(e.target.value)} aria-label="Ansvarlig"><option value="">Alle ansvarlige</option>{ansvarlige.map((a) => <option key={a} value={a}>{a}</option>)}</select>
        <span className="dempet liten-tekst">{liste.length} kunder · {liste.filter((k) => nye(k) > 0).length} med nye signaler</span>
      </div>
      {!liste.length ? <p className="tomt">Ingen kunder registrert med status «kunde» i Kunder og salg.</p> : (
        <ul className="ks-kundeliste">{liste.map((k) => {
          const saker = perKunde.get(k.orgnr) || [];
          const n = nye(k);
          const temaer = [...k.temaer.prosesser, ...k.temaer.lover, ...k.temaer.begreper].length;
          return (
            <li key={k.orgnr} className={aapen === k.orgnr ? 'aapen' : ''}>
              <div className="ks-kunde-rad" onClick={() => setAapen(aapen === k.orgnr ? null : k.orgnr)}>
                <a href={profil(k.orgnr)} onClick={(e) => e.stopPropagation()}><PaLogo navn={k.navn} logo={k.logo} str={32} /></a>
                <span className="ks-kunde-navn"><a href={profil(k.orgnr)} onClick={(e) => e.stopPropagation()}><b>{k.navn}</b></a><span className="dempet liten-tekst">{k.ansvarlig ? `Ansvarlig: ${k.ansvarlig}` : 'Ingen ansvarlig'} · {temaer ? `${temaer} temaer fulgt` : 'ingen temaer fulgt'}</span></span>
                <span className={`ks-teller${n ? ' ny' : ''}`}>{n ? `${n} ny${n === 1 ? '' : 'e'}` : saker.length ? `${saker.length} saker` : 'Ingen saker'}</span>
              </div>
              {aapen === k.orgnr && <KundeDetalj k={k} saker={saker} r={r} />}
            </li>
          );
        })}</ul>
      )}
    </div>
  );
}
function KundeDetalj({ k, saker, r }: { k: RKundeRad; saker: RSak[]; r: RTilstand }) {
  const [del, setDel] = useState<'saker' | 'temaer' | 'notater'>('saker');
  return (
    <div className="ks-kunde-detalj">
      <Segment verdi={del} sett={setDel} valg={[{ id: 'saker', navn: `Saker (${saker.length})` }, { id: 'temaer', navn: 'Saker, prosesser og nøkkelord som følges' }, { id: 'notater', navn: 'Notater' }]} />
      {del === 'saker' && (saker.length ? <ul className="ks-saker">{saker.slice(0, 8).map((s) => <SakKort key={s.id} s={s} side="ovkunder" r={r} />)}</ul> : <p className="tomt">Ingen aktuelle saker er koblet til kunden. Legg til prosesser, lover og nøkkelord under «Saker, prosesser og nøkkelord som følges».</p>)}
      {del === 'temaer' && <ProfilDetalj orgnr={k.orgnr} r={r} />}
      {del === 'notater' && <Notater nokkel={k.orgnr} />}
    </div>
  );
}

/** Oppdaterer radaren i bakgrunnen etter endringer andre steder (f.eks. ny kunde i Pitchlisten) */
export const oppfriskRadar = () => { void lastRadar(); };
