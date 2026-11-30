'use client';
// Selskapsrapport på A4: alt WA Helse vet om ett selskap, klar til å lagres som PDF før et møte.
import { useEffect, useMemo, useState } from 'react';
import { useLat } from './visninger/Innspill';
import { useNyheter } from './visninger/Nyheter';
import { useKunder, STATUS_NAVN, iso } from './visninger/kunder';
import { analyserSelskap, FASER, mill, mndSiden, sokenavn } from '@/lib/selskapsanalyse';
import { BLA_STATUS_FORKLARING } from '@/lib/kundesignal';
import { lagOrdRegex, treffI } from '@/lib/ord';
import { sykdomsomrader, politikkOmOmrader } from '@/lib/sykdom';
import { datoKort } from '@/lib/analyse';
import type { AccessData, Data, MarkedData } from '@/lib/types';

const TYPE_NAVN: Record<string, string> = { skriftlig: 'Skriftlig spørsmål', muntlig: 'Spørretimen', interpellasjon: 'Interpellasjon', sak: 'Sak på Stortinget', horing: 'Høring', regjering: 'Regjeringen' };

export function Rapport() {
  const [nokkel, setNokkel] = useState('');
  useEffect(() => { setNokkel(new URLSearchParams(location.search).get('selskap') || ''); }, []);
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: acc } = useLat<AccessData>('/api/access');
  const { data: data } = useLat<Data>('/api/data');
  const { liste: nyheter, lastet: nyheterLastet } = useNyheter();
  const { data: kunder } = useKunder();
  const s = marked?.selskaper.find((x) => x.nokkel === nokkel);

  const r = useMemo(() => (s && acc ? analyserSelskap(s, acc, { nyheter, marked: marked! }) : null), [s, acc, nyheter, marked]);
  const politikk = useMemo(() => {
    if (!r || !data) return [];
    const rx = lagOrdRegex(r.ord);
    const fra = new Date(Date.now() - 2 * 365 * 86400000).toISOString().slice(0, 10);
    return data.elementer.filter((e) => (e.dato || '') >= fra && treffI(`${e.tittel} ${e.fullTittel || ''} ${e.beskrivelse || ''}`, rx).length)
      .sort((a, b) => (b.dato || '').localeCompare(a.dato || '')).slice(0, 12);
  }, [r, data]);
  // Politikere nevner sjelden legemiddelnavnet: finn også spørsmål og saker om de samme sykdommene
  const omrader = useMemo(() => (r ? sykdomsomrader(r) : []), [r]);
  const omradePolitikk = useMemo(() => {
    if (!data || !omrader.length) return { liste: [], totalt: 0 };
    const fra = new Date(Date.now() - 2 * 365 * 86400000).toISOString().slice(0, 10);
    return politikkOmOmrader(data.elementer, omrader, fra, new Set(politikk.map((e) => e.id)));
  }, [data, omrader, politikk]);

  const klar = !!(s && r && data && nyheterLastet && kunder);
  useEffect(() => { if (klar && s) document.title = `${sokenavn(s)} · selskapsrapport WA Helse ${iso(new Date())}`; }, [klar, s]);

  if (marked && !s) return <p className="laster">Fant ikke selskapet. Åpne rapporten fra kundekortet eller Selskapsradaren.</p>;
  if (!klar || !s || !r) return <p className="laster"><span className="spinner" /> Lager rapporten …</p>;

  const k = kunder?.aktivert ? kunder.kunder[s.nokkel] : undefined;
  const idag = iso(new Date());
  const rs = [...(s.regnskap || [])].sort((a, b) => b.aar - a.aar);
  const na = rs[0], forrige = rs[1];
  const vekst = na?.omsetning && forrige?.omsetning ? Math.round((100 * (na.omsetning - forrige.omsetning)) / forrige.omsetning) : null;
  const toAar = new Date(Date.now() - 2 * 365 * 86400000).toISOString().slice(0, 10);
  const vurdering = r.metoder.filter((x) => x.fase === 'vurdering');
  const besluttet = r.metoder.filter((x) => (x.fase === 'innfort' || x.fase === 'ikke-innfort') && x.dato >= toAar);
  const fargeAv = (f: string) => FASER.find((x) => x.id === f)!;
  const neste = (k?.moter || []).filter((m) => m.dato >= idag).slice(0, 3);
  const sektor = marked!.sektorer.find((x) => x.id === s.sektor)?.navn;
  const bransje = s.bransje?.replace(/^[\d.]+\s*/, '');
  const po = new Map<string, number>();
  for (const x of r.pipeline) if (x.omrade !== 'Annet') po.set(x.omrade, (po.get(x.omrade) || 0) + 1);
  const pipelineOmr = [...po].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([o]) => o);

  return (
    <div className="rapport">
      <div className="rapport-verktoy">
        <button className="knapp" onClick={() => window.print()}>Lagre som PDF</button>
        <span className="dempet liten-tekst">Velg «Lagre som PDF» som skriver i utskriftsvinduet.</span>
        <a className="lenkeknapp" href="/#kunder/kundekort">Tilbake til dashbordet</a>
      </div>

      <header className="rapport-hode">
        <img src="/wa-logo.svg" alt="Wergeland/Apenes" width={240} height={16} />
        <span>WA Helse · Selskapsrapport · {datoKort(idag)}</span>
      </header>

      <section className="rapport-tittel">
        {s.logo && <img className="logo" src={s.logo} alt="" />}
        <div>
          <p className="eyebrow">{sektor}</p>
          <h1>{s.navn}{k?.status && <span className="rapport-status"> · {STATUS_NAVN[k.status]}</span>}</h1>
          <p>
            {s.ansatte != null && <>{s.ansatte.toLocaleString('nb-NO')} ansatte i Norge · </>}
            {na?.omsetning != null && <>omsetning {mill(na.omsetning, na.valuta)!.toLocaleString('nb-NO')} mill. kr i {na.aar}</>}
            {vekst != null && <> ({vekst >= 0 ? '+' : ''}{vekst} % fra {forrige.aar})</>}
            {s.orgnr && <> · org.nr. {s.orgnr}</>}
          </p>
        </div>
      </section>

      <section className="rapport-om">
        <h2>Om selskapet</h2>
        <dl>
          {s.formaal && <><dt>Virksomhet</dt><dd>{s.formaal.charAt(0).toUpperCase() + s.formaal.slice(1)}{/[.!]$/.test(s.formaal) ? '' : '.'} <span className="dempet">(formål i Brønnøysundregistrene)</span></dd></>}
          <dt>Felt</dt>
          <dd>{sektor}{bransje ? `. ${bransje}` : ''}{s.sponsor && !s.navn.toLowerCase().includes(s.sponsor.toLowerCase()) ? `. Norsk del av ${s.sponsor}` : ''}.</dd>
          {omrader.length > 0 && <><dt>Terapiområder</dt><dd>{omrader.map((o) => `${o.navn}${o.antall > 1 ? ` (${o.antall})` : ''}`).join(', ')}<span className="dempet"> · antall legemidler, metoder og studier</span></dd></>}
          {r.merker.length > 0 && <><dt>Legemidler i EU</dt><dd>{r.merker.slice(0, 12).join(', ')}{r.merker.length > 12 ? ` og ${r.merker.length - 12} til` : ''}</dd></>}
          {r.metoder.length > 0 && <><dt>I Nye metoder</dt><dd>{r.metoder.length} metoder totalt, {vurdering.length} under vurdering nå. Siste: {r.metoder[0].navn} ({fargeAv(r.metoder[0].fase).navn.toLowerCase()}, {datoKort(r.metoder[0].dato)})</dd></>}
          {r.pipeline.length > 0 && <><dt>Pipeline</dt><dd>{r.pipeline.length} fase 3-studier{r.pipeline.filter((x) => x.norge).length ? `, ${r.pipeline.filter((x) => x.norge).length} med norske sentre` : ''}{pipelineOmr.length ? `. Mest innen ${pipelineOmr.join(', ').toLowerCase()}` : ''}</dd></>}
          <dt>Selskapet</dt>
          <dd>{[s.offisieltNavn, s.kommune && `${s.kommune.charAt(0)}${s.kommune.slice(1).toLowerCase()}`, s.stiftet && `stiftet ${s.stiftet.slice(0, 4)}`, (s.hjemmeside || s.domene)?.replace(/^https?:\/\//, '')].filter(Boolean).join(' · ')}</dd>
        </dl>
      </section>

      <div className="rapport-tall">
        <div><b>{vurdering.length}</b>under vurdering i Nye metoder</div>
        <div><b>{besluttet.filter((x) => x.fase === 'innfort').length}</b>innført siste to år</div>
        <div><b>{besluttet.filter((x) => x.fase === 'ikke-innfort').length}</b>ikke innført siste to år</div>
        <div><b>{r.bla.saker.filter((b) => !b.avsluttet).length}</b>blåreseptsaker hos DMP</div>
        <div><b>{r.snart.length}</b>fase 3-resultater neste 12 mnd.</div>
      </div>

      {k && (k.ansvarlig || k.kontakt || neste.length || k.notater.length) ? (
        <section>
          <h2>Relasjonen</h2>
          <p>{k.ansvarlig && <>Ansvarlig hos WA: <b>{k.ansvarlig}</b>. </>}{k.kontakt && <>Kontakt hos selskapet: <b>{k.kontakt}</b>.</>}</p>
          {neste.length > 0 && <ul>{neste.map((m) => <li key={m.id}>Møte {datoKort(m.dato)}{m.tid ? ` kl. ${m.tid}` : ''}: {m.tema}{m.deltakere ? ` (${m.deltakere})` : ''}</li>)}</ul>}
          {k.notater.length > 0 && <><h3>Siste notater</h3><ul>{k.notater.slice(0, 4).map((n) => <li key={n.id}><span className="dempet">{datoKort(n.dato)}, {n.av}:</span> {n.tekst}</li>)}</ul></>}
        </section>
      ) : null}

      <section>
        <h2>Anledninger til kontakt</h2>
        {r.anl.length === 0 ? <p className="dempet">Ingen åpenbare anledninger akkurat nå.</p> : (
          <ul className="rapport-anl">{r.anl.slice(0, 8).map((a, i) => <li key={i} style={{ ['--af' as string]: a.farge }}><span className="anledning-type">{a.type}</span> <b>{a.navn}</b> {a.tekst}</li>)}</ul>
        )}
      </section>

      <section>
        <h2>Tilgang i Norge: Nye metoder</h2>
        {vurdering.length === 0 && besluttet.length === 0 ? <p className="dempet">Ingen metoder under vurdering eller besluttet siste to år.</p> : (
          <table>
            <thead><tr><th>Status</th><th>Legemiddel</th><th>Indikasjon</th><th>Dato</th></tr></thead>
            <tbody>{[...vurdering, ...besluttet].map((x) => (
              <tr key={x.id}>
                <td style={{ color: fargeAv(x.fase).farge, fontWeight: 600 }}>{fargeAv(x.fase).navn}</td>
                <td><b>{x.navn}</b><br /><span className="dempet">{x.id}</span></td>
                <td>{x.indikasjon.slice(0, 140)}{x.indikasjon.length > 140 ? ' …' : ''}</td>
                <td>{datoKort(x.dato)}{x.fase === 'vurdering' && x.bestilt ? <><br /><span className="dempet">bestilt for {mndSiden(x.bestilt)} mnd. siden</span></> : null}</td>
              </tr>
            ))}</tbody>
          </table>
        )}
        {r.nesteMote && <p className="dempet">Neste møte i Beslutningsforum: {datoKort(r.nesteMote)}.</p>}
      </section>

      {(r.bla.saker.length > 0 || r.bla.vurderinger.length > 0) && (
        <section>
          <h2>Blå resept (DMP)</h2>
          <ul>
            {r.bla.saker.map((b, i) => <li key={i}><b>{b.preparat}</b> ({b.sykdom?.toLowerCase()}): {b.status}{BLA_STATUS_FORKLARING[b.status || ''] ? `, ${BLA_STATUS_FORKLARING[b.status || ''].toLowerCase()}` : ''}{b.dager ? `, ${b.dager} dager hos DMP` : ''}{b.avsluttet ? `, avsluttet ${datoKort(b.avsluttet)}` : ''}.</li>)}
            {r.bla.vurderinger.slice(0, 5).map((v, i) => <li key={'v' + i}>{v.aar}: {v.produkt}, {v.indikasjon}{v.kommentar ? ` (${v.kommentar})` : ''}</li>)}
          </ul>
        </section>
      )}

      {r.pipeline.length > 0 && (
        <section>
          <h2>Pipeline: fase 3-studier nærmest markedet</h2>
          <table>
            <thead><tr><th>Legemiddel</th><th>Sykdom</th><th>Veien til Norge</th></tr></thead>
            <tbody>{r.pipeline.slice(0, 8).map((x) => (
              <tr key={x.id}><td><b>{x.legemiddel[0] || x.id}</b>{x.norge ? ' (norske sentre)' : ''}</td><td>{x.tilstand.slice(0, 2).join(', ')}</td><td>{x.veien.tekst}</td></tr>
            ))}</tbody>
          </table>
        </section>
      )}

      <section>
        <h2>Politikk: Stortinget og regjeringen siste to år</h2>
        <h3>Nevner selskapet eller legemidlene</h3>
        {politikk.length === 0 ? <p className="dempet">Ingen saker, spørsmål eller høringer nevner selskapet eller legemidlene ved navn. Det er vanlig: politikerne spør heller om sykdommen.</p> : (
          <ul>{politikk.map((e) => <li key={e.id}><span className="dempet">{datoKort(e.dato)} · {TYPE_NAVN[e.type] || e.type}:</span> {e.url ? <a href={e.url}>{e.tittel}</a> : e.tittel}</li>)}</ul>
        )}
        {omrader.length > 0 && (
          <>
            <h3>Om de samme sykdomsområdene: {omrader.map((o) => o.navn.toLowerCase()).join(', ')}</h3>
            {omradePolitikk.liste.length === 0 ? <p className="dempet">Ingen spørsmål, saker eller høringer om disse sykdomsområdene de siste to årene.</p> : (
              <>
                <ul>{omradePolitikk.liste.map(({ e, omrade }) => (
                  <li key={e.id}>
                    <span className="dempet">{datoKort(e.dato)} · {TYPE_NAVN[e.type] || e.type}{e.fra && data?.personer[e.fra] ? ` fra ${data.personer[e.fra].navn}${data.personer[e.fra].parti ? ` (${data.personer[e.fra].parti})` : ''}` : ''} · <b>{omrade}</b>:</span> {e.url ? <a href={e.url}>{e.tittel}</a> : e.tittel}
                  </li>
                ))}</ul>
                <p className="dempet liten-tekst">Viser {omradePolitikk.liste.length} av {omradePolitikk.totalt} treff. Sykdomsområdene er hentet fra selskapets metoder i Nye metoder, EMA, blå resept og studier.</p>
              </>
            )}
          </>
        )}
      </section>

      <section>
        <h2>I mediene</h2>
        {r.omtale.length === 0 ? <p className="dempet">Ingen treff i nyhetsstrømmen.</p> : (
          <ul>{r.omtale.slice(0, 8).map((n) => <li key={n.url}><span className="dempet">{datoKort(n.d)}:</span> <a href={n.url}>{n.t}</a></li>)}</ul>
        )}
      </section>

      {r.konk.length > 0 && (
        <section>
          <h2>Konkurrenter i samme terapiområder</h2>
          <p>{r.konk.map((x) => `${x.selskap.navn} (${x.felles.slice(0, 2).map((f) => f.omrade.toLowerCase()).join(', ')})`).join(' · ')}</p>
        </section>
      )}

      <footer className="rapport-bunn">
        Kilder: Nye metoder, DMP, EMA, ClinicalTrials.gov, Stortinget, regjeringen.no, Brønnøysundregistrene og nyhetskilder. Søk på «{sokenavn(s)}»{r.merker.length ? ` og legemiddelnavnene ${r.merker.slice(0, 8).join(', ')}` : ''}. Laget automatisk av WA Helse {datoKort(idag)}. Sjekk detaljene før bruk.
      </footer>
    </div>
  );
}
