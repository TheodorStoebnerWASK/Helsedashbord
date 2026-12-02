'use client';
// WA Public Affairs: alle Stortingets fagkomiteer. Oversikt med medlemmer, saker, høringer og spørsmål på komiteens
// område (spørsmål har ingen komité, så de følger statsrådens område), og detaljer for én komité.
import { useMemo, useState } from 'react';
import { useData, Seksjon, ElementListe, PersonLenke, PartiMerke, Stat, Segment, useUnderside } from '../../felles';
import { NyhetRad, useNyheter } from '../Nyheter';
import { maneder, mndNavn, mndNokkel } from '@/lib/analyse';
import { Graf } from '../../Graf';
import { PARTI_REKKEFOLGE, PARTIER, partiFarge } from '@/lib/parti';
import type { GrafSpec } from '@/lib/graf';
import { SPORSMAL_TYPER } from '@/lib/types';

const SPESIELLE = new Set(['KOR', 'EOS', 'UUFK', 'FULLMAKT', 'PRES', 'VALG']);

export function Komiteer() {
  const c = useData();
  const { data, filtrert } = c;
  // Komitéområdet er en kategori i dashbordet (spørsmålene får området til statsråden de er stilt til)
  const temaFor = useMemo(() => Object.fromEntries((data.taksonomi.kategorier as { id: string; komite?: string }[]).filter((k) => k.komite).map((k) => [k.komite!, k.id])), [data]);
  const komiteer = useMemo(() => {
    return Object.entries(data.komiteNavn)
      .filter(([id]) => !SPESIELLE.has(id))
      .map(([id, navn]) => {
        const medlemmer = Object.entries(data.personer).filter(([, p]) => p.aktiv && p.komiteer?.includes(id)).map(([pid]) => pid);
        const tema = temaFor[id];
        const saker = filtrert.filter((e) => e.type === 'sak' && e.komite === id);
        const horinger = filtrert.filter((e) => e.type === 'horing' && e.komite === id);
        const sporsmal = tema ? filtrert.filter((e) => SPORSMAL_TYPER.includes(e.type) && e.kategori === tema) : [];
        const aapne = saker.filter((e) => e.status === 'Til behandling' || e.status === 'Varslet');
        return { id, navn, medlemmer, tema, saker, horinger, sporsmal, aapne };
      })
      .sort((a, b) => a.navn.localeCompare(b.navn, 'nb'));
  }, [data, filtrert, temaFor]);
  const [valgtLiten, setValgt] = useUnderside();
  const valgt = komiteer.find((x) => x.id.toLowerCase() === valgtLiten.toLowerCase())?.id || '';
  const k = komiteer.find((x) => x.id === valgt);
  const { liste: nyheter } = useNyheter();
  const [visning, setVisning] = useState<'aapne' | 'horinger' | 'sporsmal' | 'behandlet' | 'medier'>('aapne');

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
    const mnd = maneder().slice(-18);
    const komiteGraf: GrafSpec = {
      id: `komite-mnd-${k.id}`, tittel: `${k.navn}: aktivitet per måned`, form: 'stolpe', kilde: 'Stortinget',
      kategorier: mnd.map(mndNavn),
      serier: [
        { navn: 'Nye saker', farge: '#2F86B8', data: mnd.map((m) => k.saker.filter((e) => e.dato && mndNokkel(e.dato) === m).length) },
        { navn: 'Spørsmål på området', farge: '#E5402A', data: mnd.map((m) => k.sporsmal.filter((e) => e.dato && mndNokkel(e.dato) === m).length) },
      ],
    };
    const spPartier = PARTI_REKKEFOLGE.filter((p) => k.sporsmal.some((e) => e.fra && data.personer[e.fra]?.parti === p));
    const partiGraf: GrafSpec = {
      id: `komite-parti-${k.id}`, tittel: 'Hvem spør på området', undertittel: 'Spørsmål per parti', form: 'stolpe', kilde: 'Stortinget',
      kategorier: spPartier.map((p) => PARTIER[p]?.kort || p),
      serier: [{ navn: 'Spørsmål', data: spPartier.map((p) => k.sporsmal.filter((e) => e.fra && data.personer[e.fra]?.parti === p).length), fargerPerPunkt: spPartier.map(partiFarge) }],
    };
    const komiteNyheter = k.tema ? nyheter.filter((n) => n.kat === k.tema) : [];
    const partier = PARTI_REKKEFOLGE.map((p) => [p, k.medlemmer.filter((m) => data.personer[m]?.parti === p).length] as const).filter(([, n]) => n);
    return (
      <>
        <div className="lokale-filtre">
          <button className="knapp knapp--naken" onClick={() => setValgt('')}>← Alle komiteene</button>
          <select className="sesjonvelger" value={valgt} onChange={(e) => setValgt(e.target.value.toLowerCase())} aria-label="Velg komité">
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
        <div className="rutenett-2">
          <Graf spec={komiteGraf} />
          <Graf spec={partiGraf} />
        </div>
        <div className="lokale-filtre">
          <Segment etikett="Vis" verdi={visning} sett={setVisning} valg={[
            { id: 'aapne', navn: `Til behandling (${k.aapne.length})` }, { id: 'horinger', navn: `Høringer (${k.horinger.length})` },
            ...(k.tema ? [{ id: 'sporsmal' as const, navn: `Spørsmål (${k.sporsmal.length})` }] : []),
            { id: 'behandlet', navn: `Behandlet (${k.saker.length - k.aapne.length})` }, ...(k.tema ? [{ id: 'medier' as const, navn: `I mediene (${komiteNyheter.length})` }] : []),
          ]} />
        </div>
        {visning === 'aapne' && <ElementListe liste={k.aapne} tom="Ingen saker til behandling." />}
        {visning === 'horinger' && <ElementListe liste={k.horinger} side={15} />}
        {visning === 'sporsmal' && <ElementListe liste={k.sporsmal} side={20} />}
        {visning === 'behandlet' && <ElementListe liste={k.saker.filter((e) => !k.aapne.includes(e))} side={15} />}
        {visning === 'medier' && (komiteNyheter.length ? <ul className="elementer">{komiteNyheter.slice(0, 60).map((n) => <NyhetRad key={n.url} n={n} />)}</ul> : <p className="tomt">Ingen politiske nyheter på området de siste ukene.</p>)}
      </>
    );
  }
  return (
    <>
      <div className="komite-rutenett">
        {komiteer.map((x) => (
          <button key={x.id} className="komite-kort" onClick={() => setValgt(x.id.toLowerCase())}>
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

