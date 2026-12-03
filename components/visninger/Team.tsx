'use client';
// Teamet hos WA: runde bilder og velger for ansvarlig .
import { team, finnTeam } from '@/lib/team';

/** Rundt bilde av en i teamet. Ukjente navn får initialer. */
export function Avatar({ navn, str = 26 }: { navn?: string; str?: number }) {
  const p = finnTeam(navn);
  if (p?.bilde) return <img className="avatar" src={`/team/${p.id}.jpg`} alt={p.navn} title={p.fullt} width={str} height={str} />;
  return <span className="avatar tom" style={{ width: str, height: str, fontSize: str * 0.4 }} title={navn}>{(navn || '?').slice(0, 2)}</span>;
}

/** Velg ansvarlig hos WA: ett hode per person, klikk for å velge eller fjerne. */
export function TeamVelger({ verdi, sett }: { verdi?: string; sett: (v: string) => void }) {
  const valgt = finnTeam(verdi);
  return (
    <div className="teamvelger" role="radiogroup" aria-label="Ansvarlig hos WA">
      {team().map((p) => (
        <button key={p.id} type="button" role="radio" aria-checked={valgt?.id === p.id} className={valgt?.id === p.id ? 'valgt' : ''} title={p.fullt}
          onClick={() => sett(valgt?.id === p.id ? '' : p.navn)}>
          {p.bilde ? <img src={`/team/${p.id}.jpg`} alt="" width={28} height={28} /> : <span className="avatar tom" style={{ width: 28, height: 28, fontSize: 11 }}>{p.navn.slice(0, 2)}</span>}
        </button>
      ))}
      <span className="teamvelger-navn">{valgt?.navn || verdi ? <b>{valgt?.navn || verdi}</b> : <span className="dempet">Ingen</span>}</span>
    </div>
  );
}


/** Flere fra teamet (hvem som var med på møtet). Lagres som navn skilt med komma. */
export function TeamFlervalg({ verdi, sett }: { verdi: string[]; sett: (v: string[]) => void }) {
  return (
    <div className="teamvelger" role="group" aria-label="Med fra WA">
      {team().map((p) => {
        const paa = verdi.includes(p.navn);
        return (
          <button key={p.id} type="button" aria-pressed={paa} className={paa ? 'valgt' : ''} title={p.fullt}
            onClick={() => sett(paa ? verdi.filter((x) => x !== p.navn) : [...verdi, p.navn])}>
            {p.bilde ? <img src={`/team/${p.id}.jpg`} alt="" width={28} height={28} /> : <span className="avatar tom" style={{ width: 28, height: 28, fontSize: 11 }}>{p.navn.slice(0, 2)}</span>}
          </button>
        );
      })}
      <span className="teamvelger-navn">{verdi.length ? <b>{verdi.join(', ')}</b> : <span className="dempet">Ingen valgt</span>}</span>
    </div>
  );
}
