'use client';
// Én politisk sak: om saken, status, sakens gang, politikere og partier, høringsinnspill, dokumenter, relaterte saker og selskaper.
import { Fragment, useEffect, useMemo, useState } from 'react';
import { useData, Seksjon, PersonLenke, PartiMerke } from '../../felles';
import { useLat } from '../Innspill';
import { SporsmalSvar } from '../pa/stortinget/SporsmalSvar';
import { api } from '@/lib/sektor';
import { datoKort } from '@/lib/analyse';
import { PARTIER, PARTI_REKKEFOLGE, partiKort } from '@/lib/parti';
import { nesteSteg, partiI, sakStatus, SAK_STATUS_NAVN, voteringerFor, iDag } from '@/lib/politikk';
import type { DebattData, Element, InnspillData } from '@/lib/types';
import { SPORSMAL_TYPER } from '@/lib/types';
import { FolgKnapp, FOLG_SAKER, KildeMerke, MerkKnapp, PolRad, StatusMerke, TypeMerke, sakLenke, useSelskapsKobling, usePolTeam, KortListe } from './felles';
import { Innlegg } from './Saker';
import { apneProfil } from '../ks/felles';
import { horingStatus } from '@/lib/horing';

type SakApi = {
  feil?: string; tittel?: string; henvisning?: string; status?: string; saksgang?: string; kortvedtak?: string; vedtak?: string; innstilling?: string; emner?: string[];
  steg?: { navn?: string; hendelser: { id?: string; navn?: string; dato?: string; dok?: string; url?: string }[] }[];
  dokumenter?: { tekst?: string; url?: string; type?: string }[];
  relaterte?: { id: number; tittel?: string }[];
};
const sakLager = new Map<string, Promise<SakApi>>();
const dag = (x?: string) => (x ? String(x).slice(0, 10) : '');

export function SakDetalj({ id, tilbake }: { id: string; tilbake: () => void }) {
  const { data, temaNavn, visTema } = useData();
  const e = data.elementer.find((x) => x.id === id);
  if (!e) return (
    <>
      <button className="lenkeknapp" onClick={tilbake}>← Alle saker</button>
      <p className="tomt">{data.meta.eldre ? 'Laster saken …' : 'Fant ikke saken. Den kan være fjernet fra dataene, eller lenken kan være feil.'}</p>
    </>
  );
  const st = sakStatus(e);
  const n = nesteSteg(data, e);
  const temaer = e.temaer.filter((t) => t !== 'annet');
  return (
    <div className="sak-detalj">
      <button className="lenkeknapp" onClick={tilbake}>← Alle saker</button>
      <div className="sak-hode">
        <p className="sak-meta"><TypeMerke e={e} /> <StatusMerke e={e} /> {e.dato && <span className="dempet">{SPORSMAL_TYPER.includes(e.type) ? 'Stilt' : e.type === 'sak' ? 'Sist oppdatert' : 'Dato'} {datoKort(dag(e.dato))}</span>}</p>
        <h2 className="side-tittel">{e.tittel}</h2>
        <div className="handlingsrad">
          <FolgKnapp id={e.id} navn={FOLG_SAKER} />
          <MerkKnapp id={e.id} />
          {e.url && <a className="knapp knapp--stille" href={e.url} target="_blank" rel="noreferrer">Original på {e.type === 'regjering' ? 'regjeringen.no' : 'stortinget.no'} ↗</a>}
        </div>
      </div>

      <div className="rutenett-sidepanel">
        <div>
          <Seksjon tittel="Om saken">
            {e.fullTittel && e.fullTittel !== e.tittel && <p>{e.fullTittel}</p>}
            {e.beskrivelse && <p>{e.beskrivelse}</p>}
            <dl className="fakta-liste">
              {e.henvisning && <><dt>Dokument</dt><dd>{e.henvisning}</dd></>}
              {(e.dokType || e.sakType) && <><dt>Type</dt><dd>{[e.dokType, e.sakType].filter(Boolean).join(' · ')}</dd></>}
              {e.komite && <><dt>Komité</dt><dd>{data.komiteNavn[e.komite] || e.komite}</dd></>}
              {e.til && <><dt>Til</dt><dd>{e.til}</dd></>}
              {e.emner?.length ? <><dt>Stortingets emner</dt><dd>{e.emner.join(', ')} <KildeMerke type="kilde" /></dd></> : null}
              {temaer.length > 0 && <><dt>Temaer</dt><dd>{temaer.map((t) => <button key={t} className="tema-merke" onClick={() => visTema(t)}>{temaNavn(t)}</button>)} <KildeMerke type="auto" tittel={e.kilde === 'ki' ? 'Sortert med KI' : 'Sortert med nøkkelord'} /></dd></>}
            </dl>
            {e.storEndring && e.begrunnelse && <p className="viktig-vurdering"><KildeMerke type="auto" tittel="Automatisk vurdering, ikke et faktum fra kilden" /> Mulig stor endring: {e.begrunnelse}</p>}
          </Seksjon>

          <Seksjon tittel="Status">
            <p>{st ? SAK_STATUS_NAVN[st] : e.type === 'horing' ? (horingStatus(e) || 'Høring') : SPORSMAL_TYPER.includes(e.type) ? (e.besvartDato ? `Besvart ${datoKort(dag(e.besvartDato))}${e.besvartAv ? ` av ${e.besvartAv}` : ''}` : 'Ikke besvart ennå') : 'Publisert'}</p>
            {n && <p><b>{n.sikker ? 'Neste:' : 'Forventet neste steg:'}</b> {n.tekst}{n.dato ? ` ${datoKort(dag(n.dato))}` : ''} {!n.sikker && <KildeMerke type="auto" tittel="Utledet av saksgangen, ikke en bekreftet dato" />}</p>}
          </Seksjon>

          {SPORSMAL_TYPER.includes(e.type) && <Seksjon tittel="Spørsmål og svar"><SporsmalSvar e={e} /></Seksjon>}
          {e.type === 'sak' && <SakFraApi e={e} />}
          {e.type === 'horing' && <HoringDel e={e} />}
          <Personer e={e} />
          {e.type === 'sak' && <Stemmer e={e} />}
          {e.type === 'sak' && <SakHoringer e={e} />}
          <Debatt e={e} />
        </div>
        <aside>
          <Selskaper e={e} />
          <Relaterte e={e} />
        </aside>
      </div>
    </div>
  );
}

