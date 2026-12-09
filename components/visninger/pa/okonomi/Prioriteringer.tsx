'use client';
// Politiske prioriteringer: statsbudsjettets utgifter per politikkområde (programområder) over tid, i løpende og faste priser,
// som vekst og som andel av de sammenlignbare utgiftene, med regjeringsperiodene langs tidsaksen. Endringer som trolig er
// tekniske omlegginger, flagges i stedet for å tilskrives regjeringen.
import { useMemo, useState } from 'react';
import { Segment, Chips, Seksjon, Stat } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { useBudsjettposter, useNokkel, VERSJONER, FARGER, regjeringerAar, regjeringForBudsjett, BegrepLinje, KildeNote, fmt, pst, type BFil, type Versjon } from './felles';
import { OMRADER, omradeFor, summer, total, kpiIndeks, fastPris, endringer, aarMed } from './budsjettdata';

type Maal = 'nominelt' | 'faste' | 'vekst' | 'andel';
const MAAL: { id: Maal; navn: string }[] = [{ id: 'nominelt', navn: 'Kroner' }, { id: 'faste', navn: 'Faste priser' }, { id: 'vekst', navn: 'Reell vekst' }, { id: 'andel', navn: 'Andel av utgiftene' }];

export function Prioriteringer() {
  const f = useBudsjettposter();
  const n = useNokkel();
  if (!f?.poster) return f === null ? <p className="dempet"><span className="spinner" /> Laster budsjettpostene …</p> : <p className="tomt">Budsjettpostene fra DFØ er ikke hentet ennå.</p>;
  return <Innhold f={f} idx={kpiIndeks(n)} />;
}

