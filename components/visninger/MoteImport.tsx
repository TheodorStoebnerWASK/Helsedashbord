'use client';
// Legg inn flere møter fra en lenke (#motimport=…). Møtene ligger bare i lenken (delen etter # sendes aldri til
// serveren og lagres ikke i repoet). Dashbordet viser møtene, hopper over dem som allerede finnes (samme selskap og
// dato), og lagrer resten med den vanlige lagringen etter at brukeren har bekreftet.
import { useState } from 'react';
import { useKunder, ukedag } from './kunder';
import { datoKort } from '@/lib/analyse';

interface ImportMote { n: string; s: string; d: string; a?: string; p?: string; t?: string }
const START = typeof window !== 'undefined' ? window.location.hash : '';

function les(): ImportMote[] {
  const m = /^#motimport=([A-Za-z0-9_-]+)/.exec(START);
  if (!m) return [];
  try {
    const json = decodeURIComponent(escape(atob(m[1].replace(/-/g, '+').replace(/_/g, '/'))));
    const liste = JSON.parse(json);
    return (Array.isArray(liste) ? liste : []).filter((x: ImportMote) => /^(\d{9}|egen-[\w-]+)$/.test(x?.n) && /^\d{4}-\d{2}-\d{2}$/.test(x?.d)).slice(0, 50);
  } catch { return []; }
}

export function MoteImport() {
  const [moter] = useState(les);
  const { data, lagre, feil } = useKunder();
  const [status, setStatus] = useState<Record<number, 'ok' | 'feil'>>({});
  const [lagrer, setLagrer] = useState(false);
  const [lukket, setLukket] = useState(false);
  if (!moter.length || lukket) return null;
  const finnes = (m: ImportMote) => !!data?.kunder[m.n]?.moter?.some((x) => x.dato === m.d);
  const nye = moter.map((m, i) => ({ m, i })).filter(({ m, i }) => !finnes(m) && !status[i]);
  const ferdig = Object.keys(status).length > 0 && nye.length === 0;
  const lukk = () => { setLukket(true); history.replaceState(null, '', '#oversikt/sammendrag'); window.dispatchEvent(new HashChangeEvent('hashchange')); };

  return (
    <div className="mote-import" role="dialog" aria-label="Legg inn møter">
      <div className="mote-import-boks">
        <p className="eyebrow">Legg inn møter</p>
        <h2>{ferdig ? 'Møtene er lagt inn' : `${moter.length} møter klare til å legges inn`}</h2>
        {!data ? <p className="laster"><span className="spinner" /> Laster kundedataene …</p> : (
          <ul className="forside-moter">
            {moter.map((m, i) => (
              <li key={i}>
                <span className="mote-tid">{ukedag(m.d)} {datoKort(m.d)}</span>
                <span>{status[i] === 'ok' ? '✓' : status[i] === 'feil' ? '!' : finnes(m) ? '·' : ''}</span>
                <span className="forside-mote-tekst">
                  <b>{m.s}</b>
                  <span className="dempet liten-tekst">{[m.t, m.a ? `ansvarlig ${m.a}` : '', m.p ? `med: ${m.p}` : ''].filter(Boolean).join(' · ')}{finnes(m) && !status[i] ? ' · finnes allerede, hoppes over' : ''}{status[i] === 'feil' ? ' · ble ikke lagret' : ''}</span>
                </span>
              </li>
            ))}
          </ul>
        )}
        {feil && <p className="feilmelding">{feil}</p>}
        <div className="mote-import-knapper">
          {!ferdig && <button className="knapp" disabled={!data || lagrer || nye.length === 0} onClick={async () => {
            setLagrer(true);
            for (const { m, i } of nye) {
              const ok = await lagre(m.n, { mote: { dato: m.d, tema: m.t || 'Møte', ansvarlig: m.a, deltakere: m.p } });
              setStatus((s) => ({ ...s, [i]: ok ? 'ok' : 'feil' }));
            }
            setLagrer(false);
          }}>{lagrer ? 'Legger inn …' : `Legg inn ${nye.length} ${nye.length === 1 ? 'møte' : 'møter'}`}</button>}
          <button className="knapp knapp--stille" onClick={lukk}>{ferdig ? 'Ferdig' : 'Avbryt'}</button>
        </div>
        <p className="dempet liten-tekst">Møter bakover i tid lagres som avholdt og oppdaterer siste kontakt. Ansvarlig og kommentar som allerede er satt på selskapet, endres ikke.</p>
      </div>
    </div>
  );
}
