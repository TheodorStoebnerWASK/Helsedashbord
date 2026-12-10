'use client';
// Registrering fra hvor som helst i dashbordet (WA Helse, WA Maritim, WA Kritisk infrastruktur): nytt møte, nytt selskap og nytt prospekt.
// Skjemaene søker alltid i selskapsregisteret først (ingen dubletter), og kan opprette et selskap underveis
// uten at man mister det man har fylt inn. Alt lagres i de eksisterende kundedataene.
import { S, api } from '@/lib/sektor';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useLat, oppdaterLat } from '../Innspill';
import { useAlleSelskaper } from '../NyttSelskap';
import { useKunder, iso, STATUS_NAVN, STATUS_FARGE } from '../kunder';
import { TeamVelger, TeamFlervalg } from '../Team';
import { egenNokkel } from '@/lib/newbiz';
import type { KundeStatus, MarkedData, PitchFase, Selskap } from '@/lib/types';
import { FASER_SALG, faseNavn, STATUSER, useMeg, apneProfil, type RegValg } from './felles';

const norm = (t?: string) => (t || '').toLowerCase().normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9æøå]+/g, ' ').replace(/\b(as|asa|nuf|sa|ab|gmbh|norge|norway|norsk|norden|nordic|scandinavia)\b/g, ' ').replace(/\s+/g, ' ').trim();
const tittel = (t: string) => t.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase()).replace(/\s+(As|Asa)$/, '');

interface BrregTreff { orgnr: string; navn: string; ansatte?: number; bransje?: string; kommune?: string; iListen?: boolean }
/** Valgt selskap: et som finnes i registeret, et fra Brønnøysund, eller et nytt uten org.nr. */
export type SelskapValg = { nokkel: string } | { brreg: BrregTreff } | { egen: string };

/** Mest like selskaper i registeret: navn som starter likt først, deretter navn som inneholder søket. */
function finnIRegisteret(alle: Selskap[], q: string) {
  const n = norm(q);
  if (n.length < 2) return [];
  const ut = alle.map((s) => {
    const sn = norm(s.navn);
    const r = sn === n ? 0 : sn.startsWith(n) ? 1 : sn.includes(n) ? 2 : n.includes(sn) && sn.length >= 3 ? 3 : (s.orgnr && q.replace(/\s/g, '') === s.orgnr) ? 0 : 9;
    return { s, r };
  }).filter((x) => x.r < 9).sort((a, b) => a.r - b.r || a.s.navn.localeCompare(b.s.navn, 'nb'));
  return ut.slice(0, 8).map((x) => x.s);
}

