'use client';
// Analyser av meningsmålingene fra Poll of polls (stortingsvalg): partioversikt med endringer, historisk høyeste og laveste,
// hendelser og regjeringsperioder langs tidsaksen, blokker og regjeringspartier, sperregrensen, byråforskjeller,
// valgkamper med felles tidsakse og siste målinger mot valgresultatet. Alt her er egne beregninger på Poll of polls sine tall.
import { useMemo, useState } from 'react';
import { Seksjon, Segment, Chips } from '../../felles';
import { Graf } from '../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { farge, partiKortNavn, partiId } from '@/lib/paParti';
import H from '@/config/pa/hendelser.json';
import type { MalingData, Maling } from './Malinger';

const MND = ['jan', 'feb', 'mar', 'apr', 'mai', 'jun', 'jul', 'aug', 'sep', 'okt', 'nov', 'des'];
export const mndNavn = (m: string) => `${MND[Number(m.slice(5, 7)) - 1]} ${m.slice(2, 4)}`;
const fmt = (v?: number | null, d = 1) => (v == null ? '–' : v.toLocaleString('nb-NO', { minimumFractionDigits: d, maximumFractionDigits: d }));
const pp = (v?: number | null) => (v == null ? '–' : `${v > 0 ? '+' : ''}${fmt(v)}`);
const rund = (v: number) => Math.round(v * 10) / 10;
const ROD = ['R', 'SV', 'A', 'Sp', 'MDG'];
const BLA = ['KrF', 'V', 'H', 'FrP'];
const POP = 'Poll of polls (pollofpolls.no)';
const KILDE_EGEN = `${POP}. Egne beregninger, Wergeland Apenes`;
type Regjering = { fra: string; til: string | null; navn: string; partier: string[] };
const REGJERINGER = H.regjeringer as Regjering[];
const HENDELSER = H.hendelser as { dato: string; type: string; tekst: string }[];
const VALGDAGER = H.valgdager as Record<string, string>;

/** Valgresultatet for et parti (Poll of polls-kode) fra valgresultat.no-kodene. */
export const resultatFor = (valg: Record<string, number> | undefined, parti: string) => {
  if (!valg) return undefined;
  const id = partiId(parti);
  const kode = Object.keys(valg).find((k) => partiId(k) === id);
  return kode ? valg[kode] : undefined;
};
/** Et månedssnitt der partiet ikke var målt (0 i de første årene, f.eks. MDG) regnes som manglende. */
const verdi = (s: { p: Record<string, number | null> }, p: string) => { const v = s.p[p]; return v == null || v === 0 ? null : v; };

