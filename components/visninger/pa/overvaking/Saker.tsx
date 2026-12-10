'use client';
// Overvåking › Saker jeg følger: fulgte saker fra Stortinget og regjeringen med siste dokumenterte utvikling, nye
// dokumenter, statusendringer, ansvarlige, frister og vedtak. Dokumenter i samme prosess holdes adskilt fra saker
// som bare er tematisk relaterte.
import { useEffect, useMemo, useState } from 'react';
import { useData, Seksjon } from '../../../felles';
import type { SakDetalj } from '@/lib/overvaking/saker';
import type { FulgtSak, Tilstand, Tilgang } from '@/lib/overvaking/typer';
import { KreverBruker, BrukerLinje, TilgangMerke, TilgangValg, MappeVelger, FolgKnapp, gjor, useStartValg, dato, dagerTil, fornavn, Utvid } from './felles';

const ART_NAVN: Record<FulgtSak['art'], string> = { sak: 'Stortinget', horing: 'Komitéhøring', regjering: 'Regjeringen' };

export function SakerJegFolger() {
  return <KreverBruker>{(t) => <Innhold t={t} />}</KreverBruker>;
}

function Innhold({ t }: { t: Tilstand & { meg: string } }) {
  const start = useStartValg('ovsaker');
  const [valgt, setValgt] = useState<string | null>(null);
  const [mappe, setMappe] = useState('');
  useEffect(() => { if (start?.sak) setValgt(start.sak); }, [start]);
  const saker = t.saker.filter((s) => s.aktiv && (!mappe || s.mappe === mappe))
    .sort((a, b) => Number(!!(t.sakStatus[b.id]?.nye || t.sakStatus[b.id]?.statusEndret)) - Number(!!(t.sakStatus[a.id]?.nye || t.sakStatus[a.id]?.statusEndret)) || b.opprettet.localeCompare(a.opprettet));
  const sak = valgt ? t.saker.find((s) => s.id === valgt) : null;
  if (sak) return <SakSide s={sak} t={t} tilbake={() => setValgt(null)} />;
  return (
    <div className="ov">
      <BrukerLinje t={t} />
      <FinnSak />
      <Seksjon tittel={`Saker jeg følger (${saker.length})`} hoyre={<MappeVelger mapper={t.mapper} verdi={mappe} sett={setMappe} />}>
        {saker.length === 0 ? <p className="tomt">Du følger ingen saker ennå. Søk opp en sak over, eller trykk «Følg sak» under Stortinget › Saker og vedtak, Høringer, eller Regjeringen › Høringer og Utredninger og strategier.</p> : (
          <table className="tabell kompakt ov-saktabell">
            <thead><tr><th>Sak</th><th>Status</th><th>Siste utvikling</th><th>Neste frist</th><th>Nytt</th></tr></thead>
            <tbody>
              {saker.map((s) => {
                const st = t.sakStatus[s.id];
                const neste = st?.frister[0];
                return (
                  <tr key={s.id} className="klikkbar" onClick={() => setValgt(s.id)}>
                    <td><span className="ov-sak-navn">{s.tittel}</span><span className="dempet liten-tekst">{ART_NAVN[s.art]} <TilgangMerke tilgang={s.tilgang} eier={s.eier} meg={t.meg} />{s.mappe ? ` · ${t.mapper.find((m) => m.id === s.mappe)?.navn || ''}` : ''}</span></td>
                    <td>{st?.status || ''}</td>
                    <td className="liten-tekst">{st?.siste ? <>{dato(st.siste.dato)}: {st.siste.tekst}</> : <span className="dempet">ikke hentet</span>}</td>
                    <td className="liten-tekst">{neste ? <>{dato(neste.dato)} <span className="dempet">{neste.tekst}</span></> : ''}</td>
                    <td>{st?.statusEndret && <span className="ov-ny">Ny status</span>}{st?.nye ? <span className="ov-ny">{st.nye} nye dok.</span> : null}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </Seksjon>
    </div>
  );
}

/** Søk etter en sak å følge blant sakene og høringene dashbordet kjenner. */
function FinnSak() {
  const { data } = useData();
  const [q, setQ] = useState('');
  const treff = useMemo(() => {
    const ord = q.toLowerCase().split(/\s+/).filter((w) => w.length > 1);
    if (!ord.length) return [];
    return data.elementer.filter((e) => (e.type === 'sak' || e.type === 'horing' || (e.type === 'regjering' && e.dokType && !['Nyhet', 'Presseinvitasjon'].includes(e.dokType)))
      && ord.every((w) => `${e.tittel} ${e.henvisning || ''} ${e.fullTittel || ''}`.toLowerCase().includes(w)))
      .sort((a, b) => (b.dato || '').localeCompare(a.dato || '')).slice(0, 8);
  }, [q, data.elementer]);
  return (
    <div className="ov-finn">
      <label className="velger liten ov-finn-felt"><span className="eyebrow">Følg en sak</span>
        <input type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søk i saker, høringer og dokumenter, f.eks. «Prop. 1 S» eller «kjøreseddel»" />
      </label>
      {treff.length > 0 && (
        <ul className="ov-finn-liste">
          {treff.map((e) => {
            const art = e.type === 'sak' ? 'sak' : e.type === 'horing' ? 'horing' : 'regjering';
            return (
              <li key={e.id}>
                <span><span className="dempet liten-tekst">{e.type === 'sak' ? e.dokType || 'Sak' : e.type === 'horing' ? 'Komitéhøring' : e.dokType} · {dato(e.dato)}</span> {e.tittel}</span>
                <FolgKnapp art={art} nr={e.id.replace(/^(sak|horing|regjering)-/, '')} />
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function SakSide({ s, t, tilbake }: { s: Tilstand['saker'][number]; t: Tilstand & { meg: string }; tilbake: () => void }) {
  const [d, setD] = useState<{ detalj: SakDetalj; nye: string[]; sistLest?: string; statusFor?: string; feil?: string } | null>(null);
  const [jobber, setJobber] = useState(false);
  const [alleSamme, setAlleSamme] = useState(false);
  useEffect(() => { setD(null); fetch(`/api/pa/overvaking/sak?id=${encodeURIComponent(s.id)}`).then((r) => r.json()).then((j) => setD(j.feil ? { detalj: null as unknown as SakDetalj, nye: [], feil: j.feil } : j)).catch((e) => setD({ detalj: null as unknown as SakDetalj, nye: [], feil: e.message })); }, [s.id, t.sakStatus[s.id]?.nye]);
  const nye = new Set(d?.nye || []);
  const x = d?.detalj;
  const st = t.sakStatus[s.id];
  const handling = async (h: string, data: Record<string, unknown>) => { setJobber(true); try { await gjor(h, data); } finally { setJobber(false); } };
  return (
    <div className="ov">
      <div className="lokale-filtre"><button className="knapp knapp--naken" onClick={tilbake}>← Alle fulgte saker</button></div>
      <h2 className="pa-tittel">{x?.tittel || s.tittel}</h2>
      <div className="ov-sak-hode">
        <TilgangMerke tilgang={s.tilgang} eier={s.eier} meg={t.meg} />
        <span className="dempet liten-tekst">Fulgt siden {dato(s.opprettet)}{d?.sistLest ? ` · sist markert som lest ${dato(d.sistLest)}` : ''}</span>
        {(st?.nye || st?.statusEndret) && <button className="knapp knapp--stille" disabled={jobber} onClick={() => handling('lest', { sak: s.id })}>Marker som lest</button>}
        {s.min ? <button className="lenkeknapp" disabled={jobber} onClick={() => { if (confirm('Slutte å følge saken?')) handling('slettSak', { id: s.id }).then(tilbake); }}>Slutt å følge</button>
          : <button className="lenkeknapp" disabled={jobber} onClick={() => handling('abonner', { id: s.id, pa: false }).then(tilbake)}>{s.tilgang === 'felles' ? 'Avslutt abonnement' : 'Skjul fra min oversikt'}</button>}
      </div>
      {!d ? <p className="laster"><span className="spinner" /> Henter saken …</p> : d.feil ? <p className="advarsel">Kunne ikke hente saken: {d.feil}</p> : x && (
        <>
          {x.merknad && <p className="advarsel liten-tekst">{x.merknad}</p>}
          <div className="sak-fakta">
            <span><span className="eyebrow">Status</span> {x.status || 'Ukjent'}{st?.statusEndret && <span className="ov-ny"> endret fra {st.statusEndret.fra || 'ukjent'}</span>}</span>
            {x.type && <span><span className="eyebrow">Type</span> {x.type}</span>}
            {x.departement && <span><span className="eyebrow">Departement</span> {x.departement}</span>}
            {x.komite && <span><span className="eyebrow">Komité</span> {x.komite}</span>}
            {x.saksordforere.length > 0 && <span><span className="eyebrow">Saksordfører</span> {x.saksordforere.join(', ')}</span>}
            {x.henvisning && <span><span className="eyebrow">Henvisning</span> {x.henvisning}</span>}
            {x.anmodning && <span className="merke-anmodning">Anmodningsvedtak</span>}
          </div>
          <p className="ov-lenker">{x.intern && <a className="lenkeknapp" href={x.intern}>Saken i dashbordet</a>} {x.url && <a className="lenkeknapp" href={x.url} target="_blank" rel="noreferrer">Åpne kilden ↗</a>}</p>
          {x.siste && <p><span className="eyebrow">Siste dokumenterte utvikling</span> {dato(x.siste.dato)}: {x.siste.tekst}</p>}

          <div className="ov-to">
            <div>
              {x.frister.filter((f) => f.dato >= new Date().toISOString().slice(0, 10)).length > 0 && (
                <Seksjon tittel="Kommende frister og behandlinger">
                  <ul className="ov-frister">{x.frister.filter((f) => f.dato >= new Date().toISOString().slice(0, 10)).map((f, i) => <li key={i}><time className={dagerTil(f.dato) <= 7 ? 'haster' : ''}>{dato(f.dato)}<span className="dempet"> om {dagerTil(f.dato)} d</span></time><span>{f.tekst}</span></li>)}</ul>
                </Seksjon>
              )}
              <Seksjon tittel="Saksgang">
                {x.hendelser.length === 0 ? <p className="tomt">Ingen dokumenterte hendelser ennå.</p> : (
                  <ol className="sak-tidslinje">{x.hendelser.map((h, i) => <li key={i} className={h.dato > new Date().toISOString().slice(0, 10) ? 'fremtid' : ''}><time>{dato(h.dato)}</time> {h.url ? <a href={h.url} target="_blank" rel="noreferrer">{h.tekst}</a> : h.tekst}</li>)}</ol>
                )}
              </Seksjon>
              {x.vedtak && <Seksjon tittel="Vedtak"><p className="liten-tekst">{x.vedtak}</p>{x.anmodning && <p className="dempet liten-tekst">Vedtaket ber regjeringen om å gjøre noe. Oppfølgingen rapporteres normalt i budsjettproposisjonen fra departementet.</p>}</Seksjon>}
            </div>
            <div>
              <Seksjon tittel={`Dokumenter (${x.dokumenter.length})`}>
                {x.dokumenter.length === 0 ? <p className="tomt">Ingen dokumenter registrert.</p> : (
                  <ul className="enkel-liste ov-dok">{x.dokumenter.map((k) => <li key={k.nokkel} className={nye.has(k.nokkel) ? 'ny' : ''}>{nye.has(k.nokkel) && <span className="ov-ny">Ny</span>} {k.url ? <a href={k.url} target="_blank" rel="noreferrer">{k.tekst}</a> : k.tekst}{k.type && <span className="dempet"> ({k.type})</span>}{k.dato && <span className="dempet"> · {dato(k.dato)}</span>}</li>)}</ul>
                )}
              </Seksjon>
              <Seksjon tittel="Samme politiske prosess">
                {x.sammeProsess.length === 0 ? <p className="tomt">Ingen dokumenterte koblinger til andre saker eller dokumenter.</p> : (
                  <ul className="enkel-liste">{x.sammeProsess.slice(0, alleSamme ? undefined : 10).map((l, i) => <li key={i}><a href={l.intern || l.url} target={l.intern ? undefined : '_blank'} rel="noreferrer">{l.tittel}</a><span className="dempet liten-tekst"> · {l.grunn}{l.status ? ` · ${l.status}` : ''}{l.dato ? ` · ${dato(l.dato)}` : ''}</span></li>)}</ul>
                )}
                {x.sammeProsess.length > 10 && <button className="lenkeknapp" onClick={() => setAlleSamme(!alleSamme)}>{alleSamme ? 'Vis færre' : `Vis alle ${x.sammeProsess.length}`}</button>}
              </Seksjon>
              {x.tematisk.length > 0 && (
                <Seksjon tittel="Tematisk relatert">
                  <p className="dempet liten-tekst">Saker om lignende tema. Ikke en dokumentert del av samme prosess.</p>
                  <ul className="enkel-liste">{x.tematisk.map((l, i) => <li key={i}><a href={l.intern || l.url} target={l.intern ? undefined : '_blank'} rel="noreferrer">{l.tittel}</a><span className="dempet liten-tekst"> · {l.grunn}</span></li>)}</ul>
                </Seksjon>
              )}
            </div>
          </div>
          {s.min && <Innstillinger s={s} t={t} />}
          {!s.min && <p className="dempet liten-tekst">Fulgt av {fornavn(s.eier)}. Bare eieren kan endre hvem som ser saken.</p>}
        </>
      )}
    </div>
  );
}

function Innstillinger({ s, t }: { s: FulgtSak; t: Tilstand & { meg: string } }) {
  const [tilgang, setTilgang] = useState<Tilgang>(s.tilgang);
  const [medlemmer, setMedlemmer] = useState<string[]>(s.medlemmer || []);
  const [lagrer, setLagrer] = useState(false);
  const endret = tilgang !== s.tilgang || JSON.stringify(medlemmer) !== JSON.stringify(s.medlemmer || []);
  return (
    <Utvid tittel="Deling og arbeidsområde">
      <TilgangValg tilgang={tilgang} medlemmer={medlemmer} meg={t.meg} sett={(a, m) => { setTilgang(a); setMedlemmer(m); }} />
      {endret && <button className="knapp" disabled={lagrer} onClick={async () => { setLagrer(true); try { await gjor('endreSak', { id: s.id, tilgang, medlemmer }); } finally { setLagrer(false); } }}>Lagre deling</button>}
      <MappeVelger etikett="Arbeidsområde" mapper={t.mapper} verdi={s.mappe} sett={(m) => gjor('endreSak', { id: s.id, mappe: m })} />
    </Utvid>
  );
}