function Innhold({ f, idx }: { f: BFil; idx: Record<string, number> | null }) {
  const [valgte, setValgte] = useState<string[]>(['helse', 'forsvar', 'utdanning', 'samferdsel', 'naering', 'klima']);
  const [maal, setMaal] = useState<Maal>('faste');
  const [versjon, setVersjon] = useState<Versjon>('saldert');
  const aar = useMemo(() => aarMed(f, versjon), [f, versjon]);
  const basis = useMemo(() => [...aar].reverse().find((a) => idx?.[a]) || aar[aar.length - 1], [aar, idx]);
  const perAar = useMemo(() => Object.fromEntries(aar.map((a) => [a, { g: summer(f, a, versjon, (_, p) => omradeFor(p.omr)), t: total(f, a, versjon) }])), [f, aar, versjon]);

  const verdiFor = (o: string, a: string): number | null => {
    const b = perAar[a]?.g[o]; if (b == null) return null;
    if (maal === 'nominelt') return b / 1e6;
    if (maal === 'faste') { const x = fastPris(b, a, basis, idx); return x == null ? null : x / 1e6; }
    if (maal === 'andel') { const t = perAar[a]?.t; return t ? (b / t) * 100 : null; }
    const fo = String(Number(a) - 1); const bf = perAar[fo]?.g[o];
    if (bf == null || !idx?.[a] || !idx?.[fo]) return null;
    return ((b / bf) / (idx[a] / idx[fo]) - 1) * 100;
  };
  const enhet = maal === 'nominelt' ? 'Milliarder kroner, løpende priser' : maal === 'faste' ? `Milliarder kroner, faste ${basis}-priser (deflatert med KPI)` : maal === 'andel' ? 'Prosent av sammenlignbare utgifter' : 'Prosent reell vekst fra året før (deflatert med KPI)';
  const vNavn = VERSJONER.find((v) => v.id === versjon)!.navn;

  const graf: GrafSpec = useMemo(() => ({
    id: `pa-prio-${maal}-${versjon}-${valgte.join('-')}`, tittel: `Statsbudsjettet per politikkområde: ${MAAL.find((m) => m.id === maal)!.navn.toLowerCase()}`,
    undertittel: `${enhet}. ${vNavn}.`, kilde: `${f.kilde} Bearbeidet av Wergeland Apenes.${maal !== 'nominelt' && maal !== 'andel' ? ' KPI: SSB tabell 12880.' : ''}`,
    form: maal === 'vekst' ? 'stolpe' : 'linje', datatype: maal === 'nominelt' ? 'registerdata' : 'egen', kategorier: aar, desimaler: 1, kobleHull: true,
    omrader: regjeringerAar(aar), merknad: 'Skyggelagt: regjeringen som la fram budsjettforslaget for året. Politikkområdene er programområder i statsbudsjettet. Endringer kan skyldes tekniske omlegginger.',
    serier: valgte.map((o, i) => ({ navn: OMRADER.find((x) => x.id === o)!.navn, farge: FARGER[i % FARGER.length], data: aar.map((a) => { const v = verdiFor(o, a); return v == null ? null : Math.round(v * 10) / 10; }) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [f, aar, valgte, maal, versjon, perAar, idx, basis]);

  // Gjennomsnittlig årlig reell vekst per regjering (budsjettår regjeringen la fram)
  const regjeringer = useMemo(() => {
    if (!idx) return [];
    const grupper = new Map<string, string[]>();
    for (const a of aar) { const r = regjeringForBudsjett(Number(a)); if (!r) continue; const k = r.navn.replace(/ \(.*$/, ''); if (!grupper.has(k)) grupper.set(k, []); grupper.get(k)!.push(a); }
    return [...grupper.entries()].map(([navn, liste]) => {
      const vekst = (o: string | null) => {
        const v = liste.map((a) => {
          const fo = String(Number(a) - 1);
          const b = o ? perAar[a]?.g[o] : perAar[a]?.t; const bf = o ? perAar[fo]?.g[o] : perAar[fo]?.t;
          return b != null && bf && idx[a] && idx[fo] ? ((b / bf) / (idx[a] / idx[fo]) - 1) * 100 : null;
        }).filter((x): x is number => x != null);
        return v.length ? v.reduce((s, x) => s + x, 0) / v.length : null;
      };
      return { navn, aar: liste, totalt: vekst(null), per: Object.fromEntries(OMRADER.map((o) => [o.id, vekst(o.id)])) };
    });
  }, [aar, perAar, idx]);
  const regGraf: GrafSpec | null = regjeringer.length ? {
    id: `pa-prio-reg-${versjon}-${valgte.join('-')}`, tittel: 'Gjennomsnittlig årlig reell vekst per regjering', undertittel: `Prosent per år. ${vNavn}, deflatert med KPI (egen beregning).`,
    kilde: `${f.kilde} KPI: SSB tabell 12880. Bearbeidet av Wergeland Apenes.`, form: 'stolpe', datatype: 'egen', kategorier: valgte.map((o) => OMRADER.find((x) => x.id === o)!.navn).concat('Alle sammenlignbare utgifter'), desimaler: 1,
    merknad: `Budsjettårene regnes til regjeringen som la fram forslaget (${regjeringer.map((r) => `${r.navn}: ${r.aar[0]}-${r.aar[r.aar.length - 1]}`).join('; ')}). Vekst det første året sammenlignes med budsjettet forrige regjering fikk vedtatt. Stortinget endrer forslagene, og endringer kan skyldes omlegginger.`,
    serier: regjeringer.map((r, i) => ({ navn: r.navn, farge: FARGER[i % FARGER.length], data: valgte.map((o) => (r.per[o] == null ? null : Math.round(r.per[o]! * 10) / 10)).concat(r.totalt == null ? null : Math.round(r.totalt * 10) / 10) })),
  } : null;

  // År der en stor del av endringen i et område trolig er omlegging
  const omlegginger = useMemo(() => {
    const ut: { aar: string; omr: string; diff: number; omlagt: number }[] = [];
    for (const a of aar.slice(1)) {
      const fo = String(Number(a) - 1); if (!perAar[fo]) continue;
      const e = endringer(f, { aar: fo, v: versjon }, { aar: a, v: versjon }, 'sammenlignbar');
      for (const o of valgte) {
        const i = e.filter((x) => omradeFor(x.p.omr) === o);
        const diff = i.reduce((s, x) => s + x.diff, 0); const omlagt = i.filter((x) => x.omlegging).reduce((s, x) => s + x.diff, 0);
        if (Math.abs(omlagt) > 500000 && Math.abs(omlagt) > 0.25 * Math.abs(diff)) ut.push({ aar: a, omr: o, diff, omlagt });
      }
    }
    return ut;
  }, [f, aar, versjon, valgte, perAar]);

  const sisteA = aar[aar.length - 1]; const forA = String(Number(sisteA) - 1);
  const tS = perAar[sisteA]?.t ?? null; const tF = perAar[forA]?.t ?? null;
  const realS = tS && tF && idx?.[sisteA] && idx?.[forA] ? ((tS / tF) / (idx[sisteA] / idx[forA]) - 1) * 100 : null;
  const storst = Object.entries(perAar[sisteA]?.g || {}).sort((a, b) => b[1] - a[1])[0];
  return (
    <>
      <div className="stats kompakt">
        <Stat tall={tS != null ? `${fmt(tS / 1e6, 0)} mrd.` : '–'} etikett={`sammenlignbare utgifter ${sisteA}`} hint={vNavn.toLowerCase()} />
        <Stat tall={pst(realS)} etikett={`reell vekst ${sisteA}`} hint={`mot ${forA}, deflatert med KPI`} />
        <Stat tall={storst ? OMRADER.find((o) => o.id === storst[0])?.navn || '–' : '–'} etikett="største område" hint={storst && tS ? `${fmt((storst[1] / tS) * 100)} % av utgiftene` : ''} />
      </div>
      <div className="prio-filter">
        <Chips valg={OMRADER.map((o) => ({ id: o.id, navn: o.navn }))} valgt={valgte} sett={setValgte} farge={(id) => FARGER[valgte.indexOf(id) % FARGER.length] || "#7D7A74"} />
        <span className="prio-filter-knapper"><button className="lenkeknapp" onClick={() => setValgte(OMRADER.map((o) => o.id))}>Velg alle</button> · <button className="lenkeknapp" onClick={() => setValgte([])}>Nullstill</button></span>
      </div>
      <div className="lokale-filtre">
        <Segment etikett="Vis" verdi={maal} sett={setMaal} valg={MAAL} />
        <Segment etikett="Versjon" verdi={versjon} sett={setVersjon} valg={[{ id: 'forslag', navn: 'Forslag' }, { id: 'saldert', navn: 'Saldert' }, { id: 'endelig', navn: 'Endelig' }, { id: 'regnskap', navn: 'Regnskap' }]} />
      </div>
      {valgte.length ? <Graf spec={graf} hoyde={420} /> : <p className="tomt">Velg minst ett politikkområde.</p>}
      {regGraf && valgte.length > 0 && <Graf spec={regGraf} hoyde={380} />}
      <Seksjon tittel="Siste seks år i tall">
        <div className="tabell-rull">
          <table className="pa-tabell">
            <thead><tr><th style={{ textAlign: 'left' }}>Politikkområde</th>{aar.slice(-6).map((a) => <th key={a}>{a}</th>)}<th>Andel {aar[aar.length - 1]}</th></tr></thead>
            <tbody>{OMRADER.map((o) => (
              <tr key={o.id}><td style={{ textAlign: 'left' }}>{o.navn}</td>{aar.slice(-6).map((a) => <td key={a}>{fmt((perAar[a]?.g[o.id] ?? 0) / 1e6, 1)}</td>)}
                <td>{perAar[aar[aar.length - 1]]?.t ? `${fmt(((perAar[aar[aar.length - 1]].g[o.id] || 0) / perAar[aar[aar.length - 1]].t!) * 100)} %` : '–'}</td></tr>
            ))}</tbody>
          </table>
        </div>
        <p className="dempet liten-tekst">Milliarder kroner, løpende priser, {vNavn.toLowerCase()}. {OMRADER.filter((o) => o.merknad).map((o) => `${o.navn}: ${o.merknad}`).join(' ')}</p>
      </Seksjon>
      <Seksjon tittel="Tekniske omlegginger">
        {omlegginger.length ? (
          <ul className="enkel-liste">{omlegginger.map((x, i) => <li key={i}><strong>{x.aar}, {OMRADER.find((o) => o.id === x.omr)!.navn}:</strong> {fmt(x.omlagt / 1e6)} mrd. av endringen på {fmt(x.diff / 1e6)} mrd. ligger på poster som ser ut til å være flyttet ({pst((x.omlagt / (x.diff || 1)) * 100, 0)} av endringen). Les endringen dette året med forsiktighet.</li>)}</ul>
        ) : <p className="dempet">Ingen store omlegginger funnet for de valgte områdene.</p>}
      </Seksjon>
      <details className="kilde-metode">
        <summary>Kilde og metode</summary>
        <ul className="enkel-liste liten-tekst">
          <li>Politikkområdene er programområder i statsbudsjettet (DFØ). DFØ fører historikken på dagens departementsstruktur.</li>
          <li>Faste priser og reell vekst: deflatert med KPI (SSB tabell 12880, egen beregning). KPI for {aar.filter((a) => Number(a) >= new Date().getFullYear()).join(', ') || 'inneværende år'} er SSBs prognose. Finansdepartementet bruker egne prisanslag, så tallene avviker noe fra Gul bok.</li>
          <li>Snitt per regjering: aritmetisk snitt av årlig reell vekst i budsjettårene regjeringen la fram forslaget for. Det første året sammenlignes med budsjettet forrige regjering fikk vedtatt, og Stortinget endrer forslagene.</li>
          <li>Mulig omlegging: en annen post i samme departement eller kapittel endres med nesten samme beløp i motsatt retning. Større omorganiseringer fanges ikke alltid opp.</li>
        </ul>
        <BegrepLinje ider={['programomrade', 'realvekst', 'sammenlignbar', 'omlegging', 'saldert']} />
        <KildeNote kilde={`${f.kilde} ${f.avgrensning}`} oppdatert={f.oppdatert} />
      </details>
    </>
  );
}
