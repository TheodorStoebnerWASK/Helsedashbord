'use client';
// Overvåking › Felles overvåking: søk, saker og arbeidsområder som kolleger har gjort felles for hele Wergeland
// Apenes, og det som er delt med deg. Abonner i stedet for å lage et likt søk selv; lesestatusen er din egen.
import { useData, Seksjon } from '../../../felles';
import { MAL, MAPPE_ART, type Tilstand } from '@/lib/overvaking/typer';
import { KreverBruker, BrukerLinje, TilgangMerke, gjor, tilOvervaking, fornavn, dato } from './felles';
import { kriterier } from './LagredeSok';

export function FellesOvervaking() {
  return <KreverBruker>{(t) => <Innhold t={t} />}</KreverBruker>;
}

function Innhold({ t }: { t: Tilstand & { meg: string } }) {
  const { katNavn, data } = useData();
  const fellesSok = t.sok.filter((s) => s.tilgang === 'felles');
  const fellesSaker = t.saker.filter((s) => s.tilgang === 'felles');
  const deltSok = t.sok.filter((s) => s.tilgang === 'delt' && !s.min);
  const deltSaker = t.saker.filter((s) => s.tilgang === 'delt' && !s.min);
  const mapper = t.mapper.filter((m) => m.tilgang !== 'personlig');
  return (
    <div className="ov">
      <BrukerLinje t={t} />
      <Seksjon tittel={`Felles overvåkingssøk (${fellesSok.length})`}>
        {fellesSok.length === 0 ? <p className="tomt">Ingen felles søk ennå. Velg «Felles» når du lager et søk, så kan kollegene abonnere på det.</p> : (
          <table className="tabell kompakt ov-felles">
            <thead><tr><th>Søk</th><th>Kriterier</th><th>Laget av</th><th className="tall">Nye for deg</th><th /></tr></thead>
            <tbody>
              {fellesSok.map((s) => {
                const st = t.status[MAL.sok(s.id)];
                return (
                  <tr key={s.id}>
                    <td><span className="ov-sak-navn">{s.navn}</span></td>
                    <td className="liten-tekst"><code className="ov-uttrykk">{s.uttrykk || '(bare filtre)'}</code> <span className="dempet">{kriterier(s, { kat: katNavn, komite: (id) => data.komiteNavn[id] || id }).join(' · ')}</span></td>
                    <td className="liten-tekst">{s.min ? 'Deg' : fornavn(s.eier)}<span className="dempet"> · {dato(s.endret || s.opprettet)}</span></td>
                    <td className="tall">{s.aktiv && st ? st.nye : ''}</td>
                    <td>{s.min ? <button className="lenkeknapp" onClick={() => tilOvervaking('ovsok', { sok: s.id })}>Åpne</button>
                      : <button className={`ov-folg liten${s.aktiv ? ' på' : ''}`} onClick={() => gjor('abonner', { id: s.id, pa: !s.aktiv })}>{s.aktiv ? '✓ Abonnerer' : 'Abonner'}</button>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Seksjon>

      <Seksjon tittel={`Felles fulgte saker (${fellesSaker.length})`}>
        {fellesSaker.length === 0 ? <p className="tomt">Ingen felles saker. Gjør en fulgt sak felles under Saker jeg følger.</p> : (
          <ul className="ov-sokliste">
            {fellesSaker.map((s) => (
              <li key={s.id}>
                <button className="ov-sak-tittel" onClick={() => (s.aktiv ? tilOvervaking('ovsaker', { sak: s.id }) : undefined)} disabled={!s.aktiv}>{s.tittel}</button>
                <span className="liten-tekst dempet">{s.min ? 'Deg' : fornavn(s.eier)}</span>
                {!s.min && <button className={`ov-folg liten${s.aktiv ? ' på' : ''}`} onClick={() => gjor('abonner', { id: s.id, pa: !s.aktiv })}>{s.aktiv ? '✓ Følger' : 'Følg'}</button>}
              </li>
            ))}
          </ul>
        )}
      </Seksjon>

      {(deltSok.length > 0 || deltSaker.length > 0) && (
        <Seksjon tittel="Delt med meg">
          <ul className="ov-sokliste">
            {deltSok.map((s) => <li key={s.id}><button className="ov-sak-tittel" onClick={() => tilOvervaking('ovsok', { sok: s.id })}>{s.navn}</button><span className="liten-tekst dempet">Søk fra {fornavn(s.eier)}{!s.aktiv && ' · skjult'}</span><button className="lenkeknapp liten" onClick={() => gjor('abonner', { id: s.id, pa: !s.aktiv })}>{s.aktiv ? 'Skjul' : 'Vis i min oversikt'}</button></li>)}
            {deltSaker.map((s) => <li key={s.id}><button className="ov-sak-tittel" onClick={() => s.aktiv && tilOvervaking('ovsaker', { sak: s.id })}>{s.tittel}</button><span className="liten-tekst dempet">Sak fra {fornavn(s.eier)}{!s.aktiv && ' · skjult'}</span><button className="lenkeknapp liten" onClick={() => gjor('abonner', { id: s.id, pa: !s.aktiv })}>{s.aktiv ? 'Skjul' : 'Vis i min oversikt'}</button></li>)}
          </ul>
        </Seksjon>
      )}

      {mapper.length > 0 && (
        <Seksjon tittel="Delte og felles arbeidsområder">
          <ul className="ov-sokliste">
            {mapper.map((m) => <li key={m.id}><span className="ov-sak-navn">{m.navn}</span><span className="liten-tekst dempet">{MAPPE_ART[m.art]} · {m.min ? 'Deg' : fornavn(m.eier)} <TilgangMerke tilgang={m.tilgang} /></span></li>)}
          </ul>
        </Seksjon>
      )}
    </div>
  );
}
