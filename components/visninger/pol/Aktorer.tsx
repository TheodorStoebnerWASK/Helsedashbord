'use client';
// WA Helse › Politikk › Politikere og aktører: Stortinget, regjeringen, etater, helseforetak og organisasjoner.
import { useMemo, useState } from 'react';
import { useData, Seksjon, Segment, Portrett, PartiMerke, useUnderside } from '../../felles';
import { Graf } from '../../Graf';
import { HodLedelse } from '../../HodLedelse';
import { Etater } from '../Etater';
import { useLat } from '../Innspill';
import { api } from '@/lib/sektor';
import { datoKort } from '@/lib/analyse';
import { PARTIER, PARTI_REKKEFOLGE, partiFarge } from '@/lib/parti';
import { komiteIPeriode, komiteVed, lederskifter, partiI, periodeAv, sesjonerI, statsraderI, iDag } from '@/lib/politikk';
import type { Element, InnspillData } from '@/lib/types';
import { SPORSMAL_TYPER } from '@/lib/types';
import type { GrafSpec } from '@/lib/graf';
import { KildeMerke, PeriodeVelger, sakLenke, usePeriode, KortListe } from './felles';
import { DekningMerknad } from './Periode';

type Kat = 'stortinget' | 'regjeringen' | 'etater' | 'helseforetak' | 'org';
const KATER: { id: Kat; navn: string }[] = [
  { id: 'stortinget', navn: 'Stortinget' }, { id: 'regjeringen', navn: 'Regjeringen og departementene' }, { id: 'etater', navn: 'Etater og direktorater' },
  { id: 'helseforetak', navn: 'Helseforetak' }, { id: 'org', navn: 'Organisasjoner og øvrige aktører' },
];

export function Aktorer() {
  const [under, setUnder] = useUnderside();
  const kat: Kat = (KATER.find((k) => k.id === under)?.id) || 'stortinget';
  const [periode, setPeriode] = usePeriode();
  return (
    <div className="pol-aktorer">
      <div className="lokale-filtre">
        <Segment etikett="Kategori" verdi={kat} sett={(v) => setUnder(v === 'stortinget' ? '' : v)} valg={KATER} />
        {(kat === 'stortinget' || kat === 'regjeringen') && <PeriodeVelger verdi={periode} sett={setPeriode} />}
      </div>
      {kat === 'stortinget' && <Stortinget key={periode} periode={periode} />}
      {kat === 'regjeringen' && <Regjering key={periode} periode={periode} />}
      {kat === 'etater' && <Etater utvalg={(t) => !/helseforetak/i.test(t || '')} />}
      {kat === 'helseforetak' && <Helseforetak />}
      {kat === 'org' && <Organisasjoner />}
    </div>
  );
}