/** Saksgang, vedtak, dokumenter og relaterte saker fra Stortingets API (hentes ved behov). */
function SakFraApi({ e }: { e: Element }) {
  const { data } = useData();
  const [d, setD] = useState<SakApi | null>(null);
  const sakId = e.id.replace('sak-', '');
  useEffect(() => {
    if (!sakLager.has(sakId)) sakLager.set(sakId, fetch(`/api/sak?id=${sakId}`).then((r) => r.json()).catch(() => ({ feil: 'Ingen kontakt med serveren' })));
    sakLager.get(sakId)!.then(setD);
  }, [sakId]);
  // Egne hendelser fra dataene: høringer, behandling i salen og voteringer
  const egne = useMemo(() => {
    const id = Number(sakId);
    const ut: { dato: string; navn: string; url?: string }[] = [];
    for (const h of data.elementer.filter((x) => x.type === 'horing' && x.saker?.includes(id))) {
      if (h.frist) ut.push({ dato: dag(h.frist), navn: 'Frist for høringsinnspill', url: sakLenke(h.id) });
      for (const t of h.tider || []) if (!/skriftlig/i.test(t.sted || '')) ut.push({ dato: dag(t.tid), navn: 'Høring i komiteen', url: sakLenke(h.id) });
    }
    for (const s of data.kalender?.salen || []) if (s.sakId === id) ut.push({ dato: dag(s.dato), navn: 'På dagsorden i Stortinget' });
    const v = voteringerFor(data, id);
    if (v.length) ut.push({ dato: dag(v[0].t), navn: `Votering i Stortinget (${v.length} personlige voteringer)` });
    return ut;
  }, [data, sakId]);
  const fraApi = (d?.steg || []).flatMap((s) => s.hendelser.filter((h) => h.dato).map((h) => ({ dato: h.dato!, navn: h.navn || '', url: h.url, dok: h.dok })));
  const alle = [...fraApi, ...egne.filter((x) => !fraApi.some((y) => y.dato === x.dato && /høring|votering/i.test(y.navn) && /høring|votering/i.test(x.navn)))]
    .sort((a, b) => a.dato.localeCompare(b.dato));
  return (
    <>
      <Seksjon tittel="Sakens gang">
        {!d && <p className="laster liten"><span className="spinner" /> Henter saksgangen fra Stortinget …</p>}
        {d?.feil && <p className="advarsel">Kunne ikke hente saksgangen ({d.feil}). <a href={e.url} target="_blank" rel="noreferrer">Se saken på stortinget.no</a></p>}
        {alle.length > 0 && (
          <ol className="tidslinje">
            {alle.map((h, i) => (
              <li key={i} className={h.dato > iDag() ? 'framtid' : ''}>
                <time>{datoKort(h.dato)}</time>
                <span>{h.url ? <a href={h.url} target={h.url.startsWith('#') ? undefined : '_blank'} rel="noreferrer">{h.navn}</a> : h.navn}{'dok' in h && h.dok ? <span className="dempet liten-tekst"> · {String(h.dok)}</span> : null}</span>
              </li>
            ))}
          </ol>
        )}
        {d && !d.feil && d.saksgang && <p className="dempet liten-tekst">Saksgang: {d.saksgang}. Kilde: Stortinget.</p>}
      </Seksjon>
      {d && !d.feil && (d.kortvedtak || d.vedtak || d.innstilling) && (
        <Seksjon tittel="Vedtak og innstilling">
          {d.kortvedtak && <p><b>Kort om vedtaket:</b> {d.kortvedtak} <KildeMerke type="kilde" /></p>}
          {d.vedtak && <details><summary>Vedtaket</summary><p className="lang-tekst">{d.vedtak}</p></details>}
          {d.innstilling && <details><summary>Komiteens innstilling</summary><p className="lang-tekst">{d.innstilling}</p></details>}
        </Seksjon>
      )}
      {d && !d.feil && (d.dokumenter?.length || 0) > 0 && (
        <Seksjon tittel="Relevante dokumenter">
          <ul className="kortliste">{d.dokumenter!.map((x, i) => <li key={i}>{x.url ? <a href={x.url} target="_blank" rel="noreferrer">{x.tekst}</a> : x.tekst}{x.type && <span className="dempet liten-tekst"> · {x.type}</span>}</li>)}</ul>
        </Seksjon>
      )}
      {d && !d.feil && (d.relaterte?.length || 0) > 0 && (
        <Seksjon tittel="Saker Stortinget har koblet til denne">
          <ul className="kortliste">{d.relaterte!.map((r) => {
            const finnes = data.elementer.find((x) => x.id === `sak-${r.id}`);
            return <li key={r.id}>{finnes ? <a href={sakLenke(finnes.id)}>{r.tittel || finnes.tittel}</a> : <a href={`https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${r.id}`} target="_blank" rel="noreferrer">{r.tittel || `Sak ${r.id}`} ↗</a>}</li>;
          })}</ul>
        </Seksjon>
      )}
    </>
  );
}

