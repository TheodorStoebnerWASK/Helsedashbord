'use client';
// Målingsarkiv: alle enkeltmålinger (storting, kommunestyre og fylkesting) med filtre for dato, valgtype, institutt,
// oppdragsgiver, kommune og fylke, søk og sortering etter parti. Klikk en måling for graf mot forrige måling fra samme
// institutt, eller huk av flere for å sammenligne dem. Utvalget kan også vises som graf over tid.
import { useEffect, useMemo, useState } from 'react';
import { usePaStart } from '../oversikt/felles';
import { Seksjon, Segment } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { useMalinger, Laster, kortNavn, farge, fmt, dato, idag, resultatFor, maalt, POP, SISTE_VALG, type Maling } from './felles';

type Valgtype = 'st' | 'ko' | 'fy' | 'kon' | 'fyn';
interface Rad extends Maling { sted?: string; type: Valgtype }
const TYPER: { id: Valgtype; navn: string }[] = [
  { id: 'st', navn: 'Stortingsvalg' }, { id: 'ko', navn: 'Kommunestyre, lokale' }, { id: 'fy', navn: 'Fylkesting, lokale' },
  { id: 'kon', navn: 'Kommunestyre, nasjonale' }, { id: 'fyn', navn: 'Fylkesting, nasjonale' },
];

