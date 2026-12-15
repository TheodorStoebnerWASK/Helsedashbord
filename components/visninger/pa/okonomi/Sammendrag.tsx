'use client';
// Sammendrag for Økonomi: nøkkeltall med trend, prognoser, de største budsjettendringene (skilt fra regelstyrte og
// tekniske endringer), én graf fra prioriteringer og finanspolitikk, og aktuelle økonomiske saker.
import { useMemo } from 'react';
import { useData, Seksjon } from '../../../felles';
import { useNokkel, useOkonomi, useBudsjettposter, fmt, pst, kr, mrd, siste, ettAarFor, tidLang, endringPst, datoNorsk, type Punkt } from './felles';
import { total, endringer, postNr, type Endring } from './budsjettdata';

const OKONOMI_RX = /statsbudsjett|budsjett|skatt|avgift|rente|inflasjon|prisvekst|oljefond|handlingsregel|oljepeng|kommuneøkonomi|lønnsoppgjør|norges bank|finansdepartement|nasjonalbudsjett|konkurs|arbeidsledig|tilskudd|prognose/i;
// Folketrygdens programområder: utgiftene følger av regelverk og antall mottakere, ikke av årlige politiske valg.
const REGELSTYRT = new Set(['28', '29', '30', '33']);


const tilPost = (id: string) => { try { sessionStorage.setItem('budsjettpost', id); } catch { /* */ } location.hash = '#okonomi/bpost'; };

/** Liten kurve skalert mellom minste og største verdi, med svak flate under og prikk på siste verdi */
function Kurve({ data, bredde = 220, hoyde = 44, farge = '#2F86B8' }: { data: (number | null)[]; bredde?: number; hoyde?: number; farge?: string }) {
  const v = data.filter((x): x is number => x != null);
  if (v.length < 3) return null;
  const min = Math.min(...v), maks = Math.max(...v), sp = maks - min || 1;
  const xy = data.map((x, i) => (x == null ? null : [(i / (data.length - 1)) * (bredde - 4) + 2, hoyde - 4 - ((x - min) / sp) * (hoyde - 8)] as const)).filter(Boolean) as (readonly [number, number])[];
  const linje = xy.map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
  const [sx, sy] = xy[xy.length - 1];
  return (
    <svg className="osam-kurve" viewBox={`0 0 ${bredde} ${hoyde}`} preserveAspectRatio="none" aria-hidden="true">
      <polygon points={`${xy[0][0]},${hoyde} ${linje} ${sx},${hoyde}`} fill={farge} opacity={0.08} />
      <polyline points={linje} fill="none" stroke={farge} strokeWidth={1.8} vectorEffect="non-scaling-stroke" />
      <circle cx={sx} cy={sy} r={3} fill={farge} />
    </svg>
  );
}

function Nokkel({ tittel, verdi, endring, trend, kilde, lenke }: { tittel: string; verdi: string; endring?: string; trend?: (number | null)[]; kilde: string; lenke: string }) {
  const retning = endring?.startsWith('+') ? '▲' : endring?.startsWith('-') || endring?.startsWith('−') ? '▼' : '';
  return (
    <a className="osam-nokkel" href={lenke}>
      <span className="osam-nokkel-tittel">{tittel}</span>
      <span className="osam-nokkel-tall">{verdi}</span>
      {endring && <span className="osam-nokkel-endring">{retning && <i aria-hidden>{retning}</i>} {endring.replace(/^[+-]/, '')}</span>}
      {trend && <Kurve data={trend} />}
      <span className="osam-nokkel-kilde">{kilde}</span>
    </a>
  );
}

