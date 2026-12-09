'use client';
// Partiene: stortingsgruppene, parlamentarisk ledelse, komitéfordeling, konkrete forslag, spørsmål, voteringer og
// aktivitet per tema. Skiller mellom partiprogram, konkrete forslag og faktiske voteringer, og lenker til Målinger,
// Velgerne og Økonomi i stedet for å lage parallelle løsninger.
import { useMemo, useState } from 'react';
import { useData, Seksjon, Stat, PersonLenke, PartiMerke, ElementListe, Segment, useUnderside } from '../../../felles';
import { Graf } from '../../../Graf';
import { perTema } from '@/lib/byggere';
import type { GrafSpec } from '@/lib/graf';
import { PARTIER, PARTI_REKKEFOLGE, partiFarge, partiKort } from '@/lib/parti';
import { SPORSMAL_TYPER, type Votering } from '@/lib/types';
import { datoKort, sesjonKort } from '@/lib/analyse';
import { useStortinget, komiteRolle, gruppeVerv, erLedelse, rolleRang, DataStatus } from './felles';

const KILDE = 'Stortinget (data.stortinget.no). Bearbeidet av Wergeland Apenes.';
const SPESIELLE = new Set(['KOR', 'EOS', 'UUFK', 'FULLMAKT', 'PRES', 'VALG']);
// Partienes egne nettsider, der partiprogrammene ligger
const NETTSIDE: Record<string, string> = {
  R: 'https://raudt.no', SV: 'https://www.sv.no', A: 'https://www.arbeiderpartiet.no', Sp: 'https://www.senterpartiet.no', MDG: 'https://www.mdg.no',
  KrF: 'https://krf.no', V: 'https://www.venstre.no', H: 'https://hoyre.no', FrP: 'https://www.frp.no',
};

function useParti() {
  const { data, filtrert } = useData();
  const regjering = useMemo(() => new Set((data.hod?.personer || []).filter((p) => p.statsraad && p.parti).map((p) => (p.parti === 'Ap' ? 'A' : p.parti!))), [data]);
  const seter = useMemo(() => {
    const m: Record<string, string[]> = {};
    for (const [id, p] of Object.entries(data.personer)) if (p.aktiv && !p.vara && p.parti) (m[p.parti] ||= []).push(id);
    return m;
  }, [data]);
  const ses = useMemo(() => new Set(filtrert.map((e) => e.sesjon)), [filtrert]);
  const kat = useMemo(() => new Set(filtrert.map((e) => e.kategori)), [filtrert]);
  // Voteringer i valgt periode og politikkområde
  const vot = useMemo(() => (data.voteringer || []).filter((v) => {
    const s = data.voteringSaker?.[v.s];
    return s && ses.has(s.sesjon) && (!s.kategori || kat.has(s.kategori));
  }), [data, ses, kat]);
  const parti = (id?: string) => (id ? data.personer[id]?.parti : undefined);
  return { regjering, seter, vot, parti };
}

export function Partier() {
  const [side, setSide] = useUnderside();
  if (side && PARTIER[side]) return <PartiProfil id={side} tilbake={() => setSide('')} />;
  return <PartiListe apne={setSide} />;
}

