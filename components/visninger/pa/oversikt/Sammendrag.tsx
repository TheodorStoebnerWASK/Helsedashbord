'use client';
// WA Public Affairs › Oversikt › Sammendrag: inngangssiden. Et raskt bilde av den politiske situasjonen og det som
// skjer fremover, uten å gjengi alt innholdet fra de andre fanene.
import { useMemo, useState } from 'react';
import { useData, Seksjon, Stat, Segment, PartiMerke } from '../../../felles';
import { Graf } from '../../../Graf';
import { maneder, mndNavn } from '@/lib/analyse';
import { PARTIER, PARTI_REKKEFOLGE, partiFarge } from '@/lib/parti';
import type { Element } from '@/lib/types';
import type { GrafSpec } from '@/lib/graf';
import { useMalinger, partiId, POP } from '../malinger/felles';
import { kalenderPa, KalType, KAL_NAVN, KalRadKompakt } from './Kalender';
import {
  utvikling, UTVIKLING_NAVN, UTVIKLING_FLERTALL, ansvarlig, kildeNavn, apneHoringer, kortTittel, paGaTil, dagerSiden, type Utvikling,
} from './felles';

export function PaSammendrag() {
  const { data } = useData();
  const el = data.elementer;
  const tall = useMemo(() => {
    const nye7 = el.filter((e) => utvikling(e) && dagerSiden(e.dato) <= 7 && dagerSiden(e.dato) >= -1);
    const store30 = el.filter((e) => e.storEndring && utvikling(e) && dagerSiden(e.dato) <= 30 && dagerSiden(e.dato) >= -1);
    const horinger = apneHoringer(data);
    const tilBeh = el.filter((e) => e.type === 'sak' && (e.status === 'Til behandling' || e.status === 'Varslet'));
    // Departementenes høringer: fristen står sjelden i ingressen vi har, så de nye telles for seg
    const depNye = el.filter((e) => e.type === 'regjering' && e.dokType === 'Høring' && dagerSiden(e.dato) <= 30 && dagerSiden(e.dato) >= -1);
    return { nye7, store30, horinger, tilBeh, depNye };
  }, [el, data]);

  return (
    <div className="pa-forside">
      <div className="stats">
        <Stat tall={tall.nye7.length} etikett="nye politiske saker siste 7 dager" hint="Forslag, høringer, vedtak og regelendringer" onClick={() => paGaTil('oversikt/endringer', { periode: '7', store: false })} />
        <Stat tall={tall.store30.length} etikett="store endringer siste 30 dager" hint="Automatisk vurdert ut fra innholdet" onClick={() => paGaTil('oversikt/endringer', { periode: '30', store: true })} />
        <Stat tall={tall.horinger.length} etikett="åpne høringer" hint={`Med kjent frist. ${tall.horinger.filter((e) => e.type === 'horing').length} i Stortinget, ${tall.horinger.filter((e) => e.type === 'regjering').length} fra departementene. I tillegg ${tall.depNye.length} nye fra departementene siste 30 dager uten oppgitt frist`} onClick={() => paGaTil('oversikt/kalender', { type: 'frist' })} />
        <Stat tall={tall.tilBeh.length} etikett="saker til behandling på Stortinget" hint="I sesjonen nå" onClick={() => paGaTil('stortinget/saker', { status: 'Til behandling' })} />
      </div>

      <div className="rutenett-2 pa-bilde">
        <SisteMaling />
        <Sammensetning />
      </div>

      <div className="pa-to-kolonner">
        <SisteUtvikling />
        <Neste14 />
      </div>

      <Dagsorden />
    </div>
  );
}

