'use client';
// Sammendrag for Målinger: siste snitt, største parti, størst fremgang og tilbakegang, mandater og flertall, endringer
// siden valget, partiene rundt sperregrensen, de siste målingene og korte, automatisk genererte oppsummeringer.
import { useMemo } from 'react';
import { Seksjon, Stat } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { PopKommentarer } from '../PopKommentarer';
import {
  useMalinger, Laster, vinduSnitt, resultatFor, kortNavn, farge, fmt, pp, rund, dato, mndLang, leggTilDager, idag, maalt,
  KILDE_EGEN, VALGDIR, POP, SISTE_VALG, FLERTALL, KONSTELLASJONER, partiId,
} from './felles';

export function MalingSammendrag() {
  const { d, feil } = useMalinger();
  const partier = useMemo(() => (d?.partier || []).filter((p) => p !== 'Andre'), [d]);
  const t = idag();
  const rader = useMemo(() => (d ? partier.map((p) => {
    const naa = vinduSnitt(d.malinger, t, p); const f90 = vinduSnitt(d.malinger, leggTilDager(t, -90), p);
    const res = resultatFor(d.valg?.[SISTE_VALG[0]], p);
    return { p, v: naa.v, n: naa.n, e90: naa.v != null && f90.v != null ? rund(naa.v - f90.v) : null, valg: naa.v != null && res != null ? rund(naa.v - res) : null, res };
  }) : []), [d, partier, t]);
  if (!d?.snitt?.length) return <Laster d={d} feil={feil} />;
  const tell = (k: string) => d.malinger.filter((m) => m.d.startsWith(k)).length;
  const sisteS = d.snitt[d.snitt.length - 1];
  // Mandatene hentes fra forrige måned når inneværende måned har færre enn fire målinger
  const s = sisteS.mnd === t.slice(0, 7) && tell(sisteS.mnd) < 4 && d.snitt.length > 1 ? d.snitt[d.snitt.length - 2] : sisteS;
  const nMnd = tell(s.mnd);
  const uferdig = s.mnd === t.slice(0, 7);
  const sortert = [...rader].sort((a, b) => (b.v ?? 0) - (a.v ?? 0));
  const storst = sortert[0]; const nest = sortert[1];
  const opp = [...rader].filter((r) => r.e90 != null).sort((a, b) => b.e90! - a.e90!);
  const sum = (ider: string[]) => partier.filter((p) => ider.includes(partiId(p) || '')).reduce((a, p) => a + (s.m[p] || 0), 0);
  const kombi = KONSTELLASJONER.map((k) => ({ k, m: sum(k.partier) }));
  const naerSperre = rader.filter((r) => r.v != null && r.v >= 2.5 && r.v < 6).sort((a, b) => a.v! - b.v!);
  const fakta: string[] = [
    `${kortNavn(storst.p)} er største parti med ${fmt(storst.v)} prosent i snittet av de ${storst.n} målingene de siste 30 dagene, ${fmt(rund((storst.v ?? 0) - (nest.v ?? 0)))} poeng foran ${kortNavn(nest.p)}.`,
    ...(opp[0]?.e90 && opp[0].e90 >= 1 ? [`${kortNavn(opp[0].p)} har økt mest de siste 90 dagene (${pp(opp[0].e90)} poeng).`] : []),
    ...(opp[opp.length - 1]?.e90 && opp[opp.length - 1].e90! <= -1 ? [`${kortNavn(opp[opp.length - 1].p)} har gått mest tilbake de siste 90 dagene (${pp(opp[opp.length - 1].e90)} poeng).`] : []),
    ...kombi.filter((x) => x.k.type === 'blokk').map((x) => `${x.k.navn} har ${x.m} mandater i snittet for ${mndLang(s.mnd)}${x.m >= FLERTALL ? ', som er flertall' : `, ${FLERTALL - x.m} fra flertall`}.`),
    ...(naerSperre.length ? [`Rundt sperregrensen: ${naerSperre.map((r) => `${kortNavn(r.p)} ${fmt(r.v)} %`).join(', ')}.`] : []),
  ];
  const motValg: GrafSpec = {
    id: 'pa-m-sammendrag-valg', tittel: `Endring siden valget ${SISTE_VALG[0]}`, undertittel: 'Snittet av målingene de siste 30 dagene minus valgresultatet. Prosentpoeng',
    kilde: `${KILDE_EGEN}. ${VALGDIR}`, datatype: 'egen', form: 'stolpe', enhet: 'pp', desimaler: 1,
    kategorier: [...rader].sort((a, b) => (b.valg ?? -99) - (a.valg ?? -99)).map((r) => kortNavn(r.p)),
    serier: [{ navn: 'Endring', data: [...rader].sort((a, b) => (b.valg ?? -99) - (a.valg ?? -99)).map((r) => r.valg), fargerPerPunkt: [...rader].sort((a, b) => (b.valg ?? -99) - (a.valg ?? -99)).map((r) => farge(r.p)) }],
  };
  const snittGraf: GrafSpec = {
    id: 'pa-m-sammendrag-snitt', tittel: 'Snittet nå', undertittel: `Prosent. Snitt av ${storst.n} målinger de siste 30 dagene, med valgresultatet ${SISTE_VALG[0]}`,
    kilde: `${KILDE_EGEN}. ${VALGDIR}`, datatype: 'egen', form: 'stolpe', enhet: '%', desimaler: 1, kategorier: sortert.map((r) => kortNavn(r.p)),
    serier: [{ navn: `Valget ${SISTE_VALG[0]}`, farge: '#C9C5BB', data: sortert.map((r) => r.res ?? null) }, { navn: 'Siste 30 dager', data: sortert.map((r) => r.v), fargerPerPunkt: sortert.map((r) => farge(r.p)) }],
  };
  const lokale = Object.values(d.lokalt?.kommuner || {}).map((e) => ({ e, t: 'Kommunestyre' })).concat(Object.values(d.lokalt?.fylker || {}).map((e) => ({ e, t: 'Fylkesting' })))
    .flatMap(({ e, t: type }) => e.malinger.map((m) => ({ navn: e.navn, type, m }))).sort((a, b) => b.m.d.localeCompare(a.m.d)).slice(0, 5);
  return (
    <>
      <div className="infoboks bred okonomi-ingress">
        <h3>Slik bruker du Målinger</h3>
        <ul className="enkel-liste">
          <li><strong>Raskt bilde:</strong> Denne siden viser hvor partiene står nå, hva som har endret seg og hvem som har flertall.</li>
          <li><strong>Analyser:</strong> <a href="#malinger/mparti">Partiutvikling</a> for ett eller flere partier, <a href="#malinger/mmandat">Mandater og flertall</a> for flertallskalkulatoren og sperregrensen, <a href="#malinger/mhistorisk">Historiske analyser</a> for valgkamper og regjeringsslitasje.</li>
          <li><strong>Lokalt:</strong> <a href="#malinger/mlokal">Lokale målinger</a> i kart per kommune og fylke, og <a href="#malinger/markiv">Målingsarkivet</a> for alle enkeltmålinger.</li>
          <li><strong>I presentasjoner:</strong> Alle grafer kan lastes ned som PNG og PowerPoint med kilde. Små endringer er ofte innenfor feilmarginen, så bruk snitt fremfor enkeltmålinger.</li>
        </ul>
      </div>
      <div className="stats kompakt">
        <Stat tall={kortNavn(storst.p)} etikett="største parti" hint={`${fmt(storst.v)} % siste 30 dager`} />
        <Stat tall={opp[0] ? `${kortNavn(opp[0].p)} ${pp(opp[0].e90)}` : '–'} etikett="størst fremgang, 90 dager" />
        <Stat tall={opp.length ? `${kortNavn(opp[opp.length - 1].p)} ${pp(opp[opp.length - 1].e90)}` : '–'} etikett="størst tilbakegang, 90 dager" />
        <Stat tall={`${sum(KONSTELLASJONER[0].partier)} / ${sum(KONSTELLASJONER[1].partier)}`} etikett="mandater rødgrønne / borgerlige" hint={`${mndLang(s.mnd)}, ${nMnd} målinger${uferdig ? ' hittil' : ''}`} />
        <Stat tall={dato(d.malinger[d.malinger.length - 1].d)} etikett="siste måling" hint={`${d.malinger[d.malinger.length - 1].b}`} />
      </div>
      <Seksjon tittel="Kort oppsummert">
        <ul className="enkel-liste">{fakta.map((f) => <li key={f}>{f}</li>)}</ul>
        <p className="dempet liten-tekst">Oppsummeringen lages automatisk fra tallene. Snittet er det enkle gjennomsnittet av alle nasjonale målinger publisert de siste 30 dagene. Mandatene er Poll of polls sin beregning for {mndLang(s.mnd)}{uferdig ? ' (måneden er ikke ferdig)' : ''}.</p>
      </Seksjon>
      <div className="rutenett-2">
        <Graf spec={snittGraf} />
        <Graf spec={motValg} />
      </div>
      <div className="rutenett-2">
        <Seksjon tittel="Flertall nå">
          <ul className="enkel-liste">{kombi.sort((a, b) => b.m - a.m).map(({ k, m }) => <li key={k.id}><strong>{k.navn}: {m}</strong> {m >= FLERTALL ? <span className="opp">flertall</span> : <span className="ned">{FLERTALL - m} fra flertall</span>}</li>)}</ul>
          <p className="dempet liten-tekst">Mandater med snittet for {mndLang(s.mnd)} ({POP}). <a href="#malinger/mmandat">Flertallskalkulatoren</a></p>
        </Seksjon>
        <Seksjon tittel="Rundt sperregrensen">
          {naerSperre.length ? <ul className="enkel-liste">{naerSperre.map((r) => { const ms = d.malinger.filter((m) => m.d > leggTilDager(t, -30) && maalt(m.p[r.p]) != null); return <li key={r.p}><i className="prikk" style={{ background: farge(r.p) }} /> <strong>{kortNavn(r.p)} {fmt(r.v)} %</strong> <span className="dempet">under 4 % i {ms.filter((m) => (m.p[r.p] as number) < 4).length} av {ms.length} målinger siste 30 dager</span></li>; })}</ul> : <p className="dempet">Ingen partier mellom 2,5 og 6 prosent.</p>}
          <p className="dempet liten-tekst"><a href="#malinger/mmandat">Hva sperregrensen betyr for mandatene</a></p>
        </Seksjon>
      </div>
      <div className="rutenett-2">
        <Seksjon tittel="Siste nasjonale målinger">
          <ul className="enkel-liste">{[...d.malinger].slice(-8).reverse().map((m, i) => { const st = Object.entries(m.p).filter(([k]) => k !== 'Andre').sort((a, b) => (b[1] || 0) - (a[1] || 0)).slice(0, 3); return <li key={i}><strong>{dato(m.d)}</strong> {m.b}{m.o ? ` for ${m.o}` : ''}: {st.map(([k, v]) => `${kortNavn(k)} ${fmt(v)}`).join(', ')}</li>; })}</ul>
          <p className="dempet liten-tekst"><a href="#malinger/markiv">Alle målinger</a></p>
        </Seksjon>
        <Seksjon tittel="Siste lokale målinger">
          <ul className="enkel-liste">{lokale.map((x, i) => { const st = Object.entries(x.m.p).filter(([k]) => k !== 'Andre').sort((a, b) => (b[1] || 0) - (a[1] || 0))[0]; return <li key={i}><strong>{dato(x.m.d)}</strong> {x.navn} ({x.type.toLowerCase()}), {x.m.b}: størst {kortNavn(st?.[0] || '')} {fmt(st?.[1])} %</li>; })}</ul>
          <p className="dempet liten-tekst"><a href="#malinger/mlokal">Kart og alle lokale målinger</a></p>
        </Seksjon>
      </div>
      <PopKommentarer kommentarer={d.kommentarer} antall={4} />
      <p className="dempet liten-tekst">Kilde: <a href="https://www.pollofpolls.no/" target="_blank" rel="noreferrer">pollofpolls.no</a>. Hentes hver dag. Sist oppdatert {dato(d.oppdatert.slice(0, 10))}.</p>
    </>
  );
}
