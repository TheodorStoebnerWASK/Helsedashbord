'use client';
// Politisk analyse (erstatter Statistikk): de samme grafene, ordnet tematisk, pluss historikk per sesjon fra 2009.
// Viser aktivitet (antall), ikke standpunkter eller gjennomslag. Ufullstendige sesjoner merkes med *.
import { useMemo } from 'react';
import { useData, Seksjon } from '../../../felles';
import { Graf } from '../../../Graf';
import { PaStatistikk } from '../Statistikk';
import { Sporsmal } from '../../Sporsmal';
import { Saker } from '../../Saker';
import { Voteringer } from '../../Voteringer';
import { PARTIER, PARTI_REKKEFOLGE, partiFarge } from '@/lib/parti';
import { mndNavn, sesjonKort } from '@/lib/analyse';
import type { GrafSpec } from '@/lib/graf';
import { useStortinget, useInnspillPa, DataStatus, type SesjonTall } from './felles';

export type AnalyseDel = 'adagsorden' | 'aaktivitet' | 'avoteringer' | 'ahoringer' | 'aregjering';
const KILDE = 'Stortinget (data.stortinget.no)';
const STJERNE = '* Sesjonen pågår eller er ikke ferdig hentet. Tallene er ikke sammenlignbare med hele sesjoner.';

function useHistorikk() {
  const { d, feil } = useStortinget();
  const rader = useMemo(() => (d ? Object.entries(d.historikk).sort(([a], [b]) => a.localeCompare(b)) : []), [d]);
  const kat = (r: [string, SesjonTall]) => `${sesjonKort(r[0])}${r[1].komplett ? '' : '*'}`;
  return { d, feil, rader, kat };
}

export function PolitiskAnalyse({ del }: { del: AnalyseDel }) {
  return (
    <>
      <p className="dempet liten-tekst">Tallene viser aktivitet: hvor mye som skjer og hvem som er aktive. De sier ikke noe om standpunkter eller gjennomslag. Standpunkter ligger under Partiene, gjennomslag under Saker og vedtak.</p>
      {del === 'adagsorden' && <Dagsorden />}
      {del === 'aaktivitet' && <Aktivitet />}
      {del === 'avoteringer' && <VoteringerDel />}
      {del === 'ahoringer' && <HoringerDel />}
      {del === 'aregjering' && <Regjeringen />}
    </>
  );
}

function Dagsorden() {
  const { data, katNavn, katFarge } = useData();
  const { feil, d, rader, kat } = useHistorikk();
  const [abs, andel] = useMemo((): [GrafSpec | null, GrafSpec | null] => {
    if (!rader.length) return [null, null];
    const k = data.taksonomi.kategorier.filter((x) => rader.some(([, t]) => (t.spKat[x.id] || 0) + (t.sakKat[x.id] || 0) > 0));
    const sum = (t: SesjonTall, id: string) => (t.spKat[id] || 0) + (t.sakKat[id] || 0);
    const tot = (t: SesjonTall) => k.reduce((a, x) => a + sum(t, x.id), 0);
    const base = { form: 'linje' as const, kilde: KILDE, kategorier: rader.map(kat), merknad: `Spørsmål og saker fordelt på politikkområde etter komité og emne. ${STJERNE}` };
    return [
      { ...base, id: 'analyse-dagsorden-abs', tittel: 'Politisk dagsorden per sesjon', undertittel: 'Antall spørsmål og saker per politikkområde', enhet: 'spørsmål og saker', serier: k.map((x) => ({ navn: katNavn(x.id), farge: katFarge(x.id), data: rader.map(([, t]) => sum(t, x.id)) })) },
      { ...base, id: 'analyse-dagsorden-andel', tittel: 'Andel av dagsordenen per sesjon', undertittel: 'Prosent av alle spørsmål og saker', enhet: 'prosent', desimaler: 1, datatype: 'egen', serier: k.map((x) => ({ navn: katNavn(x.id), farge: katFarge(x.id), data: rader.map(([, t]) => (tot(t) ? (sum(t, x.id) / tot(t)) * 100 : null)) })) },
    ];
  }, [rader, data, katNavn, katFarge, kat]);
  return (
    <>
      <PaStatistikk del="dagsorden" />
      <Seksjon tittel="Utvikling over tid (fra 2009)">
        <DataStatus laster={!d && !feil} feil={feil} tom={!!d && !rader.length} tomTekst="Historikken er ikke hentet ennå." />
        {abs && <div className="rutenett-2"><Graf spec={abs} /><Graf spec={andel!} /></div>}
      </Seksjon>
      <Seksjon tittel="Spørsmål til regjeringen">
        <Sporsmal statistikk />
      </Seksjon>
    </>
  );
}

