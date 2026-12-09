'use client';
// Sammendrag for Målinger: målingssnitt og beregnede mandater øverst, de fem siste nasjonale målingene, siste kommune- og
// fylkesmålinger, partiutviklingen og partiene rundt sperregrensen. Tallene står i grafene og tabellene, ikke i egen tekst.
import { useMemo, useState } from 'react';
import { Seksjon } from '../../../felles';
import { Graf } from '../../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { partiLogo } from '@/lib/parti';
import { PopKommentarer } from '../PopKommentarer';
import { paGaTil } from '../oversikt/felles';
import {
  useMalinger, Laster, vinduSnitt, kortNavn, farge, fmt, pp, rund, dato, datoKort, mndLang, leggTilDager, idag, maalt,
  lagTidsserie, usePeriode, PeriodeFilter, PartiVelger, Metodeboks,
  KILDE_EGEN, POP, FLERTALL, KONSTELLASJONER, partiId, type Maling, type MalingData,
} from './felles';

const logo = (p: string) => partiLogo(partiId(p));

function Logo({ p }: { p: string }) {
  const l = logo(p);
  return l
    ? <img className="maling-logo" src={l.src} alt={kortNavn(p)} title={kortNavn(p)} style={{ width: Math.round(18 * Math.min(l.forhold, 2)) }} />
    : <span className="maling-logo-tekst" style={{ color: farge(p) }}>{kortNavn(p)}</span>;
}

/** Endring i prosentpoeng, farget etter retning. Under 0,5 poeng vises dempet (innenfor vanlig støy). */
function Endring({ v }: { v: number | null }) {
  if (v == null) return null;
  return <span className={`maling-endring ${Math.abs(v) < 0.5 ? 'dempet' : v > 0 ? 'opp' : 'ned'}`}>{pp(v)}</span>;
}

export function MalingSammendrag() {
  const { d, feil } = useMalinger();
  const partier = useMemo(() => (d?.partier || []).filter((p) => p !== 'Andre'), [d]);
  if (!d?.snitt?.length) return <Laster d={d} feil={feil} />;
  return (
    <div className="maling-forside">
      <Topp d={d} partier={partier} />
      <SisteNasjonale d={d} partier={partier} />
      <div className="rutenett-2 maling-lokale">
        <SisteLokale d={d} type="kommune" />
        <SisteLokale d={d} type="fylke" />
      </div>
      <Utvikling d={d} partier={partier} />
      <Sperregrense d={d} partier={partier} />
      <PopKommentarer kommentarer={d.kommentarer} antall={3} />
      <Metodeboks tittel="Kilder, metode og usikkerhet">
        <ul className="enkel-liste">
          <li><strong>Målingssnitt:</strong> enkelt gjennomsnitt av alle nasjonale stortingsmålinger publisert de siste 30 dagene, sammenlignet med de 30 dagene før. Egen beregning.</li>
          <li><strong>Enkeltmålinger:</strong> tallene slik instituttet publiserte dem. Endringen er mot forrige måling fra samme institutt.</li>
          <li><strong>Mandater:</strong> Poll of polls sin beregning med månedssnittet. Når inneværende måned har færre enn fire målinger, brukes forrige måned. Blokkene er en forenkling; regjerings- og samarbeidsalternativer finnes under <a href="#malinger/mmandat">Mandater og flertall</a>.</li>
          <li><strong>Usikkerhet:</strong> med om lag 1000 spurte er feilmarginen rundt ±3 poeng for et parti på 30 prosent og ±1,2 poeng for et parti på 4 prosent. Endringer under ett poeng i én måling er sjelden mer enn støy; snittet er sikrere enn enkeltmålinger.</li>
          <li><strong>Lokale målinger:</strong> kommunestyre- og fylkestingsmålinger gjelder lokalvalg og kan ikke sammenlignes direkte med stortingsmålinger. Målinger av lokalvalg for hele landet står i <a href="#malinger/markiv">Målingsarkivet</a>.</li>
        </ul>
        <p className="dempet liten-tekst">Kilde: <a href="https://www.pollofpolls.no/" target="_blank" rel="noreferrer">pollofpolls.no</a>, hentes hver dag. Sist oppdatert {dato(d.oppdatert.slice(0, 10))}.</p>
      </Metodeboks>
    </div>
  );
}

