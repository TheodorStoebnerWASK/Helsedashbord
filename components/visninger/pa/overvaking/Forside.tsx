'use client';
// Forsiden i WA Public Affairs: en kompakt, personlig «Min overvåking» med antall nye treff, oppdaterte saker og
// kommende frister, og de tre siste oppdateringene.
import { Seksjon } from '../../../felles';
import { Innlogging, useOvervaking, telling, tilOvervaking, dato } from './felles';

export function ForsideOvervaking() {
  const { t, feil } = useOvervaking();
  const n = telling(t);
  const tom = t?.meg && !t.sok.some((s) => s.aktiv) && !t.festet.length && !t.saker.some((s) => s.aktiv);
  // De tre siste: oppdaterte saker først, deretter nye treff
  const siste = t?.meg ? [
    ...t.saker.filter((s) => s.aktiv && (t.sakStatus[s.id]?.nye || t.sakStatus[s.id]?.statusEndret)).map((s) => {
      const st = t.sakStatus[s.id];
      return { id: s.id, dato: st.siste?.dato || '', tittel: s.tittel, hva: st.statusEndret ? `Ny status: ${st.statusEndret.til}` : `${st.nye} nye dokumenter`, klikk: () => tilOvervaking('ovsaker', { sak: s.id }), url: undefined as string | undefined };
    }),
    ...t.strom.filter((x) => x.ny).map((x) => ({ id: x.dok.id, dato: x.dok.dato, tittel: x.dok.tittel, hva: `${x.dok.utgiver} · ${x.kilder.map((k) => k.navn).join(', ')}`, klikk: undefined, url: x.dok.url })),
  ].slice(0, 3) : [];
  return (
    <Seksjon tittel="Min overvåking" hoyre={<button className="lenkeknapp" onClick={() => tilOvervaking('ovmin')}>Gå til Overvåking</button>}>
      {!t ? (feil ? <p className="advarsel">Kunne ikke hente overvåkingen: {feil}</p> : <p className="laster"><span className="spinner" /> Henter …</p>) : !t.meg ? <Innlogging t={t} kort /> : tom ? (
        <div className="ov-kom-i-gang">
          <p className="dempet">Du har ikke satt opp overvåking ennå.</p>
          <button className="knapp" onClick={() => tilOvervaking('ovsok', { ny: '1' })}>Lag ditt første overvåkingssøk</button>
        </div>
      ) : (
        <div className="ov-forside">
          <div className="ov-forside-tall">
            <button onClick={() => tilOvervaking('ovmin')}><strong>{n.treff}</strong><span>nye treff</span></button>
            <button onClick={() => tilOvervaking('ovsaker')}><strong>{n.saker}</strong><span>oppdaterte saker</span></button>
            <button onClick={() => tilOvervaking('ovmin')}><strong>{n.frister}</strong><span>frister neste 30 dager</span></button>
          </div>
          {siste.length === 0 ? <p className="tomt">Ingen nye treff eller oppdateringer.</p> : (
            <ul className="ov-forside-liste">
              {siste.map((x) => (
                <li key={x.id}>
                  <time>{dato(x.dato)}</time>
                  {x.url ? <a href={x.url} target="_blank" rel="noreferrer">{x.tittel.length > 160 ? `${x.tittel.slice(0, 157)} …` : x.tittel}</a> : <button className="ov-sak-tittel" onClick={x.klikk}>{x.tittel}</button>}
                  <span className="dempet liten-tekst">{x.hva}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </Seksjon>
  );
}
