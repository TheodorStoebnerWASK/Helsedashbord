'use client';
// WA Public Affairs: meningsmålinger for stortingsvalg fra Poll of polls (månedssnitt, siste målinger og mandater).
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/sektor';
import { Seksjon, Segment, Stat } from '../../felles';
import { Graf } from '../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { farge, partiKortNavn, partiId } from '@/lib/paParti';

interface Maling { d: string; b: string; o?: string; p: Record<string, number | null>; m: Record<string, number | null> }
interface MalingData { oppdatert: string; kilde: string; partier: string[]; malinger: Maling[]; snitt: { mnd: string; p: Record<string, number | null>; m: Record<string, number | null> }[]; valg: Record<string, Record<string, number>> }

const ROD = ['R', 'SV', 'A', 'Sp', 'MDG'];
const BLA = ['KrF', 'V', 'H', 'FrP'];
const MND = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
const mndNavn = (m: string) => `${MND[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const dato = (d: string) => `${Number(d.slice(8, 10))}.${Number(d.slice(5, 7))}.${d.slice(0, 4)}`;
const fmt = (v?: number | null) => (v == null ? '–' : v.toLocaleString('nb-NO', { minimumFractionDigits: 1, maximumFractionDigits: 1 }));
// Valgresultatene bruker valgresultat.no sine koder; finn verdien for et Poll of polls-parti
const valgFor = (valg: Record<string, number> | undefined, parti: string) => {
  if (!valg) return undefined;
  const id = partiId(parti);
  const kode = Object.keys(valg).find((k) => partiId(k) === id);
  return kode ? valg[kode] : undefined;
};

export function Malinger() {
  const [d, setD] = useState<MalingData | null>(null);
  const [feil, setFeil] = useState('');
  const [periode, setPeriode] = useState<'valg2025' | '24' | 'alle'>('valg2025');
  useEffect(() => { fetch(api('malinger')).then((r) => r.json()).then(setD).catch(() => setFeil('Kunne ikke laste målingene.')); }, []);

  const snitt = useMemo(() => {
    if (!d?.snitt) return [];
    if (periode === 'valg2025') return d.snitt.filter((s) => s.mnd >= '2025-09');
    if (periode === '24') return d.snitt.slice(-24);
    return d.snitt.filter((s) => s.mnd >= '2021-09');
  }, [d, periode]);
  const partier = useMemo(() => (d?.partier || []).filter((p) => p !== 'Andre'), [d]);
  const siste = d?.snitt?.[d.snitt.length - 1];
  const forrige = d?.snitt?.[d.snitt.length - 2];

  const linje: GrafSpec | null = useMemo(() => (snitt.length ? {
    id: `pa-maling-${periode}`, tittel: 'Partioppslutning, gjennomsnitt per måned', undertittel: 'Prosent. Gjennomsnitt av alle nasjonale målinger publisert i måneden.',
    kilde: 'Poll of polls', form: 'linje', enhet: '%',
    kategorier: snitt.map((s) => mndNavn(s.mnd)),
    serier: partier.map((p) => ({ navn: partiKortNavn(p), data: snitt.map((s) => s.p[p] ?? 0), farge: farge(p) })),
  } : null), [snitt, partier, periode]);
  const motValg: GrafSpec | null = useMemo(() => (siste ? {
    id: 'pa-maling-mot-valg', tittel: `Snittet i ${mndNavn(siste.mnd)} mot valget 2025`, kilde: 'Poll of polls og valgresultat.no', form: 'stolpe', enhet: '%',
    kategorier: partier.map(partiKortNavn),
    serier: [
      { navn: 'Valget 2025', data: partier.map((p) => valgFor(d?.valg?.['2025'], p) ?? 0), farge: '#C9C5BB' },
      { navn: `Snitt ${mndNavn(siste.mnd)}`, data: partier.map((p) => siste.p[p] ?? 0), fargerPerPunkt: partier.map(farge) },
    ],
  } : null), [siste, partier, d]);
  const mandater: GrafSpec | null = useMemo(() => (siste ? {
    id: 'pa-maling-mandater', tittel: `Mandater med snittet i ${mndNavn(siste.mnd)}`, undertittel: '85 mandater gir flertall', kilde: 'Poll of polls (mandatberegning)', form: 'stolpe',
    kategorier: partier.map(partiKortNavn),
    serier: [{ navn: 'Mandater', data: partier.map((p) => siste.m[p] ?? 0), fargerPerPunkt: partier.map(farge) }],
  } : null), [siste, partier]);

  if (feil) return <p className="dempet">{feil}</p>;
  if (!d) return <p className="dempet"><span className="spinner" /> Laster målingene …</p>;
  if (!d.snitt?.length) return <p className="dempet">Målingene er ikke hentet ennå. De kommer med neste dataoppdatering.</p>;
  const blokk = (liste: string[]) => partier.filter((p) => liste.includes(partiId(p) || '')).reduce((a, p) => a + (siste?.m[p] || 0), 0);
  const storst = siste ? [...partier].sort((a, b) => (siste.p[b] || 0) - (siste.p[a] || 0))[0] : '';
  const endring = siste && forrige ? (siste.p[storst] || 0) - (forrige.p[storst] || 0) : 0;

  return (
    <>
      <div className="stats kompakt">
        <Stat tall={partiKortNavn(storst)} etikett={`største parti i ${mndNavn(siste!.mnd)}`} hint={`${fmt(siste!.p[storst])} % (${endring >= 0 ? '+' : ''}${fmt(endring)} fra måneden før)`} />
        <Stat tall={blokk(ROD)} etikett="mandater til de rødgrønne" hint="R, SV, Ap, Sp og MDG" />
        <Stat tall={blokk(BLA)} etikett="mandater til de borgerlige" hint="KrF, V, H og FrP" />
        <Stat tall={d.malinger.filter((m) => m.d >= `${siste!.mnd}-01`).length} etikett={`målinger i ${mndNavn(siste!.mnd)}`} />
      </div>
      <div className="lokale-filtre">
        <Segment etikett="Periode" verdi={periode} sett={setPeriode} valg={[{ id: 'valg2025', navn: 'Siden valget 2025' }, { id: '24', navn: 'Siste 24 måneder' }, { id: 'alle', navn: 'Siden 2021' }]} />
      </div>
      {linje && <Graf spec={linje} hoyde={420} />}
      <div className="rutenett-2">
        {motValg && <Graf spec={motValg} />}
        {mandater && <Graf spec={mandater} />}
      </div>
      <Seksjon tittel="Siste målinger" hoyre={<a className="dempet liten-tekst" href="https://www.pollofpolls.no/?cmd=Stortinget&do=visallesnitt" target="_blank" rel="noreferrer">Kilde: pollofpolls.no ↗</a>}>
        <div className="tabell-rull">
          <table className="pa-tabell">
            <thead><tr><th>Måling</th><th>Dato</th>{d.partier.map((p) => <th key={p} style={{ color: farge(p) }}>{partiKortNavn(p)}</th>)}</tr></thead>
            <tbody>
              {d.malinger.slice(-25).reverse().map((m, i) => (
                <tr key={i}><td>{m.b}{m.o ? <span className="dempet"> / {m.o}</span> : null}</td><td>{dato(m.d)}</td>{d.partier.map((p) => <td key={p}>{fmt(m.p[p])}</td>)}</tr>
              ))}
              {d.valg?.['2025'] && <tr className="dempet"><td><strong>Valget 2025</strong></td><td>8.9.2025</td>{d.partier.map((p) => <td key={p}>{fmt(valgFor(d.valg['2025'], p))}</td>)}</tr>}
            </tbody>
          </table>
        </div>
      </Seksjon>
    </>
  );
}