// ---------- Stortinget ----------
function Stortinget({ periode }: { periode: string }) {
  const { data, visPerson } = useData();
  const p = periodeAv(data, periode)!;
  const sisteDag = p.slutt ? new Date(new Date(p.slutt).getTime() - 864e5).toISOString().slice(0, 10) : iDag();
  const [dato, setDato] = useState(sisteDag);
  const k = useMemo(() => komiteIPeriode(data, periode), [data, periode]);
  const ved = useMemo(() => komiteVed(k.verv, dato), [k, dato]);
  const skifter = lederskifter(k.verv);
  const ses = useMemo(() => new Set(sesjonerI(data, periode)), [data, periode]);
  const iPer = useMemo(() => data.elementer.filter((e) => ses.has(e.sesjon)), [data, ses]);
  const aktivitet = useMemo(() => {
    const m = new Map<string, { sp: number; fo: number; so: number }>();
    const add = (id: string | undefined, f: 'sp' | 'fo' | 'so') => { if (!id) return; const x = m.get(id) || { sp: 0, fo: 0, so: 0 }; x[f]++; m.set(id, x); };
    for (const e of iPer) { if (SPORSMAL_TYPER.includes(e.type)) add(e.fra, 'sp'); for (const f of e.forslagstillere || []) add(f, 'fo'); for (const s of e.saksordforere || []) add(s, 'so'); }
    return m;
  }, [iPer]);
  const iKomite = new Set(ved.map((x) => x.p));
  const andre = [...aktivitet.entries()].filter(([id]) => !iKomite.has(id) && data.personer[id]).map(([id, x]) => ({ id, ...x, sum: x.sp + x.fo + x.so })).sort((a, b) => b.sum - a.sum).slice(0, 12);
  const ledere = ved.filter((x) => x.v !== 'Medlem');
  const medlemmer = ved.filter((x) => x.v === 'Medlem').sort((a, b) => PARTI_REKKEFOLGE.indexOf(partiI(data, a.p, periode) || '') - PARTI_REKKEFOLGE.indexOf(partiI(data, b.p, periode) || ''));

  const partiSpec: GrafSpec = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of iPer) if (SPORSMAL_TYPER.includes(e.type) && e.fra) { const pa = partiI(data, e.fra, periode); if (pa) m.set(pa, (m.get(pa) || 0) + 1); }
    const ps = PARTI_REKKEFOLGE.filter((x) => m.has(x)).sort((a, b) => m.get(b)! - m.get(a)!);
    return { id: `akt-parti-${periode}`, tittel: 'Helsespørsmål per parti', undertittel: `Stortingsperioden ${p.navn}`, form: 'liggende', enhet: 'stk', kategorier: ps.map((x) => PARTIER[x]?.navn || x), serier: [{ navn: 'Spørsmål', data: ps.map((x) => m.get(x)!), fargerPerPunkt: ps.map(partiFarge) }], merknad: 'Partiet representanten tilhørte i perioden. Aktivitet er ikke det samme som innflytelse.', kilde: 'Stortinget' };
  }, [iPer, data, periode, p]);
  const kort = (x: { p: string; v: string; f?: string; t?: string }, stor = false) => {
    const pa = partiI(data, x.p, periode);
    const a = aktivitet.get(x.p);
    return (
      <button key={x.p + x.v} className={`medlem${stor ? ' leder-kort' : ''}`} onClick={() => visPerson(x.p)} style={{ ['--pf' as string]: partiFarge(pa) }}>
        <Portrett id={x.p} str={stor ? 110 : 72} />
        <div className="medlem-info">
          {x.v !== 'Medlem' && <span className="rolle">{x.v}</span>}
          <strong>{data.personer[x.p]?.navn || x.p}</strong>
          <span className="dempet liten-tekst"><PartiMerke parti={pa} /> {data.personer[x.p]?.fylke}</span>
          {a && <span className="medlem-tall">{a.sp} spørsmål{a.fo ? ` · ${a.fo} forslag` : ''}{a.so ? ` · ${a.so} saksordfører` : ''}</span>}
        </div>
      </button>
    );
  };
  return (
    <>
      <DekningMerknad periode={periode} />
      <Seksjon tittel={`${data.komite.navn}${p.pagar && dato === iDag() ? ' i dag' : ` ${datoKort(dato)}`}`} hoyre={
        k.kilde === 'historikk' ? <label className="velger liten"><span className="eyebrow">Sammensetning per dato</span><input type="date" value={dato} min={p.start} max={sisteDag} onChange={(e) => setDato(e.target.value || sisteDag)} /></label> : undefined
      }>
        {k.kilde === 'mangler' ? <p className="tomt">Komiteens sammensetning i {p.navn} er ikke hentet ennå. Den hentes fra Stortingets biografier ved neste oppdatering.</p> : (
          <>
            {ledere.length > 0 && <div className="medlemmer ledere">{ledere.map((x) => kort(x, true))}</div>}
            <div className="medlemmer kompakt">{medlemmer.map((x) => kort(x))}</div>
            <p className="dempet liten-tekst">
              {k.kilde === 'historikk' ? <>Vervene med datoer er hentet fra Stortingets biografier. <KildeMerke type="kilde" /></> : 'Dagens sammensetning fra Stortinget. Historikken med datoer hentes ved neste oppdatering.'}
              {' '}Tallene gjelder spørsmål, forslag og saksordførerskap i helsesakene i perioden. Aktivitet er ikke det samme som innflytelse.
            </p>
            {skifter.length > ledere.length && (
              <details className="verv-historikk">
                <summary>Leder og nestledere gjennom perioden ({skifter.length} verv)</summary>
                <ul className="kortliste">{skifter.map((x, i) => <li key={i}><b>{x.v}:</b> {data.personer[x.p]?.navn || x.p} <PartiMerke parti={partiI(data, x.p, periode)} /> <span className="dempet liten-tekst">{x.f ? datoKort(x.f) : '?'} til {x.t ? datoKort(x.t) : 'nå'}</span></li>)}</ul>
              </details>
            )}
          </>
        )}
      </Seksjon>
      {andre.length > 0 && (
        <Seksjon tittel="Andre representanter som er engasjert i helsepolitikken">
          <div className="medlemmer kompakt">{andre.map((x) => kort({ p: x.id, v: 'Medlem' }))}</div>
        </Seksjon>
      )}
      <Graf spec={partiSpec} />
    </>
  );
}