function Aktivitet() {
  const { data, filtrert } = useData();
  const { feil, d, rader, kat } = useHistorikk();
  const saker = useMemo(() => filtrert.filter((e) => e.type === 'sak'), [filtrert]);
  const ordforer: GrafSpec = useMemo(() => {
    const m: Record<string, number> = {};
    for (const e of saker) for (const p of new Set((e.saksordforere || []).map((x) => data.personer[x]?.parti).filter(Boolean) as string[])) m[p] = (m[p] || 0) + 1;
    const seter: Record<string, number> = {};
    for (const p of Object.values(data.personer)) if (p.aktiv && !p.vara && p.parti) seter[p.parti] = (seter[p.parti] || 0) + 1;
    const ps = PARTI_REKKEFOLGE.filter((p) => m[p]);
    return { id: 'analyse-saksordforer', tittel: 'Saksordførerskap per parti', undertittel: 'Antall saker og antall per representant', form: 'stolpe', kilde: KILDE, enhet: 'saker',
      kategorier: ps.map((p) => PARTIER[p].kort), serier: [{ navn: 'Saker', farge: '#2F86B8', data: ps.map((p) => m[p]) }, { navn: 'Per representant', farge: '#DDA21A', data: ps.map((p) => (seter[p] ? Math.round((m[p] / seter[p]) * 10) / 10 : null)) }],
      merknad: 'En sak telles for hvert parti som har saksordfører. Saksordførerskap fordeles i komiteen og sier ikke noe om innflytelse.' };
  }, [saker, data]);
  const tid: GrafSpec | null = useMemo(() => {
    const m: Record<string, number[]> = {};
    for (const e of saker) {
      const s = e.frister?.sendt, a = e.frister?.avgitt;
      if (!s || !a || !e.komite) continue;
      const d = (new Date(a).getTime() - new Date(s).getTime()) / 864e5;
      if (d >= 0) (m[e.komite] ||= []).push(d);
    }
    const k = Object.entries(m).filter(([, l]) => l.length >= 3).map(([id, l]) => [id, [...l].sort((x, y) => x - y)[Math.floor(l.length / 2)], l.length] as const).sort((x, y) => y[1] - x[1]);
    if (!k.length) return null;
    return { id: 'analyse-behandlingstid', tittel: 'Behandlingstid i komiteene', undertittel: 'Median dager fra saken ble sendt til komiteen til innstillingen ble avgitt', form: 'liggende', kilde: KILDE, enhet: 'dager',
      kategorier: k.map(([id, , n]) => `${data.komiteNavn[id] || id} (${n})`), serier: [{ navn: 'Median dager', farge: '#2F86B8', data: k.map(([, d]) => Math.round(d)) }],
      merknad: 'Bare saker med begge datoer og komiteer med minst tre slike saker. Antall saker i parentes.' };
  }, [saker, data]);
  const volum: GrafSpec | null = rader.length ? { id: 'analyse-saksvolum', tittel: 'Saker og representantforslag per sesjon', undertittel: 'Fra 2009–2010', form: 'stolpe', kilde: KILDE, kategorier: rader.map(kat),
    serier: [{ navn: 'Saker', farge: '#2F86B8', data: rader.map(([, t]) => t.saker) }, { navn: 'Behandlet', farge: '#8A877F', data: rader.map(([, t]) => t.behandlet) }, { navn: 'Representantforslag', farge: '#DDA21A', data: rader.map(([, t]) => t.rf) }], merknad: STJERNE } : null;
  const rfParti: GrafSpec | null = rader.length && d ? (() => {
    const ps = PARTI_REKKEFOLGE.filter((p) => rader.some(([, t]) => t.rfParti[p]));
    return { id: 'analyse-rf-parti', tittel: 'Representantforslag per parti og sesjon', undertittel: 'Normalisert: forslag per representant i perioden', form: 'linje', kilde: KILDE, enhet: 'forslag per representant', desimaler: 1, datatype: 'egen', kategorier: rader.map(kat),
      serier: ps.map((p) => ({ navn: PARTIER[p].navn, farge: partiFarge(p), data: rader.map(([s, t]) => { const n = seterFor(d.seter, s)[p]; return n && t.rfParti[p] != null ? Math.round((t.rfParti[p] / n) * 100) / 100 : null; }) })),
      merknad: `Et forslag telles for hvert parti bak det. Delt på partiets faste representanter i perioden. ${STJERNE}` } as GrafSpec;
  })() : null;
  return (
    <>
      <PaStatistikk del="aktivitet" />
      <Saker statistikk />
      <div className="rutenett-2"><Graf spec={ordforer} />{tid && <Graf spec={tid} />}</div>
      <Seksjon tittel="Utvikling over tid (fra 2009)">
        <DataStatus laster={!d && !feil} feil={feil} tom={!!d && !rader.length} tomTekst="Historikken er ikke hentet ennå." />
        <div className="rutenett-2">{volum && <Graf spec={volum} />}{rfParti && <Graf spec={rfParti} />}</div>
      </Seksjon>
    </>
  );
}

