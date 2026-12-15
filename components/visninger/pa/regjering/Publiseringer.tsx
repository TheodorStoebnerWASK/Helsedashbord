'use client';
// Publiseringer: hele arkivet og den løpende strømmen fra regjeringen.no. Bred strøm med statsrådens portrett ved hver sak; analysen ligger i et sammenleggbart panel.
// Høringer og utredninger har egne sider; her lenkes det videre.
import { useMemo, useState } from 'react';
import { useData, Segment } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { FilterRad, useRegFilter, usePubliseringer, PUBTYPER, pubType, vesentlig, grupper, iPeriode, sokTreff, depTreff, PubListe, Laster, Kilde, CsvKnapp, lastNedCsv, depAvRss, DEPER, type Pub } from './felles';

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
const mndEtikett = (m: string) => new Date(`${m}-15`).toLocaleDateString('nb-NO', { month: 'short', year: '2-digit' });

export function Publiseringer() {
  const { data, katNavn, katFarge } = useData();
  const fl = useRegFilter('rpubliseringer', { periode: '90d' });
  const { f, sett } = fl;
  const { liste, laster, feil } = usePubliseringer();
  const [flere, setFlere] = useState(false);
  const bareVes = f.status === 'v';
  const grunnlag = useMemo(() => liste.filter((p) => depTreff(f, p.dep) && (!f.omrade || p.kategori === f.omrade) && (!f.type || PUBTYPER.find((t) => t.id === f.type)?.test(p)) && sokTreff(`${p.tittel} ${p.beskrivelse || ''}`, f.sok)), [liste, f]);
  const filtrert = useMemo(() => grunnlag.filter((p) => iPeriode(p.dato, f.periode) && (!bareVes || !!vesentlig(p))), [grunnlag, f.periode, bareVes]);
  const g = useMemo(() => grupper(filtrert), [filtrert]);
  const aar = useMemo(() => [...new Set(liste.map((p) => p.dato.slice(0, 4)))].sort().reverse(), [liste]);
  const dek = useMemo(() => dekning(liste), [liste]);
  const iPer = useMemo(() => grunnlag.filter((p) => iPeriode(p.dato, f.periode)), [grunnlag, f.periode]);

  // Publiseringer per måned siste 24 måneder: alle og vesentlige. Måneder før komplett historikk vises uten verdi.
  const tidSpec: GrafSpec = useMemo(() => {
    const mnd: string[] = [];
    for (let i = 23; i >= 0; i--) { const d = new Date(); d.setUTCDate(15); d.setUTCMonth(d.getUTCMonth() - i); mnd.push(d.toISOString().slice(0, 7)); }
    const komplett = (m: string) => ['Høring', 'Proposisjon'].every((t) => !dek.perType[t] || dek.perType[t].slice(0, 7) < m);
    const na = new Date().toISOString().slice(0, 7);
    return {
      id: `reg-pub-tid-${f.dep || 'alle'}`, tittel: 'Dokumenter over tid', undertittel: 'Per måned, siste 24 måneder, uten nyheter og pressemeldinger', form: 'linje', enhet: 'dokumenter', kilde: 'regjeringen.no (RSS)',
      kategorier: mnd.map((m) => mndEtikett(m) + (m === na ? '*' : '')),
      serier: [
        { navn: 'Alle dokumenter', farge: '#8A877F', data: mnd.map((m) => (komplett(m) ? grunnlag.filter((p) => !p.nyhet && p.dato.startsWith(m)).length : null)) },
        { navn: 'Vesentlige dokumenter', farge: '#2F86B8', data: mnd.map((m) => (komplett(m) ? grunnlag.filter((p) => !p.nyhet && p.dato.startsWith(m) && vesentlig(p)).length : null)) },
      ],
      merknad: '* Inneværende måned er ikke ferdig. Nyheter er utelatt fordi historikken for dem bare går noen måneder tilbake. Måneder før komplett historikk for høringer og proposisjoner vises uten verdi.',
    };
  }, [grunnlag, dek, f.dep]);
  const depSpec: GrafSpec = useMemo(() => {
    const rader = DEPER.filter((d) => d.rss).map((d) => ({ d, n: iPer.filter((p) => p.dep === d.rss && vesentlig(p)).length })).filter((x) => x.n).sort((a, b) => b.n - a.n).slice(0, 10);
    return { id: `reg-pub-dep-${f.periode}`, tittel: 'Vesentlige saker per departement', undertittel: 'Valgt tidsrom', form: 'liggende', enhet: 'saker', kilde: 'regjeringen.no (RSS)', kategorier: rader.map((x) => x.d.kort), serier: [{ navn: 'Vesentlige saker', farge: '#2F86B8', data: rader.map((x) => x.n) }] };
  }, [iPer, f.periode]);
  const typeSpec: GrafSpec = useMemo(() => {
    const rader = PUBTYPER.map((t) => ({ t, n: iPer.filter(t.test).length })).filter((x) => x.n).sort((a, b) => b.n - a.n);
    return { id: `reg-pub-typer-${f.periode}`, tittel: 'Dokumenttyper', undertittel: 'Valgt tidsrom', form: 'liggende', enhet: 'publiseringer', kilde: 'regjeringen.no (RSS)', kategorier: rader.map((x) => x.t.navn), serier: [{ navn: 'Publiseringer', farge: '#8A877F', data: rader.map((x) => x.n) }] };
  }, [iPer, f.periode]);
  const okning = useMemo(() => {
    const na = new Date(Date.now() - 90 * 864e5).toISOString(); const for_ = new Date(Date.now() - 180 * 864e5).toISOString();
    const l = grunnlag.filter((p) => p.dato >= for_ && vesentlig(p));
    return data.taksonomi.kategorier.map((k) => ({ k, na: l.filter((p) => p.kategori === k.id && p.dato >= na).length, for: l.filter((p) => p.kategori === k.id && p.dato < na).length }))
      .filter((r) => r.na >= 3 && r.na > r.for).sort((a, b) => (b.na - b.for) - (a.na - a.for)).slice(0, 6);
  }, [grunnlag, data.taksonomi.kategorier]);

  return (
    <>
      <div className="lokale-filtre">
        <Segment etikett="Vis" verdi={bareVes ? 'v' : ''} sett={(v) => sett({ status: v })} valg={[{ id: '', navn: 'Alle publiseringer' }, { id: 'v', navn: 'Vesentlige saker' }]} />
      </div>
      <FilterRad fl={fl} felt={flere ? ['sok', 'dep', 'omrade', 'periode'] : ['sok', 'dep', 'periode']} aar={aar} sokTekst="For eksempel «jernbaneloven», «NOU» eller «tilskudd»" ekstra={<>
        {flere && <label className="velger"><span className="eyebrow">Dokumenttype</span>
          <select value={f.type} onChange={(e) => sett({ type: e.target.value })}>
            <option value="">Alle typer</option>
            {PUBTYPER.map((t) => <option key={t.id} value={t.id}>{t.navn}</option>)}
          </select>
        </label>}
        <button className="lenkeknapp" onClick={() => setFlere(!flere)}>{flere ? 'Færre filtre' : 'Flere filtre'}</button>
      </>} />
      <Laster laster={laster} feil={feil} tekst="Henter publiseringene …" />
      {!laster && (
        <>
          <section className="reg-pub-bred">
            <h2 className="pa-del-tittel">{bareVes ? 'Vesentlige saker' : 'Publiseringer'} <span className="dempet">({g.length.toLocaleString('nb-NO')} saker, {filtrert.length.toLocaleString('nb-NO')} publiseringer)</span></h2>
            <p className="dempet liten-tekst">Publiseringer om samme sak samme dag er slått sammen. Høringer med frist: <a href="#regjering/rhoringer">Høringer</a>. NOU-er og strategier med oppfølging: <a href="#regjering/rutredninger">Utredninger og strategier</a>.</p>
            <PubListe grupper={g} side={25} medBilde tom="Ingen publiseringer med disse filtrene." />
            <div className="rad-hoyre"><CsvKnapp onClick={() => lastNedCsv('regjeringen-publiseringer', ['Dato', 'Departement', 'Type', 'Tittel', 'Vesentlig', 'Lenke'], filtrert.map((p) => [p.dato.slice(0, 10), depAvRss(p.dep)?.rent, pubType(p), p.tittel, vesentlig(p)?.grunn, p.url]))} /></div>
          </section>
          <details className="pa-analysepanel">
            <summary>Analyse av publiseringene</summary>
            <div className="pa-medieanalyse">
            <Graf spec={tidSpec} />
            <Graf spec={depSpec} />
            <section className="pa-kort">
              <h3 className="pa-kort-tittel">Politikkområder med økende aktivitet</h3>
              <p className="dempet liten-tekst">Vesentlige saker siste 90 dager mot de 90 dagene før.</p>
              {okning.length ? (
                <table className="tabell kompakt">
                  <thead><tr><th>Politikkområde</th><th className="tall">Nå</th><th className="tall">Før</th><th className="tall">Endring</th></tr></thead>
                  <tbody>{okning.map((r) => <tr key={r.k.id}><td><i className="prikk" style={{ background: katFarge(r.k.id) }} /> {katNavn(r.k.id)}</td><td className="tall">{r.na}</td><td className="tall">{r.for}</td><td className="tall">+{r.na - r.for}{r.for >= 5 ? ` (+${Math.round(((r.na - r.for) / r.for) * 100)} %)` : ''}</td></tr>)}</tbody>
                </table>
              ) : <p className="tomt">Ingen områder med tydelig økning.</p>}
            </section>
            <Graf spec={typeSpec} />
            </div>
          </details>
        </>
      )}
      <Kilde kilde="regjeringen.no, RSS-strømmer per departement og dokumenttype" oppdatert={data.meta.oppdatert}
        merknad="Hver strøm viser de siste ca. 100 publiseringene, og dashbordet lagrer alt fortløpende. NOU-er og meldinger går tilbake til 1990-tallet, nyhetene bare noen måneder for departementer som publiserer mye. «Vesentlig» settes ut fra dokumenttypen og innholdet, og sakstypen står ved saken." />
    </>
  );
}
