'use client';
// Publiseringer: alt departementene publiserer på regjeringen.no, med filtre, dublettgruppering, begrunnede
// vesentlige endringer og publiseringsstatistikk som sekundær informasjon.
import { useMemo } from 'react';
import { useData } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { FilterRad, useRegFilter, usePubliseringer, PUBTYPER, pubType, vesentlig, grupper, iPeriode, sokTreff, depTreff, PubListe, Laster, Kilde, CsvKnapp, lastNedCsv, depAvRss, DEPER, type Pub } from './felles';

const GRUPPER: { navn: string; farge: string; typer: string[] }[] = [
  { navn: 'Nyheter, pressemeldinger og taler', farge: '#9DB7C9', typer: ['Nyhet', 'Presseinvitasjon'] },
  { navn: 'Høringer', farge: '#2F86B8', typer: ['Høring'] },
  { navn: 'Proposisjoner og meldinger', farge: '#E5402A', typer: ['Proposisjon', 'Stortingsmelding'] },
  { navn: 'NOU-er og rapporter', farge: '#DDA21A', typer: ['NOU', 'Rapport'] },
  { navn: 'Strategier, planer og forskrifter', farge: '#2E9E6E', typer: ['Strategi/plan', 'Forskrift'] },
  { navn: 'Andre dokumenter', farge: '#8A877F', typer: ['Dokument'] },
];

/**
 * Når dataene for en dokumenttype er komplette fra: for hvert departement den eldste publiseringen vi har i strømmen,
 * og for alle departementene samlet den seneste av disse. Før dette kan publiseringer mangle; etter er nuller ekte nuller.
 */
export function dekning(liste: Pub[]) {
  const forst = new Map<string, string>();
  for (const p of liste) { const k = `${p.dep}|${p.type}`; if (!forst.has(k) || p.dato < forst.get(k)!) forst.set(k, p.dato); }
  const perType: Record<string, string> = {};
  for (const [k, d] of forst) { const t = k.split('|')[1]; if (!perType[t] || d > perType[t]) perType[t] = d; }
  return { perType, perDepType: forst };
}