export function Arkiv() {
  const { d, feil } = useMalinger();
  const [type, setType] = useState<Valgtype>('st');
  const [fra, setFra] = useState('2008-01-01');
  const [til, setTil] = useState(idag());
  const [byra, setByra] = useState('');
  const [oppdrag, setOppdrag] = useState('');
  const [sted, setSted] = useState('');
  const [q, setQ] = useState('');
  const [sorter, setSorter] = useState('dato');
  const [antall, setAntall] = useState(30);
  const [valgt, setValgt] = useState<Rad | null>(null);
  const [huket, setHuket] = useState<Rad[]>([]);
  const [visGraf, setVisGraf] = useState(false);
  // Åpnet fra Sammendrag: en bestemt måling (dato og institutt) eller en valgtype
  const start = usePaStart('malinger/markiv');

  const alle: Rad[] = useMemo(() => {
    if (!d) return [];
    if (type === 'st') return d.malinger.map((m) => ({ ...m, type }));
    if (type === 'kon' || type === 'fyn') return (d.lokalt?.land?.[type === 'kon' ? 'kommune' : 'fylke']?.malinger || []).map((m) => ({ ...m, type }));
    return Object.values((type === 'ko' ? d.lokalt?.kommuner : d.lokalt?.fylker) || {}).flatMap((e) => e.malinger.map((m) => ({ ...m, sted: e.navn, type })));
  }, [d, type]);
  useEffect(() => {
    if (!start) return;
    if (start.type && start.type !== type) { setType(start.type as Valgtype); return; }
    if (start.dato && type === 'st') { const m = alle.find((x) => x.d === start.dato && x.b === start.byra); if (m) setValgt(m); }
  }, [start, alle]); // eslint-disable-line react-hooks/exhaustive-deps
  const partier = useMemo(() => (type === 'st' ? d?.partier : ['Ap', 'Høyre', 'Frp', 'SV', 'Sp', 'KrF', 'Venstre', 'MDG', 'Rødt', 'Andre']) || [], [d, type]);
  const steder = useMemo(() => [...new Set(alle.map((m) => m.sted).filter((x): x is string => !!x))].sort((a, b) => a.localeCompare(b, 'nb')), [alle]);
  const utvalg = useMemo(() => {
    const ql = q.toLowerCase();
    const l = alle.filter((m) => m.d >= fra && m.d <= til && (!byra || m.b === byra) && (!oppdrag || m.o === oppdrag) && (!sted || m.sted === sted) && (!ql || `${m.b} ${m.o || ''} ${m.sted || ''}`.toLowerCase().includes(ql)));
    return sorter === 'dato' ? l.sort((a, b) => b.d.localeCompare(a.d)) : l.sort((a, b) => (maalt(b.p[sorter]) ?? -1) - (maalt(a.p[sorter]) ?? -1));
  }, [alle, fra, til, byra, oppdrag, sted, q, sorter]);
  if (!d?.snitt?.length) return <Laster d={d} feil={feil} />;

  const tell = (f: (m: Rad) => string | undefined) => [...alle.reduce((a, m) => { const k = f(m); if (k) a.set(k, (a.get(k) || 0) + 1); return a; }, new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]);
  const p = partier.filter((x) => x !== 'Andre');
  const navn = (m: Rad) => `${m.sted ? `${m.sted}: ` : ''}${m.b}${m.o ? ` / ${m.o}` : ''}, ${dato(m.d)}`;
  const forrige = valgt ? alle.filter((m) => m.b === valgt.b && m.sted === valgt.sted && m.d < valgt.d).sort((a, b) => b.d.localeCompare(a.d))[0] : undefined;
  const enkelt: GrafSpec | null = valgt ? {
    id: `pa-m-arkiv-${valgt.b}-${valgt.d}-${valgt.sted || ''}`, tittel: navn(valgt), undertittel: forrige ? `Prosent. Mot forrige måling fra ${valgt.b}${valgt.sted ? ` i ${valgt.sted}` : ''} (${dato(forrige.d)})` : 'Prosent',
    kilde: POP, datatype: 'maling', form: 'stolpe', enhet: '%', desimaler: 1, kategorier: p.map(kortNavn),
    serier: [...(forrige ? [{ navn: `Forrige (${dato(forrige.d)})`, data: p.map((x) => forrige.p[x] ?? null), farge: '#C9C5BB' }] : []), { navn: dato(valgt.d), data: p.map((x) => valgt.p[x] ?? null), fargerPerPunkt: p.map(farge) }],
  } : null;
  const sml: GrafSpec | null = huket.length > 1 ? {
    id: `pa-m-arkiv-sml-${huket.map((m) => m.d + m.b).join('')}`, tittel: `Sammenligning av ${huket.length} målinger`, undertittel: 'Prosent', kilde: POP, datatype: 'maling', form: 'stolpe', enhet: '%', desimaler: 1,
    kategorier: p.map(kortNavn), serier: huket.map((m, i) => ({ navn: navn(m), farge: ['#0A0A0A', '#3D99C7', '#E5402A', '#2E9E6E', '#C9A227', '#7D5BA6'][i], data: p.map((x) => m.p[x] ?? null) })),
    merknad: 'Målinger fra ulike institutter, tidspunkter og steder kan ha ulike utvalg og metoder.',
  } : null;
  const tidsgraf: GrafSpec | null = visGraf && utvalg.length > 1 ? {
    id: `pa-m-arkiv-tid-${type}-${byra}-${oppdrag}-${sted}-${fra}-${til}`, tittel: `Utvalget over tid (${utvalg.length} målinger)`, undertittel: `Prosent. ${[TYPER.find((t) => t.id === type)?.navn, byra, oppdrag, sted].filter(Boolean).join(', ')}`,
    kilde: POP, datatype: 'maling', form: 'linje', enhet: '%', desimaler: 1, skraEtiketter: true, kobleHull: true,
    kategorier: [...utvalg].sort((a, b) => a.d.localeCompare(b.d)).map((m) => dato(m.d)),
    serier: p.map((x) => ({ navn: kortNavn(x), farge: farge(x), data: [...utvalg].sort((a, b) => a.d.localeCompare(b.d)).map((m) => maalt(m.p[x])) })),
    merknad: 'Hver måling er ett punkt, så avstanden mellom punktene er ikke tidsriktig.',
  } : null;
  const veksle = (m: Rad) => setHuket((h) => (h.includes(m) ? h.filter((x) => x !== m) : h.length >= 6 ? h : [...h, m]));
  const nullstill = () => { setByra(''); setOppdrag(''); setSted(''); setQ(''); setFra('2008-01-01'); setTil(idag()); };
  return (
    <>
      <div className="lokale-filtre">
        <Segment etikett="Valgtype" verdi={type} sett={(t) => { setType(t); setSted(''); setByra(''); setOppdrag(''); setHuket([]); setValgt(null); setSorter('dato'); }} valg={TYPER} />
      </div>
      <div className="lokale-filtre">
        <label className="velger-etikett">Fra <input type="date" value={fra} min="2008-01-01" max={til} onChange={(e) => e.target.value && setFra(e.target.value)} /></label>
        <label className="velger-etikett">Til <input type="date" value={til} min={fra} max={idag()} onChange={(e) => e.target.value && setTil(e.target.value)} /></label>
        <select className="sesjonvelger" value={byra} onChange={(e) => setByra(e.target.value)} aria-label="Institutt"><option value="">Alle institutter</option>{tell((m) => m.b).map(([b, n]) => <option key={b} value={b}>{b} ({n})</option>)}</select>
        <select className="sesjonvelger" value={oppdrag} onChange={(e) => setOppdrag(e.target.value)} aria-label="Oppdragsgiver"><option value="">Alle oppdragsgivere</option>{tell((m) => m.o).map(([b, n]) => <option key={b} value={b}>{b} ({n})</option>)}</select>
        {steder.length > 0 && <select className="sesjonvelger" value={sted} onChange={(e) => setSted(e.target.value)} aria-label={type === 'ko' ? 'Kommune' : 'Fylke'}><option value="">Alle {type === 'ko' ? 'kommuner' : 'fylker'} ({steder.length})</option>{steder.map((s) => <option key={s}>{s}</option>)}</select>}
        <select className="sesjonvelger" value={sorter} onChange={(e) => setSorter(e.target.value)} aria-label="Sorter"><option value="dato">Nyeste først</option>{p.map((x) => <option key={x} value={x}>Høyest for {kortNavn(x)}</option>)}</select>
        <input className="sokefelt okonomi-sok" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søk etter institutt, oppdragsgiver eller sted" aria-label="Søk i målinger" />
      </div>
      <p className="dempet liten-tekst">{utvalg.length} av {alle.length} målinger. <button className="lenkeknapp" onClick={nullstill}>Nullstill filtre</button> · <button className="lenkeknapp" onClick={() => setVisGraf(!visGraf)}>{visGraf ? 'Skjul graf over tid' : 'Lag graf av utvalget'}</button>{huket.length ? <> · {huket.length} valgt for sammenligning <button className="lenkeknapp" onClick={() => setHuket([])}>Fjern</button></> : ' · Huk av opptil seks målinger for å sammenligne dem'}</p>
      {tidsgraf && <Graf spec={tidsgraf} hoyde={400} />}
      {sml && <Graf spec={sml} />}
      {enkelt && <div className="maling-valgt"><button className="lukk-knapp" onClick={() => setValgt(null)} aria-label="Lukk">×</button><Graf spec={enkelt} /></div>}
      <Seksjon tittel="Målinger" hoyre={<span className="dempet liten-tekst">Klikk på en måling for graf mot forrige måling</span>}>
        <div className="tabell-rull">
          <table className="pa-tabell">
            <thead><tr><th aria-label="Sammenlign" />{type === 'ko' || type === 'fy' ? <th>Sted</th> : null}<th>Institutt</th><th>Oppdragsgiver</th><th>Dato</th>{partier.map((x) => <th key={x} style={{ color: farge(x) }}>{kortNavn(x)}</th>)}</tr></thead>
            <tbody>
              {utvalg.slice(0, antall).map((m, i) => (
                <tr key={i} className={`klikkbar${valgt === m ? ' valgt' : ''}`} onClick={() => setValgt(m)}>
                  <td onClick={(e) => e.stopPropagation()}><input type="checkbox" checked={huket.includes(m)} onChange={() => veksle(m)} aria-label="Sammenlign" /></td>
                  {m.sted !== undefined && <td>{m.sted}</td>}<td>{m.b}</td><td className="dempet">{m.o || ''}</td><td>{dato(m.d)}</td>
                  {partier.map((x) => <td key={x} className="tall">{fmt(m.p[x])}</td>)}
                </tr>
              ))}
              {type === 'st' && d.valg?.[SISTE_VALG[0]] && <tr className="dempet"><td /><td><strong>Valget {SISTE_VALG[0]}</strong></td><td /><td>{dato(SISTE_VALG[1])}</td>{partier.map((x) => <td key={x} className="tall">{fmt(resultatFor(d.valg[SISTE_VALG[0]], x))}</td>)}</tr>}
            </tbody>
          </table>
        </div>
        {antall < utvalg.length && <button className="knapp knapp-lys vis-flere" onClick={() => setAntall(antall + 100)}>Vis flere ({utvalg.length - antall} igjen)</button>}
      </Seksjon>
      <p className="dempet liten-tekst">Kilde: <a href="https://www.pollofpolls.no/" target="_blank" rel="noreferrer">pollofpolls.no</a>. Nasjonale stortingsmålinger fra 2008, lokale målinger fra september 2019. Hentes hver dag. Sist oppdatert {dato(d.oppdatert.slice(0, 10))}.</p>
    </>
  );
}
