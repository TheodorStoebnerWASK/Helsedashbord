'use client';
// Historiske analyser: hele målingshistorikken siden 2008. Partiene på samme tidspunkt i hver stortingsperiode,
// regjeringspartienes utvikling fra tiltredelse, valgkampene med felles tidsakse, målingene mot valgresultatene,
// instituttenes treffsikkerhet over alle valg og partienes rekorder.
import { useMemo, useState } from 'react';
import { Seksjon, Segment } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { Valgkamper, MalingMotResultat } from '../MalingAnalyse';
import {
  useMalinger, Laster, maalt, resultatFor, kortNavn, farge, fmt, rund, dato, mndNavn, dagerMellom, snittAv,
  POP, KILDE_EGEN, VALGDIR, VALGDAGER, REGJERINGER, SISTE_VALG, partiId, idag, type MalingData,
} from './felles';

export function Historisk() {
  const { d, feil } = useMalinger();
  const partier = useMemo(() => (d?.partier || []).filter((p) => p !== 'Andre'), [d]);
  if (!d?.snitt?.length) return <Laster d={d} feil={feil} />;
  return (
    <>
      <SammeTidspunkt d={d} partier={partier} />
      <Regjeringsslitasje d={d} partier={partier} />
      <Valgkamper d={d} partier={partier} />
      <MalingMotResultat d={d} partier={partier} />
      <Treffsikkerhet d={d} partier={partier} />
      <Rekorder d={d} partier={partier} />
      <p className="dempet liten-tekst">Blokkenes og regjeringspartienes oppslutning og mandater over tid ligger under <a href="#malinger/mmandat">Mandater og flertall</a>. Partienes historikk med valg, regjeringsskifter og partilederbytter langs tidsaksen ligger under <a href="#malinger/mparti">Partiutvikling</a>.</p>
    </>
  );
}

const PERIODER = Object.keys(VALGDAGER).sort().map((a) => ({ aar: a, fra: VALGDAGER[a], til: VALGDAGER[String(Number(a) + 4)] || null }));
const PFARGER = ['#C9C5BB', '#A8A39A', '#7D7A74', '#3D99C7', '#0A0A0A'];
const mndEtter = (fra: string, mnd: string) => (Number(mnd.slice(0, 4)) - Number(fra.slice(0, 4))) * 12 + Number(mnd.slice(5, 7)) - Number(fra.slice(5, 7));

// ---------- Samme tidspunkt i hver stortingsperiode ----------
function SammeTidspunkt({ d, partier }: { d: MalingData; partier: string[] }) {
  const [p, setP] = useState(partier[0]);
  const naaMnd = mndEtter(SISTE_VALG[1], idag().slice(0, 7));
  const maks = 48;
  const kat = Array.from({ length: maks + 1 }, (_, i) => (i === 0 ? 'Valgmåneden' : `${i} mnd`));
  const serier = PERIODER.map((per, i) => {
    const data = kat.map((_, m) => { const s = d.snitt.find((x) => mndEtter(per.fra, x.mnd) === m && (!per.til || `${x.mnd}-15` < per.til)); return s ? maalt(s.p[p]) : null; });
    return { navn: `${per.aar}-${Number(per.aar) + 4 > Number(idag().slice(0, 4)) ? '' : Number(per.aar) + 4}`, farge: PFARGER[i % 5], data, res: resultatFor(d.valg?.[per.aar], p) };
  }).filter((s) => s.data.some((v) => v != null));
  const spec: GrafSpec = {
    id: `pa-m-samme-${partiId(p)}`, tittel: `${kortNavn(p)} gjennom hver stortingsperiode`, undertittel: 'Prosent. Poll of polls sitt månedssnitt, med måneder etter valget som felles tidsakse',
    kilde: POP, datatype: 'maling', form: 'linje', enhet: '%', desimaler: 1, kategorier: kat, serier: serier.map(({ res: _r, ...s }) => s),
    merknad: 'Perioden 2009-2013 har snitt fra valgmåneden. Hver periode slutter ved neste valg.',
  };
  return (
    <Seksjon tittel="Samme tidspunkt i ulike stortingsperioder" hoyre={<Segment etikett="Parti" verdi={p} sett={setP} valg={partier.map((x) => ({ id: x, navn: kortNavn(x) }))} />}>
      <Graf spec={spec} hoyde={380} />
      <div className="tabell-rull">
        <table className="pa-tabell">
          <thead><tr><th>Periode</th><th>Valgresultat</th><th>{naaMnd} mnd etter valget</th><th>Endring fra valget</th></tr></thead>
          <tbody>{serier.map((s) => { const v = s.data[naaMnd]; return <tr key={s.navn}><td>{s.navn}</td><td className="tall">{fmt(s.res)}</td><td className="tall">{fmt(v)}</td><td className={`tall ${v != null && s.res != null ? (v - s.res > 0 ? 'opp' : 'ned') : ''}`}>{v != null && s.res != null ? `${v - s.res > 0 ? '+' : ''}${fmt(rund(v - s.res))}` : '–'}</td></tr>; })}</tbody>
        </table>
      </div>
      <p className="dempet liten-tekst">Nå er det {naaMnd} måneder siden valget {SISTE_VALG[0]}. Tabellen viser hvor partiet sto like lenge etter de tidligere valgene. Kilde: {POP}. {VALGDIR}.</p>
    </Seksjon>
  );
}

