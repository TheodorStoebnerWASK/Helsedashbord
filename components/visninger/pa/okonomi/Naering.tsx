'use client';
// Næringsliv: bransjeprofiler med verdiskaping, sysselsetting, investeringer og konkurser (SSB), bevilgninger som berører
// bransjen (DFØ), skatter og avgifter (Lovdata), ansvarlige departementer, komiteer og direktorater, og pågående saker
// og nyheter. Selskaper og kunder ligger i sektordashbordene (WA Helse, Maritim og Kritisk infrastruktur), ikke her.
import { useMemo, useState } from 'react';
import { useData, Seksjon, Stat, ElementListe, Segment } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { useNyheter, NyhetRad } from '../../Nyheter';
import { useNokkel, useBudsjettposter, useSkatt, TidsGraf, BegrepLinje, KildeNote, fmt, pst, kr, endringPst, FARGER, PERIODER, type Periode, type NokkelFil, type Punkt, type BFil, type BPost } from './felles';
import { verdi, postNr } from './budsjettdata';

interface Bransje {
  id: string; navn: string; nr: string[]; sn?: string[]; merknad?: string;
  budsjett: { omr?: string[]; rx?: RegExp }; skatt: string[];
  dep: string[]; komiteer: string[]; etater: string[]; tema: string[]; rx: RegExp;
}
export const BRANSJER: Bransje[] = [
  { id: 'helse', navn: 'Helse og life science', nr: ['helse'], sn: ['helse'], budsjett: { omr: ['10', '30'] }, skatt: ['selskap', 'agaSone1'],
    dep: ['Helse- og omsorgsdepartementet', 'Nærings- og fiskeridepartementet'], komiteer: ['Helse- og omsorgskomiteen'], etater: ['Helsedirektoratet', 'Direktoratet for medisinske produkter', 'Folkehelseinstituttet', 'De regionale helseforetakene', 'Sykehusinnkjøp'],
    tema: ['helse'], rx: /helse|sykehus|legemiddel|life science|pasient|omsorg/i, merknad: 'Tallene gjelder helse- og omsorgstjenester (offentlige og private). Legemiddelindustrien og medisinsk utstyr inngår i industrien og vises ikke her.' },
  { id: 'petroleum', navn: 'Energi og petroleum', nr: ['petroleum'], sn: ['petroleum'], budsjett: { rx: /petroleum|sokkeldirektorat|havindustritilsyn|petoro|direkte økonomiske engasjement/i }, skatt: ['petroleumSaerskatt', 'selskap', 'co2Mineralolje'],
    dep: ['Energidepartementet', 'Finansdepartementet'], komiteer: ['Energi- og miljøkomiteen', 'Finanskomiteen'], etater: ['Sokkeldirektoratet', 'Havindustritilsynet', 'Petoro'], tema: ['energi'], rx: /olje|gass|petroleum|sokkel|equinor|leting/i },
  { id: 'fornybar', navn: 'Fornybar energi og kraft', nr: ['kraft'], sn: ['kraft'], budsjett: { omr: ['18'], rx: /enova|nysnø|havvind/i }, skatt: ['grunnrenteVannkraft', 'grunnrenteVind', 'selskap'],
    dep: ['Energidepartementet', 'Klima- og miljødepartementet'], komiteer: ['Energi- og miljøkomiteen'], etater: ['NVE', 'Enova', 'Statnett', 'Nysnø'], tema: ['energi'], rx: /kraft|fornybar|vindkraft|havvind|solkraft|strøm|nett|hydrogen|enova/i,
    merknad: 'Kraftforsyningen vises samlet med gass- og varmtvannsforsyning.' },
  { id: 'finans', navn: 'Finans', nr: ['finans'], sn: ['finans'], budsjett: { rx: /finanstilsyn|eksportfinans|garanti/i }, skatt: ['finansskattSelskap', 'agaEkstra', 'formueStat'],
    dep: ['Finansdepartementet'], komiteer: ['Finanskomiteen'], etater: ['Finanstilsynet', 'Norges Bank'], tema: ['finansmarked'], rx: /bank|finans|forsikring|pensjonsfond|kapital|børs/i },
  { id: 'teknologi', navn: 'Teknologi og digitalisering', nr: ['teknologi'], sn: ['teknologi'], budsjett: { omr: ['01', '22'], rx: /digitali|ekom|bredbånd|kunstig intelligens/i }, skatt: ['selskap', 'agaEkstra'],
    dep: ['Digitaliserings- og forvaltningsdepartementet'], komiteer: ['Kommunal- og forvaltningskomiteen', 'Transport- og kommunikasjonskomiteen'], etater: ['Digitaliseringsdirektoratet', 'Nasjonal kommunikasjonsmyndighet', 'Datatilsynet'], tema: [], rx: /digital|teknologi|kunstig intelligens|\bKI\b|data|cyber|ekom|bredbånd/i },
  { id: 'forsvar', navn: 'Forsvar og sikkerhet', nr: [], sn: [], budsjett: { omr: ['04'] }, skatt: ['selskap'],
    dep: ['Forsvarsdepartementet'], komiteer: ['Utenriks- og forsvarskomiteen'], etater: ['Forsvarsmateriell', 'Forsvarsbygg', 'Forsvarets forskningsinstitutt', 'Nasjonal sikkerhetsmyndighet'], tema: [], rx: /forsvar|militær|beredskap|sikkerhet|nato|ammunisjon/i,
    merknad: 'Nasjonalregnskapet skiller ikke ut forsvarsindustrien; næringstallene vises derfor ikke for denne bransjen.' },
  { id: 'bygg', navn: 'Bygg, anlegg og eiendom', nr: ['bygg', 'eiendom'], sn: ['bygg', 'eiendom'], budsjett: { rx: /husbank|bolig|statsbygg|bygg/i }, skatt: ['selskap', 'mvaAlminnelig', 'formueStat'],
    dep: ['Kommunal- og distriktsdepartementet', 'Digitaliserings- og forvaltningsdepartementet'], komiteer: ['Kommunal- og forvaltningskomiteen'], etater: ['Husbanken', 'Statsbygg', 'Direktoratet for byggkvalitet'], tema: [], rx: /bygg|bolig|eiendom|anlegg|plan- og bygning/i },
  { id: 'sjomat', navn: 'Sjømat', nr: ['sjomat'], sn: ['landbruk'], budsjett: { rx: /fiskeri|havbruk|sjømat|kystverk|havforskning/i }, skatt: ['grunnrenteHavbruk', 'selskap'],
    dep: ['Nærings- og fiskeridepartementet'], komiteer: ['Næringskomiteen'], etater: ['Fiskeridirektoratet', 'Havforskningsinstituttet', 'Mattilsynet', 'Norges sjømatråd'], tema: ['fiskeri'], rx: /fisk|havbruk|laks|sjømat|oppdrett|kvote/i,
    merknad: 'Fiskeforedling inngår i næringsmiddelindustrien. Konkursene vises for jordbruk, skogbruk og fiske samlet.' },
  { id: 'handel', navn: 'Handel', nr: ['handel'], sn: ['handel'], budsjett: { rx: /forbruker|konkurransetilsyn|toll/i }, skatt: ['mvaAlminnelig', 'mvaMat'],
    dep: ['Nærings- og fiskeridepartementet', 'Barne- og familiedepartementet'], komiteer: ['Næringskomiteen', 'Familie- og kulturkomiteen'], etater: ['Konkurransetilsynet', 'Forbrukertilsynet', 'Tolletaten'], tema: [], rx: /handel|dagligvare|forbruker|butikk|netthandel|konkurranse/i },
  { id: 'transport', navn: 'Transport og logistikk', nr: ['transport', 'sjofart'], sn: ['transport'], budsjett: { omr: ['21'] }, skatt: ['co2Mineralolje', 'co2Bensin', 'mvaLav'],
    dep: ['Samferdselsdepartementet', 'Nærings- og fiskeridepartementet'], komiteer: ['Transport- og kommunikasjonskomiteen'], etater: ['Statens vegvesen', 'Jernbanedirektoratet', 'Kystverket', 'Luftfartstilsynet', 'Sjøfartsdirektoratet'], tema: ['samferdsel'], rx: /transport|vei|jernbane|fly|havn|ferje|logistikk|sjøfart|rederi/i },
  { id: 'landbruk', navn: 'Landbruk og mat', nr: ['landbruk', 'mat'], sn: ['landbruk'], budsjett: { omr: ['15'] }, skatt: ['mvaMat'],
    dep: ['Landbruks- og matdepartementet'], komiteer: ['Næringskomiteen'], etater: ['Landbruksdirektoratet', 'Mattilsynet'], tema: ['landbruk'], rx: /landbruk|jordbruk|bonde|matproduksjon|jordbruksoppgjør|skogbruk/i },
  { id: 'industri', navn: 'Industri', nr: ['industri'], sn: ['industri'], budsjett: { omr: ['17'] }, skatt: ['selskap', 'co2Mineralolje', 'agaSone1'],
    dep: ['Nærings- og fiskeridepartementet', 'Klima- og miljødepartementet'], komiteer: ['Næringskomiteen', 'Energi- og miljøkomiteen'], etater: ['Innovasjon Norge', 'Siva', 'Forskningsrådet', 'Enova'], tema: ['naering'], rx: /industri|fabrikk|prosessindustri|verft|batteri|smelteverk/i,
    merknad: 'Industri i nasjonalregnskapet omfatter også næringsmiddelindustrien (inngår i tillegg i Landbruk og mat) og verftsindustrien.' },
  { id: 'reiseliv', navn: 'Reiseliv', nr: ['reiseliv'], sn: ['reiseliv'], budsjett: { rx: /reiseliv/i }, skatt: ['mvaLav'],
    dep: ['Nærings- og fiskeridepartementet'], komiteer: ['Næringskomiteen'], etater: ['Innovasjon Norge (Visit Norway)'], tema: [], rx: /reiseliv|turis|hotell|cruise|overnatting|servering/i },
];