// Seter for perioden en sesjon tilhører (2025-2026 hører til 2025-2029)
function seterFor(seter: Record<string, Record<string, number>>, sesjon: string) {
  const ar = Number(sesjon.slice(0, 4));
  const per = Object.keys(seter).find((p) => ar >= Number(p.slice(0, 4)) && ar < Number(p.slice(5, 9)));
  return (per && seter[per]) || {};
}

function VoteringerDel() {
  const { data } = useData();
  const vot = data.voteringer || [];
  const utfall: GrafSpec | null = useMemo(() => {
    const m = new Map<string, [number, number]>();
    for (const v of vot) { if (v.v == null) continue; const k = String(v.t).slice(0, 7); const x = m.get(k) || [0, 0]; x[v.v ? 0 : 1]++; m.set(k, x); }
    const k = [...m.keys()].sort();
    if (!k.length) return null;
    return { id: 'analyse-vedtatt', tittel: 'Vedtatt og forkastet per måned', undertittel: 'Personlige voteringer', form: 'stolpe', stablet: true, kilde: KILDE, enhet: 'voteringer', kategorier: k.map(mndNavn),
      serier: [{ navn: 'Vedtatt', farge: '#3E9B5A', data: k.map((x) => m.get(x)![0]) }, { navn: 'Forkastet', farge: '#C4553A', data: k.map((x) => m.get(x)![1]) }] };
  }, [vot]);
  return (
    <>
      <Voteringer />
      {utfall ? <Graf spec={utfall} /> : <p className="dempet liten-tekst">Utfallet av voteringene (vedtatt eller forkastet) kommer med neste dataoppdatering.</p>}
    </>
  );
}