// ---------- Regjeringsslitasje ----------
const STATSMINISTERE = [
  { navn: 'Stoltenberg II', fra: '2005-10-17', til: '2013-10-16', sm: 'A' },
  { navn: 'Solberg', fra: '2013-10-16', til: '2021-10-14', sm: 'H' },
  { navn: 'Støre', fra: '2021-10-14', til: null as string | null, sm: 'A' },
];
function Regjeringsslitasje({ d, partier }: { d: MalingData; partier: string[] }) {
  const [hva, setHva] = useState<'regjering' | 'sm'>('regjering');
  const [maal, setMaal] = useState<'nivaa' | 'endring'>('endring');
  const maks = 96;
  const kat = Array.from({ length: maks + 1 }, (_, i) => (i % 12 === 0 ? `${i / 12} år` : `${i} mnd`));
  const serier = STATSMINISTERE.map((r, i) => {
    let start: number | null = null;
    const data = kat.map((_, m) => {
      const s = d.snitt.find((x) => mndEtter(r.fra, x.mnd) === m);
      if (!s || (r.til && `${s.mnd}-15` >= r.til)) return null;
      const ider = hva === 'sm' ? [r.sm] : (REGJERINGER.find((g) => `${s.mnd}-15` >= g.fra && (!g.til || `${s.mnd}-15` < g.til))?.partier || []);
      const v = rund(partier.filter((p) => ider.includes(partiId(p) || '')).reduce((a, p) => a + (s.p[p] || 0), 0));
      if (start == null) start = v;
      return maal === 'nivaa' ? v : rund(v - start);
    });
    return { navn: r.navn, farge: ['#7D7A74', '#2F86B8', '#E5402A'][i], data };
  });
  const spec: GrafSpec = {
    id: `pa-m-slitasje-${hva}-${maal}`, tittel: hva === 'sm' ? 'Statsministerens parti fra tiltredelse' : 'Regjeringspartienes samlede oppslutning fra tiltredelse',
    undertittel: `${maal === 'nivaa' ? 'Prosent' : 'Endring i prosentpoeng fra første måned med snitt'}. Måneder etter at regjeringen tiltrådte`,
    kilde: KILDE_EGEN, datatype: 'egen', form: 'linje', enhet: maal === 'nivaa' ? '%' : 'pp', desimaler: 1, kategorier: kat, serier,
    referanselinjer: maal === 'endring' ? [{ verdi: 0, tekst: 'Utgangspunktet' }] : undefined,
    merknad: 'Månedssnittene starter i januar 2008, så Stoltenberg II måles fra 27 måneder etter tiltredelse og endringen regnes derfra. Solberg-regjeringen er regnet med partiene som satt i regjering hver måned (H og FrP, senere V og KrF, til slutt uten FrP). Støre-regjeringen med Ap og Sp, og Ap alene fra februar 2025. Et parti som går ut av regjering gir et brudd i serien.',
  };
  return (
    <Seksjon tittel="Regjeringsslitasje" hoyre={<Segment etikett="Partier" verdi={hva} sett={setHva} valg={[{ id: 'regjering', navn: 'Regjeringspartiene' }, { id: 'sm', navn: 'Statsministerens parti' }]} />}>
      <div className="graf-periode"><Segment etikett="Vis" verdi={maal} sett={setMaal} valg={[{ id: 'endring', navn: 'Endring fra start' }, { id: 'nivaa', navn: 'Nivå' }]} /></div>
      <Graf spec={spec} hoyde={380} />
    </Seksjon>
  );
}