const sumSerier = (n: NokkelFil | null | undefined, tabell: string, nokler: string[]): Punkt[] => {
  const s = n?.serier?.[tabell]?.serier; if (!s) return [];
  const m = new Map<string, number>();
  const finnes = nokler.filter((k) => s[k]?.length);
  if (!finnes.length) return [];
  for (const k of finnes) for (const p of s[k]) m.set(p.t, (m.get(p.t) || 0) + p.v);
  return [...m].map(([t, v]) => ({ t, v })).filter((p) => finnes.every((k) => s[k].some((x) => x.t === p.t))).sort((a, b) => a.t.localeCompare(b.t));
};
const aarSum = (s: Punkt[]) => { const m = new Map<string, number>(); for (const p of s) m.set(p.t.slice(0, 4), (m.get(p.t.slice(0, 4)) || 0) + p.v); return m; };

const nrNavn = (n: NokkelFil | null | undefined, b: Bransje) => b.nr.map((k) => (n?.serier?.bransjeVolum?.tekster?.NACE?.[k] || k).replace(/^¬\s*/, '')).join(' + ');

export function Naering() {
  const n = useNokkel();
  const f = useBudsjettposter();
  const sk = useSkatt();
  const [valgt, setValgt] = useState('');
  const b = BRANSJER.find((x) => x.id === valgt);
  if (!b) return <Oversikt n={n} velg={setValgt} />;
  return (
    <>
      <div className="lokale-filtre">
        <button className="lenkeknapp" onClick={() => setValgt('')}>← Alle bransjer</button>
        <select className="sesjonvelger" value={valgt} onChange={(x) => setValgt(x.target.value)} aria-label="Velg bransje">{BRANSJER.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select>
      </div>
      <Profil key={b.id} b={b} n={n} f={f} sk={sk} />
    </>
  );
}

/** Inngangssiden: alle bransjene i én tabell med nøkkeltall, og en graf over verdiskapingen. */
function Oversikt({ n, velg }: { n: NokkelFil | null | undefined; velg: (id: string) => void }) {
  const rader = useMemo(() => BRANSJER.map((b) => {
    const s = sumSerier(n, 'bransjeBnp', b.nr); const sy = sumSerier(n, 'bransjeSyss', b.nr); const iv = sumSerier(n, 'bransjeInv', b.nr);
    const vol = b.nr.length === 1 ? n?.serier?.bransjeVolum?.serier?.[b.nr[0]] : undefined;
    const konk = sumSerier(n, 'konkurser', b.sn || []);
    const k12 = konk.slice(-12).reduce((a, p) => a + p.v, 0); const k12f = konk.slice(-24, -12).reduce((a, p) => a + p.v, 0);
    return { b, bnp: s[s.length - 1], syss: sy[sy.length - 1], syssF: sy[sy.length - 2], inv: iv[iv.length - 1], vol: vol?.[vol.length - 1], konk: konk.length ? k12 : null, konkE: konk.length >= 24 ? endringPst(k12, k12f) : null };
  }), [n]);
  const spec: GrafSpec | null = useMemo(() => {
    const r = rader.filter((x) => x.bnp).sort((a, c) => (c.bnp!.v || 0) - (a.bnp!.v || 0));
    if (!r.length) return null;
    return {
      id: 'pa-bransje-oversikt', tittel: `Bruttoprodukt per bransje ${r[0].bnp!.t}`, undertittel: 'Milliarder kroner, løpende priser', kilde: `${n?.serier?.bransjeBnp?.tabell}. Bearbeidet av Wergeland Apenes.`,
      form: 'liggende', datatype: 'registerdata', kategorier: r.map((x) => x.b.navn), desimaler: 0, skjulLegende: true,
      merknad: 'Bransjene er satt sammen av næringer i nasjonalregnskapet. Industri omfatter også næringsmiddelindustrien, som i tillegg inngår i Landbruk og mat. Bransjene dekker ikke hele økonomien.',
      serier: [{ navn: 'Bruttoprodukt', farge: '#2F86B8', data: r.map((x) => Math.round((x.bnp!.v || 0) / 1000)) }],
    };
  }, [rader, n]);
  if (n === null) return <p className="dempet"><span className="spinner" /> Laster næringstallene …</p>;
  return (
    <>
      <div className="tabell-rull">
        <table className="pa-tabell bransje-tabell">
          <thead><tr><th style={{ textAlign: 'left' }}>Bransje</th><th style={{ textAlign: 'left' }}>Næring i nasjonalregnskapet</th><th>Bruttoprodukt, mrd. kr</th><th>Sysselsatte, 1000</th><th>Volumvekst</th><th>Investeringer, mrd. kr</th><th>Konkurser, 12 mnd.</th></tr></thead>
          <tbody>{rader.map((r) => (
            <tr key={r.b.id} className="klikkbar" onClick={() => velg(r.b.id)}>
              <td style={{ textAlign: 'left' }}><button className="lenkeknapp" style={{ fontSize: 'inherit', textAlign: 'left' }} onClick={(e) => { e.stopPropagation(); velg(r.b.id); }}>{r.b.navn}</button></td>
              <td style={{ textAlign: 'left', whiteSpace: 'normal' }} className="dempet liten-tekst">{r.b.nr.length ? nrNavn(n, r.b) : 'Skilles ikke ut'}</td>
              <td>{r.bnp ? fmt(r.bnp.v / 1000, 0) : '–'}</td>
              <td>{r.syss ? fmt(r.syss.v, 0) : '–'}{r.syss && r.syssF ? <span className="dempet liten-tekst"> {pst(endringPst(r.syss.v, r.syssF.v))}</span> : null}</td>
              <td>{r.vol ? pst(r.vol.v) : '–'}</td>
              <td>{r.inv ? fmt(r.inv.v / 1000, 0) : '–'}</td>
              <td>{r.konk != null ? fmt(r.konk, 0) : '–'}{r.konkE != null ? <span className="dempet liten-tekst"> {pst(r.konkE, 0)}</span> : null}</td>
            </tr>
          ))}</tbody>
        </table>
      </div>
      <p className="dempet liten-tekst">Siste år i nasjonalregnskapet ({rader.find((r) => r.bnp)?.bnp?.t || '–'}), løpende priser. Volumvekst fra året før, bare der bransjen er én næring. Endring i sysselsetting fra året før og i konkurser fra 12 måneder før. Kilde: SSB ({n?.serier?.bransjeBnp?.tabell}, {n?.serier?.konkurser?.tabell}).</p>
      {spec && <Graf spec={spec} hoyde={380} />}
    </>
  );
}

function Profil({ b, n, f, sk }: { b: Bransje; n: NokkelFil | null | undefined; f: BFil | null | undefined; sk: ReturnType<typeof useSkatt> }) {
  const { filtrert } = useData();
  const { liste: nyheter } = useNyheter();
  const bnp = useMemo(() => sumSerier(n, 'bransjeBnp', b.nr), [n, b]);
  const syss = useMemo(() => sumSerier(n, 'bransjeSyss', b.nr), [n, b]);
  const inv = useMemo(() => sumSerier(n, 'bransjeInv', b.nr), [n, b]);
  const vol = n?.serier?.bransjeVolum?.serier || {};
  const tot = n?.serier?.bransjeBnp?.serier?.fastland;
  const konk = useMemo(() => sumSerier(n, 'konkurser', b.sn || []), [n, b]);
  const konkAar = aarSum(konk);
  const sisteKonk = konk.slice(-12).reduce((s, p) => s + p.v, 0); const forrigeKonk = konk.slice(-24, -12).reduce((s, p) => s + p.v, 0);
  const sb = bnp[bnp.length - 1]; const ss = syss[syss.length - 1];
  const andel = sb && tot ? (sb.v / (tot.find((p) => p.t === sb.t)?.v || NaN)) * 100 : null;

  // Bevilgninger som berører bransjen
  const poster = useMemo(() => {
    if (!f?.poster) return [];
    return Object.entries(f.poster).filter(([id, p]) => Number(id.slice(0, 4)) < 3000 && !p.x && ((b.budsjett.omr && b.budsjett.omr.includes(p.omr || '')) || (b.budsjett.rx && b.budsjett.rx.test(`${p.kn} ${p.n}`))));
  }, [f, b]);
  const aarB = useMemo(() => (f?.poster ? [...new Set(Object.values(f.poster).flatMap((p) => Object.keys(p.v)))].sort() : []), [f]);
  const budsjettGraf: GrafSpec | null = useMemo(() => {
    if (!poster.length) return null;
    const sum = (a: string, v: 'saldert' | 'forslag' | 'regnskap') => { let s = 0; let fant = false; for (const [, p] of poster) { const x = verdi(p, a, v); if (x != null) { s += x; fant = true; } } return fant ? Math.round(s / 1e5) / 10 : null; };
    return {
      id: `pa-bransje-budsjett-${b.id}`, tittel: `${b.navn}: statlige bevilgninger på området`, undertittel: 'Milliarder kroner, sammenlignbare utgifter', kilde: `${f!.kilde} Utvalg av poster: Wergeland Apenes.`,
      form: 'stolpe', datatype: 'egen', kategorier: aarB, desimaler: 1,
      merknad: `Utvalget er ${b.budsjett.omr ? `programområde ${b.budsjett.omr.join(', ')}` : ''}${b.budsjett.omr && b.budsjett.rx ? ' og ' : ''}${b.budsjett.rx ? 'poster der navnet viser til bransjen' : ''}. Det er en tilnærming, ikke en offisiell avgrensning.`,
      serier: [{ navn: 'Forslag', farge: '#DDA21A', data: aarB.map((a) => sum(a, 'forslag')) }, { navn: 'Saldert', farge: '#2F86B8', data: aarB.map((a) => sum(a, 'saldert')) }, { navn: 'Regnskap', farge: '#685048', data: aarB.map((a) => sum(a, 'regnskap')) }].filter((s) => s.data.some((x) => x != null)),
    };
  }, [poster, aarB, b, f]);
  const sisteS = aarB.filter((a) => poster.some(([, p]) => verdi(p, a, 'saldert') != null)).slice(-1)[0];
  const storstePoster = useMemo(() => poster.map(([id, p]) => ({ id, p, b: verdi(p, sisteS, 'saldert'), fo: verdi(p, String(Number(sisteS) - 1), 'saldert') })).filter((x) => x.b != null).sort((a, c) => (c.b || 0) - (a.b || 0)).slice(0, 12), [poster, sisteS]);
  // Skatt og avgift: siste vedtatte år og endringen fra året før
  const skattAar = Object.keys(sk?.aar || {}).filter((a) => sk!.aar[a].skatt).sort();
  const sa = skattAar[skattAar.length - 1];
  const saker = useMemo(() => filtrert.filter((e) => (e.type === 'sak' || e.type === 'horing') && (b.tema.some((t) => e.temaer?.includes(t)) || b.rx.test(e.tittel))), [filtrert, b]);
  const aapne = saker.filter((e) => e.status === 'Til behandling' || e.status === 'Varslet' || e.type === 'horing');
  const omtale = useMemo(() => nyheter.filter((x) => b.rx.test(`${x.t} ${x.i || ''}`)).slice(0, 12), [nyheter, b]);
  const kilde = n?.serier?.bransjeBnp?.tabell || 'SSB';
  const [periode, setPeriode] = useState<Periode>('10');
  const volS = b.nr.length === 1 ? vol[b.nr[0]] : undefined; const sv = volS?.[volS.length - 1];

  return (
    <>
      <h2 className="pa-tittel">{b.navn}</h2>
      <p className="dempet liten-tekst">{b.nr.length ? `Nasjonalregnskapet: ${nrNavn(n, b)}.` : ''} {b.merknad || ''}</p>
      <h3 className="pa-undertittel">Oversikt</h3>
      <div className="stats kompakt">
        <Stat tall={sb ? `${fmt(sb.v / 1000, 0)} mrd.` : '–'} etikett={`bruttoprodukt ${sb?.t || ''}`} hint={andel ? `${fmt(andel)} % av Fastlands-Norge` : undefined} />
        <Stat tall={ss ? `${fmt(ss.v, 0)} 000` : '–'} etikett={`sysselsatte ${ss?.t || ''}`} hint={ss && syss.length > 1 ? `${pst(endringPst(ss.v, syss[syss.length - 2].v))} fra året før` : undefined} />
        <Stat tall={konk.length ? fmt(sisteKonk, 0) : '–'} etikett="foretakskonkurser siste 12 måneder" hint={konk.length >= 24 ? `${pst(endringPst(sisteKonk, forrigeKonk), 0)} fra 12 måneder før` : undefined} />
        <Stat tall={sv ? pst(sv.v) : '–'} etikett={`volumvekst ${sv?.t || ''}`} hint="bruttoprodukt, fra året før" />
      </div>
      <div className="infoboks bred bransje-ansvar">
        <p><strong>Departementer:</strong> {b.dep.join(', ')}</p>
        <p><strong>Komiteer:</strong> {b.komiteer.join(', ')}</p>
        <p><strong>Direktorater og virkemiddelaktører:</strong> {b.etater.join(', ')}</p>
      </div>
      {(b.nr.length > 0 || konk.length > 0) && (
        <div className="seksjon-hode"><h3 className="pa-undertittel">Økonomisk utvikling</h3><Segment etikett="Periode" verdi={periode} sett={setPeriode} valg={PERIODER} /></div>
      )}
      {b.nr.length > 0 && (
        <div className="rutenett-2 tett">
          <TidsGraf id={`pa-bransje-bnp-${b.id}`} tittel={`${b.navn}: bruttoprodukt`} undertittel="Milliarder kroner, løpende priser" kilde={`${kilde}. Bearbeidet av Wergeland Apenes.`}
            linjer={[{ navn: 'Bruttoprodukt', serie: bnp.map((p) => ({ t: p.t, v: Math.round(p.v / 100) / 10 })) }]} stolpe periode={periode} uten />
          <TidsGraf id={`pa-bransje-vol-${b.id}`} tittel={`${b.navn}: volumvekst`} undertittel="Prosent volumendring i bruttoproduktet fra året før" kilde={`${n?.serier?.bransjeVolum?.tabell || 'SSB'}. Bearbeidet av Wergeland Apenes.`}
            linjer={b.nr.filter((k) => vol[k]).map((k, i) => ({ navn: n?.serier?.bransjeVolum?.tekster?.NACE?.[k] || k, farge: FARGER[i], serie: vol[k] })).concat(vol.fastland ? [{ navn: 'Fastlands-Norge', farge: '#7D7A74', serie: vol.fastland }] : [])} periode={periode} uten desimaler={1} />
          <TidsGraf id={`pa-bransje-syss-${b.id}`} tittel={`${b.navn}: sysselsatte`} undertittel="1000 personer, lønnstakere og selvstendige" kilde={`${n?.serier?.bransjeSyss?.tabell || 'SSB'}. Bearbeidet av Wergeland Apenes.`}
            linjer={[{ navn: 'Sysselsatte', serie: syss }]} stolpe periode={periode} uten />
          <TidsGraf id={`pa-bransje-inv-${b.id}`} tittel={`${b.navn}: investeringer`} undertittel="Bruttoinvestering i fast realkapital, milliarder kroner, løpende priser" kilde={`${n?.serier?.bransjeInv?.tabell || 'SSB'}. Bearbeidet av Wergeland Apenes.`}
            linjer={[{ navn: 'Investeringer', serie: inv.map((p) => ({ t: p.t, v: Math.round(p.v / 100) / 10 })) }]} stolpe periode={periode} uten />
        </div>
      )}
      {konk.length > 0 && (
        <TidsGraf hoyde={300} id={`pa-bransje-konk-${b.id}`} tittel={`Foretakskonkurser: ${n?.serier?.konkurser?.tekster?.NACE2007?.[b.sn![0]] || b.navn}`} undertittel="Antall per år (inneværende år til og med siste måned)" kilde={`${n?.serier?.konkurser?.tabell || 'SSB'}. Bearbeidet av Wergeland Apenes.`}
          linjer={[{ navn: 'Konkurser', serie: [...konkAar].map(([t, v]) => ({ t, v })) }]} stolpe periode={periode} uten />
      )}
      <h3 className="pa-undertittel">Politiske rammevilkår</h3>
      <div className="infoboks bred">
        <h3>Skatter og avgifter ({sa || '–'})</h3>
        {sa ? <SkattListe ids={b.skatt} sk={sk!} aar={sa} /> : <p className="dempet">Skattesatsene er ikke hentet ennå.</p>}
        <p className="dempet liten-tekst"><a href="#okonomi/skatt">Alle satser under Skatt og avgift</a></p>
      </div>
      <h3 className="pa-undertittel">Offentlige bevilgninger og virkemidler</h3>
      <p className="dempet liten-tekst">Statlige utgifter på områder som berører bransjen (for eksempel offentlige tjenester, virkemidler og tilsyn). Bevilgningene er ikke inntekter for private virksomheter i bransjen.</p>
      {budsjettGraf && <Graf spec={budsjettGraf} hoyde={320} />}
      {storstePoster.length > 0 && (
        <Seksjon tittel={`Største poster på området (${sisteS})`}>
          <div className="tabell-rull">
            <table className="pa-tabell">
              <thead><tr><th style={{ textAlign: 'left' }}>Post</th><th>Saldert {Number(sisteS) - 1}</th><th>Saldert {sisteS}</th><th>Endring</th></tr></thead>
              <tbody>{storstePoster.map((x) => <tr key={x.id}><td style={{ textAlign: 'left', whiteSpace: 'normal' }}><a href="#okonomi/bpost" onClick={() => { try { sessionStorage.setItem('budsjettpost', x.id); } catch { /* */ } }}>{postNr(x.id)}</a> {(x.p as BPost).kn}{(x.p as BPost).n ? `: ${(x.p as BPost).n}` : ''}</td><td>{kr(x.fo)}</td><td>{kr(x.b)}</td><td>{pst(endringPst(x.b, x.fo))}</td></tr>)}</tbody>
            </table>
          </div>
        </Seksjon>
      )}
      <h3 className="pa-undertittel">Aktuelle saker og nyheter</h3>
      <div className="rutenett-2 tett">
        <Seksjon tittel={`Saker og høringer (${aapne.length})`}>
          <ElementListe liste={aapne} side={8} tom="Ingen saker eller høringer til behandling som treffer bransjen." />
          <p className="dempet liten-tekst">Funnet med tema og nøkkelord i tittelen.</p>
        </Seksjon>
        <Seksjon tittel={`I mediene (${omtale.length})`}>
          {omtale.length ? <ul className="elementer">{omtale.map((x) => <NyhetRad key={x.url} n={x} />)}</ul> : <p className="tomt">Ingen nyheter om bransjen nå.</p>}
        </Seksjon>
      </div>
      <p className="dempet liten-tekst">Selskaper og kunder følges i sektordashbordene: <a href="/">WA Helse</a>, <a href="/maritim">WA Maritim</a> og <a href="/kritisk">WA Kritisk infrastruktur</a>.</p>
      <BegrepLinje ider={['fastlandbnp', 'virkemidler', 'produktivitet']} />
      <KildeNote kilde="SSB (nasjonalregnskapet, konkursstatistikken), DFØ (bevilgninger) og Lovdata (skattevedtak)" oppdatert={n?.oppdatert} />
    </>
  );
}

function SkattListe({ ids, sk, aar }: { ids: string[]; sk: NonNullable<ReturnType<typeof useSkatt>>; aar: string }) {
  const y = sk.aar[aar]; const yf = sk.aar[String(Number(aar) - 1)];
  const navn: Record<string, [string, (x: typeof y) => number | undefined, string]> = {
    selskap: ['Selskapsskatt', (x) => x?.skatt?.selskap as number, '%'], agaSone1: ['Arbeidsgiveravgift, sone I', (x) => x?.folketrygd?.agaSone1, '%'], agaEkstra: ['Ekstra arbeidsgiveravgift', (x) => x?.folketrygd?.agaEkstra, '%'],
    petroleumSaerskatt: ['Særskatt petroleum', (x) => x?.skatt?.petroleumSaerskatt as number, '%'], grunnrenteVannkraft: ['Grunnrenteskatt vannkraft', (x) => x?.skatt?.grunnrenteVannkraft as number, '%'],
    grunnrenteVind: ['Grunnrenteskatt vindkraft', (x) => x?.skatt?.grunnrenteVind as number, '%'], grunnrenteHavbruk: ['Grunnrenteskatt havbruk', (x) => x?.skatt?.grunnrenteHavbruk as number, '%'],
    finansskattSelskap: ['Selskapsskatt med finansskatt', (x) => x?.skatt?.finansskattSelskap as number, '%'], formueStat: ['Formuesskatt til staten', (x) => x?.skatt?.formueStat as number, '%'],
    mvaAlminnelig: ['Merverdiavgift', (x) => x?.mva?.alminnelig, '%'], mvaMat: ['Merverdiavgift på mat', (x) => x?.mva?.naeringsmidler, '%'], mvaLav: ['Merverdiavgift, lav sats', (x) => x?.mva?.lav, '%'],
    co2Mineralolje: ['CO2-avgift mineralolje', (x) => x?.co2?.mineralolje, 'kr/l'], co2Bensin: ['CO2-avgift bensin', (x) => x?.co2?.bensin, 'kr/l'],
  };
  const rader = ids.filter((id) => navn[id] && navn[id][1](y) != null);
  if (!rader.length) return <p className="dempet">Ingen bransjespesifikke satser funnet.</p>;
  return (
    <ul className="enkel-liste">{rader.map((id) => {
      const [n, h, e] = navn[id]; const v = h(y); const vf = yf ? h(yf) : undefined;
      return <li key={id}>{n}: <strong>{v?.toLocaleString('nb-NO')} {e}</strong>{vf != null && vf !== v ? <span className="dempet"> (fra {vf.toLocaleString('nb-NO')} {e} året før)</span> : null}</li>;
    })}</ul>
  );
}