/** Søk i registeret og i Brønnøysund. Registeret vises alltid først, så man velger det som finnes. */
export function SelskapSok({ alle, valgt, velg, start = '', autoFocus }: { alle: Selskap[]; valgt?: SelskapValg | null; velg: (v: SelskapValg | null) => void; start?: string; autoFocus?: boolean }) {
  const { data: kunder } = useKunder();
  const [q, setQ] = useState(start);
  const [brreg, setBrreg] = useState<BrregTreff[] | null>(null);
  const treff = useMemo(() => finnIRegisteret(alle, q), [alle, q]);
  useEffect(() => {
    if (q.trim().length < 3) { setBrreg(null); return; }
    const t = setTimeout(() => {
      fetch(`${api('marked/ekstra')}?sok=${encodeURIComponent(q.trim())}`).then((r) => r.json()).then((d) => setBrreg(d.treff || [])).catch(() => setBrreg([]));
    }, 400);
    return () => clearTimeout(t);
  }, [q]);
  const navnPaValgt = valgt ? ('nokkel' in valgt ? alle.find((s) => s.nokkel === valgt.nokkel)?.navn || valgt.nokkel : 'brreg' in valgt ? tittel(valgt.brreg.navn) : valgt.egen) : '';

  if (valgt) {
    return (
      <div className="reg-valgt">
        <span><b>{navnPaValgt}</b> <span className="dempet liten-tekst">{'nokkel' in valgt ? 'i registeret' : 'brreg' in valgt ? `nytt fra Brønnøysund (${valgt.brreg.orgnr})` : 'nytt, uten org.nr.'}</span></span>
        <button type="button" className="lenkeknapp" onClick={() => velg(null)}>Bytt selskap</button>
      </div>
    );
  }
  const iRegisteret = new Set(alle.map((s) => s.orgnr).filter(Boolean));
  const nyeBrreg = (brreg || []).filter((t) => !iRegisteret.has(t.orgnr));
  const status = (s: Selskap) => kunder?.kunder[s.nokkel]?.status;
  return (
    <div className="reg-sok">
      <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Skriv selskapsnavn eller org.nr." autoFocus={autoFocus} aria-label="Søk etter selskap" />
      {q.trim().length >= 2 && (
        <ul className="reg-treff">
          {treff.map((s) => (
            <li key={s.nokkel}><button type="button" onClick={() => velg({ nokkel: s.nokkel })}>
              <b>{s.navn}</b>
              <span className="dempet liten-tekst">{status(s) ? <span className="status-merke" style={{ ['--sf' as string]: STATUS_FARGE[status(s)!] }}>{STATUS_NAVN[status(s)!]}</span> : 'I registeret'}</span>
            </button></li>
          ))}
          {nyeBrreg.slice(0, 6).map((t) => (
            <li key={t.orgnr}><button type="button" onClick={() => velg({ brreg: t })}>
              <span>{tittel(t.navn)}</span>
              <span className="dempet liten-tekst">Brønnøysund · {[t.orgnr, t.ansatte != null && `${t.ansatte} ansatte`, t.kommune].filter(Boolean).join(' · ')}</span>
            </button></li>
          ))}
          {brreg === null && q.trim().length >= 3 && <li className="dempet liten-tekst">Søker i Brønnøysund …</li>}
          <li><button type="button" className="reg-ny" onClick={() => velg({ egen: q.trim() })}>
            <span>+ Opprett «{q.trim()}» uten org.nr.</span><span className="dempet liten-tekst">For organisasjoner eller selskaper som ikke finnes i Brønnøysund</span>
          </button></li>
        </ul>
      )}
    </div>
  );
}

/** Oppretter selskapet i registeret ved behov og gir nøkkelen tilbake. */
export async function opprettSelskap(valg: SelskapValg, sektor: string, navn: string, sektorNavn: string, lagre: ReturnType<typeof useKunder>['lagre'], av: string): Promise<{ nokkel?: string; feil?: string }> {
  if ('nokkel' in valg) return { nokkel: valg.nokkel };
  if ('brreg' in valg) {
    const r = await fetch(api('marked/ekstra'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orgnr: valg.brreg.orgnr, sektor, navn, av }) });
    const d = await r.json().catch(() => ({}));
    if (r.status === 409 && d.finnes) return { nokkel: d.finnes };
    if (!r.ok) return { feil: d.feil || 'Kunne ikke hente selskapet fra Brønnøysund.' };
    oppdaterLat(api('marked'));
    return { nokkel: d.nokkel };
  }
  const nokkel = egenNokkel(navn || valg.egen);
  if (nokkel === 'egen-') return { feil: 'Skriv inn et navn.' };
  const ok = await lagre(nokkel, { felt: { navn: navn || valg.egen, sektor: sektorNavn || undefined, iRegisteret: true } });
  return ok ? { nokkel } : { feil: 'Kunne ikke lagre selskapet.' };
}