// ---------- Treffsikkerhet per institutt over alle valg ----------
function Treffsikkerhet({ d, partier }: { d: MalingData; partier: string[] }) {
  const [dager, setDager] = useState<'14' | '30'>('30');
  const rader = useMemo(() => {
    const valg = Object.keys(VALGDAGER).filter((a) => d.valg?.[a]).sort();
    const byraer = new Map<string, Record<string, number | null>>();
    for (const a of valg) {
      const dag = VALGDAGER[a];
      const siste = new Map<string, (typeof d.malinger)[number]>();
      for (const m of d.malinger) { const dg = dagerMellom(m.d, dag); if (dg > 0 && dg <= Number(dager)) siste.set(m.b, m); }
      for (const [b, m] of siste) {
        const av = partier.map((p) => { const r = resultatFor(d.valg[a], p); const v = maalt(m.p[p]); return r != null && v != null ? Math.abs(v - r) : null; }).filter((x): x is number => x != null);
        const r = byraer.get(b) || {}; r[a] = av.length ? Math.round((snittAv(av)!) * 100) / 100 : null; byraer.set(b, r);
      }
    }
    return { valg, liste: [...byraer.entries()].map(([b, r]) => { const v = Object.values(r).filter((x): x is number => x != null); return { b, r, snitt: v.length ? Math.round(snittAv(v)! * 100) / 100 : null, n: v.length }; }).sort((x, y) => (x.snitt ?? 9) - (y.snitt ?? 9)) };
  }, [d, partier, dager]);
  const spec: GrafSpec = {
    id: `pa-m-treff-${dager}`, tittel: 'Treffsikkerhet per institutt', undertittel: `Gjennomsnittlig avvik fra valgresultatet i prosentpoeng per parti, instituttets siste måling innen ${dager} dager før valget. Lavere er bedre`,
    kilde: `${KILDE_EGEN}. ${VALGDIR}`, datatype: 'egen', form: 'stolpe', enhet: 'pp', desimaler: 2, kategorier: rader.valg,
    serier: rader.liste.filter((r) => r.n >= 2).map((r, i) => ({ navn: r.b, farge: ['#0A0A0A', '#3D99C7', '#E5402A', '#2E9E6E', '#C9A227', '#7D5BA6', '#685048', '#A8A39A'][i % 8], data: rader.valg.map((a) => r.r[a] ?? null) })),
    merknad: 'Avviket er snittet av det absolutte avviket for de ni partiene. En måling tatt to uker før valget kan bomme fordi velgerne endrer seg sent, ikke bare fordi metoden er dårlig. Institutter som bare målte ved ett valg er utelatt fra grafen.',
  };
  return (
    <Seksjon tittel="Målingspresisjon over alle valg" hoyre={<Segment etikett="Siste måling innen" verdi={dager} sett={setDager} valg={[{ id: '14', navn: '14 dager' }, { id: '30', navn: '30 dager' }]} />}>
      <Graf spec={spec} />
      <div className="tabell-rull">
        <table className="pa-tabell">
          <thead><tr><th>Institutt</th>{rader.valg.map((a) => <th key={a}>{a}</th>)}<th>Snitt</th><th>Valg</th></tr></thead>
          <tbody>{rader.liste.map((r) => <tr key={r.b}><td>{r.b}</td>{rader.valg.map((a) => <td key={a} className="tall">{fmt(r.r[a], 2)}</td>)}<td className="tall"><strong>{fmt(r.snitt, 2)}</strong></td><td className="tall">{r.n}</td></tr>)}</tbody>
        </table>
      </div>
    </Seksjon>
  );
}

