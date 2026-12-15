'use client';
// Sammendrag for Stortinget: kort inngangsside med sammensetning, nøkkeltall, neste i salen, innstillingsfrister,
// høringer, nye forslag og siste vedtak. Spørsmål, trender og aktivitetsstatistikk ligger i egne faner.
import { useMemo } from 'react';
import { useData, Seksjon, PartiMerke } from '../../../felles';
import { Halvsirkel } from '../Halvsirkel';
import { ByggFlertall } from '../ByggFlertall';
import { FristLinje } from '../FristLinje';
import { PARTIER, PARTI_REKKEFOLGE, partiFarge, partiLogo } from '@/lib/parti';
import type { Element } from '@/lib/types';
import { datoKort, datoTid } from '@/lib/analyse';
import { dagerTil } from './felles';

const DAG = 864e5;
const nyDato = (e: Element) => e.frister?.sendt || e.dato || '';

export function StortingSammendrag() {
  const { data, filtrert } = useData();
  const na = new Date().toISOString();
  const iDag = na.slice(0, 10);
  const seter = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of Object.values(data.personer)) if (p.aktiv && !p.vara && p.parti) m[p.parti] = (m[p.parti] || 0) + 1;
    return m;
  }, [data]);
  const regjering = new Set((data.hod?.personer || []).filter((p) => p.statsraad && p.parti).map((p) => (p.parti === 'Ap' ? 'A' : p.parti!)));
  const regSeter = [...regjering].reduce((a, p) => a + (seter[p] || 0), 0);
  const partier = PARTI_REKKEFOLGE.filter((p) => seter[p]);
  const sum = partier.reduce((a, p) => a + seter[p], 0);

  const salen = (data.kalender?.salen || []).filter((x) => x.dato.slice(0, 10) >= iDag && x.tekst !== 'Referat');
  const salenDager = [...new Set(salen.map((x) => x.dato.slice(0, 10)))].sort().slice(0, 3);
  const saker = filtrert.filter((e) => e.type === 'sak');
  const tilBeh = saker.filter((e) => e.status === 'Til behandling' || e.status === 'Varslet');
  const medFrist = tilBeh.filter((e) => (e.frister?.avgivelsesfrist || '') >= iDag).sort((a, b) => a.frister!.avgivelsesfrist!.localeCompare(b.frister!.avgivelsesfrist!));
  const horinger = filtrert.filter((e) => e.type === 'horing');
  const kommende = horinger.map((h) => ({ h, t: [h.frist, ...(h.tider || []).map((x) => x.tid)].filter((x): x is string => !!x && x >= na).sort()[0] })).filter((x) => x.t).sort((a, b) => a.t.localeCompare(b.t));
  const nye = saker.filter((e) => ['Representantforslag', 'Proposisjon', 'Melding'].includes(e.dokType || '') && nyDato(e) >= new Date(Date.now() - 30 * DAG).toISOString().slice(0, 10)).sort((a, b) => nyDato(b).localeCompare(nyDato(a)));
  // Siste vedtak: saker med personlige voteringer, nyeste først
  const vedtak = useMemo(() => {
    const m = new Map<number, { t: string; v: number; f: number; n: number }>();
    for (const v of data.voteringer || []) {
      const x = m.get(v.s) || { t: '', v: 0, f: 0, n: 0 };
      if (String(v.t) > x.t) x.t = String(v.t);
      x.n++; if (v.v === 1) x.v++; if (v.v === 0) x.f++;
      m.set(v.s, x);
    }
    return [...m.entries()].sort((a, b) => b[1].t.localeCompare(a[1].t)).slice(0, 5);
  }, [data]);

  const alle = (href: string, t = 'Se alle') => <a className="lenkeknapp" href={href}>{t}</a>;
  const kort = (t: string, n = 140) => (t.length > n ? `${t.slice(0, n - 2)} …` : t);
  const forsteDag = salenDager[0];
  const iSalen = forsteDag ? salen.filter((x) => x.dato.slice(0, 10) === forsteDag) : [];
  return (
    <>
      <section className="st-hero">
        <div className="st-hero-sirkel">
          <Halvsirkel partier={partier.map((p) => ({ id: p, n: seter[p] }))} farge={partiFarge} navn={(p) => PARTIER[p]?.navn || p} />
          <p className="dempet liten-tekst st-hero-merknad">{regSeter < 85 ? `Regjeringen trenger ${85 - regSeter} mandater fra andre partier.` : 'Regjeringen har flertall.'}</p>
        </div>
        <div className="st-hero-tekst">
          <span className="eyebrow">Stortinget 2025–2029</span>
          <h2 className="st-hero-tittel">{regSeter} av {sum} mandater bak regjeringen</h2>
          <ul className="st-partiliste">
            {partier.map((p) => { const l = partiLogo(p); return (
              <li key={p} className={regjering.has(p) ? 'reg' : undefined}>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <span className="st-parti-logo">{l ? <img src={l.src} alt="" /> : <PartiMerke parti={p} />}</span>
                <span className="st-parti-navn">{PARTIER[p]?.navn}{regjering.has(p) && <em> regjering</em>}</span>
                <span className="st-parti-stolpe"><i style={{ width: `${(seter[p] / Math.max(...partier.map((x) => seter[x]))) * 100}%`, background: partiFarge(p) }} /></span>
                <b>{seter[p]}</b>
              </li>); })}
          </ul>
          <div className="st-hero-lenker">
            <a href="#stortinget/saker"><b>{tilBeh.length}</b> saker til behandling</a>
            <a href="#stortinget/horinger"><b>{kommende.length}</b> høringer og frister</a>
            <a href="#stortinget/saker"><b>{nye.length}</b> nye forslag siste 30 dager</a>
          </div>
          <details className="bf-apne"><summary>Bygg et flertall</summary><ByggFlertall mandater={seter} start={[...regjering]} kompakt /></details>
        </div>
      </section>
      <div className="rutenett-2 st-kort">
        <Seksjon tittel={forsteDag ? `I salen ${datoKort(forsteDag)}` : 'I salen'} hoyre={alle('#oversikt/kalender', 'Kalender')}>
          {iSalen.length ? <ul className="kalender">{iSalen.slice(0, 5).map((x, i) => <li key={i}><time>{x.dato.slice(11, 16) || ''}</time>{x.sakId ? <a href={`#stortinget/saker/sak-${x.sakId}`}>{kort(x.tekst)}</a> : <span>{kort(x.tekst)}</span>}{x.komite ? <span className="dempet liten-tekst">{data.komiteNavn[x.komite]}</span> : null}</li>)}</ul> : <p className="tomt">Dagsorden for neste møte er ikke publisert.</p>}
          {iSalen.length > 5 ? <p className="dempet liten-tekst">{iSalen.length - 5} saker til denne dagen.</p> : null}
        </Seksjon>
        <Seksjon tittel="Innstillingsfrister" hoyre={alle('#stortinget/saker')}>
          {medFrist.length ? <ul className="kalender">{medFrist.slice(0, 5).map((e) => <li key={e.id}><span className="st-rad-topp"><time className={dagerTil(e.frister?.avgivelsesfrist) <= 7 ? 'haster' : ''}>{datoKort(e.frister?.avgivelsesfrist)}</time><FristLinje til={e.frister!.avgivelsesfrist!} etikett="Frist" /></span><a href={`#stortinget/saker/${e.id}`}>{kort(e.tittel)}</a><span className="dempet liten-tekst">{data.komiteNavn[e.komite || '']}</span></li>)}</ul> : <p className="tomt">Ingen kommende frister.</p>}
        </Seksjon>
      </div>
      <div className="rutenett-2 st-kort">
        <Seksjon tittel="Høringer og innspillsfrister" hoyre={alle('#stortinget/horinger')}>
          {kommende.length ? <ul className="kalender">{kommende.slice(0, 5).map(({ h, t }) => <li key={h.id}><span className="st-rad-topp"><time className={dagerTil(t) <= 7 ? 'haster' : ''}>{h.frist === t ? 'Frist ' : ''}{datoTid(t)}</time><FristLinje til={t} etikett={h.frist === t ? 'Frist' : 'Høring'} /></span><a href={h.url} target="_blank" rel="noreferrer">{kort(h.tittel)}</a><span className="dempet liten-tekst">{data.komiteNavn[h.komite || '']}</span></li>)}</ul> : <p className="tomt">Ingen kommende høringer.</p>}
        </Seksjon>
        <Seksjon tittel="Nye forslag" hoyre={alle('#stortinget/saker')}>
          {nye.length ? <ul className="kalender">{nye.slice(0, 5).map((e) => <li key={e.id}><time>{datoKort(nyDato(e))}</time><a href={`#stortinget/saker/${e.id}`}>{kort(e.tittel)}</a><span className="dempet liten-tekst st-forslag-meta">{e.dokType}{e.forslagstillere?.length ? <> · {[...new Set(e.forslagstillere.map((x) => data.personer[x]?.parti).filter(Boolean))].map((p) => <PartiMerke key={p} parti={p} />)}</> : ''}</span></li>)}</ul> : <p className="tomt">Ingen nye forslag siste 30 dager.</p>}
        </Seksjon>
      </div>
      <div className="st-kort st-kort--en"><Seksjon tittel="Siste vedtak" hoyre={alle('#stortinget/saker')}>
        {vedtak.length ? <ul className="kalender">{vedtak.map(([s, x]) => <li key={s}><time>{datoKort(x.t)}</time><a href={`#stortinget/saker/sak-${s}`}>{kort(data.voteringSaker?.[s]?.tittel || '')}</a><span className="dempet liten-tekst st-vedtak-meta">{x.v + x.f ? <><span className="st-vedtak-stolpe"><i className="ja" style={{ flex: x.v }} /><i className="nei" style={{ flex: x.f }} /></span>{x.v} vedtatt, {x.f} forkastet</> : `${x.n} voteringer`}</span></li>)}</ul> : <p className="tomt">Ingen voteringer registrert.</p>}
      </Seksjon></div>
    </>
  );
}