/** Sektor og navn for et selskap som opprettes (bare når det ikke finnes i registeret fra før). */
function NyttSelskapFelt({ valg, marked, navn, setNavn, sektor, setSektor }: { valg: SelskapValg; marked: MarkedData; navn: string; setNavn: (v: string) => void; sektor: string; setSektor: (v: string) => void }) {
  if ('nokkel' in valg) return null;
  return (
    <div className="reg-rad">
      <label className="velger liten"><span className="eyebrow">Navn</span><input value={navn} onChange={(e) => setNavn(e.target.value)} /></label>
      <label className="velger liten"><span className="eyebrow">Sektor{'brreg' in valg ? '' : ' (valgfritt)'}</span>
        <select value={sektor} onChange={(e) => setSektor(e.target.value)}>
          <option value="">Velg sektor …</option>
          {marked.sektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}
        </select>
      </label>
    </div>
  );
}

function Felt({ etikett, children, bred }: { etikett: string; children: ReactNode; bred?: boolean }) {
  return <label className={`velger liten${bred ? ' bred' : ''}`}><span className="eyebrow">{etikett}</span>{children}</label>;
}

/** Hvem er du? Vises når dashbordet ikke vet hvem som registrerer. */
export function HvemErDu({ kort }: { kort?: boolean }) {
  const [meg, settMeg] = useMeg();
  if (meg && kort) return null;
  return (
    <div className="velger liten">
      <span className="eyebrow">{meg ? 'Registreres av' : 'Hvem er du? (huskes på denne maskinen)'}</span>
      <TeamVelger verdi={meg?.navn} sett={(v) => settMeg(v)} />
    </div>
  );
}