// ---------- Det politiske bildet ----------
function SisteMaling() {
  const { d, feil } = useMalinger();
  if (!d?.malinger?.length) return <section className="pa-kort"><h3 className="pa-kort-tittel">Siste meningsmåling</h3><p className="tomt">{feil ? 'Kunne ikke laste målingene.' : 'Laster …'}</p></section>;
  const ms = [...d.malinger].sort((a, b) => a.d.localeCompare(b.d));
  const siste = ms[ms.length - 1];
  // Forrige sammenlignbare måling: samme byrå (og oppdragsgiver når den finnes)
  const forrige = [...ms].reverse().find((m) => m !== siste && m.b === siste.b && (!siste.o || m.o === siste.o)) || [...ms].reverse().find((m) => m !== siste && m.b === siste.b);
  const rader = d.partier.filter((p) => p !== 'Andre' && siste.p[p] != null)
    .map((p) => ({ p, id: partiId(p), v: siste.p[p] as number, e: forrige?.p[p] != null ? Math.round(((siste.p[p] as number) - (forrige.p[p] as number)) * 10) / 10 : null }))
    .sort((a, b) => b.v - a.v);
  const maks = Math.max(...rader.map((r) => r.v), 1);
  const dato = (s: string) => new Date(s).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' });
  return (
    <section className="pa-kort">
      <div className="pa-kort-hode">
        <h3 className="pa-kort-tittel">Siste meningsmåling</h3>
        <a className="lenkeknapp" href="#malinger/msammendrag">Målinger</a>
      </div>
      <p className="dempet liten-tekst">{siste.b}{siste.o ? ` for ${siste.o}` : ''}, publisert {dato(siste.d)}. Endring fra forrige måling fra {siste.b}{forrige ? ` (${dato(forrige.d)})` : ''}.</p>
      <ul className="maling-staver">
        {rader.map((r) => (
          <li key={r.p}>
            <span className="maling-parti">{r.id ? <PartiMerke parti={r.id} /> : null}<span>{r.id ? PARTIER[r.id]?.kort === 'A' ? 'Ap' : PARTIER[r.id]?.kort : r.p}</span></span>
            <span className="maling-stav"><i style={{ width: `${(r.v / maks) * 100}%`, background: partiFarge(r.id) }} /></span>
            <span className="maling-tall">{r.v.toLocaleString('nb-NO', { minimumFractionDigits: 1, maximumFractionDigits: 1 })} %</span>
            <span className={`maling-endring${r.e == null ? '' : r.e > 0 ? ' opp' : r.e < 0 ? ' ned' : ''}`}>{r.e == null ? '' : `${r.e > 0 ? '+' : ''}${r.e.toLocaleString('nb-NO', { maximumFractionDigits: 1 })}`}</span>
          </li>
        ))}
      </ul>
      <p className="dempet liten-tekst">Kilde: {POP}. Enkeltmålinger har feilmargin på opptil 3 prosentpoeng; se snittet under Målinger.</p>
    </section>
  );
}

function Sammensetning() {
  const { data } = useData();
  const { d } = useMalinger();
  const [vis, setVis] = useState<'faktisk' | 'beregnet'>('faktisk');
  const faktisk = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of Object.values(data.personer)) if (p.aktiv && !p.vara && p.parti) m[p.parti] = (m[p.parti] || 0) + 1;
    return m;
  }, [data]);
  const regjering = useMemo(() => new Set((data.hod?.personer || []).filter((p) => p.statsraad && p.parti).map((p) => (p.parti === 'Ap' ? 'A' : p.parti!))), [data]);
  // Beregnet: Poll of polls sin mandatberegning for siste måned med minst fire målinger
  const beregnet = useMemo(() => {
    if (!d?.snitt?.length) return null;
    const mnd = new Date().toISOString().slice(0, 7);
    const n = (k: string) => d.malinger.filter((m) => m.d.startsWith(k)).length;
    const s = d.snitt[d.snitt.length - 1].mnd === mnd && n(mnd) < 4 && d.snitt.length > 1 ? d.snitt[d.snitt.length - 2] : d.snitt[d.snitt.length - 1];
    const m: Record<string, number> = {};
    for (const [p, v] of Object.entries(s.m)) { const id = partiId(p); if (id && v) m[id] = v; }
    return { m, mnd: s.mnd };
  }, [d]);
  const mandater = vis === 'beregnet' && beregnet ? beregnet.m : faktisk;
  const sum = Object.values(mandater).reduce((a, b) => a + b, 0);
  const regSum = [...regjering].reduce((a, p) => a + (mandater[p] || 0), 0);
  const flertall = Math.floor(169 / 2) + 1;
  return (
    <section className="pa-kort">
      <div className="pa-kort-hode">
        <h3 className="pa-kort-tittel">Stortingets sammensetning</h3>
        <a className="lenkeknapp" href="#malinger/mmandat">Mandater og flertall</a>
      </div>
      {beregnet && <Segment etikett="Vis" verdi={vis} sett={setVis} valg={[{ id: 'faktisk', navn: 'Faktisk fordeling' }, { id: 'beregnet', navn: `Beregnet fra målingene (${mndNavn(beregnet.mnd)})` }]} />}
      <Halvsirkel mandater={mandater} regjering={regjering} />
      <p className="liten-tekst sammensetning-tekst">
        <b>{vis === 'faktisk' ? 'Faktisk mandatfordeling' : 'Beregnet mandatfordeling'}</b>{vis === 'faktisk' ? `: ${sum} representanter på Stortinget nå.` : `: Poll of polls sin beregning fra snittet av målingene i ${mndNavn(beregnet!.mnd)}. Ikke et valgresultat.`}
        {' '}Flertall krever {flertall} mandater. Regjeringen ({[...regjering].map((p) => PARTIER[p]?.kort === 'A' ? 'Ap' : PARTIER[p]?.kort || p).join(', ') || 'ukjent'}) har {regSum}{regSum >= flertall ? ', som er flertall.' : `, ${flertall - regSum} fra flertall.`}
      </p>
    </section>
  );
}

