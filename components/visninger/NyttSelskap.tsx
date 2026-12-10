'use client';
// Legge til selskaper som ikke står i markedslisten (via Brønnøysund), og skjemaet for nytt møte.
import { S, api } from '@/lib/sektor';
import { useEffect, useMemo, useState } from 'react';
import { useLat, oppdaterLat } from './Innspill';
import { useKunder, mittNavn, iso } from './kunder';
import { TeamVelger, TeamFlervalg } from './Team';
import { egenNokkel, finnSelskap } from '@/lib/newbiz';
import type { KundeData, MarkedData, Selskap } from '@/lib/types';

const tittel = (t: string) => t.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());

/** Selskapene i Marked-listen pluss egne selskaper teamet har lagt til (organisasjoner o.l.). */
export function useAlleSelskaper(marked?: MarkedData | null, kunder?: KundeData | null) {
  return useMemo(() => {
    const egne: Selskap[] = Object.entries(kunder?.kunder || {}).filter(([n]) => n.startsWith('egen-'))
      .map(([nokkel, k]) => ({ nokkel, navn: k.navn || nokkel.slice(5), sektor: 'egen', egenSektor: k.sektor } as Selskap & { egenSektor?: string }));
    return [...(marked?.selskaper || []), ...egne].sort((a, b) => a.navn.localeCompare(b.navn, 'nb'));
  }, [marked, kunder]);
}

interface BrregTreff { orgnr: string; navn: string; ansatte?: number; bransje?: string; kommune?: string; iListen?: boolean }