// ---------------------------------------------------------------------------------------------------------
// Nytt møte
// ---------------------------------------------------------------------------------------------------------
export function MoteSkjema({ nokkel, lukk }: { nokkel?: string; lukk?: () => void }) {
  const { data: marked } = useLat<MarkedData>(api('marked'));
  const { data: kunder, lagre, feil } = useKunder();
  const alle = useAlleSelskaper(marked, kunder);
  const [meg] = useMeg();
  const [valg, setValg] = useState<SelskapValg | null>(nokkel ? { nokkel } : null);
  const [navn, setNavn] = useState('');
  const [sektor, setSektor] = useState('');
  const [dato, setDato] = useState(iso(new Date()));
  const [tid, setTid] = useState('');
  const [med, setMed] = useState<string[]>([]);
  const [booket, setBooket] = useState('');
  const [eksterne, setEksterne] = useState('');
  const [tema, setTema] = useState('');
  const [neste, setNeste] = useState('');
  const [lagrer, setLagrer] = useState(false);
  const [melding, setMelding] = useState('');
  const [ok, setOk] = useState<{ tekst: string; nokkel: string } | null>(null);
  // Den som registrerer, er forhåndsvalgt som deltaker og som den som booket (kan endres)
  useEffect(() => { if (meg) { setMed((m) => (m.length ? m : [meg.navn])); setBooket((b) => b || meg.navn); } }, [meg]);
  useEffect(() => { if (valg && !('nokkel' in valg)) { setNavn('brreg' in valg ? tittel(valg.brreg.navn) : valg.egen); } }, [valg]);
  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  const fremtid = dato >= iso(new Date());
  const trengerSektor = !!valg && 'brreg' in valg && !sektor;

  return (
    <form className="reg-skjema" onSubmit={async (e) => {
      e.preventDefault();
      if (!valg || !dato || trengerSektor) return;
      setLagrer(true); setMelding('');
      const av = meg?.navn || booket || 'Ukjent';
      const s = await opprettSelskap(valg, sektor, navn.trim(), marked.sektorer.find((x) => x.id === sektor)?.navn || '', lagre, av);
      if (!s.nokkel) { setLagrer(false); setMelding(s.feil || 'Kunne ikke lagre.'); return; }
      const deltakere = [...new Set([...med].filter(Boolean))].join(', ');
      const lagret = await lagre(s.nokkel, { mote: { dato, tid: tid || undefined, tema: tema.trim() || 'Møte', deltakere: deltakere || undefined, ansvarlig: booket || undefined, eksterne: eksterne.trim() || undefined, nesteSteg: neste.trim() || undefined } });
      setLagrer(false);
      if (!lagret) return;
      const selskapNavn = alle.find((x) => x.nokkel === s.nokkel)?.navn || navn || s.nokkel;
      setOk({ tekst: `Møtet med ${selskapNavn} ${datoTekst(dato)} er registrert${fremtid ? '' : ' som avholdt'}. Det vises på forsiden, under Møter og i selskapsprofilen.`, nokkel: s.nokkel });
      setTema(''); setNeste(''); setEksterne(''); setTid('');
      if (!nokkel) setValg(null);
    }}>
      {ok && (
        <div className="ok-melding">
          <p>{ok.tekst}</p>
          <p><button type="button" className="lenkeknapp" onClick={() => { apneProfil(ok.nokkel); lukk?.(); }}>Åpne selskapsprofilen</button> · <button type="button" className="lenkeknapp" onClick={() => setOk(null)}>Registrer et møte til</button></p>
        </div>
      )}
      {!ok && <>
        {!nokkel && (
          <div className="velger liten bred"><span className="eyebrow">Selskap</span>
            <SelskapSok alle={alle} valgt={valg} velg={setValg} autoFocus />
          </div>
        )}
        {valg && <NyttSelskapFelt valg={valg} marked={marked} navn={navn} setNavn={setNavn} sektor={sektor} setSektor={setSektor} />}
        <div className="reg-rad">
          <Felt etikett="Dato"><input type="date" value={dato} onChange={(e) => setDato(e.target.value)} required /></Felt>
          <Felt etikett="Klokkeslett (valgfritt)"><input type="time" value={tid} onChange={(e) => setTid(e.target.value)} /></Felt>
        </div>
        <div className="velger liten"><span className="eyebrow">Deltakere fra WA</span><TeamFlervalg verdi={med} sett={setMed} /></div>
        <div className="velger liten"><span className="eyebrow">Booket av</span><TeamVelger verdi={booket} sett={setBooket} /></div>
        <Felt etikett="Deltakere fra selskapet (valgfritt)" bred><input value={eksterne} onChange={(e) => setEksterne(e.target.value)} placeholder="For eksempel «Kari Nordmann, kommunikasjonssjef»" /></Felt>
        <Felt etikett="Hva møtet gjelder (valgfritt)" bred><input value={tema} onChange={(e) => setTema(e.target.value)} placeholder="For eksempel «Strategi før Beslutningsforum»" /></Felt>
        <Felt etikett="Neste steg (valgfritt)" bred><input value={neste} onChange={(e) => setNeste(e.target.value)} placeholder={fremtid ? 'For eksempel «Sende agenda uken før»' : 'For eksempel «Sende tilbud innen 15. januar»'} /></Felt>
        <div className="reg-handling">
          <button className="knapp" disabled={lagrer || !valg || !dato || trengerSektor}>{lagrer ? 'Lagrer …' : fremtid ? 'Registrer møtet' : 'Registrer avholdt møte'}</button>
          {trengerSektor && <span className="dempet liten-tekst">Velg sektor for det nye selskapet.</span>}
        </div>
        <p className="dempet liten-tekst">Møtet lagres i {S().navn} og knyttes til selskapet og rådgiverne. Det sendes ingen kalenderinvitasjon. Et nytt møte setter fasen til «Møte avtalt» eller «Møte avholdt», men endrer aldri kundestatus eller en fase som har kommet lenger (som «Tilbud sendt»).</p>
        {(melding || feil) && <p className="feilmelding">{melding || feil}</p>}
      </>}
    </form>
  );
}
const datoTekst = (d: string) => new Date(d + 'T12:00').toLocaleDateString('nb-NO', { weekday: 'long', day: 'numeric', month: 'long' });