/** Halvsirkel med én prikk per mandat, partiene fra venstre mot høyre. Regjeringspartiene har mørk ring. */
export function Halvsirkel({ mandater, regjering }: { mandater: Record<string, number>; regjering: Set<string> }) {
  const rang = (k: string) => { const i = PARTI_REKKEFOLGE.indexOf(k); return i < 0 ? 99 : i; };
  const liste = Object.entries(mandater).filter(([, n]) => n > 0).sort((a, b) => rang(a[0]) - rang(b[0]));
  const n = liste.reduce((a, [, m]) => a + m, 0);
  if (!n) return null;
  const R = 100, r0 = 42;
  const rader = Math.max(1, Math.min(10, Math.round(Math.sqrt((n * (R - r0)) / (Math.PI * (R + r0) / 2)))));
  const radier = Array.from({ length: rader }, (_, i) => (rader === 1 ? (R + r0) / 2 : r0 + ((R - r0) * i) / (rader - 1)));
  const tot = radier.reduce((a, b) => a + b, 0);
  const perRad = radier.map((r) => Math.round((n * r) / tot));
  let diff = n - perRad.reduce((a, b) => a + b, 0);
  for (let i = rader - 1; diff !== 0; i = (i - 1 + rader) % rader) { perRad[i] += Math.sign(diff); diff -= Math.sign(diff); }
  const seter: { x: number; y: number; v: number }[] = [];
  radier.forEach((r, i) => {
    const m = perRad[i];
    for (let j = 0; j < m; j++) { const v = m === 1 ? Math.PI / 2 : Math.PI - (Math.PI * j) / (m - 1); seter.push({ x: R + r * Math.cos(v), y: R - r * Math.sin(v), v }); }
  });
  seter.sort((a, b) => b.v - a.v || a.y - b.y);
  const prikk = Math.min(((R - r0) / rader) * 0.42, ...radier.map((r, k) => ((Math.PI * r) / Math.max(1, perRad[k] - 1)) * 0.42));
  let i = 0;
  const farget = liste.flatMap(([p, m]) => Array.from({ length: m }, () => ({ ...seter[i++], p })));
  return (
    <figure className="halvsirkel" aria-label="Mandater etter parti">
      <svg viewBox={`${-prikk - 1} ${-prikk - 1} ${2 * R + 2 * prikk + 2} ${R + 2 * prikk + 2}`} role="img">
        {farget.map((s, k) => (
          <circle key={k} cx={s.x} cy={s.y} r={prikk} fill={partiFarge(s.p)} stroke={regjering.has(s.p) ? '#0A0A0A' : 'none'} strokeWidth={regjering.has(s.p) ? prikk * 0.35 : 0}>
            <title>{`${PARTIER[s.p]?.navn || s.p}: ${mandater[s.p]}${regjering.has(s.p) ? ' (regjering)' : ''}`}</title>
          </circle>
        ))}
        <text x={R} y={R - 4} textAnchor="middle" className="halvsirkel-tall">{n}</text>
      </svg>
      <figcaption className="halvsirkel-legende">
        {liste.map(([p, m]) => (
          <span key={p} className={regjering.has(p) ? 'regjering' : ''} title={regjering.has(p) ? 'Regjeringsparti' : undefined}>
            <i className="prikk" style={{ background: partiFarge(p) }} />{PARTIER[p]?.kort === 'A' ? 'Ap' : PARTIER[p]?.kort || p} <b>{m}</b>
          </span>
        ))}
        {regjering.size > 0 && <span className="dempet"><i className="prikk regjering-ring" /> = regjering</span>}
      </figcaption>
    </figure>
  );
}