function HoringerDel() {
  const { data, filtrert, katNavn, katFarge } = useData();
  const { d, rader, kat, feil } = useHistorikk();
  const { d: inn } = useInnspillPa();
  const hor = useMemo(() => filtrert.filter((e) => e.type === 'horing'), [filtrert]);
  const perMnd: GrafSpec | null = useMemo(() => {
    const m = new Map<string, number>();
    for (const h of hor) { const t = h.tider?.[0]?.tid || h.frist || h.dato; if (t) m.set(t.slice(0, 7), (m.get(t.slice(0, 7)) || 0) + 1); }
    const k = [...m.keys()].sort();
    return k.length ? { id: 'analyse-hor-mnd', tittel: 'Høringer per måned', undertittel: 'Etter høringsdato eller innspillsfrist', form: 'stolpe', kilde: KILDE, enhet: 'høringer', kategorier: k.map(mndNavn), serier: [{ navn: 'Høringer', farge: '#DDA21A', data: k.map((x) => m.get(x)!) }] } : null;
  }, [hor]);
  const perKomite: GrafSpec | null = useMemo(() => {
    const m = new Map<string, number>();
    for (const h of hor) if (h.komite) m.set(h.komite, (m.get(h.komite) || 0) + 1);
    const k = [...m.entries()].sort((a, b) => b[1] - a[1]);
    return k.length ? { id: 'analyse-hor-komite', tittel: 'Høringer per komité', form: 'liggende', kilde: KILDE, enhet: 'høringer', kategorier: k.map(([id]) => data.komiteNavn[id] || id), serier: [{ navn: 'Høringer', farge: '#DDA21A', data: k.map(([, n]) => n) }] } : null;
  }, [hor, data]);
  const orgs: GrafSpec | null = useMemo(() => {
    if (!inn) return null;
    const ids = new Set(hor.map((h) => h.id));
    const m = new Map<string, number>();
    for (const [id, h] of Object.entries(inn)) if (ids.has(id)) for (const x of new Set(h.innspill.map((i) => i.org.trim()))) m.set(x, (m.get(x) || 0) + 1);
    const k = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
    return k.length ? { id: 'analyse-hor-org', tittel: 'Organisasjoner med flest høringsinnspill', undertittel: 'Antall høringer organisasjonen har levert skriftlig innspill til', form: 'liggende', kilde: KILDE, enhet: 'høringer', kategorier: k.map(([o]) => o), serier: [{ navn: 'Høringer', farge: '#2F86B8', data: k.map(([, n]) => n) }],
      merknad: 'Navn slik de er registrert på stortinget.no; samme organisasjon kan stå med flere skrivemåter.' } : null;
  }, [inn, hor]);
  const hist: GrafSpec | null = rader.length ? { id: 'analyse-hor-hist', tittel: 'Høringer per sesjon og politikkområde', undertittel: 'Fra 2009–2010', form: 'stolpe', stablet: true, kilde: KILDE, enhet: 'høringer', kategorier: rader.map(kat),
    serier: data.taksonomi.kategorier.filter((x) => rader.some(([, t]) => t.horKat[x.id])).map((x) => ({ navn: katNavn(x.id), farge: katFarge(x.id), data: rader.map(([, t]) => t.horKat[x.id] || 0) })), merknad: STJERNE } : null;
  return (
    <>
      <div className="rutenett-2">{perMnd && <Graf spec={perMnd} />}{perKomite && <Graf spec={perKomite} />}</div>
      {orgs ? <Graf spec={orgs} /> : <p className="dempet liten-tekst">Høringsinnspillene er ikke hentet ennå. Organisasjonsoversikten kommer når de er hentet.</p>}
      <Seksjon tittel="Utvikling over tid (fra 2009)">
        <DataStatus laster={!d && !feil} feil={feil} tom={!!d && !rader.length} tomTekst="Historikken er ikke hentet ennå." />
        {hist && <Graf spec={hist} />}
      </Seksjon>
    </>
  );
}

function Regjeringen() {
  const { d, rader, kat, feil } = useHistorikk();
  const svar: GrafSpec | null = rader.length ? { id: 'analyse-svartid', tittel: 'Svartid på skriftlige spørsmål per sesjon', undertittel: 'Gjennomsnittlig antall dager fra spørsmål til svar', form: 'linje', kilde: KILDE, enhet: 'dager', desimaler: 1, kategorier: rader.map(kat),
    serier: [{ navn: 'Dager', farge: '#2F86B8', data: rader.map(([, t]) => t.svar) }], merknad: STJERNE } : null;
  const antall: GrafSpec | null = rader.length ? { id: 'analyse-sp-hist', tittel: 'Spørsmål til regjeringen per sesjon', form: 'stolpe', stablet: true, kilde: KILDE, enhet: 'spørsmål', kategorier: rader.map(kat),
    serier: [['skriftlig', 'Skriftlige', '#2F86B8'], ['muntlig', 'Muntlige', '#DDA21A'], ['interpellasjon', 'Interpellasjoner', '#8A877F']].map(([k, n, f]) => ({ navn: n, farge: f, data: rader.map(([, t]) => t.sp[k] || 0) })), merknad: STJERNE } : null;
  return (
    <>
      <PaStatistikk del="regjering" />
      <Seksjon tittel="Utvikling over tid (fra 2009)">
        <DataStatus laster={!d && !feil} feil={feil} tom={!!d && !rader.length} tomTekst="Historikken er ikke hentet ennå." />
        <div className="rutenett-2">{antall && <Graf spec={antall} />}{svar && <Graf spec={svar} />}</div>
      </Seksjon>
      <div className="infoboks">
        <strong>Anmodningsvedtak</strong>
        <p>Oppfølgingen av Stortingets anmodningsvedtak til regjeringen finnes ikke som åpne data. Oversikten publiseres i budsjettproposisjonene og på <a href="https://www.stortinget.no/no/Stortinget-og-demokratiet/Arbeidet/anmodningsvedtak/" target="_blank" rel="noreferrer">stortinget.no</a>. Å vise status per vedtak krever en egen integrasjon.</p>
      </div>
    </>
  );
}