// ---------- Øverst: målingssnitt og beregnede mandater ----------
function Topp({ d, partier }: { d: MalingData; partier: string[] }) {
  const t = idag();
  const rader = partier.map((p) => {
    const naa = vinduSnitt(d.malinger, t, p); const før = vinduSnitt(d.malinger, leggTilDager(t, -30), p);
    return { p, v: naa.v, f: før.v, e: naa.v != null && før.v != null ? rund(naa.v - før.v) : null };
  }).filter((r) => r.v != null).sort((a, b) => b.v! - a.v!);
  const n30 = d.malinger.filter((m) => m.d <= t && m.d > leggTilDager(t, -30)).length;
  const nFor = d.malinger.filter((m) => m.d <= leggTilDager(t, -30) && m.d > leggTilDager(t, -60)).length;

  const tell = (k: string) => d.malinger.filter((m) => m.d.startsWith(k)).length;
  const sisteS = d.snitt[d.snitt.length - 1];
  const s = sisteS.mnd === t.slice(0, 7) && tell(sisteS.mnd) < 4 && d.snitt.length > 1 ? d.snitt[d.snitt.length - 2] : sisteS;
  const nMnd = tell(s.mnd); const uferdig = s.mnd === t.slice(0, 7);
  const blokker = KONSTELLASJONER.filter((k) => k.type === 'blokk');
  const iBlokk = (p: string) => blokker.findIndex((k) => k.partier.includes(partiId(p) || ''));
  const mPartier = [...partier, ...(d.partier.includes('Andre') ? ['Andre'] : [])].filter((p) => (s.m[p] || 0) > 0)
    .sort((a, b) => (iBlokk(a) - iBlokk(b)) || ((s.m[b] || 0) - (s.m[a] || 0)));
  const kat = [...blokker.map((k) => k.navn), ...(mPartier.some((p) => iBlokk(p) < 0) ? ['Andre'] : [])];
  const sumBlokk = kat.map((_, i) => mPartier.filter((p) => (i < blokker.length ? iBlokk(p) === i : iBlokk(p) < 0)).reduce((a, p) => a + (s.m[p] || 0), 0));

  const snitt: GrafSpec = {
    id: 'pa-m-sammendrag-snitt', tittel: 'Målingssnitt, siste 30 dager',
    undertittel: `Prosent. ${n30} nasjonale målinger til ${dato(t)}, mot ${nFor} målinger de 30 dagene før (grå)`,
    kilde: KILDE_EGEN, datatype: 'egen', form: 'stolpe', enhet: '%', desimaler: 1,
    kategorier: rader.map((r) => kortNavn(r.p)), kategoriBilder: rader.map((r) => logo(r.p)),
    serier: [
      { navn: 'Forrige 30 dager', farge: '#D9D5CB', data: rader.map((r) => r.f) },
      { navn: 'Siste 30 dager', data: rader.map((r) => r.v), fargerPerPunkt: rader.map((r) => farge(r.p)) },
    ],
    merknad: 'Snittet er et enkelt gjennomsnitt av enkeltmålingene. Feilmarginen i én måling er opptil ±3 poeng.',
  };
  const mandat: GrafSpec = {
    id: 'pa-m-sammendrag-mandater', tittel: 'Beregnede mandater',
    undertittel: `Mandater per blokk, ${mndLang(s.mnd)} (${nMnd} målinger${uferdig ? ', måneden er ikke ferdig' : ''}). Flertall er ${FLERTALL} av 169`,
    kilde: `${POP} (mandatberegning)`, datatype: 'maling', form: 'liggende', stablet: true, enhet: 'mandater',
    kategorier: kat.map((k, i) => `${k} ${sumBlokk[i]}`),
    serier: mPartier.map((p) => ({ navn: kortNavn(p), farge: farge(p), data: kat.map((_, i) => ((i < blokker.length ? iBlokk(p) === i : iBlokk(p) < 0) ? s.m[p] || 0 : null)) })),
    referanselinjer: [{ verdi: FLERTALL, tekst: `Flertall ${FLERTALL}` }],
    merknad: 'Blokkene er en forenkling. Mandatene er beregnet fra månedssnittet, ikke fra én måling.',
  };
  return (
      <div className="rutenett-2 maling-topp">
        <div>
          <Graf spec={snitt} />
          <div className="maling-endringer" aria-label="Endring fra forrige 30 dager">
            <span className="dempet">Endring</span>
            {rader.map((r) => <span key={r.p}><Logo p={r.p} /> <Endring v={r.e} /></span>)}
          </div>
        </div>
        <div>
          <Graf spec={mandat} />
          <div className="maling-endringer">
            {mPartier.map((p) => <span key={p}><Logo p={p} /> <strong>{s.m[p]}</strong></span>)}
          </div>
        </div>
      </div>
  );
}

