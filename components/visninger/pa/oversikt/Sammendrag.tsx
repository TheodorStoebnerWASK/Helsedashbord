'use client';
// WA Public Affairs › Oversikt › Sammendrag: inngangssiden. Et raskt bilde av den politiske situasjonen og det som
// skjer fremover, uten å gjengi alt innholdet fra de andre fanene.
import { useEffect, useMemo, useState } from 'react';
import { useData, Seksjon, Stat, Segment, PartiMerke } from '../../../felles';
import { mndNavn } from '@/lib/analyse';
import { PARTIER, PARTI_REKKEFOLGE, partiFarge } from '@/lib/parti';
import { useMalinger, partiId, POP } from '../malinger/felles';
import { kalenderPa, KAL_NAVN, type KalHendelse, type KalType } from './Kalender';
import { CalendarClock, Coins, FileText, Gavel, MessagesSquare, Scale, Send, Vote, type LucideIcon } from 'lucide-react';
import { tilRadar, useRadar } from '../overvaking/radar/felles';
import {
  utvikling, UTVIKLING_NAVN, ansvarlig, kildeNavn, apneHoringer, paGaTil, dagerSiden, grupperProsess, utenRef, kortSakstittel, type Utvikling,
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
  const radar = useRadarTall();

  return (
    <div className="pa-forside">
      <div className="stats">
        <Stat tall={tall.nye7.length} etikett="nye politiske saker" hint="siste 7 dager" onClick={() => paGaTil('oversikt/endringer', { periode: '7', store: false })} />
        <Stat tall={tall.horinger.length} etikett="åpne høringer" hint={tall.depNye.length ? `med kjent frist, ${tall.depNye.length} til uten oppgitt frist` : 'med kjent frist'} onClick={() => paGaTil('oversikt/kalender', { type: 'frist' })} />
        {radar && radar.signaler > 0 && <Stat tall={radar.signaler} etikett="relevante politiske signaler" hint={radar.analyserte ? `siste 14 dager, ${radar.analyserte} analysert` : 'siste 14 dager, regelbasert'} onClick={() => tilRadar('ovsignaler', {})} />}
        {radar && radar.kandidater > 0 && <Stat tall={radar.kandidater} etikett="salgskandidater til vurdering" hint="analysert, ikke behandlet" onClick={() => tilRadar('ovmuligheter', {})} />}
        {(!radar || !radar.kandidater) && <Stat tall={tall.tilBeh.length} etikett="saker til behandling" hint="på Stortinget" onClick={() => paGaTil('stortinget/saker', { status: 'Til behandling' })} />}
      </div>

      <div className="rutenett-2 pa-bilde">
        <SisteMaling />
        <Sammensetning />
      </div>

      <div className="pa-to-kolonner">
        <SisteUtvikling />
        <Milepaler />
      </div>

      <OvervakingFunn />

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
        <a className="lenkeknapp" href="#opinion/msammendrag">Målinger</a>
      </div>
      <p className="dempet liten-tekst">{siste.b}{siste.o ? ` for ${siste.o}` : ''}, {dato(siste.d)}. Endring fra forrige {siste.b}-måling{forrige ? ` (${dato(forrige.d)})` : ''}.</p>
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
      <p className="dempet liten-tekst">Kilde: {POP}.</p>
    </section>
  );
}

/** Faktiske mandater (representantene nå), regjeringspartiene og Poll of polls sin siste mandatberegning. */
export function useMandatGrunnlag() {
  const { data } = useData();
  const { d } = useMalinger();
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
  return { faktisk, regjering, beregnet };
}

function Sammensetning() {
  const [vis, setVis] = useState<'faktisk' | 'beregnet'>('faktisk');
  const { faktisk, regjering, beregnet } = useMandatGrunnlag();
  const mandater = vis === 'beregnet' && beregnet ? beregnet.m : faktisk;
  const sum = Object.values(mandater).reduce((a, b) => a + b, 0);
  const regSum = [...regjering].reduce((a, p) => a + (mandater[p] || 0), 0);
  const flertall = Math.floor(169 / 2) + 1;
  return (
    <section className="pa-kort">
      <div className="pa-kort-hode">
        <h3 className="pa-kort-tittel">Stortingets sammensetning</h3>
        <a className="lenkeknapp" href="#opinion/mmandat">Mandater og flertall</a>
      </div>
      {beregnet && <Segment verdi={vis} sett={setVis} valg={[{ id: 'faktisk', navn: 'Faktisk' }, { id: 'beregnet', navn: `Beregnet (${mndNavn(beregnet.mnd)})` }]} />}
      <Halvsirkel mandater={mandater} regjering={regjering} />
      <p className="liten-tekst sammensetning-tekst">
        {vis === 'faktisk' ? `${sum} representanter.` : `Beregnet av Poll of polls fra snittet i ${mndNavn(beregnet!.mnd)}.`}
        {' '}Flertall krever {flertall} mandater. Regjeringen ({[...regjering].map((p) => PARTIER[p]?.kort === 'A' ? 'Ap' : PARTIER[p]?.kort || p).join(', ') || 'ukjent'}) har {regSum}{regSum >= flertall ? ', som er flertall.' : `, ${flertall - regSum} fra flertall.`}
      </p>
    </section>
  );
}