/** Budsjettendringer som liste med søyler: lettere å lese enn to grafer side om side */
function EndringListe({ tittel, liste, opp }: { tittel: string; liste: Endring[]; opp: boolean }) {
  const maks = Math.max(1, ...liste.map((x) => Math.abs(x.diff)));
  return (
    <div className="osam-endringer">
      <h3 className={`osam-endring-tittel ${opp ? 'opp' : 'ned'}`}>{tittel}</h3>
      {liste.length ? (
        <ol>{liste.map((x) => (
          <li key={x.id}>
            <button className="osam-endring" onClick={() => tilPost(x.id)} title={`${x.p.kn || ''}${x.p.n ? `: ${x.p.n}` : ''} (${postNr(x.id)})`}>
              <span className="osam-endring-navn">{postEtikett(x).replace(/ \([^)]*\)$/, '')}<span className="dempet"> {postNr(x.id)}</span></span>
              <span className="osam-endring-sum">{x.diff > 0 ? '+' : '−'}{kr(Math.abs(x.diff))}</span>
              <span className="osam-endring-stolpe"><i style={{ width: `${Math.max(3, (Math.abs(x.diff) / maks) * 100)}%` }} /></span>
            </button>
          </li>
        ))}</ol>
      ) : <p className="tomt">Ingen.</p>}
    </div>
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
  const n = useNokkel(); const ok = useOkonomi(); const f = useBudsjettposter();
  const { filtrert, data } = useData();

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
  // ---------- Aktuelle saker ----------
  const idag = new Date().toISOString().slice(0, 10);
  const kommende = useMemo(() => {
    const ut: { dato: string; tekst: string; url?: string }[] = [];
    for (const x of data.kalender?.salen || []) if (x.dato >= idag && OKONOMI_RX.test(x.tekst)) ut.push({ dato: x.dato, tekst: x.tekst, url: x.sakId ? `https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${x.sakId}` : undefined });
    for (const e of filtrert) {
      if (e.type !== 'sak' || !(e.kategori === 'okonomi' || OKONOMI_RX.test(e.tittel))) continue;
      const fr = e.frister?.avgivelsesfrist; if (fr && fr >= idag) ut.push({ dato: fr, tekst: `Innstilling: ${e.tittel}`, url: e.url });
    }
    return ut.sort((a, b) => a.dato.localeCompare(b.dato)).slice(0, 5);
  }, [data, filtrert, idag]);
  const saker = useMemo(() => filtrert.filter((e) => (e.type === 'sak' || e.type === 'horing' || e.type === 'regjering') && (e.kategori === 'okonomi' || OKONOMI_RX.test(e.tittel))).sort((a, b) => String(b.dato || '').localeCompare(String(a.dato || ''))).slice(0, 5), [filtrert]);

  // ---------- Statuslinje: bare tall som finnes i dataene ----------
  const status = [
    kpi && `Prisveksten er ${fmt(kpi.v)} %${kpi.v > 2.5 ? ', over Norges Banks mål på 2 %' : kpi.v < 1.5 ? ', under Norges Banks mål på 2 %' : ', nær Norges Banks mål på 2 %'}`,
    rente && `styringsrenten er ${fmt(rente.v, 2)} %`,
    led && `arbeidsledigheten ${fmt(led.v)} %`,
  ].filter(Boolean).join(', ');
  const vekstNeste = pv('bnpFastland', pa);

  return (
    <div className="osam">
      <section className="osam-topp">
        <div>
          <span className="eyebrow">Norsk økonomi nå</span>
          {status && <p className="osam-status">{status.charAt(0).toUpperCase() + status.slice(1)}.{vekstNeste != null && <> SSB venter {fmt(vekstNeste)} % vekst i BNP Fastlands-Norge i {pa}.</>}</p>}
        </div>
        <div className="osam-nokkel-rad">
          <Nokkel tittel="Prisvekst (KPI)" verdi={kpi ? `${fmt(kpi.v)} %` : '–'} endring={diffTekst(kpi, kpiF || undefined)} trend={tr(s('kpi'))} kilde={`SSB, ${tidLang(kpi?.t)}, tolv måneder`} lenke="#okonomi/nokkeltall" />
          <Nokkel tittel="Styringsrenten" verdi={rente ? `${fmt(rente.v, 2)} %` : '–'} endring={diffTekst(rente, renteF || undefined, 2)} trend={tr(s('styringsrente'), 36)} kilde={`Norges Bank, ${tidLang(rente?.t)}`} lenke="#okonomi/nokkeltall" />
          <Nokkel tittel="Arbeidsledighet (AKU)" verdi={led ? `${fmt(led.v)} %` : '–'} endring={diffTekst(led, ledF || undefined)} trend={tr(s('ledighet'))} kilde={`SSB, ${tidLang(led?.t)}, sesongjustert`} lenke="#okonomi/narbeid" />
          <Nokkel tittel="BNP Fastlands-Norge" verdi={bnp ? `${pst(bnp.v)}` : '–'} endring={diffTekst(bnp, bnpF, 1, ' pe.', 'fra kvartalet før')} trend={tr(bnpS, 12)} kilde={`SSB, ${tidLang(bnp?.t)}, kvartalsvekst`} lenke="#okonomi/nokkeltall" />
          <Nokkel tittel="Lønnsvekst" verdi={lonn ? `${fmt(lonn.v)} %` : '–'} endring={diffTekst(lonn, lonnF, 1, ' pe.', 'fra året før')} trend={tr(lonnS, 15)} kilde={`SSB, ${lonn?.t || ''}, årslønn`} lenke="#okonomi/narbeid" />
          <Nokkel tittel="Euro i kroner" verdi={eur ? fmt(eur.v, 2) : '–'} endring={eur && eurF ? `${pst(endringPst(eur.v, eurF.v))} fra ett år før` : undefined} trend={tr(eurS)} kilde={`Norges Bank, ${tidLang(eur?.t)}, månedssnitt`} lenke="#okonomi/nint" />
        </div>
      </section>

      <div className="osam-to">
        <Seksjon tittel="Prognoser" hoyre={<a className="lenkeknapp" href="#okonomi/nprognose">Alle prognoser</a>}>
          {prog ? (
            <>
              <div className="osam-prognose">
                <div className="osam-prog-rad osam-prog-hode"><span /> {progAar.map((a, i) => <span key={a}>{a}{i === 0 && <em> faktisk</em>}</span>)}<span /></div>
                {[['bnpFastland', 'BNP-vekst, Fastlands-Norge'], ['kpi', 'Prisvekst (KPI)'], ['ledighet', 'Arbeidsledighet (AKU)'], ['aarslonn', 'Lønnsvekst']].map(([k, navn]) => (
                  <div key={k} className="osam-prog-rad">
                    <span className="osam-prog-navn">{navn}</span>
                    {progAar.map((a, i) => <span key={a} className={`osam-prog-tall${i === 0 ? ' faktisk' : ''}`}>{fmt(pv(k, a))}</span>)}
                    <span className="osam-prog-kurve"><Kurve data={progAar.map((a) => pv(k, a) ?? null)} bredde={80} hoyde={24} farge="#1F3A5F" /></span>
                  </div>
                ))}
              </div>
              <p className="dempet liten-tekst">Prosent. Kilde: SSB, {prog.tabell || 'tabell 12880'}, publisert {datoNorsk(prog.oppdatertKilde)}. {pa - 1} er foreløpige regnskapstall.</p>
            </>
          ) : <p className="dempet">Prognosene er ikke hentet ennå.</p>}
        </Seksjon>
        <Seksjon tittel="Kommende behandlinger" hoyre={<a className="lenkeknapp" href="#oversikt/kalender">Kalender</a>}>
          {kommende.length ? (
            <ul className="osam-datoliste">{kommende.map((k, i) => {
              const d = new Date(k.dato);
              return <li key={i}><span className="osam-dato"><b>{d.getDate()}</b>{d.toLocaleDateString('nb-NO', { month: 'short' }).replace('.', '')}</span>{k.url ? <a href={k.url} target="_blank" rel="noreferrer">{k.tekst}</a> : <span>{k.tekst}</span>}</li>;
            })}</ul>
          ) : <p className="tomt">Ingen kjente behandlinger.</p>}
        </Seksjon>
      </div>

      <Seksjon tittel="Statsbudsjettet" hoyre={<a className="lenkeknapp" href="#okonomi/bendring">Alle endringer</a>}>
        {bud ? (
          <>
            <div className="osam-budsjett-topp">
              <div><span className="eyebrow">{bud.tilV === 'forslag' ? `Regjeringens forslag ${bud.tilA}` : `Saldert budsjett ${bud.tilA}`}</span><span className="osam-budsjett-tall">{mrd(bud.tTil)}</span><span className="dempet liten-tekst">sammenlignbare utgifter</span></div>
              <div><span className="eyebrow">Endring fra saldert {bud.fraA}</span><span className="osam-budsjett-tall">{pst(endringPst(bud.tTil, bud.tFra))}</span><span className="dempet liten-tekst">nominelt, fra {mrd(bud.tFra)}</span></div>
              <div><span className="eyebrow">Regelstyrt i folketrygden</span><span className="osam-budsjett-tall">{bud.regel.sum > 0 ? '+' : ''}{kr(bud.regel.sum)}</span><span className="dempet liten-tekst">{bud.regel.storst[0] ? `mest ${(bud.regel.storst[0].p.n || bud.regel.storst[0].p.kn || '').toLowerCase()}` : `${bud.regel.antall} poster`}</span></div>
            </div>
            <div className="osam-to">
              <EndringListe tittel="Største økninger" liste={bud.opp} opp />
              <EndringListe tittel="Største reduksjoner" liste={bud.ned} opp={false} />
            </div>
            <p className="dempet liten-tekst">Nominelle endringer i løpende priser, uten folketrygdens regelstyrte utgifter, nye og avviklede poster ({bud.nye} nye, {bud.borte} avviklet) og {bud.teknisk} trolig tekniske omlegginger. En reduksjon er ikke nødvendigvis et kutt i aktivitet. Klikk på en post for historikk. Kilde: DFØ og Prop. 1 S, hentet {datoNorsk(f?.oppdatert)}.</p>
          </>
        ) : <p className="dempet">Budsjettpostene er ikke hentet ennå.</p>}
      </Seksjon>

      <Seksjon tittel="Aktuelle økonomiske saker" hoyre={<a className="lenkeknapp" href="#stortinget/saker">Se alle</a>}>
        {saker.length ? <ul className="osam-saker">{saker.map((e) => (
          <li key={e.id}>
            <span className="osam-sak-meta"><span className="eyebrow">{e.type === 'regjering' ? 'Regjeringen' : e.type === 'horing' ? 'Høring på Stortinget' : e.dokType || 'Stortinget'}</span><span className="dempet liten-tekst">{datoNorsk(e.dato)}</span></span>
            {e.type === 'sak' ? <a href={`#stortinget/saker/${e.id}`}>{e.tittel}</a> : <a href={e.url} target="_blank" rel="noreferrer">{e.tittel}</a>}
          </li>
        ))}</ul> : <p className="tomt">Ingen aktuelle saker.</p>}
      </Seksjon>

      <nav className="osam-innganger" aria-label="Analyser">
        <a href="#okonomi/prioriteringer"><strong>Politiske prioriteringer</strong><span>Andel av utgiftene per politikkområde over tid</span></a>
        <a href="#okonomi/finanspolitikk"><strong>Finanspolitikk</strong><span>Oljepengebruk, handlingsregelen og budsjettimpulsen</span></a>
        <a href="#okonomi/skatt"><strong>Skatt og avgift</strong><span>Satser og endringer fra året før</span></a>
        <a href="#okonomi/bprosess"><strong>Budsjettprosessen</strong><span>Forslag, saldert budsjett, revidert og regnskap</span></a>
      </nav>
      <p className="dempet liten-tekst">Sist hentet: nøkkeltall {datoNorsk(n?.oppdatert)}, budsjettposter {datoNorsk(f?.oppdatert)}.</p>
    </div>
  );
}
