'use client';
// Sammendrag for Økonomi: nøkkeltall med trend, prognoser, de største budsjettendringene (skilt fra regelstyrte og
// tekniske endringer), én graf fra prioriteringer og finanspolitikk, og aktuelle økonomiske saker.
import { useMemo, useState } from 'react';
import { useData, Seksjon, ElementListe, Segment } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { useNyheter, NyhetRad } from '../../Nyheter';
import { Trend } from '../oversikt/felles';
import { useNokkel, useOkonomi, useBudsjettposter, useSkatt, fmt, pst, kr, mrd, siste, ettAarFor, tidLang, endringPst, datoNorsk, regjeringerAar, FARGER, type Punkt, type BFil } from './felles';
import { total, endringer, postNr, summer, omradeFor, OMRADER, kpiIndeks, fastPris, aarMed, type Endring } from './budsjettdata';
import { useFinans } from './Finanspolitikk';

const OKONOMI_RX = /statsbudsjett|budsjett|skatt|avgift|rente|inflasjon|prisvekst|oljefond|handlingsregel|oljepeng|kommuneøkonomi|lønnsoppgjør|norges bank|finansdepartement|nasjonalbudsjett|konkurs|arbeidsledig|tilskudd|prognose/i;
// Folketrygdens programområder: utgiftene følger av regelverk og antall mottakere, ikke av årlige politiske valg.
const REGELSTYRT = new Set(['28', '29', '30', '33']);

type SakKat = 'alle' | 'skatt' | 'tilskudd' | 'satsing' | 'budsjett' | 'prognose';
const SAK_KAT: { id: SakKat; navn: string; rx?: RegExp }[] = [
  { id: 'alle', navn: 'Alle' },
  { id: 'skatt', navn: 'Skatt og avgift', rx: /skatt|avgift|toll|merverdi|mva|grunnrente|formue/i },
  { id: 'tilskudd', navn: 'Tilskudd', rx: /tilskudd|støtte|ordning|kompensasjon/i },
  { id: 'satsing', navn: 'Satsinger', rx: /satsing|løft|investering|strategi|opptrapping|handlingsplan/i },
  { id: 'budsjett', navn: 'Budsjettvedtak og forlik', rx: /statsbudsjett|budsjett|forlik|bevilgning|revidert|nysaldering|tilleggsbevilgning/i },
  { id: 'prognose', navn: 'Prognoser', rx: /prognose|anslag|konjunktur|norges bank|pengepolitisk|ssb|nasjonalbudsjett/i },
];

const tilPost = (id: string) => { try { sessionStorage.setItem('budsjettpost', id); } catch { /* */ } location.hash = '#okonomi/bpost'; };

function Nokkel({ tittel, verdi, endring, trend, kilde, lenke, farge }: { tittel: string; verdi: string; endring?: string; trend?: (number | null)[]; kilde: string; lenke: string; farge?: string }) {
  return (
    <a className="okonomi-nokkel" href={lenke}>
      <span className="okonomi-kort-tittel">{tittel}</span>
      <span className="okonomi-nokkel-linje"><span className="okonomi-nokkel-tall">{verdi}</span>{trend && trend.length > 2 && <Trend data={trend} farge={farge} bredde={96} hoyde={28} />}</span>
      {endring && <span className="okonomi-nokkel-endring">{endring}</span>}
      <span className="dempet liten-tekst">{kilde}</span>
    </a>
  );
}

// Visningsnavn: kapittelnavn først, postnavn etter, kap./post som sekundær informasjon.
const postEtikett = (x: Endring) => {
  const generisk = !x.p.n || /^(driftsutgifter|tilskudd|spesielle driftsutgifter|tilskudd til .{0,3})$/i.test(x.p.n);
  const navn = (generisk ? `${x.p.kn || x.p.n || ''}` : x.p.n!).replace(/^tilskudd til /i, 'Tilsk. til ');
  const kort = navn.length > 30 ? `${navn.slice(0, 29).trimEnd()}…` : navn;
  return `${kort} (${postNr(x.id)})`;
};