/** Faktisk mandatfordeling og mandatene beregnet fra målingene, side om side. */
export function FaktiskOgBeregnet() {
  const { faktisk, regjering, beregnet } = useMandatGrunnlag();
  const flertall = Math.floor(169 / 2) + 1;
  const linje = (m: Record<string, number>) => { const r = [...regjering].reduce((a, p) => a + (m[p] || 0), 0); return `Regjeringen har ${r}${r >= flertall ? ', flertall.' : `, ${flertall - r} fra flertall.`}`; };
  return (
    <div className="rutenett-2">
      <section className="pa-kort">
        <div className="pa-kort-hode"><h3 className="pa-kort-tittel">Faktisk mandatfordeling</h3></div>
        <Halvsirkel mandater={faktisk} regjering={regjering} />
        <p className="liten-tekst sammensetning-tekst">Representantene på Stortinget nå. {linje(faktisk)}</p>
      </section>
      <section className="pa-kort">
        <div className="pa-kort-hode"><h3 className="pa-kort-tittel">Beregnet fra målingene{beregnet ? ` (${mndNavn(beregnet.mnd)})` : ''}</h3></div>
        {beregnet ? <><Halvsirkel mandater={beregnet.m} regjering={regjering} /><p className="liten-tekst sammensetning-tekst">Poll of polls sin beregning fra månedssnittet. {linje(beregnet.m)}</p></> : <p className="dempet">Henter målingene …</p>}
      </section>
    </div>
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

// ---------- Felles rad for «Siste politiske utvikling» og «Politisk kalender» ----------
// Samme typografi, radavstand og skillelinjer i begge seksjonene: dato i ren typografi, et lite ikon med farget tekst,
// kort tittel i medium vekt. Den offisielle tittelen, kildene og øvrige opplysninger ligger i detaljvisningen (åpnes ved klikk).
const IKON_UTV: Record<Utvikling, LucideIcon> = { forslag: FileText, horing: MessagesSquare, vedtak: Gavel, lov: Scale };
const IKON_KAL: Record<KalType, LucideIcon> = { salen: Vote, innstilling: CalendarClock, horing: MessagesSquare, frist: Send, budsjett: Coins };
const UTV_KLASSE: Record<Utvikling, string> = { forslag: 'forslag', horing: 'horing', vedtak: 'vedtak', lov: 'lov' };

function FsDato({ iso, snart }: { iso?: string; snart?: boolean }) {
  if (!iso) return <span className="pa-fs-dato" />;
  const d = new Date(iso);
  const ukedag = d.toLocaleDateString('nb-NO', { weekday: 'short' }).replace('.', '');
  const mnd = d.toLocaleDateString('nb-NO', { month: 'short' }).replace('.', '');
  return <span className={`pa-fs-dato${snart ? ' snart' : ''}`}><span className="pa-fs-ukedag">{ukedag}</span><span className="pa-fs-dag">{d.getDate()}. {mnd}</span></span>;
}
function FsMerke({ Ikon, tekst, klasse }: { Ikon: LucideIcon; tekst: string; klasse: string }) {
  return <span className={`pa-fs-merke pa-fs-${klasse}`}><Ikon size={14} strokeWidth={1.75} aria-hidden="true" />{tekst}</span>;
}
function FsRad({ iso, snart, merke, meta, tittel, children }: { iso?: string; snart?: boolean; merke: React.ReactNode; meta?: string; tittel: string; children: React.ReactNode }) {
  return (
    <li className="pa-fs-rad">
      <FsDato iso={iso} snart={snart} />
      <div className="pa-fs-innhold">
        <span className="pa-fs-linje">{merke}{meta && <span className="pa-fs-meta">{meta}</span>}</span>
        <details className="pa-fs-detalj">
          <summary className="pa-fs-tittel">{tittel}</summary>
          <div className="pa-fs-mer">{children}</div>
        </details>
      </div>
    </li>
  );
}
const kl = (iso: string) => new Date(iso).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit' });

// ---------- Siste politiske utvikling ----------
// Samme lovforslag hos regjeringen og på Stortinget vises én gang (gruppert på dokumentreferansen).
function SisteUtvikling() {
  const { data, katNavn } = useData();
  const grupper = useMemo(() => grupperProsess(data.elementer
    .filter((e) => utvikling(e) && dagerSiden(e.dato) >= -1 && dagerSiden(e.dato) <= 60)
    // Store endringer først innenfor samme dag, ellers nyeste først (klassifiseringen brukes fortsatt, men vises ikke i lista)
    .sort((a, b) => (b.dato || '').slice(0, 10).localeCompare((a.dato || '').slice(0, 10)) || Number(!!b.storEndring) - Number(!!a.storEndring))),
  [data]);
  return (
    <Seksjon tittel="Siste politiske utvikling" hoyre={<button className="lenkeknapp" onClick={() => paGaTil('oversikt/endringer', { periode: '30', store: false })}>Se alle</button>}>
      {grupper.length === 0 ? <p className="tomt">Ingen nye saker siste 60 dager.</p> : (
        <ul className="pa-fs-liste">
          {grupper.slice(0, 5).map(({ e, andre }) => {
            const u = utvikling(e)!;
            const full = utenRef(e.tittel);
            return (
              <FsRad key={e.id} iso={e.dato} merke={<FsMerke Ikon={IKON_UTV[u]} tekst={UTVIKLING_NAVN[u]} klasse={UTV_KLASSE[u]} />} meta={ansvarlig(e, data)} tittel={kortSakstittel(e.tittel)}>
                <p className="pa-fs-full">{full}</p>
                <p className="pa-fs-info">{[ansvarlig(e, data), e.kategori ? katNavn(e.kategori) : null, e.henvisning].filter(Boolean).join(' · ')}</p>
                <p className="pa-fs-kilder">Kilde: {[e, ...andre].map((x, i) => <span key={x.id}>{i ? ', ' : ''}{x.url ? <a href={x.url} target="_blank" rel="noreferrer">{kildeNavn(x)}</a> : kildeNavn(x)}</span>)}</p>
              </FsRad>
            );
          })}
        </ul>
      )}
    </Seksjon>
  );
}

// ---------- Politisk kalender ----------
// Hendelser i samme behandling (samme dag, type og klokkeslett, f.eks. åtte lovsaker til votering) vises som én rad.
function Milepaler() {
  const { data } = useData();
  const liste = useMemo(() => {
    const nå = Date.now();
    return kalenderPa(data).filter((h) => !h.omtrentlig && new Date(h.dato).getTime() >= nå - 864e5 / 2 && new Date(h.dato).getTime() <= nå + 21 * 864e5)
      .sort((a, b) => a.dato.localeCompare(b.dato));
  }, [data]);
  const grupper: KalHendelse[][] = [];
  for (const h of liste) {
    const g = grupper.find((x) => x[0].type === h.type && x[0].dato.slice(0, 16) === h.dato.slice(0, 16) && x[0].type !== 'budsjett');
    if (g) g.push(h); else grupper.push([h]);
  }
  const vist = grupper.slice(0, 5);
  const rest = grupper.slice(5).reduce((a, g) => a + g.length, 0);
  const snart = (iso: string) => (new Date(iso).getTime() - Date.now()) / 864e5 <= 3;
  return (
    <Seksjon tittel="Politisk kalender" hoyre={<button className="lenkeknapp" onClick={() => paGaTil('oversikt/kalender')}>Kalender</button>}>
      {liste.length === 0 ? <p className="tomt">Ingen kjente hendelser de neste tre ukene.</p> : <>
        <ul className="pa-fs-liste">
          {vist.map((g) => {
            const h = g[0];
            const merke = <FsMerke Ikon={IKON_KAL[h.type]} tekst={KAL_NAVN[h.type]} klasse={`kal-${h.type}`} />;
            const meta = h.harTid ? `kl. ${kl(h.dato)}` : undefined;
            if (g.length > 1) return (
              <FsRad key={h.id} iso={h.dato} snart={snart(h.dato)} merke={merke} meta={meta} tittel={`${g.length} saker`}>
                <ul className="pa-fs-saker">{g.map((x) => <li key={x.id}>{x.url ? <a href={x.url} target="_blank" rel="noreferrer">{x.tittel}</a> : x.tittel}</li>)}</ul>
              </FsRad>
            );
            return (
              <FsRad key={h.id} iso={h.dato} snart={snart(h.dato)} merke={merke} meta={meta} tittel={kortSakstittel(h.tittel)}>
                <p className="pa-fs-full">{h.tittel}</p>
                {(h.komite || h.detalj) && <p className="pa-fs-info">{[h.komite ? data.komiteNavn[h.komite] : null, h.detalj].filter(Boolean).join(' · ')}</p>}
                {h.url && <p className="pa-fs-kilder">Kilde: <a href={h.url} target="_blank" rel="noreferrer">{/regjeringen/.test(h.url) ? 'regjeringen.no' : 'stortinget.no'}</a></p>}
              </FsRad>
            );
          })}
        </ul>
        {rest > 0 && <p className="pa-fs-rest">{rest} hendelser til i perioden.</p>}
      </>}
    </Seksjon>
  );
}

// ---------- Fra Overvåking ----------
type RadarKort = { id: string; tittel: string; niva?: string; analysert?: boolean; hist?: unknown; budsjett?: unknown; avvist?: boolean; negert?: boolean; kategori: string; vekt: number; prosess?: string; dok: string; dato?: string; funnet: string; avsender: string; begrunnede?: number; tidskritisk?: boolean };
function OvervakingFunn() {
  const { r, feil: rf } = useRadar();
  const d = (r?.signaler as unknown as RadarKort[] | undefined) || null;
  const feil = !r && rf ? 'Overvåkingen svarte ikke. Prøv igjen senere eller åpne Overvåking.' : '';
  const funn = useMemo(() => {
    if (!d) return [];
    const grense = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
    const R: Record<string, number> = { raskt: 0, venter: 1, oppfolging: 2, folg: 3 };
    const sett = new Set<string>();
    return d.filter((s) => s.niva === 'kommersiell' && !s.hist && !s.budsjett && !s.avvist && !s.negert && (s.dato?.slice(0, 10) || s.funnet) >= grense)
      .sort((a, b) => Number(!!b.analysert) - Number(!!a.analysert) || (R[a.kategori] ?? 9) - (R[b.kategori] ?? 9) || b.vekt - a.vekt)
      .filter((s) => { const k = s.prosess || s.dok; if (sett.has(k)) return false; sett.add(k); return true; }).slice(0, 3);
  }, [d]);
  const dato = (s?: string) => (s ? new Date(s).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }) : '');
  return (
    <Seksjon tittel="Viktigste funn fra Overvåking" hoyre={<a className="lenkeknapp" href="#overvak/ovsammendrag">Overvåking</a>}>
      {feil ? <p className="tomt">{feil}</p> : !d ? <p className="tomt"><span className="spinner" /> Henter …</p> : funn.length === 0 ? <p className="tomt">Ingen nye kommersielt relevante signaler siste to uker.</p> : (
        <ul className="pa-funn">
          {funn.map((s) => (
            <li key={s.id}>
              <span className="pa-dato">{dato(s.dato || s.funnet)}</span>
              <span><button className="lenkeknapp pa-funn-tittel" onClick={() => tilRadar('ovsignaler', { id: s.id })}>{s.tittel}</button>
                <span className="dempet liten-tekst pa-funn-meta">{s.avsender}{s.begrunnede ? ` · ${s.begrunnede} berørte virksomheter` : ''}{s.analysert ? '' : ' · til vurdering, ikke analysert'}</span></span>
            </li>
          ))}
        </ul>
      )}
    </Seksjon>
  );
}

