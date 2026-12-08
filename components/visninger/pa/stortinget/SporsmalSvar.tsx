'use client';
// Spørsmålet, begrunnelsen og statsrådens svar, hentet ved behov fra stortinget.no via /api/pa/sporsmal.
// Egen fil uten avhengighet til components/felles, så den kan brukes i ElementRad.
import { useEffect, useState } from 'react';
import type { Element } from '@/lib/types';
import { S } from '@/lib/sektor';

// ---------- Spørsmål og svar, hentet ved behov ----------
type SvarData = { sporsmal?: string; begrunnelse?: string; svar?: string; url?: string; feil?: string };
const svarLager = new Map<string, Promise<SvarData>>();
export function SporsmalSvar({ e }: { e: Element }) {
  const [d, setD] = useState<SvarData | null>(null);
  const id = e.id.split('-').pop()!;
  useEffect(() => {
    const k = `${e.type}-${id}`;
    if (!svarLager.has(k)) svarLager.set(k, fetch(`/api/${S().id === 'pa' ? 'pa/' : ''}sporsmal?id=${id}&type=${e.type}`).then((r) => r.json()).catch(() => ({ feil: 'Ingen kontakt med serveren' })));
    svarLager.get(k)!.then(setD);
  }, [e.type, id]);
  if (!d) return <p className="laster liten"><span className="spinner" /> Henter spørsmål og svar fra stortinget.no …</p>;
  if (d.feil) return <p className="advarsel">Feil ved henting: {d.feil}. <a href={e.url} target="_blank" rel="noreferrer">Les på stortinget.no</a></p>;
  return (
    <div className="sp-svar">
      {d.sporsmal && <><h4>Spørsmål</h4><Avsnitt tekst={d.sporsmal} /></>}
      {d.begrunnelse && <details><summary>Begrunnelse</summary><Avsnitt tekst={d.begrunnelse} /></details>}
      {d.svar ? <><h4>Svar{e.besvartAv ? ` fra ${e.besvartAv}` : ''}</h4><Lang tekst={d.svar} /></> : <p className="dempet">{e.type !== 'skriftlig' ? <>Svaret ble gitt muntlig i Stortinget og står i referatet fra møtet{e.besvartDato ? '' : ' når spørsmålet er besvart'}. Se <a href={e.url} target="_blank" rel="noreferrer">stortinget.no</a>.</> : e.besvartDato ? 'Svaret er ikke publisert som tekst ennå.' : 'Ikke besvart ennå.'}</p>}
      {!d.sporsmal && !d.svar && <p className="dempet">Fant ikke teksten. <a href={e.url} target="_blank" rel="noreferrer">Les på stortinget.no</a></p>}
      <p className="sp-snarveier">
        {S().id === 'pa' && e.fra && <button className="lenkeknapp" onClick={() => finnFlere({ fra: e.fra })}>Flere spørsmål fra samme representant</button>}
        {S().id === 'pa' && e.temaer[0] && <button className="lenkeknapp" onClick={() => finnFlere({ tema: e.temaer[0] })}>Flere spørsmål om samme tema</button>}
        <a className="lenkeknapp" href={e.url} target="_blank" rel="noreferrer">På stortinget.no ↗</a>
      </p>
    </div>
  );
}
/** Går til Spørsmål-fanen (om nødvendig) og filtrerer på representanten eller temaet. */
function finnFlere(detail: { fra?: string; tema?: string }) {
  const send = () => window.dispatchEvent(new CustomEvent('sp-filter', { detail }));
  if (location.hash.startsWith('#stortinget/sporsmal')) send();
  else { location.hash = 'stortinget/sporsmal'; setTimeout(send, 400); }
}
const Avsnitt = ({ tekst }: { tekst: string }) => <>{tekst.split(/\n{2,}/).map((a, i) => <p key={i}>{a}</p>)}</>;
function Lang({ tekst }: { tekst: string }) {
  const [alt, setAlt] = useState(false);
  const lang = tekst.length > 1400;
  return <>
    <Avsnitt tekst={alt || !lang ? tekst : `${tekst.slice(0, 1200).replace(/\s\S*$/, '')} …`} />
    {lang && <button className="lenkeknapp" onClick={() => setAlt(!alt)}>{alt ? 'Vis mindre' : 'Les hele svaret'}</button>}
  </>;
}

