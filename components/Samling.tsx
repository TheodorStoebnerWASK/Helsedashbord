'use client';
// «Presentasjon»: samle flere grafer og last ned som én PowerPoint med WA-forside.
import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { S } from '@/lib/sektor';
import { lagPowerPoint, type GrafSpec } from '@/lib/graf';

interface Ctx {
  specs: GrafSpec[];
  leggTil: (s: GrafSpec) => void;
  fjern: (id: string) => void;
  tom: () => void;
  har: (id: string) => boolean;
}
const SamlingCtx = createContext<Ctx | null>(null);
const NOKKEL = () => (S().id === 'helse' ? 'wa-helse-samling' : `wa-${S().id}-samling`);

export function SamlingProvider({ children }: { children: ReactNode }) {
  const [specs, setSpecs] = useState<GrafSpec[]>([]);
  useEffect(() => {
    try {
      const s = localStorage.getItem(NOKKEL());
      if (s) setSpecs(JSON.parse(s));
    } catch {}
  }, []);
  const lagre = (s: GrafSpec[]) => {
    setSpecs(s);
    try { localStorage.setItem(NOKKEL(), JSON.stringify(s)); } catch {}
  };
  const ctx: Ctx = {
    specs,
    leggTil: (s) => lagre([...specs.filter((x) => x.id !== s.id), s]),
    fjern: (id) => lagre(specs.filter((x) => x.id !== id)),
    tom: () => lagre([]),
    har: (id) => specs.some((x) => x.id === id),
  };
  return <SamlingCtx.Provider value={ctx}>{children}</SamlingCtx.Provider>;
}

export const useSamling = () => useContext(SamlingCtx)!;

export function SamlingKnapp({ kompakt }: { kompakt?: boolean } = {}) {
  const { specs, fjern, tom } = useSamling();
  const [apen, setApen] = useState(false);
  const [jobber, setJobber] = useState(false);
  const [navn, setNavn] = useState(S().id === 'helse' ? 'Helsepolitisk oversikt' : `${S().navn.replace('WA ', '')}: politisk oversikt`);
  return (
    <div className="samling">
      {kompakt ? (
        <button className="samling-kompakt" onClick={() => setApen(!apen)} aria-expanded={apen} title="Presentasjon: grafer samlet til PowerPoint" aria-label={`Presentasjon, ${specs.length} grafer`}>
          <svg width="16" height="14" viewBox="0 0 16 14" aria-hidden><rect x="1" y="1" width="14" height="9" fill="none" stroke="currentColor" strokeWidth="1.3" /><path d="M8 10v3M5 13h6" stroke="currentColor" strokeWidth="1.3" /></svg>
          {specs.length > 0 && <span className="teller">{specs.length}</span>}
        </button>
      ) : (
        <button className="knapp knapp-lys" onClick={() => setApen(!apen)} aria-expanded={apen}>
          Presentasjon <span className="teller">{specs.length}</span>
        </button>
      )}
      {apen && (
        <div className="samling-panel" role="dialog" aria-label="Presentasjon">
          <div className="samling-topp">
            <strong>Grafer i presentasjonen</strong>
            <button className="lenkeknapp" onClick={() => setApen(false)}>Lukk</button>
          </div>
          {specs.length === 0 ? (
            <p className="dempet">Trykk «+ Presentasjon» på en graf for å legge den til. Alle grafene lastes ned som én PowerPoint med redigerbare grafer.</p>
          ) : (
            <>
              <ol className="samling-liste">
                {specs.map((s) => (
                  <li key={s.id}>
                    <span>{s.tittel}</span>
                    <button className="lenkeknapp" onClick={() => fjern(s.id)}>Fjern</button>
                  </li>
                ))}
              </ol>
              <label className="felt">
                <span>Tittel på forsiden</span>
                <input value={navn} onChange={(e) => setNavn(e.target.value)} />
              </label>
              <div className="rad">
                <button
                  className="knapp"
                  disabled={jobber}
                  onClick={async () => { setJobber(true); try { await lagPowerPoint(specs, navn, true); } finally { setJobber(false); } }}
                >
                  {jobber ? 'Lager …' : 'Last ned PowerPoint'}
                </button>
                <button className="lenkeknapp" onClick={tom}>Tøm</button>
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}