export function Publiseringer() {
  const { data } = useData();
  const fl = useRegFilter('rpubliseringer', { periode: '90d' });
  const { f, sett } = fl;
  const { liste, laster, feil } = usePubliseringer();
  const filtrert = useMemo(() => liste.filter((p) =>
    iPeriode(p.dato, f.periode) && depTreff(f, p.dep) && (!f.omrade || p.kategori === f.omrade) && (!f.type || PUBTYPER.find((t) => t.id === f.type)?.test(p)) &&
    (f.status !== 'v' || !!vesentlig(p)) && sokTreff(`${p.tittel} ${p.beskrivelse || ''}`, f.sok),
  ), [liste, f]);
  const g = useMemo(() => grupper(filtrert), [filtrert]);
  const aar = useMemo(() => [...new Set(liste.map((p) => p.dato.slice(0, 4)))].sort().reverse(), [liste]);
  const dek = useMemo(() => dekning(liste), [liste]);

  const graf: GrafSpec | null = useMemo(() => {
    if (!filtrert.length) return null;
    const fra = filtrert[filtrert.length - 1].dato.slice(0, 7);
    const til = filtrert[0].dato.slice(0, 7);
    const mnd: string[] = [];
    for (let d = new Date(`${fra}-15`); d.toISOString().slice(0, 7) <= til; d.setMonth(d.getMonth() + 1)) mnd.push(d.toISOString().slice(0, 7));
    const perAar = mnd.length > 36;
    const kat = perAar ? [...new Set(mnd.map((m) => m.slice(0, 4)))] : mnd;
    const nokkel = (d: string) => (perAar ? d.slice(0, 4) : d.slice(0, 7));
    return {
      id: `reg-pub-${f.dep || 'alle'}-${f.periode}`, tittel: `Publisert på regjeringen.no per ${perAar ? 'år' : 'måned'}`, form: 'stolpe', stablet: true, kilde: 'regjeringen.no (RSS)',
      undertittel: 'Tomme stolper før datagrunnlaget er komplett betyr manglende data, ikke null publiseringer',
      merknad: 'Hver RSS-strøm viser bare de siste ca. 100 publiseringene. For hver dokumenttype regnes tallene som komplette fra den eldste publiseringen vi har for alle departementene. Perioder før det vises uten stolpe.',
      kategorier: kat.map((k) => (perAar ? k : new Date(`${k}-15`).toLocaleDateString('nb-NO', { month: 'short', year: '2-digit' }))),
      serier: GRUPPER.map((gr) => ({ navn: gr.navn, farge: gr.farge, data: kat.map((k) => {
        const komplett = gr.typer.every((t) => !dek.perType[t] || nokkel(dek.perType[t]) <= k);
        const n = filtrert.filter((p) => gr.typer.includes(p.type) && nokkel(p.dato) === k).length;
        return komplett || n ? n : null;
      }) })),
    };
  }, [filtrert, f.dep, f.periode, dek]);

  const perDep = useMemo(() => DEPER.filter((d) => d.rss).map((d) => ({ d, n: filtrert.filter((p) => p.dep === d.rss).length, v: filtrert.filter((p) => p.dep === d.rss && vesentlig(p)).length })).sort((a, b) => b.n - a.n), [filtrert]);

  return (
    <>
      <FilterRad fl={fl} felt={['sok', 'dep', 'omrade', 'periode']} aar={aar} sokTekst="For eksempel «jernbaneloven», «NOU» eller «tilskudd»" ekstra={<>
        <label className="velger"><span className="eyebrow">Dokumenttype</span>
          <select value={f.type} onChange={(e) => sett({ type: e.target.value })}>
            <option value="">Alle typer</option>
            {PUBTYPER.map((t) => <option key={t.id} value={t.id}>{t.navn}</option>)}
          </select>
        </label>
        <label className="bryter"><input type="checkbox" checked={f.status === 'v'} onChange={(e) => sett({ status: e.target.checked ? 'v' : '' })} /> Bare vesentlige endringer</label>
      </>} />
      <Laster laster={laster} feil={feil} tekst="Henter publiseringene …" />
      {!laster && (
        <>
          <p className="dempet liten-tekst">
            {filtrert.length.toLocaleString('nb-NO')} publiseringer, samlet i {g.length.toLocaleString('nb-NO')} saker. Nyheter og dokumenter om samme sak samme dag er slått sammen, med lenker til alle originalene.
            {' '}«Vesentlig» settes ut fra dokumenttypen og innholdet (lovforslag, regelverk på høring, NOU, melding, strategi eller et konkret grep i en nyhet), og begrunnelsen står ved saken. Medieomtalen finner du under <a href="#nyheter">Nyheter</a>.
          </p>
          <div className="rad-hoyre"><CsvKnapp onClick={() => lastNedCsv('regjeringen-publiseringer', ['Dato', 'Departement', 'Type', 'Tittel', 'Vesentlig', 'Lenke'], filtrert.map((p) => [p.dato.slice(0, 10), depAvRss(p.dep)?.rent, pubType(p), p.tittel, vesentlig(p)?.grunn, p.url]))} /></div>
          <PubListe grupper={g} tom="Ingen publiseringer med disse filtrene." />
          <details className="sekundaer">
            <summary>Publiseringsstatistikk og datagrunnlag</summary>
            {graf && <Graf spec={graf} />}
            <div className="tabell-rull">
              <table className="pa-tabell">
                <thead><tr><th style={{ textAlign: 'left' }}>Departement</th><th>Publisert</th><th>Vesentlige</th><th>Komplett historikk fra (nyheter / dokumenter)</th></tr></thead>
                <tbody>{perDep.map(({ d, n, v }) => (
                  <tr key={d.nokkel}><td style={{ textAlign: 'left' }}><a href={`#regjering/etater/${d.nokkel}`}>{d.rent}</a></td><td>{n}</td><td>{v}</td>
                    <td className="dempet">{[dek.perDepType.get(`${d.rss}|Nyhet`), dek.perDepType.get(`${d.rss}|Proposisjon`)].map((x) => (x ? new Date(x).toLocaleDateString('nb-NO', { month: 'short', year: 'numeric' }) : 'ingen')).join(' / ')}</td></tr>
                ))}</tbody>
              </table>
            </div>
            <Kilde kilde="regjeringen.no, RSS-strømmer per departement og dokumenttype (nyheter, dokumenter, høringer, NOU-er, meldinger, proposisjoner, rapporter og planer)" oppdatert={data.meta.oppdatert}
              merknad="Hver strøm viser de siste ca. 100 publiseringene, og dashbordet lagrer alt fortløpende. Typestrømmene gir NOU-er og meldinger tilbake til 1990-tallet, mens nyhetene bare går noen måneder tilbake for departementer som publiserer mye. Før datoen i tabellen kan publiseringer mangle; etter den er historikken komplett. Digitaliserings- og forvaltningsdepartementet har ikke egen strøm på regjeringen.no." />
          </details>
        </>
      )}
    </>
  );
}