function PartiListe({ apne }: { apne: (id: string) => void }) {
  const c = useData();
  const { filtrert } = c;
  const { regjering, seter, vot, parti } = useParti();
  const { d: st } = useStortinget();
  const [perRep, setPerRep] = useState(false);
  const partier = PARTI_REKKEFOLGE.filter((p) => seter[p]?.length);
  const parlLeder = (p: string) => (seter[p] || []).find((m) => gruppeVerv(st?.bio[m]).some((v) => /parlamentarisk leder/i.test(v)));
  const rader = partier.map((p) => {
    const n = seter[p].length;
    const sp = filtrert.filter((e) => SPORSMAL_TYPER.includes(e.type) && parti(e.fra) === p).length;
    const rf = filtrert.filter((e) => e.type === 'sak' && e.dokType === 'Representantforslag' && e.forslagstillere?.some((x) => parti(x) === p)).length;
    const v = vot.filter((x) => x.p[p]);
    const medVedtatt = v.filter((x) => x.v !== undefined);
    const medFlertall = medVedtatt.filter((x) => (x.p[p] === 1) === (x.v === 1)).length;
    return { p, n, sp, rf, spPer: sp / n, rfPer: rf / n, forAndel: v.length ? v.filter((x) => x.p[p] === 1).length / v.length : null, flertall: medVedtatt.length ? medFlertall / medVedtatt.length : null, antV: v.length };
  });
  const omrade = c.filtre.kategorier.length ? c.katNavn(c.filtre.kategorier[0]) : 'Alle politikkområder';
  const sammenlign: GrafSpec = {
    id: `parti-sammenlign-${c.filtre.kategorier.join('')}-${c.filtre.sesjon}-${perRep}`, tittel: perRep ? 'Spørsmål og forslag per representant' : 'Spørsmål og forslag', undertittel: perRep ? `${omrade}. Antall delt på partiets faste representanter` : `${omrade}. Antall i valgt periode`,
    kilde: KILDE, datatype: 'egen', form: 'stolpe', kategorier: rader.map((r) => partiKort(r.p)), desimaler: perRep ? 1 : 0,
    serier: [
      { navn: perRep ? 'Spørsmål per representant' : 'Spørsmål', farge: '#2F86B8', data: rader.map((r) => (perRep ? Math.round(r.spPer * 10) / 10 : r.sp)) },
      { navn: perRep ? 'Representantforslag per representant' : 'Representantforslag', farge: '#E5402A', data: rader.map((r) => (perRep ? Math.round(r.rfPer * 100) / 100 : r.rf)) },
    ],
    merknad: 'Dokumentert aktivitet, ikke gjennomslag. Regjeringspartier stiller sjelden spørsmål og forslag til egen regjering.',
  };
  const flertall: GrafSpec = {
    id: `parti-flertall-${c.filtre.kategorier.join('')}-${c.filtre.sesjon}`, tittel: 'Hvor ofte partiet stemte med flertallet', undertittel: `${omrade}. Andel av personlige voteringer der partiet stemte som utfallet ble`,
    kilde: KILDE, datatype: 'egen', form: 'stolpe', enhet: '%', kategorier: rader.map((r) => partiKort(r.p)),
    serier: [{ navn: 'Med flertallet', data: rader.map((r) => (r.flertall == null ? null : Math.round(r.flertall * 100))), fargerPerPunkt: rader.map((r) => partiFarge(r.p)) }],
    merknad: 'Bare voteringer med navneopprop er med. Vedtak uten personlig votering, ofte enstemmige, er ikke med.',
  };
  return (
    <>
      <div className="parti-rutenett">
        {rader.map((r) => (
          <button key={r.p} className="komite-kort parti-kort" style={{ ['--pf' as string]: partiFarge(r.p) }} onClick={() => apne(r.p)}>
            <span className="parti-kort-hode"><PartiMerke parti={r.p} /> <strong>{PARTIER[r.p].navn}</strong></span>
            <span className="parti-kort-tall">{r.n} <small>representanter</small></span>
            <span className={`parti-status${regjering.has(r.p) ? ' regjering' : ''}`}>{regjering.has(r.p) ? 'Regjeringsparti' : 'Opposisjon'}</span>
            <span className="liten-tekst parti-leder">{parlLeder(r.p) ? <>Parl. leder: {c.data.personer[parlLeder(r.p)!]?.navn}</> : <span className="dempet">Parl. leder ikke registrert</span>}</span>
            <span className="komite-kort-tall"><span><b>{r.sp}</b> spørsmål</span><span><b>{r.rf}</b> forslag</span></span>
          </button>
        ))}
      </div>
      <Seksjon tittel={`Sammenlign partiene: ${omrade.toLowerCase()}`}>
        <Segment etikett="Vis" verdi={perRep ? 'per' : 'antall'} sett={(v) => setPerRep(v === 'per')} valg={[{ id: 'antall', navn: 'Antall' }, { id: 'per', navn: 'Per representant' }]} />
        <div className="tabell-rull">
          <table className="pa-tabell">
            <thead><tr><th style={{ textAlign: 'left' }}>Parti</th><th>Representanter</th><th>Representantforslag{perRep ? ' per repr.' : ''}</th><th>Spørsmål{perRep ? ' per repr.' : ''}</th><th>Voteringer</th><th>Stemte for</th><th>Med flertallet</th></tr></thead>
            <tbody>{rader.map((r) => (
              <tr key={r.p}>
                <td style={{ textAlign: 'left' }}><button className="lenkeknapp" onClick={() => apne(r.p)}><i className="prikk" style={{ background: partiFarge(r.p) }} /> {PARTIER[r.p].navn}</button>{regjering.has(r.p) ? <span className="dempet"> (regjering)</span> : null}</td>
                <td>{r.n}</td><td>{perRep ? r.rfPer.toLocaleString('nb-NO', { maximumFractionDigits: 2 }) : r.rf}</td><td>{perRep ? r.spPer.toLocaleString('nb-NO', { maximumFractionDigits: 1 }) : r.sp}</td><td>{r.antV}</td>
                <td>{r.forAndel == null ? '–' : `${Math.round(r.forAndel * 100)} %`}</td><td>{r.flertall == null ? '–' : `${Math.round(r.flertall * 100)} %`}</td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      </Seksjon>
      <div className="rutenett-2">
        <Graf spec={sammenlign} />
        {rader.some((r) => r.flertall != null) ? <Graf spec={flertall} /> : <p className="dempet liten-tekst">Andelen med flertallet vises når voteringsresultatene (vedtatt eller forkastet) er hentet ved neste daglige oppdatering.</p>}
      </div>
      <p className="dempet liten-tekst">Partiprogrammer, politiske uttalelser og talspersoner er ikke åpne data og er ikke hentet. Oppslutning og velgere: <a href="#malinger/mparti">Målinger</a> og <a href="#velgere/vprofil">Velgerne</a>.</p>
    </>
  );
}

function PartiProfil({ id, tilbake }: { id: string; tilbake: () => void }) {
  const c = useData();
  const { data, filtrert } = c;
  const { d: st, feil } = useStortinget();
  const { regjering, seter, vot, parti } = useParti();
  const medl = seter[id] || [];
  const sp = useMemo(() => filtrert.filter((e) => SPORSMAL_TYPER.includes(e.type) && parti(e.fra) === id), [filtrert, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const rf = useMemo(() => filtrert.filter((e) => e.type === 'sak' && e.dokType === 'Representantforslag' && e.forslagstillere?.some((x) => parti(x) === id)), [filtrert, id]); // eslint-disable-line react-hooks/exhaustive-deps
  const egneVot = vot.filter((v) => v.p[id]);
  const temaSpec = useMemo(() => perTema([...sp, ...rf], c, { id: `parti-tema-${id}`, tittel: `${PARTIER[id]?.navn}: aktivitet per tema`, undertittel: 'Spørsmål og representantforslag i valgt periode', topp: 12 }), [sp, rf, c, id]);
  const ledelse = medl.map((m) => ({ m, v: gruppeVerv(st?.bio[m]) })).filter((x) => x.v.length).sort((a, b) => (/parlamentarisk leder/i.test(b.v.join()) ? 1 : 0) - (/parlamentarisk leder/i.test(a.v.join()) ? 1 : 0));
  const komiteer = Object.entries(data.komiteNavn).filter(([k]) => !SPESIELLE.has(k)).map(([k, n]) => ({ k, n, m: medl.filter((m) => data.personer[m]?.komiteer?.includes(k)).map((m) => ({ m, r: komiteRolle(st?.bio[m], k) })).sort((a, b) => rolleRang(a.r) - rolleRang(b.r)) })).filter((x) => x.m.length);
  const kvinner = medl.filter((m) => data.personer[m]?.kjonn === 'K').length;
  // Enighet med de andre partiene i voteringene (begge hadde standpunkt)
  const enighet = PARTI_REKKEFOLGE.filter((p) => p !== id && seter[p]?.length).map((p) => {
    const felles = egneVot.filter((v) => v.p[p]);
    return { p, andel: felles.length ? felles.filter((v) => v.p[p] === v.p[id]).length / felles.length : null };
  }).sort((a, b) => (b.andel ?? -1) - (a.andel ?? -1));
  const enighetGraf: GrafSpec = {
    id: `parti-enighet-${id}-${c.filtre.kategorier.join('')}`, tittel: `${PARTIER[id]?.navn}: stemte likt med`, undertittel: 'Andel av personlige voteringer der begge partiene stemte likt', kilde: KILDE, datatype: 'egen',
    form: 'liggende', enhet: '%', kategorier: enighet.map((x) => PARTIER[x.p].navn), serier: [{ navn: 'Stemte likt', data: enighet.map((x) => (x.andel == null ? null : Math.round(x.andel * 100))), fargerPerPunkt: enighet.map((x) => partiFarge(x.p)) }],
  };
  const hist = st ? Object.entries(st.historikk).sort(([a], [b]) => a.localeCompare(b)) : [];
  const perFor = (s: string) => { const a = Number(s.slice(0, 4)); const start = a - ((a - 2009) % 4 + 4) % 4; return `${start}-${start + 4}`; };
  const histGraf: GrafSpec | null = hist.length ? {
    id: `parti-hist-${id}`, tittel: `${PARTIER[id]?.navn}: spørsmål per representant per sesjon`, undertittel: 'Skriftlige spørsmål, spørretimen og interpellasjoner, delt på partiets faste representanter i perioden',
    kilde: KILDE, datatype: 'egen', form: 'stolpe', desimaler: 1, kategorier: hist.map(([s, t]) => `${sesjonKort(s)}${t.komplett ? '' : '*'}`),
    serier: [{ navn: 'Spørsmål per representant', farge: partiFarge(id), data: hist.map(([s, t]) => { const n = st!.seter[perFor(s)]?.[id]; const sum = Object.values(t.spParti[id] || {}).reduce((a, b) => a + b, 0); return n ? Math.round((sum / n) * 10) / 10 : null; }) }],
    merknad: '* Sesjonen pågår. Mangler der partiet ikke hadde faste representanter. Regjeringspartier stiller sjelden spørsmål til egen regjering.',
  } : null;
  const sisteVot = [...egneVot].sort((a, b) => String(b.t).localeCompare(String(a.t))).slice(0, 15);
  return (
    <>
      <div className="lokale-filtre"><button className="knapp knapp--naken" onClick={tilbake}>← Alle partiene</button></div>
      <h2 className="pa-tittel"><PartiMerke parti={id} /> {PARTIER[id]?.navn}</h2>
      <DataStatus laster={!st && !feil} feil={feil} />
      <div className="stats kompakt">
        <Stat tall={medl.length} etikett="faste representanter" hint={`${kvinner} kvinner, ${medl.length - kvinner} menn`} />
        <Stat tall={regjering.has(id) ? 'Regjering' : 'Opposisjon'} etikett="rolle" />
        <Stat tall={rf.length} etikett="representantforslag" hint="valgt periode og område" />
        <Stat tall={sp.length} etikett="spørsmål til regjeringen" />
        <Stat tall={egneVot.length} etikett="voteringer med standpunkt" />
      </div>
      <p className="liten-tekst">Se også: <a href="#malinger/mparti">oppslutning i Målinger</a> · <a href="#velgere/vprofil">velgerne i Velgerne</a> · <a href="#okonomi/budsjett">statsbudsjettet i Økonomi</a>{NETTSIDE[id] ? <> · <a href={NETTSIDE[id]} target="_blank" rel="noreferrer">partiets nettside og program ↗</a></> : null}</p>
      <div className="rutenett-2">
        <Seksjon tittel="Parlamentarisk ledelse">
          {ledelse.length ? <ul className="medlemsliste ledelse">{ledelse.map(({ m, v }) => <li key={m}><span className="rolle-etikett">{v.join(', ')}</span> <PersonLenke id={m} /></li>)}</ul> : <p className="dempet">{st ? 'Ingen verv i gruppestyret registrert i Stortingets data.' : 'Henter …'}</p>}
          <p className="dempet liten-tekst">Fra Stortingets biografier (verv i partigruppen). Politiske talspersoner per fagområde publiseres ikke som åpne data og vises ikke.</p>
        </Seksjon>
        <Seksjon tittel="Komitéfordeling">
          <ul className="enkel-liste">{komiteer.map((x) => <li key={x.k}><strong>{x.n}:</strong> {x.m.map(({ m, r }, i) => <span key={m}>{i ? ', ' : ''}<a href={`#stortinget/representanter/${m}`}>{data.personer[m]?.navn}</a>{r && erLedelse(r) ? ` (${r.toLowerCase()})` : ''}</span>)}</li>)}</ul>
        </Seksjon>
      </div>
      <Seksjon tittel={`Stortingsgruppen (${medl.length})`}>
        <ul className="medlemsliste">{[...medl].sort((a, b) => (data.personer[a]?.fylke || '').localeCompare(data.personer[b]?.fylke || '', 'nb')).map((m) => <li key={m}><PersonLenke id={m} /> <span className="dempet liten-tekst">{data.personer[m]?.fylke}</span></li>)}</ul>
      </Seksjon>
      <div className="rutenett-2">
        {sp.length + rf.length > 0 ? <Graf spec={temaSpec} /> : <p className="tomt">Ingen spørsmål eller forslag i utvalget.</p>}
        {egneVot.length > 0 ? <Graf spec={enighetGraf} /> : <p className="tomt">Ingen voteringer i utvalget.</p>}
      </div>
      {histGraf && <Graf spec={histGraf} />}
      <div className="infoboks bred">
        <h3>Hva partiet mener: fire ulike kilder</h3>
        <ul className="enkel-liste">
          <li><strong>Partiprogram:</strong> partiets vedtatte politikk for perioden. Ligger på partiets nettside og er ikke hentet inn som data.</li>
          <li><strong>Alternative statsbudsjetter:</strong> står i budsjettinnstillingene, bare som tekst og tabeller. Se <a href="#okonomi/budsjett">Statsbudsjettet</a>.</li>
          <li><strong>Konkrete forslag:</strong> representantforslag partiets representanter har fremmet (under).</li>
          <li><strong>Faktiske voteringer:</strong> hvordan partiet stemte i Stortinget (under). Dette er det sikreste målet på standpunkt.</li>
        </ul>
      </div>
      <Seksjon tittel={`Representantforslag (${rf.length})`}><ElementListe liste={rf} side={6} tom="Ingen representantforslag i utvalget." /></Seksjon>
      <Seksjon tittel={`Siste voteringer der partiet hadde standpunkt (${egneVot.length})`}>
        {sisteVot.length ? <ul className="enkel-liste">{sisteVot.map((v: Votering) => <li key={v.id}><strong>{datoKort(v.t)}</strong> <a href={`#stortinget/saker/sak-${v.s}`}>{data.voteringSaker?.[v.s]?.tittel}</a>: <span className={v.p[id] === 1 ? 'opp' : 'ned'}>{v.p[id] === 1 ? 'for' : 'mot'}</span>{v.v !== undefined ? <span className="dempet"> · {v.v === 1 ? 'vedtatt' : 'forkastet'}</span> : null}{v.tema ? <span className="dempet"> · {v.tema}</span> : null}</li>)}</ul> : <p className="tomt">Ingen voteringer i utvalget.</p>}
      </Seksjon>
      <Seksjon tittel={`Spørsmål til regjeringen (${sp.length})`}><ElementListe liste={sp} side={6} tom="Ingen spørsmål i utvalget." /></Seksjon>
    </>
  );
}