// ---------- Fem siste nasjonale målinger ----------
function SisteNasjonale({ d, partier }: { d: MalingData; partier: string[] }) {
  const siste = d.malinger.slice(-5).reverse();
  const forrige = (m: Maling) => { const i = d.malinger.indexOf(m); for (let j = i - 1; j >= 0; j--) if (d.malinger[j].b === m.b) return d.malinger[j]; return null; };
  const apne = (m: Maling) => paGaTil('malinger/markiv', { dato: m.d, byra: m.b });
  return (
    <Seksjon tittel="Siste nasjonale målinger" hoyre={<a className="dempet liten-tekst" href="#malinger/markiv">Målingsarkivet</a>}>
      <div className="tabell-rull">
        <table className="pa-tabell maling-tabell">
          <thead><tr><th>Dato</th><th>Institutt</th><th>Oppdragsgiver</th>{partier.map((p) => <th key={p} className="tall"><Logo p={p} /></th>)}</tr></thead>
          <tbody>{siste.map((m) => { const f = forrige(m); return (
            <tr key={`${m.d}-${m.b}`} className="klikkbar" onClick={() => apne(m)} title="Åpne i Målingsarkivet">
              <td>{datoKort(m.d)}</td><td>{m.b}</td><td className="dempet">{m.o || '–'}</td>
              {partier.map((p) => { const v = maalt(m.p[p]); const fv = f ? maalt(f.p[p]) : null; return (
                <td key={p} className="tall"><span className="maling-verdi">{fmt(v)}</span><Endring v={v != null && fv != null ? rund(v - fv) : null} /></td>); })}
            </tr>); })}</tbody>
        </table>
      </div>
      <p className="dempet liten-tekst">Prosent. Små tall: endring fra forrige måling fra samme institutt. Klikk en måling for å åpne den i arkivet.</p>
    </Seksjon>
  );
}

// ---------- Siste kommune- og fylkesmålinger ----------
function SisteLokale({ d, type }: { d: MalingData; type: 'kommune' | 'fylke' }) {
  const enheter = (type === 'kommune' ? d.lokalt?.kommuner : d.lokalt?.fylker) || {};
  const liste = Object.entries(enheter).flatMap(([nr, e]) => e.malinger.map((m) => ({ nr, navn: e.navn, m }))).sort((a, b) => b.m.d.localeCompare(a.m.d)).slice(0, 5);
  const nasjonal = d.lokalt?.land?.[type]?.malinger?.slice(-1)[0];
  const tittel = type === 'kommune' ? 'Siste kommunemålinger' : 'Siste fylkesmålinger';
  const valg = type === 'kommune' ? 'Kommunestyrevalg' : 'Fylkestingsvalg';
  return (
    <Seksjon tittel={tittel} hoyre={<span className="maling-merke">{valg}</span>}>
      {liste.length ? (
        <div className="tabell-rull"><table className="pa-tabell maling-lokal">
          <thead><tr><th>{type === 'kommune' ? 'Kommune' : 'Fylke'}</th><th>Dato</th><th>Institutt</th><th>Oppslutning</th></tr></thead>
          <tbody>{liste.map((x) => { const st = Object.entries(x.m.p).filter(([k, v]) => k !== 'Andre' && (v || 0) > 0).sort((a, b) => (b[1] || 0) - (a[1] || 0)); return (
            <tr key={`${x.nr}-${x.m.d}-${x.m.b}`} className="klikkbar" onClick={() => paGaTil('malinger/mlokal', { type, nr: x.nr })} title={`Åpne ${x.navn}`}>
              <td><strong>{x.navn}</strong></td><td>{datoKort(x.m.d)}</td><td>{x.m.b}{x.m.o ? <span className="dempet"> / {x.m.o}</span> : null}</td>
              <td>
                <span className="partifordeling" title={st.map(([k, v]) => `${kortNavn(k)} ${fmt(v)}`).join(', ')}>
                  {st.map(([k, v]) => <span key={k} className="partistolpe" style={{ flex: v || 0, background: farge(k) }} />)}
                </span>
                <span className="maling-topp3">{st.slice(0, 3).map(([k, v]) => <span key={k}><Logo p={k} /> {fmt(v)}</span>)}</span>
              </td>
            </tr>); })}</tbody>
        </table></div>
      ) : <p className="dempet">Ingen målinger.</p>}
      <p className="dempet liten-tekst">
        Klikk for kart og hele målingen.{' '}
        {nasjonal ? <>Siste nasjonale måling av {valg.toLowerCase()}: {datoKort(nasjonal.d)}, {nasjonal.b} (<a href="#malinger/markiv" onClick={(e) => { e.preventDefault(); paGaTil('malinger/markiv', { type: type === 'kommune' ? 'kon' : 'fyn' }); }}>arkivet</a>).</> : null}
      </p>
    </Seksjon>
  );
}

