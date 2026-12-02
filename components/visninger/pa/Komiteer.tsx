'use client';
// WA Public Affairs: alle Stortingets fagkomiteer. Oversikt med medlemmer, saker, høringer og spørsmål på komiteens
// område (spørsmål har ingen komité, så de følger statsrådens område), og detaljer for én komité.
import { useMemo, useState } from 'react';
import { useData, Seksjon, ElementListe, PersonLenke, PartiMerke, Stat } from '../../felles';
import { Graf } from '../../Graf';
import { PARTI_REKKEFOLGE, PARTIER, partiFarge } from '@/lib/parti';
import type { GrafSpec } from '@/lib/graf';
import { SPORSMAL_TYPER } from '@/lib/types';

const SPESIELLE = new Set(['KOR', 'EOS', 'UUFK', 'FULLMAKT', 'PRES', 'VALG']);

export function Komiteer() {
  const c = useData();
  const { data, filtrert } = c;
  const temaFor = useMemo(() => Object.fromEntries(data.taksonomi.temaer.filter((t) => t.komite).map((t) => [t.komite!, t.id])), [data]);
  const komiteer = useMemo(() => {
    return Object.entries(data.komiteNavn)
      .filter(([id]) => !SPESIELLE.has(id))
      .map(([id, navn]) => {
        const medlemmer = Object.entries(data.personer).filter(([, p]) => p.aktiv && p.komiteer?.includes(id)).map(([pid]) => pid);
        const tema = temaFor[id];
        const saker = filtrert.filter((e) => e.type === 'sak' && e.komite === id);
        const horinger = filtrert.filter((e) => e.type === 'horing' && e.komite === id);
        const sporsmal = tema ? filtrert.filter((e) => SPORSMAL_TYPER.includes(e.type) && e.temaer[0] === tema) : [];
        const aapne = saker.filter((e) => e.status === 'Til behandling' || e.status === 'Varslet');
        return { id, navn, medlemmer, tema, saker, horinger, sporsmal, aapne };
      })
      .sort((a, b) => a.navn.localeCompare(b.navn, 'nb'));
  }, [data, filtrert, temaFor]);
  const [valgt, setValgt] = useState('');
  const k = komiteer.find((x) => x.id === valgt);

  const oversikt: GrafSpec = useMemo(() => ({
    id: 'pa-komite-sporsmal', tittel: 'Skriftlige spørsmål etter komiteens område', undertittel: 'Spørsmålene følger området til statsråden de er stilt til',
    kilde: 'Stortinget', form: 'liggende',
    kategorier: komiteer.filter((x) => x.tema).map((x) => x.navn.replace('komiteen', '')),
    serier: [{ navn: 'Skriftlige spørsmål', data: komiteer.filter((x) => x.tema).map((x) => x.sporsmal.filter((e) => e.type === 'skriftlig').length), farge: '#2F86B8' }],
  }), [komiteer]);
  const sakerGraf: GrafSpec = useMemo(() => ({
    id: 'pa-komite-saker', tittel: 'Saker og høringer per komité', kilde: 'Stortinget', form: 'liggende', stablet: true,
    kategorier: komiteer.map((x) => x.navn.replace('komiteen', '')),
    serier: [
      { navn: 'Til behandling', data: komiteer.map((x) => x.aapne.length), farge: '#E5402A' },
      { navn: 'Behandlet', data: komiteer.map((x) => x.saker.length - x.aapne.length), farge: '#2F86B8' },
      { navn: 'Høringer', data: komiteer.map((x) => x.horinger.length), farge: '#DDA21A' },
    ],
  }), [komiteer]);

  if (k) {
    const partier = PARTI_REKKEFOLGE.map((p) => [p, k.medlemmer.filter((m) => data.personer[m]?.parti === p).length] as const).filter(([, n]) => n);
    return (
      <>
        <div className="lokale-filtre">
          <button className="knapp knapp--naken" onClick={() => setValgt('')}>← Alle komiteene</button>
          <select className="sesjonvelger" value={valgt} onChange={(e) => setValgt(e.target.value)} aria-label="Velg komité">
            {komiteer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}
          </select>
        </div>
        <h2 className="pa-tittel">{k.navn}</h2>
        <div className="stats kompakt">
          <Stat tall={k.medlemmer.length} etikett="medlemmer" />
          <Stat tall={k.aapne.length} etikett="saker til behandling" />
          <Stat tall={k.saker.length} etikett="saker i perioden" />
          <Stat tall={k.horinger.length} etikett="høringer" />
          {k.tema && <Stat tall={k.sporsmal.length} etikett="spørsmål på området" />}
        </div>
        <Seksjon tittel={`Medlemmer (${k.medlemmer.length})`} hoyre={<span className="partifordeling">{partier.map(([p, n]) => <span key={p} className="partistolpe" style={{ background: partiFarge(p), flex: n }} title={`${PARTIER[p]?.navn}: ${n}`}>{n}</span>)}</span>}>
          <ul className="medlemsliste">
            {k.medlemmer.sort((a, b) => PARTI_REKKEFOLGE.indexOf(data.personer[a]?.parti || '') - PARTI_REKKEFOLGE.indexOf(data.personer[b]?.parti || '')).map((m) => (
              <li key={m}><PersonLenke id={m} /> <PartiMerke parti={data.personer[m]?.parti} /></li>
            ))}
          </ul>
        </Seksjon>
        <Seksjon tittel={`Saker til behandling (${k.aapne.length})`}><ElementListe liste={k.aapne} tom="Ingen saker til behandling." /></Seksjon>
        <Seksjon tittel={`Høringer (${k.horinger.length})`}><ElementListe liste={k.horinger} side={10} /></Seksjon>
        {k.tema && <Seksjon tittel={`Spørsmål på området (${k.sporsmal.length})`}><ElementListe liste={k.sporsmal} side={15} /></Seksjon>}
        <Seksjon tittel={`Behandlede saker (${k.saker.length - k.aapne.length})`}><ElementListe liste={k.saker.filter((e) => !k.aapne.includes(e))} side={10} /></Seksjon>
      </>
    );
  }
  return (
    <>
      <div className="komite-rutenett">
        {komiteer.map((x) => (
          <button key={x.id} className="komite-kort" onClick={() => { setValgt(x.id); window.scrollTo({ top: 0 }); }}>
            <strong>{x.navn}</strong>
            <span className="partifordeling">
              {PARTI_REKKEFOLGE.map((p) => [p, x.medlemmer.filter((m) => data.personer[m]?.parti === p).length] as const).filter(([, n]) => n).map(([p, n]) => (
                <span key={p} className="partistolpe" style={{ background: partiFarge(p), flex: n }} title={`${PARTIER[p]?.navn}: ${n}`} />
              ))}
            </span>
            <span className="dempet liten-tekst">{x.medlemmer.length} medlemmer · {x.aapne.length} saker til behandling · {x.horinger.length} høringer{x.tema ? ` · ${x.sporsmal.length} spørsmål` : ''}</span>
          </button>
        ))}
      </div>
      <div className="rutenett-2">
        <Graf spec={sakerGraf} />
        <Graf spec={oversikt} />
      </div>
    </>
  );
}