// ---------- Rekorder ----------
function Rekorder({ d, partier }: { d: MalingData; partier: string[] }) {
  const rader = partier.map((p) => {
    const mnd = d.snitt.map((s) => ({ k: s.mnd, v: maalt(s.p[p]) })).filter((x): x is { k: string; v: number } => x.v != null);
    const enk = d.malinger.map((m) => ({ m, v: maalt(m.p[p]) })).filter((x): x is { m: (typeof d.malinger)[number]; v: number } => x.v != null).sort((a, b) => b.v - a.v);
    return { p, maks: mnd.reduce((a, b) => (b.v > a.v ? b : a), mnd[0]), min: mnd.reduce((a, b) => (b.v < a.v ? b : a), mnd[0]), topp: enk.slice(0, 3), bunn: enk.slice(-3).reverse(), naa: mnd[mnd.length - 1] };
  });
  const spec: GrafSpec = {
    id: 'pa-m-rekorder', tittel: 'Partienes høyeste og laveste månedssnitt siden 2008', undertittel: 'Prosent. Med siste månedssnitt til sammenligning',
    kilde: POP, datatype: 'maling', form: 'stolpe', enhet: '%', desimaler: 1, kategorier: rader.map((r) => kortNavn(r.p)),
    serier: [
      { navn: 'Laveste', farge: '#E4E1D8', data: rader.map((r) => r.min?.v ?? null) },
      { navn: 'Nå', data: rader.map((r) => r.naa?.v ?? null), fargerPerPunkt: rader.map((r) => farge(r.p)) },
      { navn: 'Høyeste', farge: '#7D7A74', data: rader.map((r) => r.maks?.v ?? null) },
    ],
  };
  return (
    <Seksjon tittel="Topp- og bunnmålinger">
      <Graf spec={spec} />
      <div className="tabell-rull">
        <table className="pa-tabell">
          <thead><tr><th>Parti</th><th>Høyeste månedssnitt</th><th>Laveste månedssnitt</th><th>Tre høyeste enkeltmålinger</th><th>Tre laveste enkeltmålinger</th></tr></thead>
          <tbody>{rader.map((r) => (
            <tr key={r.p}>
              <td><i className="prikk" style={{ background: farge(r.p) }} /> {kortNavn(r.p)}</td>
              <td className="tall">{fmt(r.maks?.v)} <span className="dempet">({r.maks ? mndNavn(r.maks.k) : ''})</span></td>
              <td className="tall">{fmt(r.min?.v)} <span className="dempet">({r.min ? mndNavn(r.min.k) : ''})</span></td>
              <td className="liten-tekst">{r.topp.map((x) => `${fmt(x.v)} (${x.m.b}, ${dato(x.m.d)})`).join('; ')}</td>
              <td className="liten-tekst">{r.bunn.map((x) => `${fmt(x.v)} (${x.m.b}, ${dato(x.m.d)})`).join('; ')}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="dempet liten-tekst">Enkeltmålinger svinger mer enn snittene, så rekordene for enkeltmålinger sier mest om spennet. Partier som ikke ble målt de første årene (som MDG) har tall fra de ble tatt med. Kilde: {POP}.</p>
    </Seksjon>
  );
}


