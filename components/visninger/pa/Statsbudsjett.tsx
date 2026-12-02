'use client';
// WA Public Affairs: statsbudsjettet. Budsjettsakene i Stortinget og hvor de står, budsjettåret, bevilgninger per
// departement (fra config/pa/statsbudsjett.json) og statsregnskapet måned for måned (SSB).
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/sektor';
import { useData, Seksjon, ElementListe, Segment, Stat } from '../../felles';
import { Graf } from '../../Graf';
import type { GrafSpec } from '@/lib/graf';
import budsjett from '@/config/pa/statsbudsjett.json';

interface Regnskap { oppdatert: string; kilde: string; tittel?: string; dimensjoner: string[]; rader: Record<string, string | number>[] }
interface Budsjett { aar: number; navn: string; departementer: { navn: string; utgifter: number; inntekter?: number }[] }

const BUDSJETT_RX = /statsbudsjett|nasjonalbudsjett|prop\. 1 s|tilleggsbevilgning|omprioritering|nysaldering|skatter?,? avgifter og toll|rammeområde/i;
// Budsjettåret slik det vanligvis går. Datoene varierer litt fra år til år.
const AARET = [
  { mnd: 'Januar–mars', hva: 'Departementene lager budsjettforslag; regjeringen har sin første budsjettkonferanse i mars.' },
  { mnd: 'Mai', hva: 'Revidert nasjonalbudsjett legges fram (midten av mai) og vedtas i juni.' },
  { mnd: 'August', hva: 'Regjeringens avsluttende budsjettkonferanse.' },
  { mnd: 'Oktober', hva: 'Statsbudsjettet (Prop. 1 S og Gul bok) legges fram dagen etter at Stortinget åpner.' },
  { mnd: 'November', hva: 'Finanskomiteens innstilling og rammevedtaket; nysalderingen av årets budsjett.' },
  { mnd: 'Desember', hva: 'Fagkomiteenes innstillinger og vedtak per rammeområde; budsjettet er ferdig vedtatt før jul.' },
];
const mndKort = (t: string) => { const m = /^(\d{4})M(\d{2})$/.exec(t); return m ? `${['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'][Number(m[2]) - 1]} ${m[1].slice(2)}` : t; };