// ---------- Regjeringen ----------
function Regjering({ periode }: { periode: string }) {
  const { data } = useData();
  const p = periodeAv(data, periode)!;
  const sr = statsraderI(data, p);
  return (
    <>
      {p.pagar && <HodLedelse />}
      <Seksjon tittel={`Statsråder som har svart på helsespørsmål i ${p.navn}`}>
        {sr.length === 0 ? <p className="tomt">Ikke hentet ennå. Statsrådene leses ut av svarene på spørsmålene ved neste oppdatering.</p> : (
          <ul className="statsrad-liste">
            {sr.map((s) => (
              <li key={`${s.id}-${s.tittel}`}>
                {data.personer[s.id] && <Portrett id={s.id} str={44} />}
                <span><b>{s.navn}</b> {data.personer[s.id] && <PartiMerke parti={data.personer[s.id].parti} />}<br />
                  <span className="dempet liten-tekst">{s.tittel.charAt(0).toUpperCase() + s.tittel.slice(1)} · svarte fra {datoKort(s.fra)} til {datoKort(s.til)} · {s.antall} svar</span></span>
              </li>
            ))}
          </ul>
        )}
        <p className="dempet liten-tekst">
          Hvem som var statsråd når, leses ut av hvem som svarte på helsespørsmålene (Stortinget). Datoene er første og siste svar, ikke tiltredelse og avgang. {!p.pagar && 'Statssekretærer og politiske rådgivere finnes bare for dagens regjering; en full historisk oversikt over regjeringen er ikke tilgjengelig i dataene vi henter.'}
        </p>
      </Seksjon>
      {p.pagar && <RegDokumenter />}
    </>
  );
}

function RegDokumenter() {
  const { data } = useData();
  const reg = data.elementer.filter((e) => e.type === 'regjering').sort((a, b) => String(b.dato).localeCompare(String(a.dato)));
  return (
    <Seksjon tittel="Siste fra Helse- og omsorgsdepartementet">
      <KortListe liste={reg} start={8} render={(e) => <li key={e.id} className="kortrad"><span className="dempet liten-tekst">{e.dato ? datoKort(e.dato.slice(0, 10)) : ''} · {e.dokType}</span> <a href={sakLenke(e.id)}>{e.tittel}</a></li>} klasse="kortliste" />
      <p className="dempet liten-tekst">Fra regjeringen.no (RSS), med fra 2024.</p>
    </Seksjon>
  );
}

function Helseforetak() {
  return (
    <>
      <Etater utvalg={(t) => /helseforetak/i.test(t || '')} />
      <p className="dempet liten-tekst">De regionale helseforetakene og Sykehusinnkjøp. Beslutningene i Nye metoder finner du under Marked › Legemiddeltilgang.</p>
    </>
  );
}

/** Organisasjonene som har levert høringsinnspill eller deltatt i komiteens høringer. */
function Organisasjoner() {
  const { data } = useData();
  const { data: inn } = useLat<InnspillData>(api('innspill'));
  const [q, setQ] = useState('');
  const orgs = useMemo(() => {
    const m = new Map<string, { navn: string; innspill: number; muntlig: number; horinger: Set<string>; siste: string }>();
    for (const [hid, h] of Object.entries(inn || {})) {
      const add = (org: string, k: 'innspill' | 'muntlig', dato?: string) => {
        const n = org.trim(); if (!n) return;
        const key = n.toLowerCase();
        const x = m.get(key) || { navn: n, innspill: 0, muntlig: 0, horinger: new Set(), siste: '' };
        x[k]++; x.horinger.add(`horing-${hid}`); if (dato && dato > x.siste) x.siste = dato; m.set(key, x);
      };
      for (const i of h.innspill) add(i.org, 'innspill', i.dato);
      for (const d of h.deltakere) add(d.org, 'muntlig');
    }
    return [...m.values()].sort((a, b) => b.innspill + b.muntlig - (a.innspill + a.muntlig));
  }, [inn]);
  const vis = q ? orgs.filter((o) => o.navn.toLowerCase().includes(q.toLowerCase())) : orgs;
  const horing = (id: string) => data.elementer.find((e) => e.id === id) as Element | undefined;
  if (!inn) return <p className="laster"><span className="spinner" /> Henter høringsinnspillene …</p>;
  return (
    <>
      <input className="stort-sok" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søk etter en organisasjon, et selskap eller en interesseorganisasjon" />
      <p className="dempet liten-tekst">{orgs.length} organisasjoner har levert skriftlige innspill eller deltatt i høringene i helse- og omsorgskomiteen. Kilde: Stortinget. Navnene er slik organisasjonene selv har oppgitt dem.</p>
      <KortListe liste={vis} start={20} klasse="org-liste" render={(o) => (
        <li key={o.navn}>
          <details>
            <summary><b>{o.navn}</b> <span className="dempet liten-tekst">{o.innspill} skriftlige innspill{o.muntlig ? `, ${o.muntlig} muntlige` : ''}{o.siste ? ` · sist ${datoKort(o.siste.slice(0, 10))}` : ''}</span></summary>
            <ul className="kortliste">{[...o.horinger].map((id) => { const h = horing(id); return h ? <li key={id}><a href={sakLenke(id)}>{h.tittel}</a></li> : null; })}</ul>
          </details>
        </li>
      )} />
    </>
  );
}
