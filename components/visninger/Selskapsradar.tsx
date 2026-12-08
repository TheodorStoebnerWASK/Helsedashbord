'use client';
import { useSendt } from '../GlobalSok';
import { useEffect, useMemo, useState } from 'react';
import { Seksjon, Stat } from '../felles';
import { Graf } from '../Graf';
import { useLat } from './Innspill';
import { Overvaking } from './Overvaking';
import { useNyheter } from './Nyheter';
import { datoKort } from '@/lib/analyse';
import { OMRADE_REKKEFOLGE } from '@/lib/studier';
import { analyserSelskap, FASER, mill, mndSiden, sokenavn, type Fase } from '@/lib/selskapsanalyse';
import type { AccessData, MarkedData, Metode, Overvakingsliste, Selskap } from '@/lib/types';
import type { GrafSpec } from '@/lib/graf';
import { BLA_STATUS_FORKLARING } from '@/lib/kundesignal';
import { useKunder, STATUS_NAVN, STATUS_FARGE, iso } from './kunder';
import { apneKundekort } from './KundeOversikt';

const LAGRE = 'selskapsradar-ekstra';

/**
 * Kundeprofil: velg et selskap og få alt samlet: nøkkeltall, anledninger til kontakt, tidslinje,
 * metodene i Nye metoder som en tavle, pipeline og omtale i politikken og mediene.
 */
