'use client';
// WA Public Affairs: statsbudsjettet. Budsjettsakene i Stortinget og hvor de står, budsjettåret, bevilgninger per
// departement (fra config/pa/statsbudsjett.json) og statsregnskapet måned for måned (SSB).
import { useEffect, useMemo, useState } from 'react';
import { api } from '@/lib/sektor';
import { useData, Seksjon, ElementListe, Segment, Stat } from '../../felles';
import { Graf } from '../../Graf';
import type { GrafSpec } from '@/lib/graf';

interface Regnskap { oppdatert: string; kilde: string; tittel?: string; dimensjoner: string[]; rader: Record<string, string | number>[] }
interface Kapittel { nr: number; navn: string; kat: string; omr: string; b: number; poster: { nr: number; navn: string; b: number; stikkord?: string }[] }
interface Budsjett { aar: number; navn: string; departementer: { navn: string; utgifter: number; inntekter: number; utgifterUtenLan: number; kapitler: Kapittel[] }[]; omrader: { navn: string; utgifter: number }[] }
interface BudsjettFil { kilde: string; forklaring?: string; budsjetter: Budsjett[] }
const mrd = (mill: number) => `${(mill / 1000).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} mrd.`;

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
  const [fil, setFil] = useState<BudsjettFil | null>(null);
  useEffect(() => { fetch(api('budsjett')).then((x) => x.json()).then(setFil).catch(() => {}); }, []);
  const budsjetter = fil?.budsjetter || [];
  const [aar, setAar] = useState('');
  const b = budsjetter.find((x) => String(x.aar) === aar) || budsjetter[0];
  const [utenLan, setUtenLan] = useState(false);
  const [q, setQ] = useState('');
  const deper = useMemo(() => (b ? [...b.departementer].filter((x) => x.navn !== 'Ymse').sort((x, y) => (utenLan ? y.utgifterUtenLan - x.utgifterUtenLan : y.utgifter - x.utgifter)) : []), [b, utenLan]);
  const sumUtg = b ? b.departementer.reduce((a, x) => a + (utenLan ? x.utgifterUtenLan : x.utgifter), 0) : 0;
  const sumInn = b ? b.departementer.reduce((a, x) => a + x.inntekter, 0) : 0;

  const depGraf: GrafSpec | null = useMemo(() => (b ? {
    id: `pa-budsjett-${b.aar}-${utenLan}`, tittel: `${b.navn}: utgifter per departement`, undertittel: `Milliarder kroner${utenLan ? ', uten lån, aksjer og fondsoverføringer (post 90–99)' : ''}`, kilde: fil?.kilde || 'Gul bok', form: 'liggende',
    kategorier: deper.map((x) => x.navn.replace('departementet', 'dep.')),
    serier: [{ navn: 'Utgifter', data: deper.map((x) => Math.round((utenLan ? x.utgifterUtenLan : x.utgifter) / 100) / 10), farge: '#2F86B8' }],
  } : null), [b, deper, utenLan, fil]);
  const omrGraf: GrafSpec | null = useMemo(() => (b?.omrader?.length ? {
    id: `pa-budsjett-omr-${b.aar}`, tittel: 'Utgifter per programområde', undertittel: 'Milliarder kroner', kilde: fil?.kilde || 'Gul bok', form: 'liggende',
    kategorier: b.omrader.slice(0, 20).map((x) => x.navn),
    serier: [{ navn: 'Utgifter', data: b.omrader.slice(0, 20).map((x) => Math.round(x.utgifter / 100) / 10), farge: '#2E9E6E' }],
  } : null), [b, fil]);
  const innGraf: GrafSpec | null = useMemo(() => {
    if (!b) return null;
    const alle = b.departementer.flatMap((x) => x.kapitler.filter((k) => k.nr >= 3000)).sort((x, y) => y.b - x.b).slice(0, 15);
    return { id: `pa-budsjett-inn-${b.aar}`, tittel: 'De største inntektene', undertittel: 'Milliarder kroner per kapittel', kilde: fil?.kilde || 'Gul bok', form: 'liggende', kategorier: alle.map((k) => `${k.nr} ${k.navn}`), serier: [{ navn: 'Inntekter', data: alle.map((k) => Math.round(k.b / 100) / 10), farge: '#DDA21A' }] };
  }, [b, fil]);
  const treff = useMemo(() => {
    if (!b || q.trim().length < 3) return [];
    const ql = q.toLowerCase();
    return b.departementer.flatMap((dep) => dep.kapitler.flatMap((k) => k.poster.filter((p) => `${k.nr} ${k.navn} ${p.navn} ${k.kat}`.toLowerCase().includes(ql)).map((p) => ({ dep: dep.navn, k, p })))).slice(0, 80);
  }, [b, q]);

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
      {b ? (
        <>
          <h2 className="pa-tittel">{b.navn}</h2>
          <div className="stats kompakt">
            <Stat tall={mrd(sumUtg)} etikett="utgifter" hint={utenLan ? 'uten lån og fondsoverføringer' : 'alle utgiftskapitler'} />
            <Stat tall={mrd(sumInn)} etikett="inntekter" hint="inkludert petroleumsinntektene" />
            <Stat tall={deper[0]?.navn.replace('departementet', 'dep.') || '–'} etikett="største departement" hint={deper[0] ? mrd(utenLan ? deper[0].utgifterUtenLan : deper[0].utgifter) : ''} />
            <Stat tall={b.departementer.reduce((a, x) => a + x.kapitler.length, 0)} etikett="budsjettkapitler" />
          </div>
          <div className="lokale-filtre">
            {budsjetter.length > 1 && <Segment etikett="Budsjett" verdi={String(b.aar)} sett={setAar} valg={budsjetter.map((x) => ({ id: String(x.aar), navn: x.navn }))} />}
            <label className="bryter"><input type="checkbox" checked={utenLan} onChange={(x) => setUtenLan(x.target.checked)} /> Uten lån, aksjer og fondsoverføringer</label>
          </div>
          <div className="rutenett-2">
            {depGraf && <Graf spec={depGraf} />}
            {omrGraf && <Graf spec={omrGraf} />}
          </div>
          {innGraf && <Graf spec={innGraf} />}
          <Seksjon tittel="Departementene">
            <div className="tabell-rull">
              <table className="pa-tabell">
                <thead><tr><th>Departement</th><th style={{ textAlign: 'right' }}>Utgifter</th><th style={{ textAlign: 'right' }}>Uten lån og fond</th><th style={{ textAlign: 'right' }}>Inntekter</th><th style={{ textAlign: 'right' }}>Andel</th></tr></thead>
                <tbody>
                  {deper.map((x) => (
                    <tr key={x.navn}>
                      <td>{x.navn}</td><td style={{ textAlign: 'right' }}>{mrd(x.utgifter)}</td><td style={{ textAlign: 'right' }}>{mrd(x.utgifterUtenLan)}</td><td style={{ textAlign: 'right' }}>{mrd(x.inntekter)}</td>
                      <td style={{ textAlign: 'right' }}>{((utenLan ? x.utgifterUtenLan : x.utgifter) / sumUtg * 100).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} %</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="dempet liten-tekst">{fil?.forklaring} Detaljene kapittel for kapittel står på siden til hvert departement under Regjeringen › Departementene.</p>
          </Seksjon>
          <Seksjon tittel="Søk i budsjettet">
            <input className="sokefelt" type="search" placeholder="Søk etter kapittel eller post, for eksempel «politi», «barnetrygd» eller «1352»" value={q} onChange={(x) => setQ(x.target.value)} aria-label="Søk i budsjettet" />
            {treff.length > 0 && (
              <div className="tabell-rull">
                <table className="pa-tabell">
                  <thead><tr><th>Kap.</th><th>Post</th><th>Navn</th><th>Departement</th><th style={{ textAlign: 'right' }}>Mill. kr</th></tr></thead>
                  <tbody>{treff.map((t) => <tr key={`${t.k.nr}-${t.p.nr}`}><td>{t.k.nr}</td><td>{t.p.nr}</td><td>{t.k.navn}: {t.p.navn}{t.p.stikkord && <span className="dempet"> ({t.p.stikkord})</span>}</td><td className="dempet">{t.dep}</td><td style={{ textAlign: 'right' }}>{t.p.b.toLocaleString('nb-NO')}</td></tr>)}</tbody>
                </table>
              </div>
            )}
            {q.trim().length >= 3 && !treff.length && <p className="tomt">Ingen treff.</p>}
          </Seksjon>
        </>
      ) : (
        <p className="dempet"><span className="spinner" /> Laster budsjettet …</p>
      )}
      {regnskapGraf && <Graf spec={regnskapGraf} hoyde={360} />}
      <Seksjon tittel={`Budsjettsakene i Stortinget (${saker.length})`}><ElementListe liste={saker} side={15} /></Seksjon>
      <Seksjon tittel={`Fra departementene (${fraRegjeringen.length})`}><ElementListe liste={fraRegjeringen} side={10} /></Seksjon>
      <Seksjon tittel={`Spørsmål om budsjettet (${sporsmal.length})`}><ElementListe liste={sporsmal} side={10} /></Seksjon>
    </>
  );
}
