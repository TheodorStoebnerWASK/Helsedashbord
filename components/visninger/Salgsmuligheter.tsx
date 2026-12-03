'use client';
import { useMemo, useState } from 'react';
import { Seksjon, Segment, Stat } from '../felles';
import { useLat } from './Innspill';
import { useKunder, STATUS_NAVN, STATUS_FARGE } from './kunder';
import { apneKundekort } from './KundeOversikt';
import { analyserSelskap, type Anledning } from '@/lib/selskapsanalyse';
import type { AccessData, MarkedData } from '@/lib/types';

// Grupper av anledninger, for filteret
const GRUPPER: { id: string; navn: string; test: (a: Anledning) => boolean }[] = [
  { id: 'alle', navn: 'Alle', test: () => true },
  { id: 'saksliste', navn: 'På sakslisten', test: (a) => a.type.startsWith('På sakslisten') },
  { id: 'ikke', navn: 'Ikke innført', test: (a) => a.type === 'Ikke innført' },
  { id: 'bla', navn: 'Blå resept', test: (a) => /blå resept/i.test(a.type) },
  { id: 'eu', navn: 'Nytt fra EMA', test: (a) => /EU-godkjenning|CHMP/.test(a.type) },
  { id: 'venter', navn: 'Venter på beslutning', test: (a) => a.type === 'Venter på beslutning' },
  { id: 'fase3', navn: 'Fase 3 snart', test: (a) => a.type === 'Fase 3-resultat snart' },
];

/**
 * Salgsmuligheter: selskaper med en konkret grunn til å trenge hjelp nå, rangert etter hvor sterk og fersk grunnen er.
 * Bygger på de samme reglene som «Anledninger til kontakt» i Selskapsradaren.
 */
export function Salgsmuligheter() {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: acc } = useLat<AccessData>('/api/access');
  const { data: kunder, lagre } = useKunder();
  const [gruppe, setGruppe] = useState('alle');
  const [sektor, setSektor] = useState('alle');
  const [medKunder, setMedKunder] = useState(false);
  const [antall, setAntall] = useState(25);

  const alle = useMemo(() => {
    if (!marked || !acc) return [];
    return marked.selskaper.map((s) => ({ s, anl: analyserSelskap(s, acc).anl.filter((a) => a.vekt >= 1.5) })).filter((x) => x.anl.length);
  }, [marked, acc]);

  if (!marked || !acc) return <p className="laster"><span className="spinner" /> Går gjennom alle selskapene …</p>;
  const test = GRUPPER.find((g) => g.id === gruppe)!.test;
  const grunnlag = alle.filter(({ s }) => (sektor === 'alle' || s.sektor === sektor) && (medKunder || kunder?.kunder[s.nokkel]?.status !== 'kunde'));
  const rader = grunnlag
    .map((x) => {
      const anl = x.anl.filter(test);
      // Poeng: de tre sterkeste grunnene teller mest
      const poeng = anl.slice(0, 3).reduce((p, a, i) => p + a.vekt / (i + 1), 0);
      return { ...x, anl, poeng };
    })
    .filter((x) => x.anl.length)
    .sort((a, b) => b.poeng - a.poeng);
  const tell = (g: string) => grunnlag.reduce((n, x) => n + Number(x.anl.some(GRUPPER.find((y) => y.id === g)!.test)), 0);

  return (
    <>
      <div className="stats kompakt seks">
        <Stat tall={grunnlag.length} etikett="selskaper med en grunn nå" />
        <Stat tall={tell('saksliste')} etikett="på kommende sakslister" />
        <Stat tall={tell('ikke')} etikett="med ikke innført" hint="siste 18 måneder" />
        <Stat tall={tell('bla')} etikett="med blåreseptsak" />
        <Stat tall={tell('eu')} etikett="med nytt fra EMA" hint="siste 12 måneder" />
        <Stat tall={tell('venter')} etikett="venter på beslutning" />
      </div>
      <div className="lokale-filtre">
        <Segment etikett="Type" verdi={gruppe} sett={setGruppe} valg={GRUPPER.map(({ id, navn }) => ({ id, navn }))} />
        <label className="velger">
          <span className="eyebrow">Sektor</span>
          <select value={sektor} onChange={(e) => setSektor(e.target.value)}>
            <option value="alle">Alle sektorer</option>
            {marked.sektorer.map((s) => <option key={s.id} value={s.id}>{s.navn}</option>)}
          </select>
        </label>
        <label className="bryter"><input type="checkbox" checked={medKunder} onChange={(e) => setMedKunder(e.target.checked)} /> Ta med eksisterende kunder</label>
      </div>
      <Seksjon tittel={`Salgsmuligheter (${rader.length})`}>
        {rader.length === 0 ? <p className="tomt">Ingen treff med disse filtrene.</p> : (
          <ol className="muligheter">
            {rader.slice(0, antall).map(({ s, anl }) => {
              const k = kunder?.kunder[s.nokkel];
              return (
                <li key={s.nokkel}>
                  <div className="mulighet-hode">
                    {s.logo ? <img className="logo" src={s.logo} alt="" width={36} height={36} /> : <span className="logo tom">{s.navn.slice(0, 2)}</span>}
                    <div className="mulighet-navn">
                      <button className="navnlenke" onClick={() => apneKundekort(s.nokkel)}><b>{s.navn}</b></button>
                      {k?.status && <span className="status-merke" style={{ ['--sf' as string]: STATUS_FARGE[k.status] }}>{STATUS_NAVN[k.status]}</span>}
                      <span className="dempet liten-tekst">{marked.sektorer.find((x) => x.id === s.sektor)?.navn}{k?.ansvarlig ? ` · ansvarlig ${k.ansvarlig}` : ''}</span>
                    </div>
                    <div className="mulighet-knapper">
                      {kunder?.aktivert && !k?.status && <button className="knapp knapp--stille" onClick={() => lagre(s.nokkel, { felt: { status: 'prospekt' } })}>Gjør til prospekt</button>}
                      <a className="knapp knapp--stille" href={`/rapport?selskap=${s.nokkel}`} target="_blank" rel="noreferrer">Rapport (PDF)</a>
                    </div>
                  </div>
                  <ul className="anledninger kompakt">
                    {anl.slice(0, 3).map((a, i) => (
                      <li key={i} style={{ ['--af' as string]: a.farge }}>
                        <span className="anledning-type">{a.type}</span>
                        <p><b>{a.navn}</b> {a.tekst}{a.url && <> <a href={a.url} target="_blank" rel="noreferrer">{a.urlTekst || 'Kilde'}</a></>}</p>
                      </li>
                    ))}
                  </ul>
                  {anl.length > 3 && <p className="dempet liten-tekst">og {anl.length - 3} grunner til. Se selskapsprofilen under Marked.</p>}
                </li>
              );
            })}
          </ol>
        )}
        {rader.length > antall && <button className="knapp knapp--stille" onClick={() => setAntall(antall + 25)}>Vis flere</button>}{antall > 25 && <button className="knapp knapp--stille" onClick={() => setAntall(25)}>Vis færre</button>}
        <p className="dempet liten-tekst">Rangert etter hvor sterke og ferske grunnene er: sakslister først, deretter klokkestopp hos DMP, ikke innført og avslag, nye EU-godkjenninger uten metode i Nye metoder, og saker som venter på beslutning. Laget automatisk fra Nye metoder, DMP, EMA og ClinicalTrials.gov. Sjekk detaljene før du tar kontakt.</p>
      </Seksjon>
    </>
  );
}
