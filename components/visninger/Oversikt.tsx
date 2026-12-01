'use client';
import { useMemo } from 'react';
import { useData, Stat, Seksjon, ElementListe, PersonLenke } from '../felles';
import { Graf } from '../Graf';
import { kategoriOverTid, perTema } from '@/lib/byggere';
import { dagerSiden, datoTid, telle } from '@/lib/analyse';
import { SPORSMAL_TYPER } from '@/lib/types';
import { useNyheter, NyhetRad } from './Nyheter';
import type { Visning } from '../Dashboard';

export function Oversikt({ gaTil }: { gaTil: (f: Visning) => void }) {
  const c = useData();
  const { data, filtrert } = c;
  const { liste: nyheter } = useNyheter();
  const nå = Date.now();

  const t = useMemo(() => {
    const sp = filtrert.filter((e) => SPORSMAL_TYPER.includes(e.type));
    const siste7 = filtrert.filter((e) => dagerSiden(e.dato) <= 7 && e.type !== 'horing');
    const kommende = data.elementer
      .filter((e) => e.type === 'horing' && e.tider?.some((x) => new Date(x.tid).getTime() > nå - 86400000))
      .sort((a, b) => a.tider![0].tid.localeCompare(b.tider![0].tid));
    const frister = data.elementer
      .filter((e) => e.type === 'horing' && e.frist && new Date(e.frist).getTime() > nå)
      .sort((a, b) => a.frist!.localeCompare(b.frist!));
    // Departementets høringer (regjeringen.no). RSS-en har ikke frist, så vi viser dem som er sendt ut siste 90 dager.
    const hod = data.elementer
      .filter((e) => e.type === 'regjering' && e.dokType === 'Høring' && dagerSiden(e.dato) <= 90)
      .sort((a, b) => (b.dato || '').localeCompare(a.dato || ''));
    const store30 = filtrert.filter((e) => e.storEndring && dagerSiden(e.dato) <= 30);
    const reg30 = filtrert.filter((e) => e.type === 'regjering' && dagerSiden(e.dato) <= 30);
    const ubesvart = sp.filter((e) => e.type === 'skriftlig' && !e.besvartDato);
    const aktive = [...telle(sp.filter((e) => dagerSiden(e.dato) <= 90), (e) => e.fra).entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
    return { sp, siste7, kommende, frister, hod, store30, reg30, ubesvart, aktive };
  }, [filtrert, data, nå]);

  const siste = filtrert.filter((e) => e.type !== 'horing').slice(0, 10);
  const temaSpec = useMemo(
    () => perTema(filtrert.filter((e) => dagerSiden(e.dato) <= 90), c, { id: 'oversikt-tema-90', tittel: 'Mest omtalte temaer siste 90 dager', undertittel: 'Antall spørsmål, saker, høringer og regjeringsdokumenter per tema', topp: 12 }),
    [filtrert, c],
  );
  const tidSpec = useMemo(
    () => kategoriOverTid(t.sp, c, { id: 'oversikt-kat-tid', tittel: 'Helsespørsmål per måned', undertittel: 'Skriftlige spørsmål, spørretime og interpellasjoner, fordelt på kategori' }),
    [t.sp, c],
  );

  return (
    <>
      <div className="stats">
        <Stat tall={t.sp.length} etikett="helsespørsmål" hint={`${t.ubesvart.length} skriftlige ubesvart`} onClick={() => gaTil('sporsmal')} />
        <Stat tall={t.siste7.length} etikett="nye saker siste 7 dager" hint="spørsmål, saker og regjeringen" />
        <Stat tall={t.store30.length} etikett="store endringer siste 30 dager" hint="lov, forskrift, reform, finansiering" onClick={() => gaTil('endringer')} />
        <Stat tall={t.kommende.length + t.hod.length} etikett="høringer på gang" hint={`${t.kommende.length} i Stortinget, ${t.hod.length} fra departementet`} onClick={() => gaTil('saker')} />
        <Stat tall={t.reg30.length} etikett="fra departementet siste 30 dager" onClick={() => gaTil('regjeringen')} />
      </div>

      <div className="rutenett-2">
        <Graf spec={tidSpec} />
        <Graf spec={temaSpec} />
      </div>

      <div className="rutenett-2 oversikt-rad">
        <Seksjon tittel="Siste nytt fra Stortinget og regjeringen" hoyre={<span className="dempet liten-tekst">Nyeste først</span>}>
          <ElementListe liste={siste} side={6} />
        </Seksjon>
        <Seksjon tittel="I mediene" hoyre={<button className="lenkeknapp" onClick={() => gaTil('nyheter')}>Se alle</button>}>
          {nyheter.length === 0 ? <p className="tomt">Nyhetsstrømmen fylles ved neste oppdatering.</p> : (
            <ul className="elementer">{nyheter.filter((n) => !['ema'].includes(n.k)).slice(0, 6).map((n) => <NyhetRad key={n.url} n={n} />)}</ul>
          )}
        </Seksjon>
      </div>

      <div className="rutenett-2 oversikt-rad">
        <Seksjon tittel="Høringer på gang" hoyre={<button className="lenkeknapp" onClick={() => gaTil('kalender')}>Kalender</button>}>
          <h3 className="liten-overskrift">I Stortinget</h3>
          {t.kommende.length === 0 && t.frister.length === 0 ? <p className="tomt">Ingen planlagte høringer i helse- og omsorgskomiteen nå.</p> : (
            <ul className="kalender">
              {t.kommende.slice(0, 6).map((h) => (
                <li key={h.id}>
                  <time>{datoTid(h.tider![0].tid)}</time>
                  <a href={h.url} target="_blank" rel="noreferrer">{h.tittel}</a>
                  <span className="dempet liten-tekst">{data.komiteNavn[h.komite || ''] || ''}</span>
                </li>
              ))}
              {t.frister.filter((h) => !t.kommende.includes(h)).slice(0, 4).map((h) => (
                <li key={h.id}>
                  <time>Frist {datoTid(h.frist)}</time>
                  <a href={h.url} target="_blank" rel="noreferrer">{h.tittel}</a>
                  <span className="dempet liten-tekst">Skriftlig innspill</span>
                </li>
              ))}
            </ul>
          )}
          <h3 className="liten-overskrift">Fra Helse- og omsorgsdepartementet</h3>
          {t.hod.length === 0 ? <p className="tomt">Ingen nye høringer siste 90 dager.</p> : (
            <ul className="kalender">
              {t.hod.slice(0, 6).map((h) => (
                <li key={h.id}>
                  <time>Sendt {new Date(h.dato!).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' })}</time>
                  <a href={h.url} target="_blank" rel="noreferrer">{horingTittel(h.tittel)}</a>
                </li>
              ))}
            </ul>
          )}
        </Seksjon>
        <Seksjon tittel="Flest helsespørsmål siste 90 dager" hoyre={<span className="dempet liten-tekst">Antall spørsmål om helse</span>}>
          <ol className="toppliste">
            {t.aktive.map(([id, n]) => (
              <li key={id} className={data.komite.medlemmer.includes(id) ? '' : 'utenfor-komite'}><PersonLenke id={id} /><span className="tall">{n}</span></li>
            ))}
          </ol>
          {t.aktive.some(([id]) => !data.komite.medlemmer.includes(id)) && <p className="dempet liten-tekst">Kursiv: ikke medlem av helse- og omsorgskomiteen. Listen tar med alle som har stilt helsespørsmål, også representanter fra andre komiteer.</p>}
        </Seksjon>
      </div>

      <Seksjon tittel="Siste store endringer" hoyre={<button className="lenkeknapp" onClick={() => gaTil('endringer')}>Se alle</button>}>
        <div className="endring-kort">
          {filtrert.filter((e) => e.storEndring).slice(0, 6).map((e) => (
            <a key={e.id} className="endring" href={e.url} target="_blank" rel="noreferrer">
              <span className="eyebrow">{datoTid(e.dato).split(' kl.')[0]} · {e.type === 'regjering' ? 'Regjeringen' : e.type === 'sak' ? 'Sak' : e.type === 'horing' ? 'Høring' : 'Spørsmål'}</span>
              <span className="endring-tittel">{e.tittel.length > 160 ? e.tittel.slice(0, 160) + ' …' : e.tittel}</span>
              {e.begrunnelse && <span className="dempet liten-tekst">{e.begrunnelse}</span>}
            </a>
          ))}
        </div>
      </Seksjon>
    </>
  );
}

/** «Høring - NOU 2026:12 …» → «NOU 2026:12 …», «Høring av rapporten - X» → «Rapporten X». */
function horingTittel(t: string) {
  const r = t.replace(/^h[øo]y?ring\s*[-–:]?\s*/i, '').replace(/^av rapporten\s*[-–:]?\s*/i, 'Rapporten ').replace(/^(om|av)\s+/i, '').trim();
  return r.charAt(0).toUpperCase() + r.slice(1);
}
