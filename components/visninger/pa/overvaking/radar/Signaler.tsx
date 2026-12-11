'use client';
// Overvåking › Politiske signaler: signaler fra myndighetenes egne dokumenter, med korte titler, kilde, dato, type,
// sektorer og selskaper. Kan grupperes etter politisk prosess (samme sak, melding eller høring samlet).
// Kildeutdrag, side og analyse ligger i signalprofilen som åpnes under raden.
import { useEffect, useMemo, useState } from 'react';
import { Seksjon, Segment } from '../../../../felles';
import { MedRadar, SignalRad, Filterlinje, passerFilter, useFilter, useRadarStart, type RSignal, type RTilstand } from './felles';
import { dato } from '../felles';

export function PolitiskeSignaler() {
  return <MedRadar>{(r) => <Innhold r={r} />}</MedRadar>;
}

const RANG = { raskt: 0, oppfolging: 1, folg: 2 } as const;

function Innhold({ r }: { r: RTilstand }) {
  const start = useRadarStart('ovsignaler');
  const [f, sett] = useFilter();
  const [sorter, setSorter] = useState<'kategori' | 'dato' | 'funnet'>('kategori');
  const [visning, setVisning] = useState<'prosess' | 'liste'>('prosess');
  const [aapen, setAapen] = useState<string | null>(null);
  const [antall, setAntall] = useState(40);
  useEffect(() => { if (start?.id) { setAapen(start.id); setVisning('liste'); } if (start?.hoved) sett({ hoved: start.hoved }); }, [start]); // eslint-disable-line react-hooks/exhaustive-deps
  const liste = r.signaler.filter((s) => passerFilter(s, f) || s.id === aapen)
    .sort((a, b) => sorter === 'kategori' ? RANG[a.kategori] - RANG[b.kategori] || b.prioritet.total - a.prioritet.total : sorter === 'dato' ? String(b.dato || '').localeCompare(String(a.dato || '')) : b.funnet.localeCompare(a.funnet) || b.prioritet.total - a.prioritet.total);
  const forst = aapen ? [...liste.filter((s) => s.id === aapen), ...liste.filter((s) => s.id !== aapen)] : liste;
  // Gruppering: samme politiske prosess (sak, melding, høring) eller samme dokument
  const grupper = useMemo(() => {
    const m = new Map<string, { navn: string; liste: RSignal[] }>();
    for (const s of liste) {
      const k = s.prosess || s.dokTittel || s.dok;
      const g = m.get(k) || { navn: k, liste: [] };
      g.liste.push(s); m.set(k, g);
    }
    return [...m.values()];
  }, [liste]);
  return (
    <div className="ov rd">
      <Seksjon tittel="Politiske signaler" hoyre={<>
        <Segment etikett="Visning" verdi={visning} sett={setVisning} valg={[{ id: 'prosess', navn: 'Per prosess' }, { id: 'liste', navn: 'Liste' }]} />
        <Segment etikett="Sorter" verdi={sorter} sett={setSorter} valg={[{ id: 'kategori', navn: 'Viktigst' }, { id: 'dato', navn: 'Dokumentdato' }, { id: 'funnet', navn: 'Nyeste funn' }]} />
      </>}>
        <Filterlinje f={f} sett={sett} hovedsektorer={r.hovedsektorer} />
        <p className="dempet liten-tekst">{liste.length} av {r.signaler.length} signaler. Bare myndighetenes egne dokumenter (regjeringen, departementene, Stortinget, direktoratene); høringssvar og innspill fra selskaper og organisasjoner er ikke signaler. Historiske referanser er skjult som standard.</p>
        {liste.length === 0 ? <p className="tomt">Ingen signaler med disse filtrene.</p> : visning === 'liste' ? (
          <ul className="rd-liste">{forst.slice(0, antall).map((s) => <SignalRad key={s.id} s={s} r={r} aapen={aapen === s.id} sett={setAapen} />)}</ul>
        ) : (
          <div className="rd-prosesser">
            {grupper.slice(0, antall).map((g) => (
              <section key={g.navn} className="rd-prosess">
                <h4>{g.navn} <span className="dempet liten-tekst">· {g.liste.length} signal{g.liste.length === 1 ? '' : 'er'}{g.liste[0].dato ? ` · ${dato(g.liste[0].dato)}` : ''}</span></h4>
                <ul className="rd-liste">{g.liste.slice(0, 5).map((s) => <SignalRad key={s.id} s={s} r={r} aapen={aapen === s.id} sett={setAapen} />)}</ul>
                {g.liste.length > 5 && <p className="dempet liten-tekst">og {g.liste.length - 5} til i samme prosess (bytt til liste for å se alle)</p>}
              </section>
            ))}
          </div>
        )}
        {antall < (visning === 'liste' ? liste.length : grupper.length) && <button className="knapp knapp--stille vis-flere" onClick={() => setAntall(antall + 40)}>Vis flere</button>}
      </Seksjon>
    </div>
  );
}