// ---------- Nasjonal partiutvikling ----------
function Utvikling({ d, partier }: { d: MalingData; partier: string[] }) {
  const per = usePeriode('365');
  const [valgte, setValgte] = useState<string[]>(partier);
  const aktive = partier.filter((p) => valgte.includes(p));
  const t = useMemo(() => lagTidsserie(d, aktive, { fra: per.fra, til: per.til, metode: 'mnd' }), [d, aktive.join(), per.fra, per.til]); // eslint-disable-line react-hooks/exhaustive-deps
  const spec: GrafSpec = {
    id: `pa-m-sammendrag-utvikling-${per.periode}-${aktive.length}`, tittel: `Partioppslutning ${per.navn}`,
    undertittel: `${t.enhetTekst}. ${dato(per.fra)} til ${dato(per.til)}`,
    kilde: t.kilde, datatype: t.datatype, form: 'linje', enhet: '%', desimaler: 1, skraEtiketter: t.kat.length > 14, kobleHull: true,
    kategorier: t.kat, serier: aktive.map((p) => ({ navn: kortNavn(p), farge: farge(p), data: t.verdier[p] })), merknad: t.metode,
  };
  return (
    <Seksjon tittel="Partiutvikling" hoyre={<PeriodeFilter kort verdi={per.periode} sett={per.setPeriode} egen={per.egen} settEgen={per.setEgen} />}>
      <PartiVelger partier={partier} valgt={valgte} sett={setValgte} />
      {aktive.length ? <Graf spec={spec} /> : <p className="dempet">Velg minst ett parti.</p>}
      <p className="dempet liten-tekst"><a href="#malinger/mparti">Flere metoder, institutter og hendelser i Partiutvikling</a></p>
    </Seksjon>
  );
}

// ---------- Partiene rundt sperregrensen ----------
function Sperregrense({ d, partier }: { d: MalingData; partier: string[] }) {
  const t = idag();
  const ms = d.malinger.filter((m) => m.d <= t && m.d > leggTilDager(t, -30));
  const rader = partier.map((p) => {
    const v = vinduSnitt(d.malinger, t, p).v; const tall = ms.map((m) => maalt(m.p[p])).filter((x): x is number => x != null);
    return { p, v, min: tall.length ? Math.min(...tall) : null, maks: tall.length ? Math.max(...tall) : null, under: tall.filter((x) => x < 4).length, n: tall.length };
  }).filter((r) => r.v != null && r.v < 7).sort((a, b) => b.v! - a.v!);
  if (!rader.length) return null;
  const spec: GrafSpec = {
    id: 'pa-m-sammendrag-sperre', tittel: 'Partiene rundt sperregrensen',
    undertittel: `Prosent. Snittet av ${ms.length} nasjonale målinger de siste 30 dagene, partier under 7 prosent`,
    kilde: KILDE_EGEN, datatype: 'egen', form: 'liggende', enhet: '%', desimaler: 1,
    kategorier: rader.map((r) => kortNavn(r.p)), kategoriBilder: rader.map((r) => logo(r.p)),
    serier: [{ navn: 'Snitt siste 30 dager', data: rader.map((r) => r.v), fargerPerPunkt: rader.map((r) => farge(r.p)) }], skjulLegende: true,
    referanselinjer: [{ verdi: 4, tekst: 'Sperregrensen 4 %' }],
    merknad: 'Over sperregrensen gir utjevningsmandater; under den kan et parti bare vinne distriktsmandater.',
  };
  return (
    <div className="maling-sperre">
      <Graf spec={spec} hoyde={60 + rader.length * 34} />
      <ul className="maling-sperre-liste">{rader.map((r) => <li key={r.p}><Logo p={r.p} /> {fmt(r.min)} til {fmt(r.maks)}, under 4 % i <strong>{r.under}</strong> av {r.n}</li>)}</ul>
    </div>
  );
}