// ---------- Partioversikt ----------
export function Partioversikt({ d, partier }: { d: MalingData; partier: string[] }) {
  const [periode, setPeriode] = useState<'1' | '3' | '6' | '12' | 'valg'>('3');
  const siste = d.snitt[d.snitt.length - 1];
  const for_ = (n: number) => d.snitt[d.snitt.length - 1 - n];
  const valg25 = d.valg?.['2025'];
  const rader = partier.map((p) => {
    const alle = d.snitt.map((s) => ({ mnd: s.mnd, v: verdi(s, p) })).filter((x): x is { mnd: string; v: number } => x.v != null);
    const maks = alle.reduce((a, b) => (b.v > a.v ? b : a), alle[0]);
    const min = alle.reduce((a, b) => (b.v < a.v ? b : a), alle[0]);
    const n = verdi(siste, p);
    const endr = (k: number) => { const f = for_(k); const fv = f ? verdi(f, p) : null; return n != null && fv != null ? rund(n - fv) : null; };
    const res = resultatFor(valg25, p);
    return { p, n, e1: endr(1), e3: endr(3), e6: endr(6), e12: endr(12), valg: n != null && res != null ? rund(n - res) : null, res, maks, min };
  });
  const felt = { '1': 'e1', '3': 'e3', '6': 'e6', '12': 'e12', valg: 'valg' } as const;
  const navnP = { '1': 'siste måned', '3': 'siste tre måneder', '6': 'siste seks måneder', '12': 'siste år', valg: 'siden valget 2025' };
  const spec: GrafSpec = {
    id: `pa-maling-endring-${periode}`, tittel: `Endring ${navnP[periode]}`,
    undertittel: periode === 'valg' ? `Snittet i ${mndNavn(siste.mnd)} minus valgresultatet 8. september 2025. Prosentpoeng` : `Snittet i ${mndNavn(siste.mnd)} minus snittet i ${mndNavn(for_(Number(periode))?.mnd || siste.mnd)}. Prosentpoeng`,
    kilde: periode === 'valg' ? `${KILDE_EGEN}. Valgresultat: valgresultat.no (Valgdirektoratet)` : KILDE_EGEN, datatype: 'egen', form: 'stolpe', enhet: 'pp', desimaler: 1,
    kategorier: rader.map((r) => partiKortNavn(r.p)), serier: [{ navn: 'Endring', data: rader.map((r) => r[felt[periode]]), fargerPerPunkt: rader.map((r) => farge(r.p)) }],
    merknad: 'Månedssnittet er gjennomsnittet av alle nasjonale målinger publisert i måneden. Endringer på under 1-2 prosentpoeng for de minste partiene er innenfor det vanlige utslaget mellom måneder.',
  };
  return (
    <Seksjon tittel="Partiene nå" hoyre={<Segment etikett="Endring" verdi={periode} sett={setPeriode} valg={[{ id: '1', navn: '1 mnd' }, { id: '3', navn: '3 mnd' }, { id: '6', navn: '6 mnd' }, { id: '12', navn: '1 år' }, { id: 'valg', navn: 'Siden valget' }]} />}>
      <div className="tabell-rull">
        <table className="pa-tabell partioversikt">
          <thead>
            <tr><th>Parti</th><th>Snitt {mndNavn(siste.mnd)}</th><th>1 mnd</th><th>3 mnd</th><th>6 mnd</th><th>1 år</th><th>Valget 2025</th><th>Mot valget</th><th>Høyeste snitt</th><th>Laveste snitt</th></tr>
          </thead>
          <tbody>
            {rader.map((r) => (
              <tr key={r.p}>
                <td><i className="prikk" style={{ background: farge(r.p) }} /> {partiKortNavn(r.p)}</td>
                <td className="tall"><strong>{fmt(r.n)}</strong></td>
                {[r.e1, r.e3, r.e6, r.e12].map((e, i) => <td key={i} className={`tall ${e == null ? '' : e > 0 ? 'opp' : e < 0 ? 'ned' : ''}`}>{pp(e)}</td>)}
                <td className="tall">{fmt(r.res)}</td>
                <td className={`tall ${r.valg == null ? '' : r.valg > 0 ? 'opp' : r.valg < 0 ? 'ned' : ''}`}>{pp(r.valg)}</td>
                <td className="tall">{r.maks ? <>{fmt(r.maks.v)} <span className="dempet">({mndNavn(r.maks.mnd)})</span></> : '–'}</td>
                <td className="tall">{r.min ? <>{fmt(r.min.v)} <span className="dempet">({mndNavn(r.min.mnd)})</span></> : '–'}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="dempet liten-tekst">Prosent og prosentpoeng. Høyeste og laveste gjelder månedssnittene siden januar 2008 (enkeltmålinger kan ha ligget høyere eller lavere). Måneder der partiet ikke ble målt er holdt utenfor. Kilde: {POP}, egne beregninger. Valgresultat: Valgdirektoratet.</p>
      <Graf spec={spec} />
    </Seksjon>
  );
}

// ---------- Snitt over tid med hendelser og regjeringsperioder ----------
const mndAv = (dato: string) => dato.slice(0, 7);
export function SnittMedHendelser({ d, partier }: { d: MalingData; partier: string[] }) {
  const aar = [...new Set(d.snitt.map((s) => s.mnd.slice(0, 4)))];
  const [fra, setFra] = useState(aar[0]);
  const [til, setTil] = useState(aar[aar.length - 1]);
  const [valgte, setValgte] = useState<string[]>(partier.filter((p) => ['Ap', 'Høyre', 'Frp', 'SV', 'Sp'].includes(p)));
  const [visH, setVisH] = useState<string[]>(['valg', 'regjering']);
  const [visReg, setVisReg] = useState(true);
  const spec: GrafSpec = useMemo(() => {
    const snitt = d.snitt.filter((s) => s.mnd.slice(0, 4) >= fra && s.mnd.slice(0, 4) <= til);
    const kat = snitt.map((s) => mndNavn(s.mnd));
    const mndTilKat = (m: string) => { const i = snitt.findIndex((s) => s.mnd === m); return i >= 0 ? kat[i] : null; };
    const aktive = partier.filter((p) => !valgte.length || valgte.includes(p));
    return {
      id: `pa-maling-hist-${fra}-${til}-${aktive.length}-${visH.join('')}-${visReg ? 'r' : ''}`, tittel: `Partioppslutning ${fra === til ? fra : `${fra}-${til}`}`,
      undertittel: 'Prosent. Månedssnitt av alle nasjonale målinger. Loddrette streker markerer hendelser, gråtonene regjeringsperiodene.',
      kilde: POP, datatype: 'maling', form: 'linje', enhet: '%', skraEtiketter: kat.length > 14,
      kategorier: kat,
      serier: aktive.map((p) => ({ navn: partiKortNavn(p), farge: farge(p), data: snitt.map((s) => verdi(s, p)) })),
      markeringer: HENDELSER.filter((h) => visH.includes(h.type)).map((h) => ({ kategori: mndTilKat(mndAv(h.dato)) || '', tekst: h.tekst })).filter((m) => m.kategori),
      omrader: visReg ? REGJERINGER.map((r, i) => ({ fra: mndTilKat(mndAv(r.fra < `${fra}-01` ? `${fra}-01` : r.fra)) || kat[0], til: mndTilKat(mndAv(r.til || snitt[snitt.length - 1].mnd)) || kat[kat.length - 1], tekst: r.navn.split(' (')[0], farge: i % 2 ? 'rgba(10,10,10,0.035)' : 'rgba(61,153,199,0.06)' })).filter((o) => o.fra !== o.til) : undefined,
      merknad: 'Hendelsene viser bare når noe skjedde. At målingene endrer seg samtidig, betyr ikke at hendelsen var årsaken.',
    };
  }, [d, partier, valgte, fra, til, visH, visReg]);
  return (
    <Seksjon tittel="Partioppslutning over tid">
      <div className="lokale-filtre">
        <label className="velger-etikett">Fra <select className="sesjonvelger" value={fra} onChange={(e) => setFra(e.target.value)}>{aar.filter((a) => a <= til).map((a) => <option key={a}>{a}</option>)}</select></label>
        <label className="velger-etikett">Til <select className="sesjonvelger" value={til} onChange={(e) => setTil(e.target.value)}>{aar.filter((a) => a >= fra).map((a) => <option key={a}>{a}</option>)}</select></label>
        <Chips valg={partier.map((p) => ({ id: p, navn: partiKortNavn(p) }))} valgt={valgte} sett={setValgte} farge={farge} />
      </div>
      <div className="lokale-filtre">
        <Chips valg={[{ id: 'valg', navn: 'Valg' }, { id: 'regjering', navn: 'Regjeringsskifter' }, { id: 'partileder', navn: 'Partilederbytter' }, { id: 'annet', navn: 'Andre hendelser' }]} valgt={visH} sett={setVisH} />
        <label className="bryter"><input type="checkbox" checked={visReg} onChange={(e) => setVisReg(e.target.checked)} /> Regjeringsperioder</label>
      </div>
      <Graf spec={spec} hoyde={440} />
    </Seksjon>
  );
}

// ---------- Blokker og regjeringspartier ----------
const regjeringI = (mnd: string) => REGJERINGER.find((r) => `${mnd}-15` >= r.fra && (!r.til || `${mnd}-15` < r.til));
export function BlokkerOgRegjering({ d, partier }: { d: MalingData; partier: string[] }) {
  const aar = [...new Set(d.snitt.map((s) => s.mnd.slice(0, 4)))];
  const [fra, setFra] = useState(aar[Math.max(0, aar.length - 5)]);
  const [maal, setMaal] = useState<'p' | 'm'>('p');
  const snitt = d.snitt.filter((s) => s.mnd.slice(0, 4) >= fra);
  const kat = snitt.map((s) => mndNavn(s.mnd));
  const sum = (s: typeof snitt[number], ids: string[], felt: 'p' | 'm') => rund(partier.filter((p) => ids.includes(partiId(p) || '')).reduce((a, p) => a + (s[felt][p] || 0), 0));
  const blokk: GrafSpec = {
    id: `pa-maling-blokk-${maal}-${fra}`, tittel: maal === 'p' ? 'Blokkenes samlede oppslutning' : 'Mandater per blokk',
    undertittel: maal === 'p' ? 'Prosent. Rødgrønne: R, SV, Ap, Sp og MDG. Borgerlige: KrF, V, H og FrP.' : 'Mandater beregnet av Poll of polls. 85 av 169 gir flertall.',
    kilde: maal === 'p' ? KILDE_EGEN : `${POP} (mandatberegning)`, datatype: maal === 'p' ? 'egen' : 'maling', form: 'linje', enhet: maal === 'p' ? '%' : 'mandater', skraEtiketter: kat.length > 14,
    kategorier: kat,
    serier: [
      { navn: 'Rødgrønne', farge: '#E5402A', data: snitt.map((s) => sum(s, ROD, maal)) },
      { navn: 'Borgerlige', farge: '#2F86B8', data: snitt.map((s) => sum(s, BLA, maal)) },
    ],
    referanselinjer: maal === 'm' ? [{ verdi: 85, tekst: 'Flertall (85)' }] : undefined,
    merknad: 'Inndelingen i blokker er en forenkling: Sp og KrF har samarbeidet med begge sider, og MDG og Rødt har ikke vært del av en regjeringsavtale.',
  };
  const reg: GrafSpec = {
    id: `pa-maling-regjering-${fra}`, tittel: 'Regjeringspartienes samlede oppslutning',
    undertittel: 'Prosent. Summen av partiene som satt i regjering den måneden. Gråtonene viser regjeringsperiodene.',
    kilde: KILDE_EGEN, datatype: 'egen', form: 'linje', enhet: '%', skraEtiketter: kat.length > 14,
    kategorier: kat,
    serier: [{ navn: 'Regjeringspartiene', farge: '#0A0A0A', data: snitt.map((s) => { const r = regjeringI(s.mnd); return r ? sum(s, r.partier, 'p') : null; }) }],
    omrader: REGJERINGER.map((r, i) => {
      const i0 = snitt.findIndex((s) => `${s.mnd}-15` >= r.fra); const i1 = r.til ? snitt.findIndex((s) => `${s.mnd}-15` >= r.til!) : snitt.length - 1;
      return { fra: kat[Math.max(0, i0)], til: kat[i1 < 0 ? snitt.length - 1 : i1], tekst: r.navn, farge: i % 2 ? 'rgba(10,10,10,0.035)' : 'rgba(61,153,199,0.07)' };
    }).filter((o, i) => o.fra && o.til && o.fra !== o.til && snitt.some((s) => (REGJERINGER[i].til || '9999') > `${s.mnd}-15`)),
    merknad: 'Regjeringssammensetningen følger tiltredelsesdatoene. En måned regnes til regjeringen som satt den 15. i måneden.',
  };
  return (
    <Seksjon tittel="Blokker og regjering" hoyre={<label className="velger-etikett">Fra <select className="sesjonvelger" value={fra} onChange={(e) => setFra(e.target.value)}>{aar.map((a) => <option key={a}>{a}</option>)}</select></label>}>
      <div className="graf-periode"><Segment etikett="Vis" verdi={maal} sett={setMaal} valg={[{ id: 'p', navn: 'Oppslutning' }, { id: 'm', navn: 'Mandater' }]} /></div>
      <Graf spec={blokk} hoyde={320} />
      <Graf spec={reg} hoyde={320} />
      <div className="tabell-rull">
        <table className="pa-tabell">
          <thead><tr><th>Regjering</th><th>Periode</th><th>Partiene ved start</th><th>Partiene ved slutt</th><th>Endring</th></tr></thead>
          <tbody>
            {REGJERINGER.map((r) => {
              const s0 = d.snitt.find((s) => `${s.mnd}-15` >= r.fra); const s1 = [...d.snitt].reverse().find((s) => !r.til || `${s.mnd}-15` < r.til);
              if (!s0 || !s1) return null;
              const a = sum(s0, r.partier, 'p'); const b = sum(s1, r.partier, 'p');
              return <tr key={r.navn + r.fra}><td>{r.navn}</td><td>{mndNavn(s0.mnd)} - {r.til ? mndNavn(s1.mnd) : 'nå'}</td><td className="tall">{fmt(a)}</td><td className="tall">{fmt(b)}</td><td className={`tall ${b - a > 0 ? 'opp' : 'ned'}`}>{pp(rund(b - a))}</td></tr>;
            })}
          </tbody>
        </table>
      </div>
      <p className="dempet liten-tekst">Prosent av stemmene i månedssnittet. Månedssnitt finnes fra januar 2008, så Stoltenberg II-regjeringen måles fra da.</p>
    </Seksjon>
  );
}

// ---------- Sperregrensen ----------
export function Sperregrensen({ d, partier }: { d: MalingData; partier: string[] }) {
  const [antall, setAntall] = useState<'24' | '60' | 'alle'>('24');
  const siste = d.snitt[d.snitt.length - 1];
  const smaa = partier.filter((p) => (siste.p[p] || 0) < 8 && (siste.p[p] || 0) > 0);
  const snitt = antall === 'alle' ? d.snitt : d.snitt.slice(-Number(antall));
  const kat = snitt.map((s) => mndNavn(s.mnd));
  const spec: GrafSpec = {
    id: `pa-maling-sperre-${antall}`, tittel: 'Partiene rundt sperregrensen',
    undertittel: 'Prosent. Partier under 8 prosent i siste månedssnitt. Over 4 prosent gir rett til utjevningsmandater.',
    kilde: POP, datatype: 'maling', form: 'linje', enhet: '%', skraEtiketter: kat.length > 14,
    kategorier: kat, serier: smaa.map((p) => ({ navn: partiKortNavn(p), farge: farge(p), data: snitt.map((s) => verdi(s, p)) })),
    referanselinjer: [{ verdi: 4, tekst: 'Sperregrensen 4 %' }],
  };
  const under = smaa.map((p) => ({ p, n: d.snitt.slice(-12).filter((s) => (verdi(s, p) ?? 99) < 4).length }));
  return (
    <Seksjon tittel="Sperregrensen" hoyre={<Segment etikett="Periode" verdi={antall} sett={setAntall} valg={[{ id: '24', navn: '2 år' }, { id: '60', navn: '5 år' }, { id: 'alle', navn: 'Siden 2008' }]} />}>
      <Graf spec={spec} hoyde={340} />
      <p className="dempet liten-tekst">Siste 12 måneder under sperregrensen: {under.map((u) => `${partiKortNavn(u.p)} ${u.n} av 12`).join(', ')}. Et parti under 4 prosent kan likevel vinne distriktsmandater der det står sterkt.</p>
    </Seksjon>
  );
}

// ---------- Mandatmetode ----------
export function MandatMetode() {
  return (
    <details className="metodeboks">
      <summary>Slik beregnes mandatene</summary>
      <p>Stortinget har 169 representanter. 150 er distriktsmandater som fordeles i de 19 valgdistriktene etter partienes stemmer i hvert distrikt, med Sainte-Laguës modifiserte metode (første deletall 1,4). De siste 19 er utjevningsmandater, ett per distrikt, som går til partier med minst 4 prosent av stemmene nasjonalt (sperregrensen), slik at mandatfordelingen blir mer proporsjonal.</p>
      <p>Mandattallene i dashbordet er beregnet av Poll of polls, ikke av Wergeland Apenes. En nasjonal måling sier ikke hvordan stemmene fordeler seg på valgdistriktene, så beregningen bygger på antakelser om den geografiske fordelingen (se <a href="https://www.pollofpolls.no/" target="_blank" rel="noreferrer">pollofpolls.no</a> for deres metode). Små endringer i oppslutning kan flytte enkeltmandater, særlig for partier nær sperregrensen.</p>
    </details>
  );
}

// ---------- Byråene ----------
export function Byraer({ d, partier }: { d: MalingData; partier: string[] }) {
  const [fra, setFra] = useState('2021-09');
  const [parti, setParti] = useState(partier[0]);
  const snittMnd = useMemo(() => new Map(d.snitt.map((s) => [s.mnd, s])), [d]);
  const tabell = useMemo(() => {
    const m = new Map<string, { n: number; sum: Record<string, number>; ant: Record<string, number> }>();
    for (const x of d.malinger) {
      if (x.d < `${fra}-01`) continue;
      const s = snittMnd.get(x.d.slice(0, 7)); if (!s) continue;
      const r = m.get(x.b) || { n: 0, sum: {}, ant: {} };
      r.n++;
      for (const p of partier) { const a = x.p[p]; const b = verdi(s, p); if (a == null || b == null) continue; r.sum[p] = (r.sum[p] || 0) + (a - b); r.ant[p] = (r.ant[p] || 0) + 1; }
      m.set(x.b, r);
    }
    return [...m.entries()].filter(([, r]) => r.n >= 5).sort((a, b) => b[1].n - a[1].n).map(([b, r]) => ({ b, n: r.n, avvik: Object.fromEntries(partier.map((p) => [p, r.ant[p] ? rund(r.sum[p] / r.ant[p]) : null])) }));
  }, [d, fra, partier, snittMnd]);
  const spec: GrafSpec = {
    id: `pa-maling-byra-${parti}-${fra}`, tittel: `${partiKortNavn(parti)}: byråenes avvik fra månedssnittet`,
    undertittel: `Gjennomsnittlig avvik i prosentpoeng, målinger fra ${mndNavn(fra)}. Over null: byrået måler partiet høyere enn snittet`,
    kilde: KILDE_EGEN, datatype: 'egen', form: 'liggende', enhet: 'pp', desimaler: 1,
    kategorier: tabell.map((r) => `${r.b} (${r.n})`), serier: [{ navn: 'Avvik', data: tabell.map((r) => r.avvik[parti]), farge: farge(parti) }],
    merknad: 'Avviket er målingen minus snittet av alle målinger samme måned. Byrået selv inngår i snittet. Bare byråer med minst fem målinger.',
  };
  return (
    <Seksjon tittel="Byråene: målte de høyere eller lavere?" hoyre={<Segment etikett="Fra" verdi={fra} sett={setFra} valg={[{ id: '2025-09', navn: 'Valget 2025' }, { id: '2021-09', navn: 'Valget 2021' }, { id: '2017-09', navn: 'Valget 2017' }, { id: '2008-01', navn: '2008' }]} />}>
      <p className="dempet">Byråene bruker ulike utvalg, metoder og vekting, og noen måler et parti systematisk litt høyere eller lavere enn andre. Velg et parti for å se forskjellene.</p>
      <div className="lokale-filtre"><Segment etikett="Parti" verdi={parti} sett={setParti} valg={partier.map((p) => ({ id: p, navn: partiKortNavn(p) }))} /></div>
      <Graf spec={spec} />
      <div className="tabell-rull">
        <table className="pa-tabell">
          <thead><tr><th>Byrå</th><th>Målinger</th>{partier.map((p) => <th key={p} style={{ color: farge(p) }}>{partiKortNavn(p)}</th>)}</tr></thead>
          <tbody>{tabell.map((r) => <tr key={r.b}><td>{r.b}</td><td className="tall">{r.n}</td>{partier.map((p) => { const v = r.avvik[p]; return <td key={p} className={`tall ${v == null ? '' : v >= 0.5 ? 'opp' : v <= -0.5 ? 'ned' : ''}`}>{pp(v)}</td>; })}</tr>)}</tbody>
        </table>
      </div>
    </Seksjon>
  );
}

// ---------- Valgkampene sammenlignet ----------
const dagerMellom = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 86400000);
const VALGFARGER: Record<string, string> = { 2009: '#C9C5BB', 2013: '#A8A39A', 2017: '#7D7A74', 2021: '#3D99C7', 2025: '#0A0A0A' };
export function Valgkamper({ d, partier }: { d: MalingData; partier: string[] }) {
  const [parti, setParti] = useState(partier[0]);
  const [vindu, setVindu] = useState<'365' | '180' | '90'>('365');
  const uker = Number(vindu) / 7;
  const steg = vindu === '90' ? 1 : 2; // uker per punkt
  const punkter = Array.from({ length: Math.ceil(uker / steg) }, (_, i) => Math.ceil(uker / steg) * steg - i * steg).filter((u) => u > 0);
  const kat = [...punkter.map((u) => `${u} uker før`), 'Valget'];
  const serier = Object.entries(VALGDAGER).map(([aar, dag]) => {
    const data = punkter.map((u) => {
      const ms = d.malinger.filter((m) => { const dg = dagerMellom(m.d, dag); return dg >= (u - steg) * 7 && dg < u * 7 && m.p[parti] != null && m.p[parti]! > 0; });
      return ms.length ? rund(ms.reduce((a, m) => a + m.p[parti]!, 0) / ms.length) : null;
    });
    return { navn: aar, farge: VALGFARGER[aar], data: [...data, resultatFor(d.valg?.[aar], parti) ?? null] };
  }).filter((s) => s.data.some((v) => v != null));
  const spec: GrafSpec = {
    id: `pa-maling-valgkamper-${parti}-${vindu}`, tittel: `${partiKortNavn(parti)} i valgkampene 2009-2025`,
    undertittel: `Prosent. Snitt av målingene per ${steg === 1 ? 'uke' : 'to uker'}, med antall uker før valgdagen som felles tidsakse. Siste punkt er valgresultatet`,
    kilde: `${KILDE_EGEN}. Valgresultat: Valgdirektoratet`, datatype: 'egen', form: 'linje', enhet: '%', kategorier: kat, serier,
    merknad: 'Hvert punkt er det enkle gjennomsnittet av målingene publisert i perioden (ikke vektet for byrå eller utvalg). Få målinger tidlig i perioden gir mer tilfeldige utslag.',
  };
  return (
    <Seksjon tittel="Valgkampene sammenlignet" hoyre={<Segment etikett="Periode" verdi={vindu} sett={setVindu} valg={[{ id: '365', navn: 'Siste år' }, { id: '180', navn: 'Siste halvår' }, { id: '90', navn: 'Siste tre måneder' }]} />}>
      <div className="lokale-filtre"><Segment etikett="Parti" verdi={parti} sett={setParti} valg={partier.map((p) => ({ id: p, navn: partiKortNavn(p) }))} /></div>
      <Graf spec={spec} hoyde={380} />
    </Seksjon>
  );
}

// ---------- Siste målinger mot valgresultatet ----------
export function MalingMotResultat({ d, partier }: { d: MalingData; partier: string[] }) {
  const valgAar = Object.keys(VALGDAGER).filter((a) => d.valg?.[a]);
  const [aar, setAar] = useState(valgAar[valgAar.length - 1]);
  const [dager, setDager] = useState<'7' | '14' | '30'>('14');
  const beregn = (a: string) => {
    const dag = VALGDAGER[a];
    const ms = d.malinger.filter((m) => { const dg = dagerMellom(m.d, dag); return dg > 0 && dg <= Number(dager); });
    const snitt = Object.fromEntries(partier.map((p) => { const v = ms.map((m) => m.p[p]).filter((x): x is number => x != null); return [p, v.length ? rund(v.reduce((x, y) => x + y, 0) / v.length) : null]; }));
    const avvik = Object.fromEntries(partier.map((p) => { const r = resultatFor(d.valg?.[a], p); const s = snitt[p]; return [p, r != null && s != null ? rund(s - r) : null]; }));
    const abs = Object.values(avvik).filter((v): v is number => v != null);
    // Siste måling fra hvert byrå før valget
    const perByra = new Map<string, Maling>();
    for (const m of ms) perByra.set(m.b, m);
    const byraer = [...perByra.values()].map((m) => {
      const av = partier.map((p) => { const r = resultatFor(d.valg?.[a], p); return r != null && m.p[p] != null ? Math.abs(m.p[p]! - r) : null; }).filter((x): x is number => x != null);
      return { b: m.b, d: m.d, mae: av.length ? Math.round((av.reduce((x, y) => x + y, 0) / av.length) * 100) / 100 : null };
    }).sort((x, y) => (x.mae ?? 9) - (y.mae ?? 9));
    return { n: ms.length, snitt, avvik, mae: abs.length ? Math.round((abs.reduce((x, y) => x + Math.abs(y), 0) / abs.length) * 100) / 100 : null, byraer };
  };
  const v = beregn(aar);
  const alle = valgAar.map((a) => ({ a, ...beregn(a) }));
  const spec: GrafSpec = {
    id: `pa-maling-mot-resultat-${aar}-${dager}`, tittel: `Målingene mot resultatet ved valget ${aar}`,
    undertittel: `Prosent. Snitt av ${v.n} målinger de siste ${dager} dagene før valget og valgresultatet`,
    kilde: `${KILDE_EGEN}. Valgresultat: Valgdirektoratet`, datatype: 'egen', form: 'stolpe', enhet: '%', desimaler: 1,
    kategorier: partier.map(partiKortNavn),
    serier: [
      { navn: `Snitt siste ${dager} dager`, farge: '#C9C5BB', data: partier.map((p) => v.snitt[p]) },
      { navn: 'Valgresultat', data: partier.map((p) => resultatFor(d.valg?.[aar], p) ?? null), fargerPerPunkt: partier.map(farge) },
    ],
    merknad: 'Målingene er ikke prognoser, og velgere kan bestemme seg de siste dagene. Avvik sier derfor både noe om målingene og om sene bevegelser.',
  };
  return (
    <Seksjon tittel="Siste målinger mot valgresultatet" hoyre={<Segment etikett="Valg" verdi={aar} sett={setAar} valg={valgAar.map((a) => ({ id: a, navn: a }))} />}>
      <div className="graf-periode"><Segment etikett="Målinger" verdi={dager} sett={setDager} valg={[{ id: '7', navn: 'Siste 7 dager' }, { id: '14', navn: 'Siste 14 dager' }, { id: '30', navn: 'Siste 30 dager' }]} /></div>
      <Graf spec={spec} />
      <h3 className="underoverskrift">Avvik per parti ved hvert valg</h3>
      <div className="tabell-rull">
        <table className="pa-tabell">
          <thead><tr><th>Valg</th><th>Målinger</th>{partier.map((p) => <th key={p} style={{ color: farge(p) }}>{partiKortNavn(p)}</th>)}<th>Snittavvik</th></tr></thead>
          <tbody>{alle.map((r) => <tr key={r.a} className={r.a === aar ? 'valgt' : ''}><td>{r.a}</td><td className="tall">{r.n}</td>{partier.map((p) => { const x = r.avvik[p]; return <td key={p} className={`tall ${x == null ? '' : x >= 1 ? 'opp' : x <= -1 ? 'ned' : ''}`}>{pp(x)}</td>; })}<td className="tall"><strong>{fmt(r.mae, 2)}</strong></td></tr>)}</tbody>
        </table>
      </div>
      <p className="dempet liten-tekst">Prosentpoeng: snittet av målingene minus valgresultatet. Positivt tall: partiet ble målt høyere enn det fikk. Snittavvik er gjennomsnittlig absolutt avvik over partiene.</p>
      {v.byraer.length > 0 && <>
        <h3 className="underoverskrift">Byråenes siste måling før valget {aar}</h3>
        <div className="tabell-rull"><table className="pa-tabell"><thead><tr><th>Byrå</th><th>Dato</th><th>Snittavvik (pp)</th></tr></thead>
          <tbody>{v.byraer.map((b) => <tr key={b.b}><td>{b.b}</td><td>{Number(b.d.slice(8, 10))}.{Number(b.d.slice(5, 7))}.{b.d.slice(0, 4)}</td><td className="tall">{fmt(b.mae, 2)}</td></tr>)}</tbody></table></div>
      </>}
    </Seksjon>
  );
}
