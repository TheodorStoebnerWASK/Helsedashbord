'use client';
// Regjeringens høringer (departementenes høringer på regjeringen.no). Fristen vises bare når den står i kilden;
// høringer uten oppgitt frist holdes adskilt og antas ikke å være åpne. Pressemeldinger om en høring kobles til høringen.
import { useEffect, useMemo, useState } from 'react';
import { usePaStart } from '../oversikt/felles';
import { useData, Seksjon, Stat, Segment } from '../../../felles';
import { useInnspillPa } from '../stortinget/felles';
import { FilterRad, useRegFilter, usePubliseringer, grupper, horingsfrist, iPeriode, sokTreff, depTreff, Laster, Kilde, CsvKnapp, lastNedCsv, depAvRss, datoKort, dokNr, forsteSetning, type Pub, type Gruppe } from './felles';
import { FolgKnapp } from '../overvaking/felles';
import { useHusk } from '../../../husk';

export type HStatus = 'apen' | 'avsluttet' | 'ukjent';
export const STATUS_NAVN: Record<HStatus, string> = { apen: 'Åpen', avsluttet: 'Avsluttet', ukjent: 'Frist ikke oppgitt' };
export interface Horing { g: Gruppe; p: Pub; frist: string | null; status: HStatus; art: string; lov?: string; omtale: Pub[] }

const ART: [RegExp, string][] = [[/forordning|direktiv|eøs|kommisjonen/i, 'EU/EØS-regelverk'], [/forskrift/i, 'Forskrift'], [/\blov(en|a)?\b|loven|lova\b|lovendring|lovforslag/i, 'Lov'], [/nou\b|utredning|rapport|ekspertutvalg|utvalg/i, 'Utredning eller rapport'], [/strategi|plan|veileder|retningslinje|rundskriv/i, 'Strategi, plan eller veileder']];
const lovIT = (t: string) => /\b([\wæøåÆØÅ-]{4,}(?:loven|lova))\b/i.exec(t)?.[1]?.toLowerCase();
const OM_HORING = /sender? (\S+ ){0,6}på høy?ring|høy?ringsfrist|på høy?ring/i;
export const dagerTil = (iso: string) => Math.ceil((Date.parse(iso.slice(0, 10) + 'T23:59:59') - Date.now()) / 864e5);

export function useHoringer() {
  const { liste, laster, feil } = usePubliseringer();
  const horinger = useMemo(() => {
    const idag = new Date().toISOString().slice(0, 10);
    // Selve høringene, og nyheter som omtaler en høring (kobles til høringen, telles ikke som egne høringer)
    const kandidater = liste.filter((p) => p.type === 'Høring' || (p.type === 'Nyhet' && (p.omtaler === 'Høring' || OM_HORING.test(`${p.tittel} ${p.beskrivelse || ''}`))));
    return grupper(kandidater).filter((g) => [g.hoved, ...g.andre].some((x) => x.type === 'Høring')).map((g): Horing => {
      const alle = [g.hoved, ...g.andre];
      const hoved = alle.find((x) => x.type === 'Høring')!;
      const frist = alle.map(horingsfrist).filter(Boolean).sort().pop() || null;
      const status: HStatus = frist ? (frist >= idag ? 'apen' : 'avsluttet') : 'ukjent';
      const tekst = alle.map((x) => `${x.tittel} ${x.beskrivelse || ''}`).join(' ');
      return { g, p: hoved, frist, status, art: ART.find(([rx]) => rx.test(tekst))?.[1] || 'Annet', lov: lovIT(tekst), omtale: alle.filter((x) => x !== hoved) };
    });
  }, [liste]);
  return { horinger, liste, laster, feil };
}

type Vis = 'apne' | 'nye' | 'avsluttet' | 'kalender';