export function Sammendrag() {
  const n = useNokkel(); const ok = useOkonomi(); const f = useBudsjettposter(); const sk = useSkatt(); const fin = useFinans();
  const { filtrert, data } = useData();
  const { liste: nyheter } = useNyheter();
  const [sakKat, setSakKat] = useState<SakKat>('alle');

  // ---------- Norsk økonomi nå ----------
  const s = (k: string) => ok?.serier?.[k]?.serie;
  const kpi = siste(s('kpi')); const kpiF = kpi && ettAarFor(s('kpi'), kpi.t);
  const rente = siste(s('styringsrente')); const renteF = rente && ettAarFor(s('styringsrente'), rente.t);
  const led = siste(s('ledighet')); const ledF = led && ettAarFor(s('ledighet'), led.t);
  const bnpS = s('bnp'); const bnp = siste(bnpS); const bnpF = bnpS?.[bnpS.length - 2];
  const lonnS = n?.serier?.reallonn?.serier?.lonn; const lonn = siste(lonnS); const lonnF = lonnS?.[lonnS.length - 2];
  const eurS = ok?.serier?.kronekurs?.serier?.EUR; const eur = siste(eurS); const eurF = eur && ettAarFor(eurS, eur.t);
  const tr = (x?: Punkt[], antall = 24) => (x || []).slice(-antall).map((p) => p.v);
  const diffTekst = (a?: Punkt, b?: Punkt, d = 1, enhet = ' pe.', tekst = 'fra ett år før') => (a && b ? `${a.v - b.v > 0 ? '+' : ''}${fmt(a.v - b.v, d)}${enhet} ${tekst}` : undefined);

  // ---------- Prognoser ----------
  const prog = n?.serier?.prognoser; const pa = Number(prog?.prognoseFra || new Date().getFullYear());
  const progAar = [pa - 1, pa, pa + 1, pa + 2];
  const pv = (k: string, a: number) => prog?.serier?.[k]?.find((x: Punkt) => x.t === String(a))?.v;

  // ---------- Budsjettet ----------
  const bud = useMemo(() => {
    if (!f?.poster) return null;
    const fa = f.forslagAar?.length ? String(Math.max(...f.forslagAar)) : null;
    const aarS = [...new Set(Object.values(f.poster).flatMap((p) => Object.entries(p.v).filter(([, r]) => r[1] != null).map(([a]) => a)))].sort();
    const sisteS = aarS[aarS.length - 1];
    const [fraA, fraV, tilA, tilV] = fa && fa > sisteS ? [String(Number(fa) - 1), 'saldert', fa, 'forslag'] as const : [String(Number(sisteS) - 1), 'saldert', sisteS, 'saldert'] as const;
    const alle = endringer(f, { aar: fraA, v: fraV }, { aar: tilA, v: tilV }, 'sammenlignbar');
    const teknisk = alle.filter((x) => x.omlegging);
    const regel = alle.filter((x) => !x.omlegging && x.status === 'endret' && REGELSTYRT.has(x.p.omr || ''));
    const reelle = alle.filter((x) => !x.omlegging && x.status === 'endret' && !REGELSTYRT.has(x.p.omr || ''));
    const nye = alle.filter((x) => !x.omlegging && x.status === 'ny'); const borte = alle.filter((x) => !x.omlegging && x.status === 'borte');
    const sum = (l: Endring[]) => l.reduce((a, x) => a + x.diff, 0);
    return {
      fraA, fraV, tilA, tilV, tFra: total(f, fraA, fraV), tTil: total(f, tilA, tilV),
      opp: [...reelle].sort((a, b) => b.diff - a.diff).slice(0, 8).filter((x) => x.diff > 0),
      ned: [...reelle].sort((a, b) => a.diff - b.diff).slice(0, 8).filter((x) => x.diff < 0),
      regel: { antall: regel.length, sum: sum(regel), storst: [...regel].sort((a, b) => Math.abs(b.diff) - Math.abs(a.diff)).slice(0, 3) },
      teknisk: teknisk.length, nye: nye.length, nyeSum: sum(nye), borte: borte.length, borteSum: sum(borte),
    };
  }, [f]);
  const vNavn = (v: string, a: string) => (v === 'forslag' ? `forslag ${a}` : `saldert ${a}`);
  const budGraf = (liste: Endring[], opp: boolean): GrafSpec | null => (!bud || !liste.length ? null : {
    id: `pa-osam-bud-${opp ? 'opp' : 'ned'}-${bud.tilA}`, tittel: opp ? 'Største økninger' : 'Største reduksjoner',
    undertittel: `Millioner kroner, ${vNavn(bud.tilV, bud.tilA)} mot ${vNavn(bud.fraV, bud.fraA)}. Løpende priser.`,
    kilde: 'DFØ, statsbudsjettet. Bearbeidet av Wergeland Apenes.', form: 'liggende', datatype: 'registerdata', skjulLegende: true,
    kategorier: liste.map(postEtikett), enhet: 'mill. kr',
    merknad: 'Uten folketrygdens regelstyrte utgifter, nye og avviklede poster og trolig tekniske omlegginger. Nominelle endringer: en reduksjon er ikke nødvendigvis et kutt i aktivitet.',
    serier: [{ navn: 'Endring', farge: opp ? '#2E9E6E' : '#C8102E', data: liste.map((x) => Math.round(x.diff / 1e3)) }],
  });
  const gOpp = bud && budGraf(bud.opp, true); const gNed = bud && budGraf(bud.ned, false);

  // ---------- Prioriteringer: andel av utgiftene per område ----------
  const idx = useMemo(() => kpiIndeks(n), [n]);
  const prioGraf: GrafSpec | null = useMemo(() => {
    if (!f?.poster) return null;
    const aar = aarMed(f as BFil, 'saldert'); if (aar.length < 3) return null;
    const basis = [...aar].reverse().find((a) => idx?.[a]) || aar[aar.length - 1];
    const omr = ['helse', 'arbeid', 'forsvar', 'utdanning', 'samferdsel', 'kommune'];
    const per = Object.fromEntries(aar.map((a) => [a, summer(f as BFil, a, 'saldert', (_, p) => omradeFor(p.omr))]));
    return {
      id: 'pa-osam-prio', tittel: 'Statsbudsjettet per politikkområde', undertittel: `Milliarder kroner, faste ${basis}-priser (deflatert med KPI). Saldert budsjett.`,
      kilde: `${f.kilde} KPI: SSB tabell 12880. Bearbeidet av Wergeland Apenes.`, form: 'linje', datatype: 'egen', kategorier: aar, desimaler: 0, kobleHull: true, omrader: regjeringerAar(aar), skraEtiketter: true,
      merknad: 'Skyggelagt: regjeringen som la fram budsjettforslaget. Endringer kan skyldes tekniske omlegginger.',
      serier: omr.map((o, i) => ({ navn: OMRADER.find((x) => x.id === o)!.navn, farge: FARGER[i], data: aar.map((a) => { const v = fastPris(per[a][o] ?? null, a, basis, idx); return v == null ? null : Math.round(v / 1e6); }) })),
    };
  }, [f, idx]);

  // ---------- Finanspolitikk: oljepengebruk ----------
  const finGraf: GrafSpec | null = useMemo(() => {
    if (!fin?.serie) return null;
    const aar = Object.keys(fin.serie).filter((a) => +a >= 2006).sort();
    return {
      id: 'pa-osam-fin', tittel: 'Bruk av oljepenger i prosent av fondet', undertittel: 'Strukturelt oljekorrigert underskudd i prosent av Statens pensjonsfond utland',
      kilde: 'Finansdepartementet, Nasjonalbudsjettet. Bearbeidet av Wergeland Apenes.', form: 'linje', datatype: 'registerdata', kategorier: aar, desimaler: 1, enhet: 'prosent', omrader: regjeringerAar(aar), skraEtiketter: true,
      referanselinjer: [{ verdi: 4, tekst: '4 % (til 2016)' }, { verdi: 3, tekst: '3 % (fra 2017)' }],
      merknad: `Nasjonalbudsjettet ${fin.vintage}, siste revisjon. Siste år er anslag.`,
      serier: [{ navn: 'Oljepengebruk', farge: '#2F86B8', data: aar.map((a) => fin.serie[a].pstFond) }],
    };
  }, [fin]);

  // ---------- Skatt og avgift: endringer i hovedsatsene ----------
  const skatt = useMemo(() => {
    const aar = Object.keys(sk?.aar || {}).filter((a) => sk!.aar[a].skatt).sort();
    const a = aar[aar.length - 1]; const y = sk?.aar[a]; const yf = sk?.aar[String(Number(a) - 1)];
    if (!y || !yf) return null;
    const ut: string[] = [];
    const sml = (navn: string, v?: number, vf?: number, e = '%') => { if (v != null && vf != null && v !== vf) ut.push(`${navn}: ${vf.toLocaleString('nb-NO')} → ${v.toLocaleString('nb-NO')} ${e}`); };
    sml('Selskapsskatt', y.skatt?.selskap as number, yf.skatt?.selskap as number);
    sml('Formuesskatt til staten', y.skatt?.formueStat as number, yf.skatt?.formueStat as number);
    sml('Bunnfradrag i formuesskatten', y.skatt?.formueBunnfradrag as number, yf.skatt?.formueBunnfradrag as number, 'kr');
    sml('Trygdeavgift av lønn', y.folketrygd?.trygdeavgiftLonn, yf.folketrygd?.trygdeavgiftLonn);
    sml('Arbeidsgiveravgift sone I', y.folketrygd?.agaSone1, yf.folketrygd?.agaSone1);
    sml('Merverdiavgift på mat', y.mva?.naeringsmidler, yf.mva?.naeringsmidler);
    sml('Merverdiavgift, lav sats', y.mva?.lav, yf.mva?.lav);
    sml('Grunnrenteskatt havbruk', y.skatt?.grunnrenteHavbruk as number, yf.skatt?.grunnrenteHavbruk as number);
    sml('CO2-avgift mineralolje', y.co2?.mineralolje, yf.co2?.mineralolje, 'kr/l');
    return { a, ut };
  }, [sk]);

  // ---------- Aktuelle saker ----------
  const idag = new Date().toISOString().slice(0, 10);
  const kommende = useMemo(() => {
    const ut: { dato: string; tekst: string; url?: string }[] = [];
    for (const x of data.kalender?.salen || []) if (x.dato >= idag && OKONOMI_RX.test(x.tekst)) ut.push({ dato: x.dato, tekst: x.tekst, url: x.sakId ? `https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${x.sakId}` : undefined });
    for (const e of filtrert) {
      if (e.type !== 'sak' || !(e.kategori === 'okonomi' || OKONOMI_RX.test(e.tittel))) continue;
      const fr = e.frister?.avgivelsesfrist; if (fr && fr >= idag) ut.push({ dato: fr, tekst: `Innstilling: ${e.tittel}`, url: e.url });
    }
    return ut.sort((a, b) => a.dato.localeCompare(b.dato)).slice(0, 6);
  }, [data, filtrert, idag]);
  const rx = SAK_KAT.find((k) => k.id === sakKat)?.rx;
  const saker = useMemo(() => filtrert.filter((e) => (e.type === 'sak' || e.type === 'horing' || e.type === 'regjering') && (e.kategori === 'okonomi' || OKONOMI_RX.test(e.tittel)) && (!rx || rx.test(`${e.fullTittel || e.tittel} ${(e.emner || []).join(" ")}`))).slice(0, 40), [filtrert, rx]);
  const omtale = useMemo(() => nyheter.filter((x) => OKONOMI_RX.test(`${x.t} ${x.i || ''}`) && (!rx || rx.test(`${x.t} ${x.i || ''}`))).slice(0, 8), [nyheter, rx]);

  return (
    <>
      <Seksjon tittel="Norsk økonomi nå">
        <div className="okonomi-nokkel-rad">
          <Nokkel tittel="Prisvekst (KPI)" verdi={kpi ? `${fmt(kpi.v)} %` : '–'} endring={diffTekst(kpi, kpiF || undefined)} trend={tr(s('kpi'))} kilde={`SSB, ${tidLang(kpi?.t)}, 12 mnd.`} lenke="#okonomi/nokkeltall" />
          <Nokkel tittel="Styringsrenten" verdi={rente ? `${fmt(rente.v, 2)} %` : '–'} endring={diffTekst(rente, renteF || undefined, 2)} trend={tr(s('styringsrente'))} kilde={`Norges Bank, ${tidLang(rente?.t)}`} lenke="#okonomi/nokkeltall" />
          <Nokkel tittel="Arbeidsledighet (AKU)" verdi={led ? `${fmt(led.v)} %` : '–'} endring={diffTekst(led, ledF || undefined)} trend={tr(s('ledighet'))} kilde={`SSB, ${tidLang(led?.t)}, sesongjustert`} lenke="#okonomi/narbeid" />
          <Nokkel tittel="BNP Fastlands-Norge" verdi={bnp ? `${pst(bnp.v)}` : '–'} endring={diffTekst(bnp, bnpF, 1, ' pe.', 'fra kvartalet før')} trend={tr(bnpS, 12)} kilde={`SSB, ${tidLang(bnp?.t)}, kv./kv.`} lenke="#okonomi/nokkeltall" />
          <Nokkel tittel="Lønnsvekst" verdi={lonn ? `${fmt(lonn.v)} %` : '–'} endring={diffTekst(lonn, lonnF, 1, ' pe.', 'fra året før')} trend={tr(lonnS, 15)} kilde={`SSB, ${lonn?.t || ''}, årslønn`} lenke="#okonomi/narbeid" />
          <Nokkel tittel="Euro i kroner" verdi={eur ? fmt(eur.v, 2) : '–'} endring={eur && eurF ? `${pst(endringPst(eur.v, eurF.v))} fra ett år før` : undefined} trend={tr(eurS)} kilde={`Norges Bank, ${tidLang(eur?.t)}, månedssnitt`} lenke="#okonomi/nint" />
        </div>
      </Seksjon>

      <Seksjon tittel="Økonomiske prognoser">
        {prog ? (
          <div className="tabell-ramme">
            <table className="tabell kompakt okonomi-prognose">
              <thead><tr><th>Prosent</th>{progAar.map((a, i) => <th key={a} className="tall">{a}{i === 0 ? <span className="dempet"> (faktisk)</span> : <span className="dempet"> (prognose)</span>}</th>)}</tr></thead>
              <tbody>
                {[['bnpFastland', 'BNP Fastlands-Norge, vekst'], ['kpi', 'Prisvekst (KPI)'], ['ledighet', 'Arbeidsledighet (AKU)'], ['aarslonn', 'Lønnsvekst (årslønn)']].map(([k, navn]) => (
                  <tr key={k}><td>{navn}</td>{progAar.map((a, i) => <td key={a} className={`tall${i === 0 ? ' dempet' : ''}`}>{fmt(pv(k, a))}</td>)}</tr>
                ))}
              </tbody>
            </table>
            <p className="dempet liten-tekst">Kilde: SSB, {prog.tabell || 'tabell 12880'}, publisert {datoNorsk(prog.oppdatertKilde)}. {pa - 1} er foreløpige regnskapstall. <a href="#okonomi/nprognose">Alle prognoser</a></p>
          </div>
        ) : <p className="dempet">Prognosene er ikke hentet ennå.</p>}
      </Seksjon>

      <Seksjon tittel="Statsbudsjettet: største endringer">
        {bud ? (
          <>
            <p className="liten-tekst"><strong>{bud.tilV === 'forslag' ? `Regjeringens forslag ${bud.tilA}` : `Saldert budsjett ${bud.tilA}`}:</strong> {mrd(bud.tTil)} i sammenlignbare utgifter, {pst(endringPst(bud.tTil, bud.tFra))} nominelt fra saldert budsjett {bud.fraA} ({mrd(bud.tFra)}). Klikk på en post for historikk.</p>
            <div className="rutenett-2 tett">
              {gOpp ? <Graf spec={gOpp} onPunkt={(k) => tilPost(bud.opp[k].id)} /> : <p className="tomt">Ingen økninger.</p>}
              {gNed ? <Graf spec={gNed} onPunkt={(k) => tilPost(bud.ned[k].id)} /> : <p className="tomt">Ingen reduksjoner.</p>}
            </div>
            <ul className="okonomi-budsjett-andre liten-tekst">
              <li><strong>Regelstyrt (folketrygden):</strong> {bud.regel.antall} poster, samlet {bud.regel.sum > 0 ? '+' : ''}{kr(bud.regel.sum)}{bud.regel.storst.length ? `. Størst: ${bud.regel.storst.map((x) => `${x.p.n || x.p.kn} (${x.diff > 0 ? '+' : ''}${kr(x.diff)})`).join(', ')}` : ''}.</li>
              <li><strong>Nye poster:</strong> {bud.nye} ({kr(bud.nyeSum)}). <strong>Avviklede poster:</strong> {bud.borte} ({kr(Math.abs(bud.borteSum))}). <strong>Trolig tekniske omlegginger:</strong> {bud.teknisk} poster.</li>
            </ul>
            <p className="dempet liten-tekst">Kilde: DFØ og Prop. 1 S. Hentet {datoNorsk(f?.oppdatert)}. <a href="#okonomi/bendring">Alle endringer</a> · <a href="#okonomi/bpost">Kapitler og poster</a></p>
          </>
        ) : <p className="dempet">Budsjettpostene er ikke hentet ennå.</p>}
      </Seksjon>

      <div className="rutenett-2 tett">
        <Seksjon tittel="Politiske prioriteringer">
          {prioGraf ? <Graf spec={prioGraf} hoyde={320} /> : <p className="dempet">Ikke hentet ennå.</p>}
          <p className="liten-tekst"><a href="#okonomi/prioriteringer">Velg områder og mål</a></p>
        </Seksjon>
        <Seksjon tittel="Finanspolitikk">
          {finGraf ? <Graf spec={finGraf} hoyde={320} /> : <p className="dempet">Ikke hentet ennå.</p>}
          <p className="liten-tekst"><a href="#okonomi/finanspolitikk">Handlingsregelen, budsjettimpulsen og anslag</a></p>
        </Seksjon>
      </div>

      <Seksjon tittel="Aktuelle økonomiske saker">
        <Segment valg={SAK_KAT} verdi={sakKat} sett={setSakKat} etikett="Type sak" />
        <div className="rutenett-2 tett">
          <div>
            <h3 className="liten-overskrift">Stortinget og regjeringen</h3>
            <ElementListe liste={saker} side={6} />
          </div>
          <div>
            {(sakKat === 'alle' || sakKat === 'budsjett') && kommende.length > 0 && (<>
              <h3 className="liten-overskrift">Kommende behandlinger</h3>
              <ul className="okonomi-liste">{kommende.map((k, i) => <li key={i}><strong>{datoNorsk(k.dato)}:</strong> {k.url ? <a href={k.url} target="_blank" rel="noreferrer">{k.tekst}</a> : k.tekst}</li>)}</ul>
            </>)}
            {(sakKat === 'alle' || sakKat === 'skatt') && skatt && (<>
              <h3 className="liten-overskrift">Endrede satser {Number(skatt.a) - 1}–{skatt.a}</h3>
              {skatt.ut.length ? <ul className="okonomi-liste">{skatt.ut.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="dempet liten-tekst">Ingen endringer i hovedsatsene.</p>}
              <p className="dempet liten-tekst">Kilde: Stortingets skatte- og avgiftsvedtak (Lovdata). <a href="#okonomi/skatt">Alle satser</a></p>
            </>)}
            <h3 className="liten-overskrift">I mediene</h3>
            {omtale.length ? <ul className="elementer">{omtale.map((x) => <NyhetRad key={x.url} n={x} />)}</ul> : <p className="tomt">Ingen nyheter.</p>}
          </div>
        </div>
      </Seksjon>
      <p className="dempet liten-tekst">Sist hentet: nøkkeltall {datoNorsk(n?.oppdatert)}, budsjettposter {datoNorsk(f?.oppdatert)}, skattesatser {datoNorsk(sk?.oppdatert)}.</p>
    </>
  );
}