// ---------------------------------------------------------------------------------------------------------
// Legg til selskap / Legg til prospekt
// ---------------------------------------------------------------------------------------------------------
export function SelskapSkjema({ modus, nokkel, start, lukk }: { modus: 'selskap' | 'prospekt'; nokkel?: string; start?: string; lukk?: () => void }) {
  const { data: marked } = useLat<MarkedData>(api('marked'));
  const { data: kunder, lagre, feil } = useKunder();
  const alle = useAlleSelskaper(marked, kunder);
  const [meg] = useMeg();
  const [valg, setValg] = useState<SelskapValg | null>(nokkel ? { nokkel } : null);
  const [navn, setNavn] = useState('');
  const [sektor, setSektor] = useState('');
  const [status, setStatus] = useState<KundeStatus | ''>(modus === 'prospekt' ? 'prospekt' : '');
  const [fase, setFase] = useState<PitchFase | ''>(modus === 'prospekt' ? 'aktuell' : '');
  const [ansvarlig, setAnsvarlig] = useState('');
  const [neste, setNeste] = useState('');
  const [nesteDato, setNesteDato] = useState('');
  const [kontakt, setKontakt] = useState({ navn: '', rolle: '', epost: '', mobil: '' });
  const [visKontakt, setVisKontakt] = useState(false);
  const [lagrer, setLagrer] = useState(false);
  const [melding, setMelding] = useState('');
  const [ok, setOk] = useState<{ tekst: string; nokkel: string } | null>(null);
  const k = valg && 'nokkel' in valg ? kunder?.kunder[valg.nokkel] : undefined;
  // Et selskap som finnes: start med det som er registrert, så ingenting overskrives ved et uhell
  useEffect(() => {
    if (!valg) return;
    if ('nokkel' in valg) {
      setStatus(k?.status || (modus === 'prospekt' ? 'prospekt' : ''));
      setFase(k?.fase || (modus === 'prospekt' ? 'aktuell' : ''));
      setAnsvarlig(k?.ansvarlig || (modus === 'prospekt' ? meg?.navn || '' : ''));
      setNeste(k?.nesteSteg || ''); setNesteDato(k?.nesteDato || '');
    } else {
      setNavn('brreg' in valg ? tittel(valg.brreg.navn) : valg.egen);
      setAnsvarlig((a) => a || meg?.navn || '');
    }
  }, [valg]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  const finnes = !!valg && 'nokkel' in valg;
  const trengerSektor = !!valg && 'brreg' in valg && !sektor;

  return (
    <form className="reg-skjema" onSubmit={async (e) => {
      e.preventDefault();
      if (!valg || trengerSektor) return;
      setLagrer(true); setMelding('');
      const av = meg?.navn || 'Ukjent';
      const s = await opprettSelskap(valg, sektor, navn.trim(), marked.sektorer.find((x) => x.id === sektor)?.navn || '', lagre, av);
      if (!s.nokkel) { setLagrer(false); setMelding(s.feil || 'Kunne ikke lagre.'); return; }
      const ki = kunder.kunder[s.nokkel];
      // Bare felt som er endret sendes, så det andre har registrert, står urørt
      const felt: Record<string, string> = {};
      if (status !== (ki?.status || '')) felt.status = status;
      if (fase !== (ki?.fase || '')) felt.fase = fase;
      if (ansvarlig !== (ki?.ansvarlig || '')) felt.ansvarlig = ansvarlig;
      if (neste.trim() !== (ki?.nesteSteg || '')) felt.nesteSteg = neste.trim();
      if (nesteDato !== (ki?.nesteDato || '')) felt.nesteDato = nesteDato;
      const harKontakt = kontakt.navn.trim().length > 0;
      const lagret = Object.keys(felt).length || harKontakt
        ? await lagre(s.nokkel, { felt: felt as never, ...(harKontakt ? { kontaktperson: { navn: kontakt.navn.trim(), rolle: kontakt.rolle.trim() || undefined, epost: kontakt.epost.trim() || undefined, mobil: kontakt.mobil.trim() || undefined } } : {}) })
        : true;
      setLagrer(false);
      if (!lagret) return;
      const sn = alle.find((x) => x.nokkel === s.nokkel)?.navn || navn || s.nokkel;
      setOk({ nokkel: s.nokkel, tekst: modus === 'prospekt' ? `${sn} er lagt til i salgsoppfølgingen${fase ? ` med fasen «${faseNavn(fase as PitchFase)}»` : ''}.` : finnes ? `${sn} er oppdatert.` : `${sn} er lagt til i selskapsregisteret.` });
    }}>
      {ok ? (
        <div className="ok-melding">
          <p>{ok.tekst}</p>
          <p><button type="button" className="lenkeknapp" onClick={() => { apneProfil(ok.nokkel); lukk?.(); }}>Åpne selskapsprofilen</button> · <button type="button" className="lenkeknapp" onClick={() => { setOk(null); setValg(null); setKontakt({ navn: '', rolle: '', epost: '', mobil: '' }); setVisKontakt(false); }}>Legg til et til</button></p>
        </div>
      ) : <>
        {!nokkel && (
          <div className="velger liten bred"><span className="eyebrow">Selskap</span>
            <SelskapSok alle={alle} valgt={valg} velg={setValg} start={start} autoFocus />
            {!valg && <p className="dempet liten-tekst">Vi søker først i registeret, så samme selskap ikke legges inn to ganger. Finnes det ikke, kan du hente det fra Brønnøysund eller opprette det uten org.nr.</p>}
          </div>
        )}
        {valg && finnes && modus === 'selskap' && (
          <p className="liten-tekst">Selskapet finnes allerede i registeret. <button type="button" className="lenkeknapp" onClick={() => { apneProfil((valg as { nokkel: string }).nokkel); lukk?.(); }}>Åpne profilen</button>, eller endre feltene under.</p>
        )}
        {valg && <>
          <NyttSelskapFelt valg={valg} marked={marked} navn={navn} setNavn={setNavn} sektor={sektor} setSektor={setSektor} />
          <div className="reg-rad">
            <Felt etikett="Kundestatus">
              <select value={status} onChange={(e) => setStatus(e.target.value as KundeStatus | '')}>
                {STATUSER.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}
              </select>
            </Felt>
            <Felt etikett="Salgsfase">
              <select value={fase} onChange={(e) => setFase(e.target.value as PitchFase | '')}>
                <option value="">{modus === 'prospekt' ? 'Ikke satt' : 'Ikke i salgsoppfølging'}</option>
                {[...FASER_SALG, ...(fase && !FASER_SALG.includes(fase) ? [fase] : [])].map((x) => <option key={x} value={x}>{faseNavn(x)}</option>)}
              </select>
            </Felt>
          </div>
          <div className="velger liten"><span className="eyebrow">Ansvarlig rådgiver</span><TeamVelger verdi={ansvarlig} sett={setAnsvarlig} /></div>
          <div className="reg-rad">
            <Felt etikett="Neste steg (valgfritt)" bred><input value={neste} onChange={(e) => setNeste(e.target.value)} placeholder="For eksempel «Ringe kommunikasjonssjefen»" /></Felt>
            <Felt etikett="Følg opp innen (valgfritt)"><input type="date" value={nesteDato} onChange={(e) => setNesteDato(e.target.value)} /></Felt>
          </div>
          <div className="reg-snarvei">{[['1 uke', 7], ['2 uker', 14], ['1 måned', 30]].map(([t, n]) => <button key={t} type="button" className="lenkeknapp" onClick={() => setNesteDato(iso(new Date(Date.now() + (n as number) * 864e5)))}>Om {t}</button>)}</div>
          {!visKontakt ? <p><button type="button" className="lenkeknapp" onClick={() => setVisKontakt(true)}>+ Kontaktperson (valgfritt)</button></p> : (
            <div className="reg-rad">
              <Felt etikett="Kontaktperson"><input value={kontakt.navn} onChange={(e) => setKontakt({ ...kontakt, navn: e.target.value })} placeholder="Navn" /></Felt>
              <Felt etikett="Stilling"><input value={kontakt.rolle} onChange={(e) => setKontakt({ ...kontakt, rolle: e.target.value })} /></Felt>
              <Felt etikett="E-post"><input type="email" value={kontakt.epost} onChange={(e) => setKontakt({ ...kontakt, epost: e.target.value })} /></Felt>
              <Felt etikett="Telefon"><input value={kontakt.mobil} onChange={(e) => setKontakt({ ...kontakt, mobil: e.target.value })} /></Felt>
            </div>
          )}
          <div className="reg-handling">
            <button className="knapp" disabled={lagrer || trengerSektor}>{lagrer ? 'Lagrer …' : modus === 'prospekt' ? 'Legg til prospekt' : finnes ? 'Lagre endringene' : 'Legg til selskap'}</button>
            {trengerSektor && <span className="dempet liten-tekst">Velg sektor for selskapet fra Brønnøysund.</span>}
          </div>
          <p className="dempet liten-tekst">Bare selskapet er obligatorisk. Resten kan du fylle ut senere i selskapsprofilen.</p>
        </>}
        {(melding || feil) && <p className="feilmelding">{melding || feil}</p>}
      </>}
    </form>
  );
}

const TITLER: Record<RegValg['type'], string> = { mote: 'Nytt møte', selskap: 'Legg til selskap', prospekt: 'Legg til prospekt' };

/** Panelet som åpnes fra snarveiene. Ligger i Dashboard for WA Helse, så det virker på alle sider. */
export function Registreringer() {
  const [v, setV] = useState<RegValg | null>(null);
  useEffect(() => {
    const f = (e: Event) => setV((e as CustomEvent<RegValg>).detail);
    window.addEventListener('ks-registrer', f);
    return () => window.removeEventListener('ks-registrer', f);
  }, []);
  useEffect(() => {
    if (!v) return;
    const esc = (e: KeyboardEvent) => { if (e.key === 'Escape') setV(null); };
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [v]);
  if (!v) return null;
  const lukk = () => setV(null);
  return (
    <div className="panel-bakgrunn" onClick={lukk}>
      <aside className="panel reg-panel" role="dialog" aria-label={TITLER[v.type]} onClick={(e) => e.stopPropagation()}>
        <button className="panel-lukk" onClick={lukk} aria-label="Lukk">×</button>
        <h2 className="reg-tittel">{TITLER[v.type]}</h2>
        <HvemErDu kort />
        {v.type === 'mote' ? <MoteSkjema key={JSON.stringify(v)} nokkel={v.nokkel} lukk={lukk} /> : <SelskapSkjema key={JSON.stringify(v)} modus={v.type} nokkel={v.nokkel} start={v.navn} lukk={lukk} />}
      </aside>
    </div>
  );
}

/** Snarveiene øverst til høyre: + Nytt møte, + Legg til selskap og Min oversikt. */
export function Snarveier() {
  const [meg] = useMeg();
  const ap = (t: RegValg['type']) => () => window.dispatchEvent(new CustomEvent<RegValg>('ks-registrer', { detail: { type: t } }));
  return (
    <div className="snarveier" aria-label="Snarveier">
      <button className="snarvei hoved" onClick={ap('mote')}>+ Nytt møte</button>
      <button className="snarvei" onClick={ap('selskap')}>+ Legg til selskap</button>
      <a className="snarvei" href={meg ? `#kunder/mitt/${meg.id}` : '#kunder/mitt'}>Min oversikt</a>
    </div>
  );
}