export function RegHoringer() {
  const { data } = useData();
  const fl = useRegFilter('rhoringer', { periode: '1y' });
  const { f, sett } = fl;
  const { horinger, liste, laster, feil } = useHoringer();
  const [vis, setVis] = useHusk<Vis>('regjering/Horinger:vis', 'apne');
  const start = usePaStart('regjering/rhoringer');
  useEffect(() => { if (start?.vis) setVis(start.vis as Vis); }, [start]);
  const [flere, setFlere] = useState(false);
  const treff = (h: Horing) => depTreff(f, h.p.dep) && (!f.omrade || h.p.kategori === f.omrade) && (!f.type || h.art === f.type) && sokTreff(`${h.p.tittel} ${h.p.beskrivelse || ''}`, f.sok);
  const utvalg = useMemo(() => horinger.filter(treff), [horinger, f]); // eslint-disable-line react-hooks/exhaustive-deps
  const tre = new Date(Date.now() - 91 * 864e5).toISOString();
  const tretti = new Date(Date.now() - 30 * 864e5).toISOString();
  const apne = utvalg.filter((h) => h.status === 'apen').sort((a, b) => a.frist!.localeCompare(b.frist!));
  const ukjenteNye = utvalg.filter((h) => h.status === 'ukjent' && h.p.dato >= tre).sort((a, b) => b.p.dato.localeCompare(a.p.dato));
  const nye = utvalg.filter((h) => h.p.dato >= tretti).sort((a, b) => b.p.dato.localeCompare(a.p.dato));
  const avsluttet = utvalg.filter((h) => (h.status === 'avsluttet' || (h.status === 'ukjent' && h.p.dato < tre)) && iPeriode(h.p.dato, f.periode)).sort((a, b) => (b.frist || b.p.dato).localeCompare(a.frist || a.p.dato));
  const innen = (d: number) => apne.filter((h) => dagerTil(h.frist!) <= d).length;
  const oppfolging = (h: Horing) => {
    if (!h.lov) return [];
    const rx = new RegExp(`\\b${h.lov.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'i');
    const regj = liste.filter((p) => p.type === 'Proposisjon' && p.dato > h.p.dato && rx.test(p.tittel)).slice(0, 3).map((p) => ({ t: p.tittel, u: p.url, d: p.dato }));
    const st = data.elementer.filter((e) => e.type === 'sak' && (e.dato || '') > h.p.dato && rx.test(e.tittel)).slice(0, 3).map((e) => ({ t: `${e.henvisning ? e.henvisning + ': ' : ''}${e.tittel} (Stortinget, ${e.status || 'sak'})`, u: `#stortinget/saker/${e.id}`, d: e.dato || '' }));
    return [...regj, ...st];
  };
  const aar = useMemo(() => [...new Set(horinger.map((h) => h.p.dato.slice(0, 4)))].sort().reverse(), [horinger]);
  const medFrist = horinger.filter((h) => h.frist).length;
  const siste12 = horinger.filter((h) => h.p.dato >= new Date(Date.now() - 365 * 864e5).toISOString());
  const csv = (l: Horing[]) => lastNedCsv('regjeringens-horinger', ['Publisert', 'Frist', 'Status', 'Departement', 'Politikkområde', 'Gjelder', 'Tittel', 'Lenke'], l.map((h) => [h.p.dato.slice(0, 10), h.frist, STATUS_NAVN[h.status], depAvRss(h.p.dep)?.rent, h.p.kategori, h.art, h.p.tittel, h.p.url]));

  return (
    <>
      <div className="stats kompakt">
        <Stat tall={apne.length} etikett="åpne høringer med kjent frist" hint={`I tillegg ${ukjenteNye.length} fra siste 3 måneder uten oppgitt frist`} onClick={() => setVis('apne')} />
        <Stat tall={innen(7)} etikett="frister neste 7 dager" onClick={() => setVis('kalender')} />
        <Stat tall={innen(30)} etikett="frister neste 30 dager" onClick={() => setVis('kalender')} />
        <Stat tall={nye.length} etikett="høringer publisert siste 30 dager" onClick={() => setVis('nye')} />
      </div>
      <div className="lokale-filtre">
        <Segment etikett="Vis" verdi={vis} sett={setVis} valg={[{ id: 'apne', navn: 'Åpne høringer' }, { id: 'nye', navn: 'Nylig publiserte' }, { id: 'avsluttet', navn: 'Avsluttede' }, { id: 'kalender', navn: 'Kalender' }]} />
      </div>
      <FilterRad fl={fl} felt={flere ? ['sok', 'dep', 'omrade', ...(vis === 'avsluttet' ? ['periode' as const] : [])] : ['sok', 'dep']} aar={aar} sokTekst="Lov, forskrift eller tema" ekstra={<>
        {flere && <label className="velger"><span className="eyebrow">Gjelder</span>
          <select value={f.type} onChange={(e) => sett({ type: e.target.value })}>
            <option value="">Alle typer</option>
            {['Lov', 'Forskrift', 'EU/EØS-regelverk', 'Utredning eller rapport', 'Strategi, plan eller veileder', 'Annet'].map((t) => <option key={t} value={t}>{t}</option>)}
          </select>
        </label>}
        <button className="lenkeknapp" onClick={() => setFlere(!flere)}>{flere ? 'Færre filtre' : 'Flere filtre'}</button>
      </>} />
      <Laster laster={laster} feil={feil} tekst="Henter høringene …" />
      {!laster && (
        <>
          {vis === 'apne' && (
            <>
              <Seksjon tittel={`Åpne høringer, sortert etter frist (${apne.length})`} hoyre={<CsvKnapp onClick={() => csv([...apne, ...ukjenteNye])} />}>
                {apne.length ? <HoringTabell liste={apne} oppf={oppfolging} /> : <p className="tomt">Ingen åpne høringer med frist oppgitt i kilden.</p>}
              </Seksjon>
              <Seksjon tittel={`Frist ikke oppgitt i kilden, publisert siste 3 måneder (${ukjenteNye.length})`}>
                <p className="dempet liten-tekst">Disse kan være åpne. Fristen står på høringssiden på regjeringen.no, som ikke kan hentes automatisk. Sjekk fristen i originalkilden.</p>
                <HoringTabell liste={ukjenteNye} oppf={oppfolging} />
              </Seksjon>
            </>
          )}
          {vis === 'nye' && <Seksjon tittel={`Publisert siste 30 dager (${nye.length})`} hoyre={<CsvKnapp onClick={() => csv(nye)} />}><HoringTabell liste={nye} oppf={oppfolging} /></Seksjon>}
          {vis === 'avsluttet' && (
            <Seksjon tittel={`Avsluttede høringer (${avsluttet.length})`} hoyre={<CsvKnapp onClick={() => csv(avsluttet)} />}>
              <p className="dempet liten-tekst">Høringer med passert frist, og høringer eldre enn tre måneder der fristen ikke står i kilden.</p>
              <HoringTabell liste={avsluttet} oppf={oppfolging} side={30} />
            </Seksjon>
          )}
          {vis === 'kalender' && <HoringKalender apne={apne} />}
          <OrgSok />
          <Kilde kilde="regjeringen.no, høringsstrømmene per departement (RSS)" oppdatert={data.meta.oppdatert}
            merknad={<>Datakvalitet: RSS-strømmene har ikke egen frist, så fristen leses ut av ingressen. Det gir frist for {medFrist} av {horinger.length} høringer ({siste12.filter((h) => h.frist).length} av {siste12.length} siste 12 måneder). Høringssidene på regjeringen.no stenger for automatisk henting, så frist, høringsliste og høringssvar må leses der. Pressemeldinger om en høring er koblet til høringen og telles ikke som egne høringer.</>} />
        </>
      )}
    </>
  );
}

function HoringTabell({ liste, oppf, side = 20 }: { liste: Horing[]; oppf: (h: Horing) => { t: string; u: string; d: string }[]; side?: number }) {
  const { katNavn } = useData();
  const [antall, setAntall] = useState(side);
  const [apen, setApen] = useState<string | null>(null);
  if (!liste.length) return <p className="tomt">Ingen høringer i utvalget.</p>;
  return (
    <>
      <div className="tabell-rull">
        <table className="tabell kompakt reg-horinger">
          <thead><tr><th>Høring</th><th>Departement</th><th>Politikkområde</th><th>Publisert</th><th>Høringsfrist</th><th className="tall">Dager igjen</th><th>Status</th></tr></thead>
          <tbody>
            {liste.slice(0, antall).map((h) => {
              const d = h.frist ? dagerTil(h.frist) : null;
              const dep = depAvRss(h.p.dep);
              const o = apen === h.p.id ? oppf(h) : [];
              return [
                <tr key={h.p.id} className={`klikkbar${d != null && d >= 0 && d <= 7 ? ' snart' : ''}`} onClick={() => setApen(apen === h.p.id ? null : h.p.id)} aria-expanded={apen === h.p.id}>
                  <td className="reg-h-tittel"><span>{h.p.tittel.replace(/^(Høring|Høyring)\s*[-–:]\s*/i, '')}</span><span className="dempet liten-tekst">{h.art}{h.omtale.length ? ` · ${h.omtale.length} pressemelding${h.omtale.length > 1 ? 'er' : ''}` : ''}</span></td>
                  <td>{dep ? dep.kort : ''}</td>
                  <td className="dempet">{katNavn(h.p.kategori)}</td>
                  <td>{datoKort(h.p.dato)}</td>
                  <td>{h.frist ? datoKort(h.frist) : <span className="dempet">ikke oppgitt</span>}</td>
                  <td className="tall">{d != null && d >= 0 ? d : ''}</td>
                  <td><span className={`reg-hstatus reg-hstatus-${h.status}`}>{STATUS_NAVN[h.status]}</span></td>
                </tr>,
                apen === h.p.id && (
                  <tr key={h.p.id + '-d'} className="reg-h-detalj"><td colSpan={7}>
                    {h.p.beskrivelse && <p>{forsteSetning(h.p.beskrivelse, 600)}</p>}
                    <ul className="enkel-liste liten-tekst">
                      <li><a href={h.p.url} target="_blank" rel="noreferrer">Høringen på regjeringen.no ↗</a> <span className="dempet">(høringsdokumenter, høringsliste og høringssvar)</span> <FolgKnapp art="regjering" nr={h.p.id} /></li>
                      {dep && <li>Ansvarlig: <a href={`#regjering/etater/${dep.nokkel}`}>{dep.rent}</a></li>}
                      {dokNr(`${h.p.tittel} ${h.p.beskrivelse || ''}`).map((x) => <li key={x}>Viser til {x}</li>)}
                      {h.omtale.map((q) => <li key={q.id}><span className="dempet">Pressemelding {datoKort(q.dato)}:</span> <a href={q.url} target="_blank" rel="noreferrer">{q.tittel}</a></li>)}
                      {o.map((x) => <li key={x.u}><span className="dempet">Senere sak om samme lov, {datoKort(x.d)}:</span> <a href={x.u} target={x.u.startsWith('#') ? undefined : '_blank'} rel="noreferrer">{x.t}</a></li>)}
                    </ul>
                    {o.length > 0 && <p className="dempet liten-tekst">Senere saker er koblet fordi de gjelder samme lov ({h.lov}). Det er en tematisk sammenheng, ikke en bekreftet oppfølging av denne høringen.</p>}
                  </td></tr>
                ),
              ];
            })}
          </tbody>
        </table>
      </div>
      {antall < liste.length && <button className="knapp knapp--stille vis-flere" onClick={() => setAntall(antall + side * 2)}>Se flere ({liste.length - antall} til)</button>}
    </>
  );
}

function HoringKalender({ apne }: { apne: Horing[] }) {
  const perMnd = new Map<string, Horing[]>();
  for (const h of apne) { const k = h.frist!.slice(0, 7); perMnd.set(k, [...(perMnd.get(k) || []), h]); }
  if (!perMnd.size) return <p className="tomt">Ingen kjente høringsfrister fremover. Se høringene uten oppgitt frist under «Åpne høringer».</p>;
  return (
    <Seksjon tittel="Kommende høringsfrister" hoyre={<a className="lenkeknapp" href="#oversikt/kalender">Hele den politiske kalenderen</a>}>
      {[...perMnd.entries()].sort().map(([m, l]) => (
        <section key={m} className="pa-kal-maned">
          <h3 className="pa-mnd-tittel">{new Date(`${m}-15`).toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' })}</h3>
          <ul className="pa-kal-liste">{l.map((h) => (
            <li key={h.p.id} className="pa-kal-rad pa-kal-frist">
              <span className={`kal-blokk${dagerTil(h.frist!) <= 3 ? ' snart' : ''}`}><b>{Number(h.frist!.slice(8, 10))}</b><span>{new Date(h.frist!).toLocaleDateString('nb-NO', { month: 'short' })}</span></span>
              <span><span className="pa-kal-type">Høringsfrist · {depAvRss(h.p.dep)?.kort}</span><a className="pa-kal-tittel" href={h.p.url} target="_blank" rel="noreferrer">{h.p.tittel.replace(/^(Høring|Høyring)\s*[-–:]\s*/i, '')}</a></span>
            </li>
          ))}</ul>
        </section>
      ))}
    </Seksjon>
  );
}

/** Hvilke høringer har en organisasjon deltatt i? Bygger på Stortingets komitéhøringer (innspill og deltakere). */
function OrgSok() {
  const { data } = useData();
  const { d } = useInnspillPa();
  const [sok, setSok] = useHusk('regjering/Horinger:sok', '');
  const treff = useMemo(() => {
    if (!d || sok.trim().length < 3) return [];
    const s = sok.toLowerCase();
    const ut = new Map<string, { org: string; h: { id: string; tittel: string; dato?: string; rolle: string }[] }>();
    for (const [hid, h] of Object.entries(d)) {
      const el = data.elementer.find((e) => e.id === `horing-${hid}`);
      const legg = (org: string, rolle: string, dato?: string) => {
        if (!org.toLowerCase().includes(s)) return;
        const x = ut.get(org) || { org, h: [] };
        if (!x.h.some((y) => y.id === hid)) x.h.push({ id: hid, tittel: el?.tittel || `Høring ${hid}`, dato: el?.tider?.[0]?.tid || el?.dato || dato, rolle });
        ut.set(org, x);
      };
      for (const i of h.innspill) legg(i.org, 'skriftlig innspill', i.dato);
      for (const x of h.deltakere) legg(x.org, 'muntlig deltakelse', x.tid);
    }
    return [...ut.values()].sort((a, b) => b.h.length - a.h.length).slice(0, 12);
  }, [d, sok, data.elementer]);
  return (
    <details className="pa-dekning reg-orgsok">
      <summary>Hvilke høringer har en organisasjon deltatt i?</summary>
      <p className="dempet liten-tekst">Dekker Stortingets komitéhøringer i inneværende periode. Høringssvar til departementenes høringer ligger på regjeringen.no.</p>
      <label className="velger st-sok"><span className="eyebrow">Organisasjon</span><input type="search" value={sok} placeholder="For eksempel «NHO», «LO» eller «Legeforeningen»" onChange={(e) => setSok(e.target.value)} /></label>
      {sok.trim().length >= 3 && !treff.length && <p className="tomt">Ingen treff i komitéhøringene.</p>}
      {treff.map((o) => (
        <div key={o.org} className="reg-org">
          <strong>{o.org}</strong> <span className="dempet">({o.h.length} høring{o.h.length > 1 ? 'er' : ''})</span>
          <ul className="enkel-liste liten-tekst">{o.h.sort((a, b) => String(b.dato).localeCompare(String(a.dato))).map((h) => <li key={h.id}><span className="dempet">{datoKort(h.dato)}, {h.rolle}:</span> <a href="#stortinget/horinger">{h.tittel}</a></li>)}</ul>
        </div>
      ))}
    </details>
  );
}
