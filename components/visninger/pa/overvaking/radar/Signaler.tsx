'use client';
// Overvåking › Politiske signaler: signaler fra myndighetenes egne dokumenter, med korte titler, kilde, dato, type,
// sektorer og selskaper. Kan grupperes etter politisk prosess (samme sak, melding eller høring samlet).
// Kildeutdrag, side og analyse ligger i signalprofilen som åpnes under raden.
import { useEffect, useMemo, useState } from 'react';
import { Seksjon, Segment } from '../../../../felles';
import { MedRadar, SignalRad, Filterlinje, passerFilter, useFilter, useRadarStart, milepaelTekst, type RSignal, type RTilstand } from './felles';
import { TYPENAVN } from '@/lib/radar/typer';
import { dato } from '../felles';

export function PolitiskeSignaler() {
  return <MedRadar>{(r) => <Innhold r={r} />}</MedRadar>;
}

const RANG = { raskt: 0, venter: 1, oppfolging: 2, folg: 3 } as const;

function Innhold({ r }: { r: RTilstand }) {
  const start = useRadarStart('ovsignaler');
  const [f, sett] = useFilter();
  const [sorter, setSorter] = useState<'kategori' | 'dato' | 'funnet'>('kategori');
  const [visning, setVisning] = useState<'prosess' | 'liste'>('prosess');
  const [aapen, setAapen] = useState<string | null>(null);
  const [antall, setAntall] = useState(40);
  useEffect(() => { if (start?.id) { setAapen(start.id); setVisning('liste'); } if (start?.hoved) sett({ hoved: start.hoved }); }, [start]); // eslint-disable-line react-hooks/exhaustive-deps
  const liste = r.signaler.filter((s) => passerFilter(s, f) || s.id === aapen)
    .sort((a, b) => sorter === 'kategori' ? RANG[a.kategori] - RANG[b.kategori] || b.vekt - a.vekt : sorter === 'dato' ? String(b.dato || '').localeCompare(String(a.dato || '')) : b.funnet.localeCompare(a.funnet) || b.vekt - a.vekt);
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
        <p className="dempet liten-tekst">{liste.length} av {r.signaler.length} politiske signaler. Råtreff (historiske referanser, budsjettlinjer, gjentakelser og nektende setninger) lagres, men vises ikke her.</p>
        {liste.length === 0 ? <p className="tomt">Ingen signaler med disse filtrene.</p> : visning === 'liste' ? (
          <ul className="rd-liste">{forst.slice(0, antall).map((s) => <SignalRad key={s.id} s={s} r={r} aapen={aapen === s.id} sett={setAapen} />)}</ul>
        ) : (
          <div className="rd-prosesser">
            {grupper.slice(0, antall).map((g) => (
              <section key={g.navn} className="rd-prosess">
                <ProsessHode g={g} r={r} />
                <details className="rd-prosess-detaljer" open={g.liste.some((s) => s.id === aapen)}>
                  <summary className="liten-tekst">{g.liste.length === 1 ? 'Vis signalet og kildeutdraget' : `Vis ${g.liste.length} hendelser og kildeutdrag`}</summary>
                  <ul className="rd-liste">{g.liste.slice(0, 8).map((s) => <SignalRad key={s.id} s={s} r={r} aapen={aapen === s.id} sett={setAapen} />)}</ul>
                  {g.liste.length > 8 && <p className="dempet liten-tekst">og {g.liste.length - 8} til i samme prosess (bytt til liste for å se alle)</p>}
                </details>
              </section>
            ))}
          </div>
        )}
        {antall < (visning === 'liste' ? liste.length : grupper.length) && <button className="knapp knapp--stille vis-flere" onClick={() => setAntall(antall + 40)}>Vis flere</button>}
      </Seksjon>
    </div>
  );
}

/** Sammendrag av én politisk prosess: hva som skjedde sist, status, betydning, berørte sektorer og neste milepæl.
 *  Nye hendelser i samme prosess er oppdateringer av saken, ikke nye saker. */
function ProsessHode({ g, r }: { g: { navn: string; liste: RSignal[] }; r: RTilstand }) {
  const etter = [...g.liste].sort((a, b) => String(b.dato || b.funnet).localeCompare(String(a.dato || a.funnet)));
  const siste = etter[0];
  const viktigst = [...g.liste].sort((a, b) => b.vekt - a.vekt)[0];
  const sektorer = [...new Set(g.liste.flatMap((s) => s.hoved || []))].map((h) => r.hovedsektorer.find((x) => x.id === h)?.navn || h);
  const milepael = g.liste.map((s) => s.milepael).filter((m): m is NonNullable<RSignal['milepael']> => !!m).sort((a, b) => String(a.dato || '9').localeCompare(String(b.dato || '9')))[0];
  const berorte = Math.max(...g.liste.map((s) => s.begrunnede || 0));
  // Prosessnavnet er en grupperingsnøkkel («boklov»); vis det i bestemt form («Bokloven»)
  const pn = g.navn.replace(/(lov|forskrift|ordning|avtale|strategi|melding)$/u, '$1en').replace(/(direktiv|regelverk|program)$/u, '$1et');
  const navn = g.liste.length === 1 || !siste.prosess ? viktigst.tittel : pn.charAt(0).toUpperCase() + pn.slice(1);
  const hva = (siste.endring || siste.tittel).trim();
  return (
    <div className="rd-prosess-hode">
      <h4>{navn}</h4>
      <dl className="rd-prosess-felt liten-tekst">
        <div><dt>Hva saken gjelder</dt><dd>{hva.charAt(0).toUpperCase() + hva.slice(1)} <span className="dempet">· {siste.aktor || siste.avsender}{siste.dato ? `, ${dato(siste.dato)}` : ''}{g.liste.length > 1 ? ` · ${g.liste.length - 1} tidligere hendelse${g.liste.length === 2 ? '' : 'r'} i saken` : ''}</span></dd></div>
        <div><dt>Status</dt><dd>{siste.stortingsstatus?.tekst || siste.politiskStatus || TYPENAVN[siste.type] || siste.type}{siste.analysert ? '' : <span className="dempet"> · ikke analysert</span>}</dd></div>
        {viktigst.betydning && <div><dt>Hvorfor relevant</dt><dd>{viktigst.betydning}</dd></div>}
        <div><dt>Berørte selskaper</dt><dd>{sektorer.length ? sektorer.join(', ') : <span className="dempet">Ingen sektor identifisert</span>}{berorte ? ` · ${berorte} virksomheter med begrunnet eksponering` : ''}</dd></div>
        <div><dt>Neste milepæl</dt><dd>{milepael ? milepaelTekst(milepael) : <span className="dempet">Ikke oppgitt i kildene</span>}</dd></div>
      </dl>
    </div>
  );
}