// ---------- Siste politiske utvikling ----------
function SisteUtvikling() {
  const { data, katNavn, katFarge } = useData();
  const [type, setType] = useState<'' | Utvikling>('');
  const liste = useMemo(() => data.elementer
    .filter((e) => { const u = utvikling(e); return u && (!type || u === type) && dagerSiden(e.dato) >= -1 && dagerSiden(e.dato) <= 60; })
    // Store endringer først innenfor samme dag, ellers nyeste først
    .sort((a, b) => (b.dato || '').slice(0, 10).localeCompare((a.dato || '').slice(0, 10)) || Number(!!b.storEndring) - Number(!!a.storEndring)),
  [data, type]);
  const dato = (s?: string) => (s ? new Date(s).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }) : '');
  return (
    <Seksjon tittel="Siste politiske utvikling" hoyre={<button className="lenkeknapp" onClick={() => paGaTil('oversikt/endringer', { periode: '30', store: false, type })}>Se alle</button>}>
      <Segment etikett="Type" verdi={type} sett={setType} valg={[{ id: '', navn: 'Alle' }, ...(Object.keys(UTVIKLING_FLERTALL) as Utvikling[]).map((u) => ({ id: u, navn: UTVIKLING_FLERTALL[u] }))]} />
      {liste.length === 0 ? <p className="tomt">Ingen saker av denne typen siste 60 dager.</p> : (
        <ul className="pa-utvikling">
          {liste.slice(0, 6).map((e) => (
            <li key={e.id}>
              <span className="pa-dato">{dato(e.dato)}</span>
              <span className="pa-utv-innhold">
                <span className="pa-utv-meta">
                  <span className={`utv-merke utv-${utvikling(e)}`}>{UTVIKLING_NAVN[utvikling(e)!]}</span>
                  {e.storEndring && <span className="utv-stor">Stor endring</span>}
                  <span className="dempet">{ansvarlig(e, data)}</span>
                </span>
                <a href={e.url} target="_blank" rel="noreferrer" className="pa-utv-tittel">{kortTittel(e.tittel)}</a>
                <span className="pa-utv-fot">
                  {e.kategori && <span className="merke"><i className="prikk" style={{ background: katFarge(e.kategori) }} />{katNavn(e.kategori)}</span>}
                  <span className="dempet">{kildeNavn(e)}</span>
                </span>
              </span>
            </li>
          ))}
        </ul>
      )}
    </Seksjon>
  );
}

// ---------- De neste 14 dagene ----------
function Neste14() {
  const { data } = useData();
  const liste = useMemo(() => {
    const nå = Date.now();
    return kalenderPa(data).filter((h) => !h.omtrentlig && new Date(h.dato).getTime() >= nå - 864e5 / 2 && new Date(h.dato).getTime() <= nå + 14 * 864e5)
      .sort((a, b) => a.dato.localeCompare(b.dato));
  }, [data]);
  const typer = new Set<KalType>(liste.map((h) => h.type));
  return (
    <Seksjon tittel="De neste 14 dagene" hoyre={<button className="lenkeknapp" onClick={() => paGaTil('oversikt/kalender')}>Hele kalenderen</button>}>
      {liste.length === 0 ? <p className="tomt">Ingen kjente hendelser de neste 14 dagene.</p> : (
        <>
          <ul className="pa-kal-kompakt">{liste.slice(0, 8).map((h) => <KalRadKompakt key={h.id} h={h} />)}</ul>
          {liste.length > 8 && <p className="dempet liten-tekst">{liste.length - 8} hendelser til i perioden ({[...typer].map((t) => KAL_NAVN[t].toLowerCase()).join(', ')}).</p>}
        </>
      )}
    </Seksjon>
  );
}

