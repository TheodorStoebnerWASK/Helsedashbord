'use client';
// Sammendrag: landingssiden for Økonomi. Forklarer hvordan seksjonen brukes i rådgivning og salg, og viser det viktigste
// som har endret seg: nøkkeltall, budsjettendringer, skatte- og avgiftsendringer, kommende beslutninger, nye prognoser,
// utviklingen i næringslivet og relevante saker og nyheter. Hvert punkt har kilde og en kort begrunnelse.
import { useMemo } from 'react';
import { useData, Seksjon, ElementListe } from '../../../felles';
import { useNyheter, NyhetRad } from '../../Nyheter';
import { useNokkel, useOkonomi, useBudsjettposter, useSkatt, fmt, pst, kr, mrd, siste, ettAarFor, tidLang, endringPst, datoNorsk, Begrep, type Punkt } from './felles';
import { total, endringer, postNr } from './budsjettdata';

const OKONOMI_RX = /statsbudsjett|budsjett|skatt|avgift|rente|inflasjon|prisvekst|oljefond|handlingsregel|oljepeng|kommuneøkonomi|lønnsoppgjør|norges bank|finansdepartement|nasjonalbudsjett|konkurs|arbeidsledig/i;

function Kort({ tittel, verdi, endring, hvorfor, kilde, lenke }: { tittel: string; verdi: string; endring?: string; hvorfor: React.ReactNode; kilde: string; lenke?: string }) {
  return (
    <div className="okonomi-kort">
      <div className="okonomi-kort-tittel">{tittel}</div>
      <div className="okonomi-kort-tall">{verdi}</div>
      {endring && <div className="okonomi-kort-endring">{endring}</div>}
      <p>{hvorfor}</p>
      <p className="dempet liten-tekst">{kilde}{lenke ? <> · <a href={lenke}>Mer</a></> : null}</p>
    </div>
  );
}

