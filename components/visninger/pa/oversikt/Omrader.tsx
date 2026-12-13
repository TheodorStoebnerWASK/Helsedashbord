'use client';
// WA Public Affairs › Oversikt › Politikkområder: de overordnede politikkområdene i et kompakt rutenett, og en egen
// side per område med underkategorier, saker, høringer, aktører og utvikling over tid.
import { useMemo } from 'react';
import { useData, Seksjon, Stat, PersonLenke, useUnderside } from '../../../felles';
import { Graf } from '../../../Graf';
import { maneder, mndNavn } from '@/lib/analyse';
import { SPORSMAL_TYPER, type Element } from '@/lib/types';
import type { GrafSpec } from '@/lib/graf';
import { depAvRss } from '../regjering/felles';
import { kalenderPa, KalRadKompakt } from './Kalender';
import { utvikling, UTVIKLING_NAVN, ansvarlig, kortTittel, dagerSiden, paGaTil } from './felles';
import { tilRadar, useAlleSignaler } from '../overvaking/radar/felles';

const i90 = (e: Element) => dagerSiden(e.dato) <= 90 && dagerSiden(e.dato) >= 0;
const f90 = (e: Element) => dagerSiden(e.dato) > 90 && dagerSiden(e.dato) <= 180;

function useMnd() {
  const { data } = useData();
  return useMemo(() => maneder(data.meta.perioder?.[data.meta.perioder.length - 1]?.start?.slice(0, 7) || '2025-10'), [data]);
}

export function PaOmrader() {
  const [side, setSide] = useUnderside();
  const { data } = useData();
  if (side && data.taksonomi.kategorier.some((k) => k.id === side)) return <OmradeSide id={side} tilbake={() => setSide('')} />;
  return <OmradeRutenett apne={setSide} />;
}

function OmradeRutenett({ apne }: { apne: (id: string) => void }) {
  const { data } = useData();
  const kal = useMemo(() => kalenderPa(data).filter((h) => !h.omtrentlig && new Date(h.dato).getTime() >= Date.now() - 864e5 / 2), [data]);
  const kort = useMemo(() => data.taksonomi.kategorier.map((k) => {
    const l = data.elementer.filter((e) => e.kategori === k.id);
    return {
      k,
      prosesser: l.filter((e) => e.type === 'sak' && (e.status === 'Til behandling' || e.status === 'Varslet')).length,
      horinger: kal.filter((h) => h.kategori === k.id && h.type === 'frist').length,
      nye: l.filter((e) => dagerSiden(e.dato) <= 30 && dagerSiden(e.dato) >= -1 && (utvikling(e) === 'forslag' || utvikling(e) === 'lov' || utvikling(e) === 'horing')).length,
    };
  }), [data, kal]);
  return (
    <>
      <div className="pa-omrade-rutenett">
        {kort.map(({ k, prosesser, horinger, nye }) => (
          <button key={k.id} className="pa-omrade-kort" style={{ ['--kf' as string]: k.farge }} onClick={() => apne(k.id)}>
            <span className="pa-omrade-navn">{k.navn}</span>
            <span className="pa-omrade-tall"><b>{prosesser}</b> <span className="dempet">saker til behandling</span></span>
            <span className="pa-omrade-store">{horinger} åpne innspillsfrister · {nye} nye forslag og høringer siste 30 dager</span>
          </button>
        ))}
      </div>
    </>
  );
}