// ---------- Politisk dagsorden ----------
function Dagsorden() {
  const { data, katNavn, katFarge } = useData();
  const [kat, setKat] = useState('');
  const kategorier = data.taksonomi.kategorier;
  const storting = (e: Element) => e.type !== 'regjering';
  const iKat = (e: Element) => !kat || e.kategori === kat;
  const t = useMemo(() => {
    const i90 = data.elementer.filter((e) => dagerSiden(e.dato) <= 90 && dagerSiden(e.dato) >= 0);
    const f90 = data.elementer.filter((e) => dagerSiden(e.dato) > 90 && dagerSiden(e.dato) <= 180);
    const rad = kategorier.map((k) => ({
      k, st: i90.filter((e) => e.kategori === k.id && storting(e)).length, rg: i90.filter((e) => e.kategori === k.id && !storting(e)).length,
      for: f90.filter((e) => e.kategori === k.id).length,
    })).map((r) => ({ ...r, na: r.st + r.rg }));
    return { rad, harForrige: f90.length > 0 };
  }, [data, kategorier]);
  const topp = [...t.rad].sort((a, b) => b.na - a.na);
  const okning = [...t.rad].filter((r) => r.na >= 10).sort((a, b) => (b.na - b.for) - (a.na - a.for)).slice(0, 5);
  const omradeSpec: GrafSpec = {
    id: 'pa-oversikt-omrader-90', tittel: 'Mest omtalte politikkområder siste 90 dager', undertittel: 'Antall saker, spørsmål og høringer på Stortinget og dokumenter fra regjeringen', form: 'liggende', stablet: true, enhet: 'stk',
    kategorier: topp.map((r) => r.k.navn),
    serier: [{ navn: 'Stortinget', data: topp.map((r) => r.st), farge: '#2F86B8' }, { navn: 'Regjeringen', data: topp.map((r) => r.rg), farge: '#B9C7D3' }],
    merknad: 'Medieomtale vises under Nyheter.', kilde: 'Stortinget (data.stortinget.no) og regjeringen.no. Bearbeidet av Wergeland Apenes.',
  };
  const mnd = useMemo(() => maneder(data.meta.perioder?.[data.meta.perioder.length - 1]?.start?.slice(0, 7) || '2025-10'), [data]);
  const naMnd = new Date().toISOString().slice(0, 7);
  const tidSpec: GrafSpec = {
    id: `pa-oversikt-aktivitet-${kat || 'alle'}`, tittel: `Politisk aktivitet over tid${kat ? `: ${katNavn(kat)}` : ''}`, undertittel: 'Per måned. Stortinget: saker, spørsmål og høringer. Regjeringen: dokumenter på regjeringen.no', form: 'linje', enhet: 'stk',
    kategorier: mnd.map((m) => mndNavn(m) + (m === naMnd ? '*' : '')),
    serier: [
      { navn: 'Stortinget', farge: '#2F86B8', data: mnd.map((m) => data.elementer.filter((e) => storting(e) && iKat(e) && (e.dato || '').startsWith(m)).length) },
      { navn: 'Regjeringen', farge: '#8A877F', data: mnd.map((m) => data.elementer.filter((e) => !storting(e) && iKat(e) && (e.dato || '').startsWith(m)).length) },
    ],
    merknad: '* Inneværende måned er ikke ferdig. Stortinget har sommerferie i juli og august.', kilde: 'Stortinget (data.stortinget.no) og regjeringen.no. Bearbeidet av Wergeland Apenes.',
  };
  return (
    <Seksjon tittel="Politisk dagsorden" hoyre={<a className="lenkeknapp" href="#stortinget/adagsorden">Politisk analyse</a>}>
      <div className="pa-dagsorden">
        <Graf spec={omradeSpec} onPunkt={(i) => paGaTil(`oversikt/temaer/${topp[i].k.id}`)} />
        <div>
          <h3 className="pa-kort-tittel">Størst økning i aktivitet</h3>
          <p className="dempet liten-tekst">Siste 90 dager mot de 90 dagene før. Mer aktivitet betyr bare at det skjer mer på området.</p>
          {!t.harForrige ? <p className="tomt">For kort datagrunnlag til å sammenligne.</p> : (
            <table className="tabell kompakt pa-okning">
              <thead><tr><th>Politikkområde</th><th className="tall">Nå</th><th className="tall">Før</th><th className="tall">Endring</th></tr></thead>
              <tbody>
                {okning.map((r) => {
                  const d = r.na - r.for; const pst = r.for >= 10 ? Math.round((d / r.for) * 100) : null;
                  return (
                    <tr key={r.k.id} className="klikkbar" onClick={() => paGaTil(`oversikt/temaer/${r.k.id}`)}>
                      <td><i className="prikk" style={{ background: katFarge(r.k.id) }} /> {r.k.navn}</td>
                      <td className="tall">{r.na}</td><td className="tall">{r.for}</td>
                      <td className="tall">{d > 0 ? '+' : ''}{d}{pst != null ? ` (${pst > 0 ? '+' : ''}${pst} %)` : ''}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
          <Graf spec={tidSpec} kontroller={
            <label className="velger liten"><span className="eyebrow">Politikkområde</span>
              <select value={kat} onChange={(e) => setKat(e.target.value)}>
                <option value="">Alle politikkområder</option>
                {kategorier.map((k) => <option key={k.id} value={k.id}>{k.navn}</option>)}
              </select>
            </label>
          } />
        </div>
      </div>
    </Seksjon>
  );
}