export function Sammendrag() {
  const n = useNokkel(); const ok = useOkonomi(); const f = useBudsjettposter(); const sk = useSkatt();
  const { filtrert, data } = useData();
  const { liste: nyheter } = useNyheter();

  // ---------- Nøkkeltall ----------
  const kpi = siste(ok?.serier?.kpi?.serie); const kpiF = kpi && ettAarFor(ok?.serier?.kpi?.serie, kpi.t);
  const jae = siste(ok?.serier?.kpiJae?.serie);
  const rente = siste(ok?.serier?.styringsrente?.serie); const renteF = rente && ettAarFor(ok?.serier?.styringsrente?.serie, rente.t);
  const led = siste(ok?.serier?.ledighet?.serie); const ledF = led && ettAarFor(ok?.serier?.ledighet?.serie, led.t);
  const prog = n?.serier?.prognoser; const pa = String(prog?.prognoseFra || new Date().getFullYear());
  const pv = (k: string, a: string) => prog?.serier?.[k]?.find((x: Punkt) => x.t === a)?.v;
  const konk = n?.serier?.konkurser?.serier?.alle || [];
  const k12 = konk.slice(-12).reduce((s, p) => s + p.v, 0); const k12f = konk.slice(-24, -12).reduce((s, p) => s + p.v, 0);

  // ---------- Budsjettet ----------
  const bud = useMemo(() => {
    if (!f?.poster) return null;
    const fa = f.forslagAar?.length ? String(Math.max(...f.forslagAar)) : null;
    const aarS = [...new Set(Object.values(f.poster).flatMap((p) => Object.entries(p.v).filter(([, r]) => r[1] != null).map(([a]) => a)))].sort();
    const sisteS = aarS[aarS.length - 1];
    const [fraA, fraV, tilA, tilV] = fa && fa > sisteS ? [String(Number(fa) - 1), 'saldert', fa, 'forslag'] as const : [String(Number(sisteS) - 1), 'saldert', sisteS, 'saldert'] as const;
    const e = endringer(f, { aar: fraA, v: fraV }, { aar: tilA, v: tilV }, 'sammenlignbar').filter((x) => !x.omlegging && x.status === 'endret');
    return { fraA, fraV, tilA, tilV, tFra: total(f, fraA, fraV), tTil: total(f, tilA, tilV), opp: [...e].sort((a, b) => b.diff - a.diff).slice(0, 5), ned: [...e].sort((a, b) => a.diff - b.diff).slice(0, 5) };
  }, [f]);

  // ---------- Skatt og avgift ----------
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

  // ---------- Kommende beslutninger ----------
  const idag = new Date().toISOString().slice(0, 10);
  const kommende = useMemo(() => {
    const ut: { dato: string; tekst: string; url?: string }[] = [];
    for (const s of data.kalender?.salen || []) if (s.dato >= idag && OKONOMI_RX.test(s.tekst)) ut.push({ dato: s.dato, tekst: s.tekst, url: s.sakId ? `https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${s.sakId}` : undefined });
    for (const e of filtrert) {
      if (e.type !== 'sak' || !(e.kategori === 'okonomi' || OKONOMI_RX.test(e.tittel))) continue;
      const fr = e.frister?.avgivelsesfrist; if (fr && fr >= idag) ut.push({ dato: fr, tekst: `Innstilling: ${e.tittel}`, url: e.url });
    }
    return ut.sort((a, b) => a.dato.localeCompare(b.dato)).slice(0, 8);
  }, [data, filtrert, idag]);
  const saker = useMemo(() => filtrert.filter((e) => (e.type === 'sak' || e.type === 'horing' || e.type === 'regjering') && e.kategori === 'okonomi').slice(0, 30), [filtrert]);
  const omtale = useMemo(() => nyheter.filter((x) => OKONOMI_RX.test(`${x.t} ${x.i || ''}`)).slice(0, 8), [nyheter]);

  return (
    <>
      <div className="infoboks bred okonomi-ingress">
        <h3>Slik bruker du Økonomi</h3>
        <ul className="enkel-liste">
          <li><strong>Før et kundemøte:</strong> Se hva som har endret seg i budsjettet, skattene og nøkkeltallene for kundens bransje under <a href="#okonomi/naering">Næringsliv</a>, og ta med grafene i presentasjonen (alle grafer kan lastes ned som PNG og PowerPoint).</li>
          <li><strong>I rådgivning:</strong> Følg en tilskuddsordning eller post fra forslag til regnskap under <a href="#okonomi/bpost">Statsbudsjettet</a>, og se hvor budsjettet står i behandlingen og når det er mulig å påvirke.</li>
          <li><strong>I salg:</strong> Bruk endringene i rammevilkår som inngang, men vurder alltid om endringen faktisk berører kunden. Tallene sier ikke noe om kundens behov alene.</li>
          <li><strong>For å lære:</strong> Klikk på understrekede begreper, eller les temaene under <a href="#okonomi/begreper">Begreper</a>.</li>
        </ul>
      </div>
      <Seksjon tittel="Nøkkeltall nå">
        <div className="okonomi-kort-rad">
          <Kort tittel="Prisvekst (KPI)" verdi={kpi ? `${fmt(kpi.v)} %` : '–'} endring={kpiF ? `${fmt(kpiF.v)} % for ett år siden` : undefined}
            hvorfor={<>Prisveksten styrer renten, lønnsoppgjørene og debatten om dyrtid.{jae ? ` Underliggende (KPI-JAE): ${fmt(jae.v)} %.` : ''} <Begrep id="kpi" /></>} kilde={`SSB, ${tidLang(kpi?.t)}`} lenke="#okonomi/nokkeltall" />
          <Kort tittel="Styringsrenten" verdi={rente ? `${fmt(rente.v, 2)} %` : '–'} endring={renteF ? `${fmt(renteF.v, 2)} % for ett år siden` : undefined}
            hvorfor={<>Påvirker kundenes finansieringskostnader og husholdningenes kjøpekraft. <Begrep id="pengepolitikk" /></>} kilde={`Norges Bank, ${tidLang(rente?.t)}`} lenke="#okonomi/nokkeltall" />
          <Kort tittel="Arbeidsledighet (AKU)" verdi={led ? `${fmt(led.v)} %` : '–'} endring={ledF ? `${fmt(ledF.v)} % for ett år siden` : undefined}
            hvorfor={<>Viser presset i arbeidsmarkedet og tilgangen på arbeidskraft. <Begrep id="aku" /></>} kilde={`SSB, ${tidLang(led?.t)}`} lenke="#okonomi/narbeid" />
          <Kort tittel="Foretakskonkurser" verdi={konk.length ? fmt(k12, 0) : '–'} endring={konk.length >= 24 ? `${pst(endringPst(k12, k12f), 0)} fra året før` : undefined}
            hvorfor="Siste 12 måneder. En tidlig indikator på hvilke bransjer som sliter." kilde={`SSB, til og med ${tidLang(siste(konk)?.t)}`} lenke="#okonomi/nnaering" />
        </div>
      </Seksjon>
      <Seksjon tittel={`Nye prognoser for ${pa} og ${Number(pa) + 1}`}>
        {prog ? (
          <div className="okonomi-kort-rad">
            {[['bnpFastland', 'BNP Fastlands-Norge', 'Veksten i norsk økonomi utenom olje og gass.'], ['kpi', 'Prisvekst', 'Påvirker renten og reguleringen av satser og bevilgninger.'], ['ledighet', 'Arbeidsledighet', 'Nivå i prosent av arbeidsstyrken.'], ['aarslonn', 'Lønnsvekst', 'Viktig for kostnadene i arbeidsintensive bransjer.']].map(([k, navn, hvorfor]) => (
              <Kort key={k} tittel={navn} verdi={`${fmt(pv(k, pa))} %`} endring={`${Number(pa) + 1}: ${fmt(pv(k, String(Number(pa) + 1)))} % · ${Number(pa) - 1}: ${fmt(pv(k, String(Number(pa) - 1)))} %`} hvorfor={hvorfor} kilde="SSB, prognose (tabell 12880)" lenke="#okonomi/nprognose" />
            ))}
          </div>
        ) : <p className="dempet">Prognosene er ikke hentet ennå.</p>}
      </Seksjon>
      <Seksjon tittel="Statsbudsjettet: de største endringene">
        {bud ? (
          <>
            <p><strong>{bud.tilV === 'forslag' ? `Regjeringens forslag for ${bud.tilA}` : `Saldert budsjett ${bud.tilA}`}</strong>: {mrd(bud.tTil)} i sammenlignbare utgifter, {pst(endringPst(bud.tTil, bud.tFra))} nominelt fra saldert budsjett {bud.fraA} ({mrd(bud.tFra)}). <Begrep id="sammenlignbar" /></p>
            <div className="rutenett-2">
              <div className="infoboks"><h3>Største økninger</h3><ul className="enkel-liste">{bud.opp.map((x) => <li key={x.id}><a href="#okonomi/bpost" onClick={() => { try { sessionStorage.setItem('budsjettpost', x.id); } catch { /* */ } }}>{postNr(x.id)}</a> {x.p.kn}{x.p.n ? `: ${x.p.n}` : ''} <strong>+{kr(x.diff)}</strong></li>)}</ul></div>
              <div className="infoboks"><h3>Største kutt</h3><ul className="enkel-liste">{bud.ned.map((x) => <li key={x.id}><a href="#okonomi/bpost" onClick={() => { try { sessionStorage.setItem('budsjettpost', x.id); } catch { /* */ } }}>{postNr(x.id)}</a> {x.p.kn}{x.p.n ? `: ${x.p.n}` : ''} <strong>{kr(x.diff)}</strong></li>)}</ul></div>
            </div>
            <p className="dempet liten-tekst">Hvorfor relevant: Store endringer på en post varsler endrede rammevilkår for virksomhetene som får tilskudd eller leverer til ordningen. Poster som ser ut til å være flyttet (tekniske omlegginger) er holdt utenfor. Kilde: DFØ og Gul bok. <a href="#okonomi/bendring">Alle endringer</a></p>
          </>
        ) : <p className="dempet">Budsjettpostene er ikke hentet ennå.</p>}
      </Seksjon>
      <Seksjon tittel={`Skatte- og avgiftsendringer${skatt ? ` fra ${Number(skatt.a) - 1} til ${skatt.a}` : ''}`}>
        {skatt?.ut.length ? <ul className="enkel-liste">{skatt.ut.map((x) => <li key={x}>{x}</li>)}</ul> : <p className="dempet">{skatt ? 'Ingen endringer i hovedsatsene.' : 'Skattesatsene er ikke hentet ennå.'}</p>}
        <p className="dempet liten-tekst">Hvorfor relevant: Endringer i satsene endrer lønnsomheten i hele bransjer fra ett år til det neste. Kilde: Stortingets skatte- og avgiftsvedtak (Lovdata). <a href="#okonomi/skatt">Alle satser</a></p>
      </Seksjon>
      <Seksjon tittel="Kommende økonomisk-politiske beslutninger">
        {kommende.length ? <ul className="enkel-liste">{kommende.map((k, i) => <li key={i}><strong>{datoNorsk(k.dato)}:</strong> {k.url ? <a href={k.url} target="_blank" rel="noreferrer">{k.tekst}</a> : k.tekst}</li>)}</ul> : <p className="dempet">Ingen publiserte datoer for økonomiske saker i Stortinget akkurat nå.</p>}
        <p className="dempet liten-tekst">Kilde: Stortinget. <a href="#okonomi/bprosess">Budsjettkalenderen</a></p>
      </Seksjon>
      <div className="rutenett-2">
        <Seksjon tittel="Saker om økonomi, skatt og budsjett"><ElementListe liste={saker} side={6} /></Seksjon>
        <Seksjon tittel="I mediene">{omtale.length ? <ul className="elementer">{omtale.map((x) => <NyhetRad key={x.url} n={x} />)}</ul> : <p className="tomt">Ingen nyheter.</p>}</Seksjon>
      </div>
      <p className="dempet liten-tekst">Kildene og datoene for siste oppdatering står under hver graf. Sist hentet: nøkkeltall {datoNorsk(n?.oppdatert)}, budsjettposter {datoNorsk(f?.oppdatert)}, skattesatser {datoNorsk(sk?.oppdatert)}.</p>
    </>
  );
}