function Personer({ e }: { e: Element }) {
  const { data } = useData();
  const per = data.meta.perioder?.find((p) => e.sesjon >= p.fra && e.sesjon <= p.til)?.id;
  const har = e.fra || e.forslagstillere?.length || e.saksordforere?.length;
  if (!har) return null;
  return (
    <Seksjon tittel="Politikere og partier">
      <dl className="fakta-liste">
        {e.fra && <><dt>Spurt av</dt><dd><PersonLenke id={e.fra} /> {partiI(data, e.fra, per) !== data.personer[e.fra]?.parti && <span className="dempet liten-tekst">(da {partiKort(partiI(data, e.fra, per))})</span>}</dd></>}
        {e.forslagstillere?.length ? <><dt>Forslagsstillere</dt><dd className="person-rad">{e.forslagstillere.map((id) => <PersonLenke key={id} id={id} />)}</dd></> : null}
        {e.saksordforere?.length ? <><dt>Saksordfører</dt><dd className="person-rad">{e.saksordforere.map((id) => <PersonLenke key={id} id={id} />)}</dd></> : null}
      </dl>
    </Seksjon>
  );
}

/** Partienes stemmegivning i de personlige voteringene i saken. */
function Stemmer({ e }: { e: Element }) {
  const { data } = useData();
  const v = voteringerFor(data, Number(e.id.replace('sak-', '')));
  if (!v.length) return null;
  const partier = PARTI_REKKEFOLGE.filter((p) => v.some((x) => x.p[p] !== undefined));
  return (
    <Seksjon tittel="Stemmegivning">
      <p className="dempet liten-tekst">Partiets standpunkt er det flertallet av partiets representanter i salen stemte. Bare voteringer med navneopprop har stemmer per representant; enstemmige vedtak er ikke med.</p>
      <div className="tabell-wrap">
        <table className="tabell stemmer">
          <thead><tr><th>Votering</th><th>Resultat</th>{partier.map((p) => <th key={p} title={PARTIER[p]?.navn}><PartiMerke parti={p} /></th>)}</tr></thead>
          <tbody>
            {v.slice(0, 15).map((x) => (
              <tr key={x.id}>
                <td>{x.t ? datoKort(dag(x.t)) : ''} {x.tema || (x.ty === 'innstilling' ? 'Innstillingen' : x.ty === 'forslag' ? 'Forslag' : 'Votering')}</td>
                <td>{x.v === 1 ? 'Vedtatt' : x.v === 0 ? 'Forkastet' : ''}</td>
                {partier.map((p) => <td key={p} className={x.p[p] === 1 ? 'for' : x.p[p] === -1 ? 'mot' : ''}>{x.p[p] === 1 ? 'For' : x.p[p] === -1 ? 'Mot' : ''}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {v.length > 15 && <p className="dempet liten-tekst">Viser 15 av {v.length} voteringer. Alle står på stortinget.no.</p>}
    </Seksjon>
  );
}

/** Høringsinnspillene til en høring, hver kan åpnes. */
function Innspill({ horingId, url }: { horingId: string; url?: string }) {
  const { data: inn } = useLat<InnspillData>(api('innspill'));
  const h = inn?.[horingId.replace('horing-', '')];
  if (!inn) return <p className="laster liten"><span className="spinner" /> Henter høringsinnspill …</p>;
  if (!h || (!h.innspill.length && !h.deltakere.length)) return <p className="dempet">{h?.utilgjengelig ? 'Stortinget har ikke publisert innspillene i de åpne dataene.' : 'Ingen innspill registrert ennå.'}</p>;
  return (
    <>
      {h.innspill.length > 0 && (
        <KortListe liste={h.innspill} start={8} klasse="innspill-liste" render={(i) => (
          <li key={i.id}>
            <details>
              <summary><b>{i.org}</b> <span className="dempet liten-tekst">{i.dato ? datoKort(i.dato.slice(0, 10)) : ''}</span></summary>
              <p className="lang-tekst">{i.tekst}{i.lengde > i.tekst.length ? ' …' : ''}</p>
              {url && <a className="liten-tekst" href={url} target="_blank" rel="noreferrer">Høringen og alle innspillene på stortinget.no ↗</a>}
            </details>
          </li>
        )} />
      )}
      {h.deltakere.length > 0 && <p className="dempet liten-tekst">Muntlig høring: {h.deltakere.map((d) => d.org).join(', ')}.</p>}
    </>
  );
}

function HoringDel({ e }: { e: Element }) {
  const { data } = useData();
  const saker = (e.saker || []).map((id) => data.elementer.find((x) => x.id === `sak-${id}`)).filter(Boolean) as Element[];
  return (
    <>
      <Seksjon tittel="Høringen">
        <dl className="fakta-liste">
          {e.frist && <><dt>Frist for innspill</dt><dd>{datoKort(dag(e.frist))}</dd></>}
          {(e.tider || []).filter((t) => !/skriftlig/i.test(t.sted || '')).map((t) => <Fragment key={t.tid}><dt>Muntlig høring</dt><dd>{new Date(t.tid).toLocaleString('nb-NO', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Europe/Oslo' })}{t.sted ? ` · ${t.sted}` : ''}</dd></Fragment>)}
          <dt>Form</dt><dd>{e.skriftlig ? 'Skriftlig høring' : 'Muntlig høring'}</dd>
        </dl>
        {saker.length > 0 && <><h4 className="eyebrow">Høringen gjelder</h4><ul className="kortliste">{saker.map((s) => <li key={s.id}><a href={sakLenke(s.id)}>{s.tittel}</a></li>)}</ul></>}
      </Seksjon>
      <Seksjon tittel="Høringsinnspill"><Innspill horingId={e.id} url={e.url} /></Seksjon>
    </>
  );
}

function SakHoringer({ e }: { e: Element }) {
  const { data } = useData();
  const id = Number(e.id.replace('sak-', ''));
  const h = data.elementer.filter((x) => x.type === 'horing' && x.saker?.includes(id));
  if (!h.length) return null;
  return (
    <Seksjon tittel="Høringsinnspill">
      {h.map((x) => <div key={x.id}><p className="dempet liten-tekst"><a href={sakLenke(x.id)}>Høringen</a>{x.frist ? `, frist ${datoKort(dag(x.frist))}` : ''}</p><Innspill horingId={x.id} url={x.url} /></div>)}
    </Seksjon>
  );
}

/** Hva som er sagt om saken i Stortinget (debatten om saken, eller spørretimen). */
function Debatt({ e }: { e: Element }) {
  const { data: deb } = useLat<DebattData>(api('debatter'));
  if (e.type !== 'sak' || !deb) return null;
  const sakId = Number(e.id.replace('sak-', ''));
  const deler = Object.values(deb).flatMap((r) => r.deler.filter((d) => d.sakId === sakId).map((d) => ({ d, dato: r.dato })));
  if (!deler.length) return null;
  // Hva hvert parti har sagt: første innlegg fra partiet (dokumentert i referatet)
  return (
    <Seksjon tittel="Debatten i Stortinget">
      <p className="dempet liten-tekst">Innleggene fra referatet. Hva en representant sier i debatten, er ikke nødvendigvis partiets vedtatte standpunkt.</p>
      {deler.map(({ d, dato }, i) => <div key={i}><p className="dempet liten-tekst">{dato ? datoKort(dato.slice(0, 10)) : ''} · {d.innlegg.length} innlegg</p><Innlegg del={d} maks={12} /></div>)}
    </Seksjon>
  );
}

/** Selskaper som nevnes i saken. Automatiske treff kan fjernes, og teamet kan legge til selskaper. */
function Selskaper({ e }: { e: Element }) {
  const { finn, selskaper, kunder, klar } = useSelskapsKobling();
  const { send } = usePolTeam();
  const [ny, setNy] = useState('');
  const [feil, setFeil] = useState('');
  const l = finn(e);
  const valg = useMemo(() => [...selskaper.values()].sort((a, b) => a.navn.localeCompare(b.navn, 'nb')), [selskaper]);
  return (
    <Seksjon tittel="Relevante selskaper">
      {!klar ? <p className="laster liten"><span className="spinner" /> Henter selskaper …</p> : l.length === 0 ? <p className="dempet">Ingen selskaper er nevnt i saken.</p> : (
        <ul className="kortliste">
          {l.map(({ s, kilde }) => (
            <li key={s.nokkel}>
              <button className="lenkeknapp" onClick={() => apneProfil(s.nokkel)}>{s.navn}</button>
              {kunder[s.nokkel]?.status === 'kunde' ? ' (kunde)' : kunder[s.nokkel]?.status === 'prospekt' ? ' (prospekt)' : ''}{' '}
              <KildeMerke type={kilde} tittel={kilde === 'auto' ? 'Navnet står i saken (automatisk treff)' : 'Koblet av teamet'} />{' '}
              <button className="lenkeknapp liten" title="Fjern koblingen hvis den er feil" onClick={() => send({ id: e.id, handling: 'kobling', nokkel: s.nokkel, fjern: true }).catch((x) => setFeil(x.message))}>Fjern</button>
            </li>
          ))}
        </ul>
      )}
      {klar && (
        <label className="velger liten">
          <select value={ny} onChange={(x) => { const v = x.target.value; setNy(''); if (v) send({ id: e.id, handling: 'kobling', nokkel: v }).catch((y) => setFeil(y.message)); }} aria-label="Koble et selskap til saken">
            <option value="">+ Koble et selskap …</option>
            {valg.map((s) => <option key={s.nokkel} value={s.nokkel}>{s.navn}</option>)}
          </select>
        </label>
      )}
      {feil && <p className="feil liten-tekst">{feil}</p>}
      <p className="dempet liten-tekst">Automatiske koblinger er navnetreff i tittelen og beskrivelsen. Rettelser deles med teamet.</p>
    </Seksjon>
  );
}

/** Saker med samme undertema og felles stikkord (automatisk), nyeste først. */
function Relaterte({ e }: { e: Element }) {
  const { data } = useData();
  const l = useMemo(() => {
    const under = new Set(e.undertemaer || []);
    const ord = new Set(e.stikkord || []);
    const poeng = (x: Element) => (x.undertemaer || []).filter((u) => under.has(u)).length * 2 + (x.stikkord || []).filter((s) => ord.has(s)).length * 3 + (x.temaer[0] === e.temaer[0] ? 1 : 0);
    return data.elementer.filter((x) => x.id !== e.id && !SPORSMAL_TYPER.includes(x.type)).map((x) => ({ x, p: poeng(x) })).filter((y) => y.p >= 3)
      .sort((a, b) => b.p - a.p || String(b.x.dato).localeCompare(String(a.x.dato))).slice(0, 6).map((y) => y.x);
  }, [data, e]);
  if (!l.length) return null;
  return (
    <Seksjon tittel="Relaterte saker">
      <p className="dempet liten-tekst"><KildeMerke type="auto" /> Samme undertema eller stikkord.</p>
      <ul className="pol-liste kompakt">{l.map((x) => <PolRad key={x.id} e={x} visTemaer={false} />)}</ul>
    </Seksjon>
  );
}