/** Nytt selskap som ikke står i markedslisten: finn det i Brønnøysund, velg sektor, og legg det inn i markedslisten og Pitch. */
export function NyttSelskap({ start, fra, sektorer, lukk, ferdig, tilPitch = true }: { start: string; fra?: string; sektorer: MarkedData['sektorer']; lukk: () => void; ferdig?: (nokkel: string) => void; tilPitch?: boolean }) {
  const { lagre } = useKunder();
  const [sok, setSok] = useState(start);
  const [treff, setTreff] = useState<BrregTreff[] | null>(null);
  const [valgt, setValgt] = useState<BrregTreff | null>(null);
  const [sektor, setSektor] = useState('');
  const [navn, setNavn] = useState(start);
  const [jobber, setJobber] = useState(false);
  const [melding, setMelding] = useState('');
  const [finnes, setFinnes] = useState('');
  useEffect(() => {
    if (sok.trim().length < 2) { setTreff(null); return; }
    const t = setTimeout(() => {
      fetch(`${api('marked/ekstra')}?sok=${encodeURIComponent(sok.trim())}`).then((r) => r.json()).then((d) => setTreff(d.treff || [])).catch(() => setTreff([]));
    }, 350);
    return () => clearTimeout(t);
  }, [sok]);

  const leggInn = async () => {
    if (!valgt || !sektor) return;
    setJobber(true); setMelding(''); setFinnes('');
    const r = await fetch(api('marked/ekstra'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orgnr: valgt.orgnr, sektor, navn, av: mittNavn() }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setJobber(false); setMelding(d.feil || 'Kunne ikke legge til.'); setFinnes(d.finnes || ''); return; }
    oppdaterLat(api('marked'));
    if (fra) await lagre(fra, { flyttTil: d.nokkel });
    else if (tilPitch) await lagre(d.nokkel, { felt: { status: 'prospekt', fase: 'aktuell' } });
    setJobber(false); ferdig?.(d.nokkel); lukk();
  };
  const utenOrgnr = async () => {
    const t = navn.trim() || sok.trim();
    if (!t) return;
    await lagre(egenNokkel(t), { felt: { status: 'prospekt', fase: 'aktuell', navn: t } });
    ferdig?.(egenNokkel(t)); lukk();
  };

  return (
    <div className="nytt-selskap">
      <div className="nytt-selskap-hode">
        <h3>{fra ? `Legg ${start} inn i markedslisten` : 'Nytt selskap'}</h3>
        <button type="button" className="fjern" aria-label="Lukk" onClick={lukk}>×</button>
      </div>
      <p className="dempet liten-tekst">Finn selskapet i Brønnøysundregistrene. Det legges inn i markedslisten med ansatte, regnskap og ledelse, og {fra ? 'det som er lagt inn i Pitch flyttes over' : 'legges til i Pitch som prospekt'}.</p>
      <label className="velger liten bred"><span className="eyebrow">Søk på navn eller org.nr.</span><input value={sok} onChange={(e) => { setSok(e.target.value); setValgt(null); }} autoFocus /></label>
      {treff && (treff.length === 0 ? <p className="tomt">Ingen treff i Brønnøysund.</p> : (
        <ul className="brreg-treff">
          {treff.map((t) => (
            <li key={t.orgnr}>
              <button type="button" className={valgt?.orgnr === t.orgnr ? 'valgt' : ''} onClick={() => {
                if (t.iListen) { if (tilPitch && !fra) lagre(t.orgnr, { felt: { status: 'prospekt' } }); ferdig?.(t.orgnr); lukk(); return; } setValgt(t); setMelding(''); setFinnes(''); setNavn(tittel(t.navn).replace(/\s+(As|Asa)$/, '')); }}>
                <b>{t.navn}</b>
                <span className="dempet liten-tekst">{[t.orgnr, t.ansatte != null && `${t.ansatte} ansatte`, t.bransje, t.kommune].filter(Boolean).join(' · ')}{t.iListen ? ' · står i listen, klikk for å velge' : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      ))}
      {valgt && (
        <div className="nytt-selskap-valg">
          <label className="velger liten"><span className="eyebrow">Navn i listen</span><input value={navn} onChange={(e) => setNavn(e.target.value)} /></label>
          <label className="velger liten"><span className="eyebrow">Sektor</span>
            <select value={sektor} onChange={(e) => setSektor(e.target.value)}>
              <option value="">Velg sektor …</option>
              {sektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}
            </select>
          </label>
          <button type="button" className="knapp" disabled={!sektor || jobber} onClick={leggInn}>{jobber ? 'Henter fra Brønnøysund …' : 'Legg inn i markedslisten'}</button>
        </div>
      )}
      {melding && <p className="feilmelding">{melding}{finnes && <> <button type="button" className="lenkeknapp" onClick={() => { if (tilPitch && !fra) lagre(finnes, { felt: { status: 'prospekt' } }); ferdig?.(finnes); lukk(); }}>Velg selskapet som står i listen</button></>}</p>}
      {!fra && <p className="liten-tekst"><button type="button" className="lenkeknapp" onClick={utenOrgnr}>Har ikke org.nr.? Legg til «{(navn || sok).trim()}» bare i Pitch</button></p>}
    </div>
  );
}


/** Nytt møte: selskap, dato, ansvarlig hos WA og kommentar. Pitch oppdateres automatisk (fase, avtalt møte, ansvarlig). */
export function NyttMote({ nokkel, ferdig }: { nokkel?: string; ferdig?: () => void }) {
  const { data: marked } = useLat<MarkedData>(api('marked'));
  const { data: kunder, lagre, feil } = useKunder();
  const alle = useAlleSelskaper(marked, kunder);
  const [tekst, setTekst] = useState('');
  const [valgt, setValgt] = useState(nokkel || '');
  const [dato, setDato] = useState(iso(new Date()));
  const [ansvarlig, setAnsvarlig] = useState('');
  const [kommentar, setKommentar] = useState('');
  const [med, setMed] = useState<string[]>([]);
  const [lagrer, setLagrer] = useState(false);
  const [finn, setFinn] = useState(false);
  const [ok, setOk] = useState('');
  const s = alle.find((x) => x.nokkel === valgt);
  useEffect(() => { if (s && !ansvarlig && kunder?.kunder[s.nokkel]?.ansvarlig) setAnsvarlig(kunder.kunder[s.nokkel].ansvarlig!); }, [s, kunder, ansvarlig]);
  const velgTekst = (t: string) => {
    setTekst(t); setOk('');
    const x = alle.find((y) => y.navn.toLowerCase() === t.trim().toLowerCase()) || (t.trim().length >= 3 ? finnSelskap(t, alle) : undefined);
    setValgt(x?.nokkel || '');
  };
  if (!marked || !kunder) return null;
  return (
    <form className="mote-skjema" onSubmit={async (e) => {
      e.preventDefault();
      if (!valgt || !dato) return;
      setLagrer(true);
      const deltakere = [...new Set([ansvarlig, ...med].filter(Boolean))].join(', ');
      const lagret = await lagre(valgt, { mote: { dato, tema: kommentar.trim() || 'Møte', deltakere: deltakere || undefined, ansvarlig: ansvarlig || undefined, kommentar: kommentar.trim() || undefined } });
      setLagrer(false);
      // Dato, ansvarlig og hvem som var med beholdes, så det går raskt å legge inn flere møter etter hverandre
      if (lagret) { setOk(`Møtet med ${s?.navn} ${dato < iso(new Date()) ? 'er lagt inn som avholdt' : 'er lagt inn'}, og salgsoppfølgingen er oppdatert.`); setTekst(''); setValgt(nokkel || ''); setKommentar(''); ferdig?.(); }
    }}>
      {!nokkel && (
        <label className="velger liten bred">
          <span className="eyebrow">Selskap</span>
          <input list="mote-selskaper" value={s && !tekst ? s.navn : tekst} onChange={(e) => velgTekst(e.target.value)} placeholder="Skriv eller velg selskap" />
          <datalist id="mote-selskaper">{alle.map((x) => <option key={x.nokkel} value={x.navn} />)}</datalist>
          {tekst.trim().length >= 2 && (s
            ? <span className="liten-tekst dempet">Valgt: <b>{s.navn}</b></span>
            : <span className="liten-tekst">Står ikke i listen. <button type="button" className="lenkeknapp" onClick={() => setFinn(true)}>Finn «{tekst.trim()}» i Brønnøysund</button></span>)}
        </label>
      )}
      <label className="velger liten"><span className="eyebrow">Dato for møtet</span><input type="date" value={dato} onChange={(e) => setDato(e.target.value)} required /></label>
      <div className="velger liten"><span className="eyebrow">Ansvarlig hos WA</span><TeamVelger verdi={ansvarlig} sett={(v) => { setAnsvarlig(v); if (v && !med.includes(v)) setMed([...med, v]); }} /></div>
      <div className="velger liten"><span className="eyebrow">Med fra WA</span><TeamFlervalg verdi={med} sett={setMed} /></div>
      <label className="velger liten bred"><span className="eyebrow">Tema eller kommentar</span><input value={kommentar} onChange={(e) => setKommentar(e.target.value)} placeholder="Valgfritt" /></label>
      <button className="knapp" disabled={lagrer || !valgt || !dato}>{lagrer ? 'Lagrer …' : 'Legg inn møte'}</button>
      {finn && <div className="mote-finn"><NyttSelskap start={tekst.trim()} sektorer={marked.sektorer} tilPitch={false} lukk={() => setFinn(false)} ferdig={(n) => { setValgt(n); setTekst(''); }} /></div>}
      {feil && <p className="feilmelding">{feil}</p>}
      {ok && <p className="ok-melding">{ok}</p>}
    </form>
  );
}