export function Statsbudsjett() {
  const { filtrert, data } = useData();
  const saker = useMemo(() => filtrert.filter((e) => (e.type === 'sak' || e.type === 'horing') && BUDSJETT_RX.test(`${e.tittel} ${e.fullTittel || ''}`)), [filtrert]);
  const aapne = saker.filter((e) => e.type === 'sak' && (e.status === 'Til behandling' || e.status === 'Varslet'));
  const fraRegjeringen = useMemo(() => filtrert.filter((e) => e.type === 'regjering' && BUDSJETT_RX.test(`${e.tittel} ${e.beskrivelse || ''}`)), [filtrert]);
  const sporsmal = useMemo(() => filtrert.filter((e) => ['skriftlig', 'muntlig', 'interpellasjon'].includes(e.type) && /budsjett/i.test(e.tittel)), [filtrert]);
  const [r, setR] = useState<Regnskap | null>(null);
  useEffect(() => { fetch(api('statsregnskap')).then((x) => x.json()).then(setR).catch(() => {}); }, []);
  const budsjetter = (budsjett.budsjetter || []) as Budsjett[];
  const [aar, setAar] = useState(String(budsjetter[0]?.aar || ''));
  const b = budsjetter.find((x) => String(x.aar) === aar);

  const depGraf: GrafSpec | null = useMemo(() => (b ? {
    id: `pa-budsjett-${b.aar}`, tittel: `${b.navn}: utgifter per departement`, undertittel: 'Millioner kroner', kilde: budsjett.kilde || 'Gul bok', form: 'liggende',
    kategorier: [...b.departementer].sort((x, y) => y.utgifter - x.utgifter).map((x) => x.navn),
    serier: [{ navn: 'Utgifter', data: [...b.departementer].sort((x, y) => y.utgifter - x.utgifter).map((x) => x.utgifter), farge: '#2F86B8' }],
  } : null), [b]);

  // Statsregnskapet: én serie per kombinasjon av de andre dimensjonene (for eksempel inntekter og utgifter)
  const regnskapGraf: GrafSpec | null = useMemo(() => {
    if (!r?.rader?.length) return null;
    const andre = r.dimensjoner.filter((x) => !/tid/i.test(x) && new Set(r.rader.map((y) => y[x])).size > 1);
    const tider = [...new Set(r.rader.map((x) => String(x.tid)))].sort();
    const serier = new Map<string, Record<string, number>>();
    for (const x of r.rader) {
      const navn = andre.map((a) => { const t = String(x[a]).replace(/^[A-Z]\.\s*/, '').toLowerCase(); return t.charAt(0).toUpperCase() + t.slice(1).replace(/statens pensjonsfond - utland/, 'Statens pensjonsfond utland'); }).join(' · ') || 'Verdi';
      if (!serier.has(navn)) serier.set(navn, {});
      serier.get(navn)![String(x.tid)] = Number(x.v);
    }
    const valgte = [...serier.entries()].slice(0, 6);
    return {
      id: 'pa-statsregnskap', tittel: 'Statsregnskapet måned for måned', undertittel: `${r.tittel || ''} (mill. kr)`.trim(), kilde: r.kilde, form: 'linje',
      kategorier: tider.map(mndKort),
      serier: valgte.map(([navn, v], i) => ({ navn, data: tider.map((t) => v[t] ?? 0), farge: ['#2F86B8', '#E5402A', '#2E9E6E', '#DDA21A', '#8A5AB0', '#685048'][i] })),
    };
  }, [r]);

  const komiteNavn = (id?: string) => (id ? data.komiteNavn[id] || id : 'Ikke fordelt');
  const perKomite = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of aapne) m.set(komiteNavn(e.komite), (m.get(komiteNavn(e.komite)) || 0) + 1);
    return [...m.entries()].sort((a, c) => c[1] - a[1]);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [aapne]);

  return (
    <>
      <div className="stats kompakt">
        <Stat tall={aapne.length} etikett="budsjettsaker til behandling" hint="i Stortinget nå" />
        <Stat tall={saker.filter((e) => e.type === 'sak').length} etikett="budsjettsaker i perioden" />
        <Stat tall={fraRegjeringen.length} etikett="budsjettsaker fra departementene" />
        <Stat tall={sporsmal.length} etikett="spørsmål om budsjettet" />
      </div>
      <div className="rutenett-2">
        <div className="infoboks">
          <h3>Budsjettåret</h3>
          <ul className="enkel-liste">{AARET.map((x) => <li key={x.mnd}><strong>{x.mnd}:</strong> {x.hva}</li>)}</ul>
          <p className="dempet liten-tekst">Datoene for dette året står i Kalender under Oversikt.</p>
        </div>
        <div className="infoboks">
          <h3>Budsjettsakene til behandling, per komité</h3>
          {perKomite.length ? <ul className="enkel-liste">{perKomite.map(([k, n]) => <li key={k}>{k}: <strong>{n}</strong></li>)}</ul> : <p className="dempet">Ingen budsjettsaker til behandling akkurat nå.</p>}
        </div>
      </div>
      {budsjetter.length > 0 ? (
        <>
          {budsjetter.length > 1 && <div className="lokale-filtre"><Segment etikett="Budsjett" verdi={aar} sett={setAar} valg={budsjetter.map((x) => ({ id: String(x.aar), navn: x.navn }))} /></div>}
          {depGraf && <Graf spec={depGraf} />}
        </>
      ) : (
        <div className="infoboks">
          <h3>Bevilgninger per departement</h3>
          <p>Regjeringen.no og statsbudsjettet.no stenger for automatisk henting, så tallene per departement kan ikke hentes direkte. Legg tallene fra Gul bok («Statsbudsjettet i tall») inn i <code>config/pa/statsbudsjett.json</code>, eller send Excel-filen til teamet som drifter dashbordet, så vises de her.</p>
        </div>
      )}
      {regnskapGraf && <Graf spec={regnskapGraf} hoyde={360} />}
      <Seksjon tittel={`Budsjettsakene i Stortinget (${saker.length})`}><ElementListe liste={saker} side={15} /></Seksjon>
      <Seksjon tittel={`Fra departementene (${fraRegjeringen.length})`}><ElementListe liste={fraRegjeringen} side={10} /></Seksjon>
      <Seksjon tittel={`Spørsmål om budsjettet (${sporsmal.length})`}><ElementListe liste={sporsmal} side={10} /></Seksjon>
    </>
  );
}
