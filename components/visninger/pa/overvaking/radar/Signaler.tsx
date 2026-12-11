'use client';
// Sektorer › Alle signaler: alle signaler fra fulltekstanalysen, sortert etter prioritet eller dato, med filtre.
import { useEffect, useState } from 'react';
import { Seksjon, Segment } from '../../../../felles';
import { MedRadar, SignalRad, Filterlinje, passerFilter, useFilter, useRadarStart, type RTilstand } from './felles';

export function PolitiskeSignaler() {
  return <MedRadar>{(r) => <Innhold r={r} />}</MedRadar>;
}

function Innhold({ r }: { r: RTilstand }) {
  const start = useRadarStart('ovsignaler');
  const [f, sett] = useFilter();
  const [sorter, setSorter] = useState<'prioritet' | 'dato' | 'funnet'>('prioritet');
  const [aapen, setAapen] = useState<string | null>(null);
  const [antall, setAntall] = useState(40);
  useEffect(() => { if (start?.id) setAapen(start.id); }, [start]);
  const liste = r.signaler.filter((s) => passerFilter(s, f) || s.id === aapen)
    .sort((a, b) => sorter === 'prioritet' ? b.prioritet.total - a.prioritet.total : sorter === 'dato' ? String(b.dato || '').localeCompare(String(a.dato || '')) : b.funnet.localeCompare(a.funnet) || b.prioritet.total - a.prioritet.total);
  const forst = aapen ? [...liste.filter((s) => s.id === aapen), ...liste.filter((s) => s.id !== aapen)] : liste;
  return (
    <div className="ov rd">
      <Seksjon tittel="Alle signaler" hoyre={<Segment etikett="Sorter" verdi={sorter} sett={setSorter} valg={[{ id: 'prioritet', navn: 'Prioritet' }, { id: 'dato', navn: 'Dokumentdato' }, { id: 'funnet', navn: 'Nyeste funn' }]} />}>
        <Filterlinje f={f} sett={sett} sektorer={r.sektorer} />
        <p className="dempet liten-tekst">{liste.length} av {r.signaler.length} viste signaler (av {r.totalt} i radaren; signaler med prioritet under 35 vises bare når de er vurdert eller koblet til en mulighet).</p>
        {liste.length === 0 ? <p className="tomt">Ingen signaler med disse filtrene.</p> : <ul className="rd-liste">{forst.slice(0, antall).map((s) => <SignalRad key={s.id} s={s} r={r} aapen={aapen === s.id} sett={setAapen} />)}</ul>}
        {antall < liste.length && <button className="knapp knapp--stille vis-flere" onClick={() => setAntall(antall + 60)}>Vis flere ({liste.length - antall} til)</button>}
      </Seksjon>
    </div>
  );
}
