'use client';
// Min oversikt: politiske saker og temaer du følger, med det som er nytt.
import { useMemo } from 'react';
import { useData, Seksjon } from '../../felles';
import { datoKort, dagerSiden } from '@/lib/analyse';
import { nesteSteg, treffTema, temaDef } from '@/lib/politikk';
import { FOLG_SAKER, FOLG_SAKER_TID, FOLG_TEMAER, folgNokkel, sakLenke, useFolger, TypeMerke, StatusMerke } from './felles';

export function FulgtPolitikk() {
  const { data, temaNavn, visTema } = useData();
  const [saker] = useFolger(FOLG_SAKER);
  const [temaer] = useFolger(FOLG_TEMAER);
  const fra = useMemo(() => { try { return JSON.parse(localStorage.getItem(folgNokkel(FOLG_SAKER_TID)) || '{}') as Record<string, string>; } catch { return {}; } }, [saker]); // eslint-disable-line react-hooks/exhaustive-deps
  const fulgte = saker.map((id) => data.elementer.find((e) => e.id === id)).filter((e): e is NonNullable<typeof e> => !!e);
  const nyeITema = useMemo(() => temaer.map((t) => {
    const def = temaDef(t) || { id: t, navn: temaNavn(t), grupper: [], tema: t };
    const l = data.elementer.filter((e) => dagerSiden(e.dato) <= 14 && treffTema(def, e));
    return { t, navn: def.navn, l };
  }), [temaer, data, temaNavn]);
  if (!fulgte.length && !temaer.length) return (
    <Seksjon tittel="Politikk du følger">
      <p className="dempet">Du følger ingen saker eller temaer ennå. Trykk «Følg saken» på en sak eller «Følg temaet» på en temaside under Politikk, så vises de her.</p>
    </Seksjon>
  );
  return (
    <Seksjon tittel="Politikk du følger">
      {fulgte.length > 0 && (
        <ul className="kortliste">
          {fulgte.map((e) => {
            const n = nesteSteg(data, e);
            const nytt = fra[e.id] && e.dato && e.dato > fra[e.id];
            return (
              <li key={e.id}>
                <TypeMerke e={e} /> <a href={sakLenke(e.id)}>{e.tittel}</a> <StatusMerke e={e} />
                {nytt && <span className="flagg"> Oppdatert {datoKort(String(e.dato).slice(0, 10))}</span>}
                {n && <span className="dempet liten-tekst"> · {n.tekst}{n.dato ? ` ${datoKort(n.dato.slice(0, 10))}` : ''}</span>}
              </li>
            );
          })}
        </ul>
      )}
      {nyeITema.length > 0 && (
        <>
          <h4 className="eyebrow">Nytt i temaene du følger (siste 14 dager)</h4>
          <ul className="kortliste">
            {nyeITema.map(({ t, navn, l }) => (
              <li key={t}><button className="lenkeknapp" onClick={() => visTema(t)}>{navn}</button> <span className="dempet liten-tekst">{l.length ? `${l.length} nye` : 'ingenting nytt'}</span>
                {l.slice(0, 3).map((e) => <div key={e.id} className="liten-tekst">· <a href={sakLenke(e.id)}>{e.tittel}</a></div>)}
              </li>
            ))}
          </ul>
        </>
      )}
      <p className="dempet liten-tekst">Det du følger, huskes i denne nettleseren.</p>
    </Seksjon>
  );
}