export function Selskapsradar({ fast }: { fast?: string } = {}) {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: acc } = useLat<AccessData>('/api/access');
  const { liste: nyheter } = useNyheter();
  const [valgt, setValgt] = useState('');
  const [ekstra, setEkstra] = useState('');
  const [visAlleMetoder, setVisAlleMetoder] = useState(false);
  const [visAllePipeline, setVisAllePipeline] = useState(false);
  const [visAlleHendelser, setVisAlleHendelser] = useState(false);

  const selskaper = useMemo(() => [...(marked?.selskaper || [])].sort((a, b) => a.navn.localeCompare(b.navn, 'nb')), [marked]);
  const s = selskaper.find((x) => x.nokkel === valgt);
  const { data: kunder } = useKunder();
  // Fra kundeoversikten: åpne profilen til selskapet som ble klikket
  useSendt('kunde-valgt', (v) => { if (!fast) setValgt(v); });
  // Innebygd i selskapsprofilen: ett fast selskap, uten egen velger og eget hode
  useEffect(() => { if (fast) setValgt(fast); }, [fast]);
  useEffect(() => { if (!fast && !valgt && selskaper.length) setValgt((v) => v || selskaper.find((x) => /^roche norge/i.test(x.navn))?.nokkel || selskaper[0].nokkel); }, [selskaper, valgt]);
  useEffect(() => {
    if (!valgt) return;
    setVisAlleMetoder(false); setVisAllePipeline(false); setVisAlleHendelser(false);
    try { setEkstra(JSON.parse(localStorage.getItem(LAGRE) || '{}')[valgt] || ''); } catch { setEkstra(''); }
  }, [valgt]);
  const lagreEkstra = (v: string) => {
    setEkstra(v);
    try { const m = JSON.parse(localStorage.getItem(LAGRE) || '{}'); m[valgt] = v; localStorage.setItem(LAGRE, JSON.stringify(m)); } catch { /* ikke kritisk */ }
  };

  const r = useMemo(() => {
    if (!s || !acc) return null;
    const a = analyserSelskap(s, acc, { nyheter, marked: marked || undefined, ekstra });
    const liste: Overvakingsliste = { id: `selskap-${s.nokkel}`, navn: s.navn, ord: a.ord };
    return { ...a, liste };
  }, [s, acc, ekstra, nyheter, marked]);

  const grafer = useMemo(() => {
    if (!s || !r) return [];
    const ut: GrafSpec[] = [];
    const omr = OMRADE_REKKEFOLGE.filter((o) => r.pipeline.some((x) => x.omrade === o) || r.metoder.some((x) => x.omrade === o));
    if (omr.length) ut.push({
      id: `kunde-omrade-${s.nokkel}`, tittel: 'Terapiområder', undertittel: 'Metoder i Nye metoder og pågående fase 3-studier', form: 'liggende', enhet: 'stk',
      kilde: 'Kilde: Nye metoder, ClinicalTrials.gov. Gruppert av Wergeland Apenes.',
      kategorier: omr, serier: [
        { navn: 'Metoder i Nye metoder', farge: '#2E9E6E', data: omr.map((o) => r.metoder.filter((x) => x.omrade === o).length) },
        { navn: 'Fase 3-studier', farge: '#2F86B8', data: omr.map((o) => r.pipeline.filter((x) => x.omrade === o).length) },
      ],
    });
    const rs = [...(s.regnskap || [])].sort((a, b) => a.aar - b.aar);
    if (rs.length) ut.push({
      id: `kunde-okonomi-${s.nokkel}`, tittel: 'Økonomi i Norge', undertittel: 'Millioner kroner', form: 'stolpe', enhet: 'mill. kr',
      kilde: 'Kilde: Brønnøysundregistrene (Regnskapsregisteret). Bearbeidet av Wergeland Apenes.',
      kategorier: rs.map((x) => String(x.aar)), serier: [
        { navn: 'Omsetning', farge: '#2F86B8', data: rs.map((x) => mill(x.omsetning, x.valuta) ?? 0) },
        { navn: 'Årsresultat', farge: '#DDA21A', data: rs.map((x) => mill(x.resultat, x.valuta) ?? 0) },
      ],
    });
    return ut;
  }, [s, r]);

  if (!marked || !acc) return <p className="laster"><span className="spinner" /> Laster selskaper …</p>;
  const reg = s?.regnskap || [];
  const [na, forrige] = reg;
  const vekst = na?.omsetning && forrige?.omsetning ? Math.round((100 * (na.omsetning - forrige.omsetning)) / forrige.omsetning) : null;
  const telle = (f: Fase) => r?.metoder.filter((x) => x.fase === f).length || 0;
  const siste12 = (f: Fase) => r?.metoder.filter((x) => x.fase === f && x.dato >= r.aarSiden).length || 0;

  return (
    <>
      {!fast && (
      <div className="lokale-filtre">
        <label className="velger">
          <span className="eyebrow">Selskap</span>
          <select value={valgt} onChange={(e) => setValgt(e.target.value)}>
            {marked.sektorer.map((sek) => (
              <optgroup key={sek.id} label={sek.navn}>
                {selskaper.filter((x) => x.sektor === sek.id).map((x) => <option key={x.nokkel} value={x.nokkel}>{x.navn}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
      )}
      {s && r && (
        <>
          {!fast && <>
          <div className="kunde-hode">
            {s.logo ? <img className="logo stor" src={s.logo} alt="" /> : <span className="logo stor tom">{sokenavn(s).slice(0, 2)}</span>}
            <div>
              <p className="eyebrow">{marked.sektorer.find((x) => x.id === s.sektor)?.navn}</p>
              <h2>{s.navn} {kunder?.kunder[s.nokkel]?.status && <span className="status-merke" style={{ ['--sf' as string]: STATUS_FARGE[kunder.kunder[s.nokkel].status!] }}>{STATUS_NAVN[kunder.kunder[s.nokkel].status!]}</span>}</h2>
              <p className="dempet">
                {s.orgnr ? (
                  <>
                    {s.ansatte != null && <>{s.ansatte.toLocaleString('nb-NO')} ansatte i Norge · </>}
                    {na?.omsetning != null && <>omsetning {mill(na.omsetning, na.valuta)!.toLocaleString('nb-NO')} mill. kr i {na.aar}</>}
                    {vekst != null && <span className={vekst >= 0 ? 'opp' : 'ned'}> ({vekst >= 0 ? '+' : ''}{vekst} % fra {forrige.aar})</span>}
                    {s.kommune && <> · {s.kommune[0] + s.kommune.slice(1).toLowerCase()}</>}
                  </>
                ) : 'Ingen norsk enhet registrert i Brønnøysund'}
              </p>
              <p className="kunde-lenker">
                <a className="knapp" href={`/rapport?selskap=${s.nokkel}`} target="_blank" rel="noreferrer">Selskapsrapport (PDF)</a>
                {s.orgnr && <a href={`https://virksomhet.brreg.no/oppslag/enheter/${s.orgnr}`} target="_blank" rel="noreferrer">Brønnøysund ↗</a>}
                {s.orgnr && <a href={`https://www.proff.no/bransjes%C3%B8k?q=${s.orgnr}`} target="_blank" rel="noreferrer">Proff ↗</a>}
                {(s.hjemmeside || s.domene) && <a href={`https://${(s.hjemmeside || s.domene)!.replace(/^https?:\/\//, '')}`} target="_blank" rel="noreferrer">Nettsted ↗</a>}
                <a href={`#marked/sammenlign`}>Sammenlign med andre</a>
              </p>
            </div>
          </div>

          <KundeStripe nokkel={s.nokkel} />
          </>}

          <div className="stats kompakt seks">
            <Stat tall={telle('vurdering')} etikett="under vurdering" hint="i Nye metoder nå" />
            <Stat tall={siste12('innfort')} etikett="innført" hint="siste 12 måneder" />
            <Stat tall={siste12('ikke-innfort')} etikett="ikke innført" hint="siste 12 måneder" />
            <Stat tall={r.ema.length} etikett="saker hos EMA" hint="siste to år" />
            <Stat tall={r.snart.length} etikett="fase 3-resultater" hint="ventes neste 12 måneder" />
            <Stat tall={r.omtale.length} etikett="saker i mediene" hint="siste seks måneder" />
          </div>

          <div className="rutenett-2">
            <Seksjon tittel="Anledninger til kontakt">
              {r.anl.length === 0 ? <p className="tomt">Ingen åpenbare anledninger akkurat nå.</p> : (
                <ul className="anledninger">
                  {r.anl.slice(0, 7).map((a, i) => (
                    <li key={i} style={{ ['--af' as string]: a.farge }}>
                      <span className="anledning-type">{a.type}</span>
                      <p><b>{a.navn}</b> {a.tekst}{a.url && <> <a href={a.url} target="_blank" rel="noreferrer">{a.urlTekst || 'Kilde'}</a></>}</p>
                    </li>
                  ))}
                </ul>
              )}
              <p className="dempet liten-tekst">Laget automatisk fra Nye metoder, EMA og ClinicalTrials.gov. Sjekk detaljene før du tar kontakt.</p>
            </Seksjon>
            <Seksjon tittel="Siste 12 måneder">
              {r.hend.length === 0 ? <p className="tomt">Ingen hendelser.</p> : (
                <ul className="tidslinje">
                  {(visAlleHendelser ? r.hend : r.hend.slice(0, 10)).map((h, i) => (
                    <li key={i} style={{ ['--hf' as string]: h.farge }}>
                      <time>{datoKort(h.dato)}</time>
                      <span className="hendelse-type">{h.type}</span>
                      <span>{h.navn && <b>{h.navn}: </b>}{h.url ? <a href={h.url} target="_blank" rel="noreferrer">{h.tekst}</a> : h.tekst}</span>
                    </li>
                  ))}
                </ul>
              )}
              {r.hend.length > 10 && <button className="lenkeknapp liten" onClick={() => setVisAlleHendelser(!visAlleHendelser)}>{visAlleHendelser ? 'Vis færre' : `Vis alle ${r.hend.length}`}</button>}
            </Seksjon>
          </div>

          <Seksjon tittel={`Tilgang i Norge: metoder i Nye metoder (${r.metoder.length})`}>
            {r.metoder.length === 0 ? <p className="tomt">Ingen metoder funnet for selskapet siden 2023.</p> : (
              <>
                <div className="tavle">
                  {FASER.map((f) => {
                    const kol = r.metoder.filter((x) => x.fase === f.id);
                    return (
                      <div key={f.id} className="tavle-kolonne" style={{ ['--tf' as string]: f.farge }}>
                        <h4>{f.navn} <span>{kol.length}</span></h4>
                        <p className="dempet liten-tekst">{f.hjelp}</p>
                        {(visAlleMetoder ? kol : kol.slice(0, 5)).map((x) => (
                          <div key={x.id} className="tavle-kort">
                            <p className="tavle-navn">{x.navn}</p>
                            <p className="liten-tekst">{x.indikasjon.slice(0, 110)}{x.indikasjon.length > 110 ? ' …' : ''}</p>
                            <p className="dempet liten-tekst">
                              <a href={`https://www.nyemetoder.no/metoder/${x.id.toLowerCase()}/`} target="_blank" rel="noreferrer">{x.id}</a> · {datoKort(x.dato)}
                              {f.id === 'vurdering' && x.bestilt ? ` · bestilt for ${mndSiden(x.bestilt)} mnd. siden` : ''}
                            </p>
                          </div>
                        ))}
                        {!visAlleMetoder && kol.length > 5 && <p className="dempet liten-tekst">og {kol.length - 5} til</p>}
                      </div>
                    );
                  })}
                </div>
                {r.metoder.length > 5 && <button className="lenkeknapp liten" onClick={() => setVisAlleMetoder(!visAlleMetoder)}>{visAlleMetoder ? 'Vis færre' : 'Vis alle metodene'}</button>}
              </>
            )}
          </Seksjon>

          <div className="rutenett-sidepanel">
            <Seksjon tittel={`Pipeline: fase 3-studier (${r.pipeline.length})`}>
              {r.pipeline.length === 0 ? <p className="tomt">Ingen pågående fase 3-studier med selskapet som hovedsponsor.</p> : (
                <table className="tabell">
                  <thead><tr><th>Legemiddel</th><th>Sykdom</th><th>Veien til Norge</th></tr></thead>
                  <tbody>{(visAllePipeline ? r.pipeline : r.pipeline.slice(0, 10)).map((x) => (
                    <tr key={x.id}>
                      <td>{x.norge && <b className="norge" title="Norske sykehus er studiesentre">NO </b>}<a href={`https://clinicaltrials.gov/study/${x.id}`} target="_blank" rel="noreferrer">{x.legemiddel[0] || x.id}</a><br /><span className="dempet liten-tekst">{x.omrade}</span></td>
                      <td className="liten-tekst">{x.tilstand.slice(0, 2).join(', ')}</td>
                      <td className="liten-tekst">{x.veien.tekst}</td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
              {r.pipeline.length > 10 && <button className="lenkeknapp liten" onClick={() => setVisAllePipeline(!visAllePipeline)}>{visAllePipeline ? 'Vis færre' : `Vis alle ${r.pipeline.length}`}</button>}
              <p className="dempet liten-tekst">Sortert med de som er nærmest markedet først. Se Marked, Pipeline for forklaring.</p>
            </Seksjon>
            <aside>{grafer.map((g) => <Graf key={g.id} spec={g} />)}</aside>
          </div>

          <div className="rutenett-2">
            <Seksjon tittel={`Blå resept hos DMP (${r.bla.saker.length + r.bla.vurderinger.length})`}>
              {r.bla.saker.length === 0 && r.bla.vurderinger.length === 0 ? <p className="tomt">Ingen blåreseptsaker funnet for selskapet.</p> : (
                <>
                  {r.bla.saker.length > 0 && (
                    <>
                      <p className="eyebrow">Saker hos DMP nå</p>
                      <ul className="kortliste">{r.bla.saker.map((b, i) => (
                        <li key={i}><b>{b.preparat}</b> · {b.sykdom} · <em>{b.status}</em>{BLA_STATUS_FORKLARING[b.status || ''] ? <span className="dempet"> ({BLA_STATUS_FORKLARING[b.status || ''].toLowerCase()})</span> : null}
                          <br /><span className="dempet liten-tekst">{b.akseptert ? `Tatt til behandling ${datoKort(b.akseptert)}` : ''}{b.avsluttet ? ` · avsluttet ${datoKort(b.avsluttet)}` : ''}{b.dager ? ` · ${b.dager} dager totalt` : ''}</span></li>
                      ))}</ul>
                    </>
                  )}
                  {r.bla.vurderinger.length > 0 && (
                    <>
                      <p className="eyebrow">Fullførte vurderinger for blå resept</p>
                      <ul className="kortliste">{r.bla.vurderinger.slice(0, 10).map((v, i) => (
                        <li key={i}><time>{v.aar}</time> {v.lenke ? <a href={v.lenke} target="_blank" rel="noreferrer">{v.produkt}</a> : v.produkt} · {v.indikasjon}{v.kommentar ? <span className="dempet"> · {v.kommentar}</span> : null}</li>
                      ))}</ul>
                    </>
                  )}
                </>
              )}
              <p className="dempet liten-tekst">Kilde: DMPs saksbehandlingsstatus for folketrygden og oversikten over metodevurderinger. Oppdateres når DMP publiserer nye tall (månedlig).</p>
            </Seksjon>
            <Seksjon tittel="Konkurrenter i samme terapiområder">
              {r.konk.length === 0 ? <p className="tomt">Fant ingen tydelige konkurrenter i dataene.</p> : (
                <ul className="konkurrenter">{r.konk.map((k) => (
                  <li key={k.selskap.nokkel}>
                    {k.selskap.logo ? <img className="logo" src={k.selskap.logo} alt="" width={36} height={36} /> : <span className="logo tom">{k.selskap.navn.slice(0, 2)}</span>}
                    <div>
                      <button className="navnlenke" onClick={() => { setValgt(k.selskap.nokkel); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>{k.selskap.navn}</button>
                      {kunder?.kunder[k.selskap.nokkel]?.status && <span className="status-merke" style={{ ['--sf' as string]: STATUS_FARGE[kunder.kunder[k.selskap.nokkel].status!], marginLeft: 8 }}>{STATUS_NAVN[kunder.kunder[k.selskap.nokkel].status!]}</span>}
                      <p className="dempet liten-tekst">Overlapp: {k.felles.slice(0, 3).map((f) => f.omrade.toLowerCase()).join(', ')}</p>
                    </div>
                  </li>
                ))}</ul>
              )}
              <p className="dempet liten-tekst">Selskaper i samme sektor med metoder i Nye metoder og fase 3-studier innen de samme terapiområdene. Nyttig for å se hvem som konkurrerer om de samme pasientene og budsjettene.</p>
            </Seksjon>
          </div>

          <Seksjon tittel="Omtale i politikken og mediene">
            <p className="dempet liten-tekst">
              Søker på «{sokenavn(s)}»{r.merker.length ? ` og ${r.merker.length} legemiddelnavn (${r.merker.slice(0, 6).join(', ')}${r.merker.length > 6 ? ' …' : ''})` : ''}{ekstra ? ' pluss egne søkeord' : ''} i Stortinget, regjeringen, høringsinnspill, debatter og nyheter.
            </p>
            <input className="sokefelt bred" placeholder="Legg til egne søkeord, kommaseparert, for eksempel «Eurneffy, anafylaksi»" value={ekstra} onChange={(e) => lagreEkstra(e.target.value)} />
            <Overvaking fast={r.liste} />
          </Seksjon>
        </>
      )}
    </>
  );
}

/** Kort kundelinje i radaren: ansvarlig, neste møte og vei videre til kundekortet. */
function KundeStripe({ nokkel }: { nokkel: string }) {
  const { data } = useKunder();
  if (!data?.aktivert) return null;
  const k = data.kunder[nokkel];
  const neste = (k?.moter || []).find((m) => m.dato >= iso(new Date()));
  return (
    <div className="kunde-stripe">
      <span>{k?.ansvarlig ? <>Ansvarlig hos WA: <b>{k.ansvarlig}</b></> : <span className="dempet">Ingen ansvarlig hos WA</span>}</span>
      <span>{neste ? <>Neste møte: <b>{datoKort(neste.dato)}{neste.tid ? ` kl. ${neste.tid}` : ''}</b>, {neste.tema}</> : <span className="dempet">Ingen møter planlagt</span>}</span>
      <span>{k?.notater?.length ? `${k.notater.length} notater` : <span className="dempet">Ingen notater</span>}</span>
      <button className="knapp knapp--stille" onClick={() => apneKundekort(nokkel)}>Åpne selskapsprofilen</button>
    </div>
  );
}