function OmradeSide({ id, tilbake }: { id: string; tilbake: () => void }) {
  const { data, visTema } = useData();
  const k = data.taksonomi.kategorier.find((x) => x.id === id)!;
  const mnd = useMnd();
  const naMnd = new Date().toISOString().slice(0, 7);
  const l = useMemo(() => data.elementer.filter((e) => e.kategori === id), [data, id]);
  const saker = l.filter((e) => utvikling(e) && dagerSiden(e.dato) >= -1).sort((a, b) => (b.dato || '').localeCompare(a.dato || ''));
  const frister = useMemo(() => kalenderPa(data).filter((h) => h.kategori === id && !h.omtrentlig && new Date(h.dato).getTime() >= Date.now() - 864e5 / 2).sort((a, b) => a.dato.localeCompare(b.dato)), [data, id]);
  const under = data.taksonomi.temaer.filter((t) => t.kategori === id)
    .map((t) => ({ t, n: l.filter((e) => i90(e) && e.temaer?.includes(t.id)).length, f: l.filter((e) => f90(e) && e.temaer?.includes(t.id)).length }))
    .sort((a, b) => b.n - a.n);
  const sp = l.filter((e) => i90(e) && SPORSMAL_TYPER.includes(e.type) && e.fra);
  const aktive = [...sp.reduce((m, e) => m.set(e.fra!, (m.get(e.fra!) || 0) + 1), new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 8);
  const deper = [...l.filter((e) => i90(e) && e.type === 'regjering').reduce((m, e) => { const n = depAvRss(e.dep)?.rent; if (n) m.set(n, (m.get(n) || 0) + 1); return m; }, new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 5);
  const tidSpec: GrafSpec = {
    id: `pa-omrade-tid-${id}`, tittel: `Aktivitet over tid: ${k.navn}`, undertittel: 'Per måned. Stortinget: saker, spørsmål og høringer. Regjeringen: dokumenter på regjeringen.no', form: 'linje', enhet: 'stk',
    kategorier: mnd.map((m) => mndNavn(m) + (m === naMnd ? '*' : '')),
    serier: [
      { navn: 'Stortinget', farge: '#2F86B8', data: mnd.map((m) => l.filter((e) => e.type !== 'regjering' && (e.dato || '').startsWith(m)).length) },
      { navn: 'Regjeringen', farge: '#8A877F', data: mnd.map((m) => l.filter((e) => e.type === 'regjering' && (e.dato || '').startsWith(m)).length) },
    ],
    merknad: '* Inneværende måned er ikke ferdig.', kilde: 'Stortinget (data.stortinget.no) og regjeringen.no. Bearbeidet av Wergeland Apenes.',
  };
  const prosesser = l.filter((e) => e.type === 'sak' && (e.status === 'Til behandling' || e.status === 'Varslet'))
    .sort((a, b) => (a.frister?.avgivelsesfrist || '9').localeCompare(b.frister?.avgivelsesfrist || '9'));
  const nyeForslag = l.filter((e) => i90(e) && ((e.type === 'sak' && e.sakType === 'Lovsak' && e.status !== 'Behandlet') || (e.type === 'regjering' && (e.dokType === 'Forskrift' || (e.dokType === 'Høring' && /lov|forskrift/i.test(e.tittel))))))
    .sort((a, b) => (b.dato || '').localeCompare(a.dato || ''));
  const milepaler = frister.filter((h) => h.type === 'innstilling' || h.type === 'salen');
  const ordforere = [...prosesser.flatMap((e) => e.saksordforere || []).reduce((m, p) => m.set(p, (m.get(p) || 0) + 1), new Map<string, number>()).entries()].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const urler = useMemo(() => new Set(l.map((e) => e.url).filter((u): u is string => !!u)), [l]);
  return (
    <div className="pa-omrade-side">
      <button className="lenkeknapp tilbake" onClick={tilbake}>← Alle politikkområder</button>
      <h2 className="pa-side-tittel"><i className="prikk" style={{ background: k.farge }} /> {k.navn}</h2>
      <div className="stats kompakt">
        <Stat tall={prosesser.length} etikett="aktuelle prosesser" hint="saker til behandling eller varslet" />
        <Stat tall={nyeForslag.length} etikett="nye lov- og forskriftsforslag" hint="siste 90 dager" />
        <Stat tall={frister.filter((h) => h.type === 'frist').length} etikett="åpne innspillsfrister" onClick={() => paGaTil('oversikt/kalender', { type: 'frist' })} />
        <Stat tall={milepaler.length} etikett="kommende milepæler" hint="innstillingsfrister og behandling i salen" />
      </div>
      <div className="pa-to-kolonner">
        <Seksjon tittel="Aktuelle prosesser">
          {prosesser.length === 0 ? <p className="tomt">Ingen saker til behandling.</p> : (
            <ul className="pa-utvikling">{prosesser.slice(0, 7).map((e) => (
              <li key={e.id}><span className="pa-dato">{e.frister?.avgivelsesfrist ? new Date(e.frister.avgivelsesfrist).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }) : ''}</span>
                <span className="pa-utv-innhold"><span className="pa-utv-meta"><span className="dempet">{e.status}{e.frister?.avgivelsesfrist ? ' · innstillingsfrist' : ''}{e.komite ? ` · ${data.komiteNavn[e.komite] || e.komite}` : ''}</span></span>
                  <a href={e.url} target="_blank" rel="noreferrer" className="pa-utv-tittel">{kortTittel(e.tittel)}</a></span></li>
            ))}</ul>
          )}
        </Seksjon>
        <Seksjon tittel="Nye lov- og forskriftsforslag">
          {nyeForslag.length === 0 ? <p className="tomt">Ingen nye lov- eller forskriftsforslag siste 90 dager.</p> : (
            <ul className="pa-utvikling">{nyeForslag.slice(0, 7).map((e) => (
              <li key={e.id}><span className="pa-dato">{e.dato ? new Date(e.dato).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }) : ''}</span>
                <span className="pa-utv-innhold"><span className="pa-utv-meta"><span className="dempet">{e.dokType || e.sakType || ''} · {ansvarlig(e, data)}</span></span>
                  <a href={e.url} target="_blank" rel="noreferrer" className="pa-utv-tittel">{kortTittel(e.tittel)}</a></span></li>
            ))}</ul>
          )}
        </Seksjon>
      </div>
      <div className="pa-to-kolonner">
        <Seksjon tittel="Høringer og frister" hoyre={<button className="lenkeknapp" onClick={() => paGaTil('oversikt/kalender')}>Kalender</button>}>
          {frister.filter((h) => h.type === 'frist' || h.type === 'horing').length === 0 ? <p className="tomt">Ingen kjente frister fremover.</p> : <ul className="pa-kal-kompakt">{frister.filter((h) => h.type === 'frist' || h.type === 'horing').slice(0, 6).map((h) => <KalRadKompakt key={h.id} h={h} />)}</ul>}
        </Seksjon>
        <Seksjon tittel="Kommende milepæler">
          {milepaler.length === 0 ? <p className="tomt">Ingen kjente milepæler fremover.</p> : <ul className="pa-kal-kompakt">{milepaler.slice(0, 6).map((h) => <KalRadKompakt key={h.id} h={h} />)}</ul>}
        </Seksjon>
      </div>
      <div className="pa-to-kolonner">
        <Seksjon tittel="Beslutningstakere">
          {ordforere.length === 0 && deper.length === 0 ? <p className="tomt">Ingen kjente beslutningstakere for sakene nå.</p> : <>
            {ordforere.length > 0 && <><p className="eyebrow">Saksordførere i sakene til behandling</p><ol className="toppliste">{ordforere.map(([p, n]) => <li key={p}><PersonLenke id={p} /><span className="tall">{n}</span></li>)}</ol></>}
            {deper.length > 0 && <><p className="eyebrow">Ansvarlige departementer</p><ol className="toppliste">{deper.map(([n, a]) => <li key={n}><span>{n}</span><span className="tall">{a}</span></li>)}</ol></>}
          </>}
        </Seksjon>
        <OmradeSignaler urler={urler} />
      </div>
      <details className="pa-omrade-mer"><summary>Saker, underkategorier, aktivitet og graf</summary>
      <div className="pa-to-kolonner">
        <Seksjon tittel="Relevante saker" hoyre={<button className="lenkeknapp" onClick={() => paGaTil('oversikt/endringer', { periode: '90', store: false, kat: id })}>Se alle</button>}>
          {saker.length === 0 ? <p className="tomt">Ingen saker i perioden.</p> : (
            <ul className="pa-utvikling">
              {saker.slice(0, 7).map((e) => (
                <li key={e.id}>
                  <span className="pa-dato">{e.dato ? new Date(e.dato).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }) : ''}</span>
                  <span className="pa-utv-innhold">
                    <span className="pa-utv-meta"><span className={`utv-merke utv-${utvikling(e)}`}>{UTVIKLING_NAVN[utvikling(e)!]}</span><span className="dempet">{ansvarlig(e, data)}</span></span>
                    <a href={e.url} target="_blank" rel="noreferrer" className="pa-utv-tittel">{kortTittel(e.tittel)}</a>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </Seksjon>
        <Seksjon tittel="Høringer og frister" hoyre={<button className="lenkeknapp" onClick={() => paGaTil('oversikt/kalender')}>Kalender</button>}>
          {frister.length === 0 ? <p className="tomt">Ingen kjente frister fremover.</p> : <ul className="pa-kal-kompakt">{frister.slice(0, 6).map((h) => <KalRadKompakt key={h.id} h={h} />)}</ul>}
        </Seksjon>
      </div>
      <div className="pa-tre-kolonner">
        <Seksjon tittel="Underkategorier">
          <ul className="pa-underkat">
            {under.filter((u) => u.n || u.f).map(({ t, n, f }) => (
              <li key={t.id}><button className="lenkeknapp" onClick={() => visTema(t.id)}>{t.navn}</button><span className="tall">{n}</span><span className="dempet liten-tekst">{f ? `${n - f > 0 ? '+' : ''}${n - f}` : ''}</span></li>
            ))}
          </ul>
          <p className="dempet liten-tekst">Siste 90 dager, og endring fra perioden før.</p>
        </Seksjon>
        <Seksjon tittel="Mest aktive representanter">
          {aktive.length === 0 ? <p className="tomt">Ingen spørsmål siste 90 dager.</p> : (
            <ol className="toppliste">{aktive.map(([p, n]) => <li key={p}><PersonLenke id={p} /><span className="tall">{n}</span></li>)}</ol>
          )}
          <p className="dempet liten-tekst">Antall spørsmål til regjeringen siste 90 dager.</p>
        </Seksjon>
        <Seksjon tittel="Departementer">
          {deper.length === 0 ? <p className="tomt">Ingen dokumenter siste 90 dager.</p> : (
            <ol className="toppliste">{deper.map(([n, a]) => <li key={n}><span>{n}</span><span className="tall">{a}</span></li>)}</ol>
          )}
          <p className="dempet liten-tekst">Dokumenter på regjeringen.no om området siste 90 dager.</p>
        </Seksjon>
      </div>
      <Graf spec={tidSpec} />
      </details>
    </div>
  );
}

/** Signaler fra Overvåking i dokumenter som hører til politikkområdet. Bare signaler som har passert kontekstkontrollene. */
function OmradeSignaler({ urler }: { urler: Set<string> }) {
  const r = useAlleSignaler();
  const liste = useMemo(() => {
    if (!r) return [];
    const sett = new Set<string>();
    return r.filter((s) => s.niva !== 'ratreff' && !s.hist && !s.budsjett && !s.avvist && s.dokUrl && urler.has(s.dokUrl))
      .sort((a, b) => (b.dato || b.funnet).localeCompare(a.dato || a.funnet))
      .filter((s) => { const k = s.prosess || s.dok; if (sett.has(k)) return false; sett.add(k); return true; }).slice(0, 5);
  }, [r, urler]);
  return (
    <Seksjon tittel="Signaler fra Overvåking" hoyre={<a className="lenkeknapp" href="#kunder/ovsignaler">Overvåking</a>}>
      {!r ? <p className="tomt"><span className="spinner" /> Henter …</p> : liste.length === 0 ? <p className="tomt">Ingen politiske signaler i dokumentene på området.</p> : (
        <ul className="pa-funn">{liste.map((s) => (
          <li key={s.id}><span className="pa-dato">{s.dato ? new Date(s.dato).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short' }) : ''}</span>
            <span><button className="lenkeknapp pa-funn-tittel" onClick={() => tilRadar('ovsignaler', { id: s.id })}>{s.tittel}</button>
              <span className="dempet liten-tekst pa-funn-meta">{s.aktor}{s.analysert ? '' : ' · ikke analysert'}</span></span></li>
        ))}</ul>
      )}
    </Seksjon>
  );
}