/** Tall fra Overvåking til nøkkeltallene. Bare signaler som har passert kontekstkontrollene (ikke historiske referanser,
 *  budsjettlinjer, avviste eller nektende forslag), én per prosess. Salgskandidater telles bare når de er analysert. */
function useRadarTall() {
  const { r } = useRadar();
  return useMemo(() => {
    if (!r) return null;
    const d = r.signaler as unknown as RadarKort[];
    const grense = new Date(Date.now() - 14 * 864e5).toISOString().slice(0, 10);
    const sett = new Set<string>();
    const sig = d.filter((s) => s.niva === 'kommersiell' && !s.hist && !s.budsjett && !s.avvist && !s.negert && (s.dato?.slice(0, 10) || s.funnet) >= grense)
      .filter((s) => { const k = s.prosess || s.dok; if (sett.has(k)) return false; sett.add(k); return true; });
    const analysert = new Set(d.filter((s) => s.analysert).map((s) => s.id));
    const kandidater = new Set(r.muligheter.filter((m) => (!m.tilstand || m.tilstand.status === 'ny') && (analysert.has(m.signal) || m.tilstand?.ki)).map((m) => m.orgnr)).size;
    return { signaler: sig.length, analyserte: sig.filter((s) => s.analysert).length, kandidater };
  }, [r]);
}
