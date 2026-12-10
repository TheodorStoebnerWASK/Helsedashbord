'use client';
// Den felles selskapsprofilen i WA Helse. Ett selskap har én profil, uansett hvor man klikker på det
// (forsiden, Kunder og salg, Marked, Salgsmuligheter, søket). Brukes også som forberedelse til kundemøter.
import { S, api } from '@/lib/sektor';
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Seksjon } from '../../felles';
import { usePolTeam, sakLenke, KildeMerke as PolKilde } from '../pol/felles';
import { useData } from '../../felles';
import { useUnderside } from '../../felles';
import { useLat } from '../Innspill';
import { useAlleSelskaper } from '../NyttSelskap';
import { useNyheter } from '../Nyheter';
import { KontaktListe, DatoFelt } from '../KundeKontakter';
import { OmSelskapet } from '../../OmSelskapet';
import { Selskapsradar } from '../Selskapsradar';
import { TeamVelger } from '../Team';
import { useKunder, iso, ukedag, Notater, IkkeAktivert, STATUS_NAVN, STATUS_FARGE, KildeMerke } from '../kunder';
import { datoKort } from '@/lib/analyse';
import { analyserSelskap } from '@/lib/selskapsanalyse';
import { kundeSignaler, BLA_STATUS_FORKLARING } from '@/lib/kundesignal';
import { finnTeam } from '@/lib/team';
import type { AccessData, KundeInfo, KundeMote, KundeStatus, MarkedData, PitchFase, Selskap } from '@/lib/types';
import { registrer, nesteMote, sisteKontakt, oppgave, faseNavn, faseValg, FASE_FARGE, STATUSER, OPPGAVE_NAVN, OPPGAVE_FARGE } from './felles';
import { NesteSteg } from './Salgsoppfolging';
import { SektorOm, SektorAktueltProfil } from '../KunderSektor';

const SEKSJONER = [['om', 'Om selskapet'], ['dialog', 'Vår dialog'], ['aktuelt', 'Aktuelt'], ['kontakter', 'Kontaktpersoner'], ['notater', 'Notater'], ['analyse', 'Full analyse']] as const;
const til = (id: string) => document.getElementById(`profil-${id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' });

/** Kort tekst og en handlingsknapp der det ikke finnes noe ennå (i stedet for store tomme seksjoner). */
function Tomt({ tekst, knapp }: { tekst: string; knapp?: ReactNode }) {
  return <div className="tom-handling"><p className="tomt">{tekst}</p>{knapp}</div>;
}

export function SelskapsProfil() {
  const [nokkel] = useUnderside();
  const { data: marked } = useLat<MarkedData>(api('marked'));
  const { data: kunder } = useKunder();
  const alle = useAlleSelskaper(marked, kunder);
  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;
  const s = alle.find((x) => x.nokkel === nokkel);
  if (!s) return (
    <Tomt tekst={nokkel ? 'Fant ikke selskapet. Det kan ha blitt slått sammen med et annet eller fjernet.' : 'Velg et selskap i selskapsregisteret.'}
      knapp={<a className="knapp knapp--stille" href="#kunder/kontakter">Til selskapsregisteret</a>} />
  );
  return <Profil key={s.nokkel} s={s} marked={marked} />;
}

function Profil({ s, marked }: { s: Selskap & { egenSektor?: string }; marked: MarkedData }) {
  const { data: acc } = useLat<AccessData>(S().id === 'helse' ? '/api/access' : '');
  const { data: kunder, lagre, feil } = useKunder();
  const { liste: nyheter } = useNyheter();
  const { data } = useData();
  const [rediger, setRediger] = useState(false);
  const [visAnalyse, setVisAnalyse] = useState(false);
  const k: KundeInfo = kunder?.kunder[s.nokkel] || ({ notater: [] } as KundeInfo);
  const idag = iso(new Date());
  const egen = s.nokkel.startsWith('egen-');
  // WA Helse har helsekildene (Nye metoder, EMA, blå resept). De andre dashbordene bruker fagmediene, Stortinget, departementet og anbud.
  const helse = S().id === 'helse';
  const r = useMemo(() => (acc && !egen ? analyserSelskap(s, acc, { marked, nyheter }) : null), [acc, s, marked, nyheter, egen]);
  const sig = useMemo(() => (acc && !egen ? kundeSignaler(s, acc) : null), [acc, s, egen]);
  // Saker der selskapet nevnes (automatisk navnetreff), med teamets rettelser fra sakssidene i Politikk
  const { team: polTeam } = usePolTeam();
  const politikk = useMemo(() => {
    const kob = polTeam?.koblinger || {};
    return data.elementer.filter((e) => (r && r.ordRx.test(e.tittel) && !kob[e.id]?.fjern?.includes(s.nokkel)) || kob[e.id]?.legg?.includes(s.nokkel))
      .map((e) => ({ e, manuell: !!kob[e.id]?.legg?.includes(s.nokkel) }))
      .sort((a, b) => String(b.e.dato).localeCompare(String(a.e.dato))).slice(0, 6);
  }, [r, data.elementer, polTeam, s.nokkel]);
  useEffect(() => { window.scrollTo({ top: 0 }); }, [s.nokkel]);
  const sektor = s.sektor === 'egen' ? s.egenSektor || 'Lagt inn av teamet' : marked.sektorer.find((x) => x.id === s.sektor)?.navn;
  const sett = (felt: NonNullable<Parameters<typeof lagre>[1]['felt']>) => lagre(s.nokkel, { felt });
  const moter = [...(k.moter || [])].sort((a, b) => (a.dato + (a.tid || '')).localeCompare(b.dato + (b.tid || '')));
  const kommende = moter.filter((m) => m.dato >= idag);
  const holdt = moter.filter((m) => m.dato < idag).reverse();
  const sist = sisteKontakt(k, idag);
  const neste = nesteMote(k, idag);
  const o = oppgave(k, idag);
  const ansvarlig = finnTeam(k.ansvarlig)?.fullt || k.ansvarlig;
  const omtale = (r?.omtale || []).filter((n) => n.d >= iso(new Date(Date.now() - 183 * 864e5))).slice(0, 5);
  const harAktuelt = !!(r?.anl.length || sig?.saksliste.length || sig?.bla.length || omtale.length || politikk.length);

  return (
    <div className="profil">
      <p><a className="lenkeknapp" href="#kunder/kontakter">← Selskapsregisteret</a></p>
      <div className="kunde-hode profil-hode">
        {s.logo ? <img className="logo stor" src={s.logo} alt="" /> : <span className="logo stor tom">{s.navn.slice(0, 2)}</span>}
        <div className="profil-hode-tekst">
          <p className="eyebrow">{[sektor, s.gruppe].filter(Boolean).join(' · ')}</p>
          <h2>{s.navn} {k.status ? <span className="status-merke" style={{ ['--sf' as string]: STATUS_FARGE[k.status] }}>{STATUS_NAVN[k.status]}</span> : <span className="status-merke ovrig">Øvrig selskap</span>}</h2>
          <dl className="profil-fakta">
            <div><dt>Ansvarlig rådgiver</dt><dd>{ansvarlig || <span className="dempet">Ingen</span>}</dd></div>
            <div><dt>Salgsfase</dt><dd>{k.fase ? <span style={{ color: FASE_FARGE[k.fase] }}>{faseNavn(k.fase)}</span> : <span className="dempet">Ikke satt</span>}</dd></div>
            <div><dt>Siste kontakt</dt><dd>{sist ? datoKort(sist) : <span className="dempet">Ingen registrert</span>}</dd></div>
            <div><dt>Neste møte</dt><dd>{neste ? datoKort(neste) : <span className="dempet">Ingen avtalt</span>}</dd></div>
            {!helse && k.vinkel && <div className="bred"><dt>Vinkel</dt><dd>{k.vinkel}</dd></div>}
            {!helse && k.merknad && <div className="bred"><dt>Merknad</dt><dd>{k.merknad}</dd></div>}
            <div className="bred"><dt>Neste steg</dt><dd>{k.nesteSteg || <span className="dempet">Ikke registrert</span>}{k.nesteDato && <span className={k.nesteDato <= idag ? 'forfalt' : 'dempet'}> · innen {datoKort(k.nesteDato)}</span>}</dd></div>
          </dl>
          {o && <p className="liten-tekst"><span className="besl-merke" style={{ ['--bf' as string]: OPPGAVE_FARGE[o.type] }}>{OPPGAVE_NAVN[o.type]}</span> {o.tekst}</p>}
        </div>
      </div>
      <div className="profil-handlinger">
        <button className="knapp" onClick={() => registrer('mote', { nokkel: s.nokkel })}>+ Nytt møte</button>
        <button className="knapp knapp--sekundar" onClick={() => { til('kontakter'); window.dispatchEvent(new CustomEvent('ks-ny-kontakt', { detail: s.nokkel })); }}>+ Kontaktperson</button>
        <button className="knapp knapp--sekundar" onClick={() => { til('notater'); setTimeout(() => document.getElementById(`notat-${s.nokkel}`)?.focus(), 400); }}>+ Notat</button>
        <button className={`knapp knapp--sekundar${rediger ? ' aktiv' : ''}`} aria-expanded={rediger} onClick={() => setRediger(!rediger)}>Rediger selskapsinformasjon</button>
        {!egen && helse && <a className="knapp knapp--sekundar" href={`/rapport?selskap=${s.nokkel}`} target="_blank" rel="noreferrer">Last ned selskapsrapport</a>}
      </div>
      {rediger && (
        <div className="profil-rediger">
          <div className="profil-felt">
            {egen && <label className="velger liten"><span className="eyebrow">Navn</span><FritekstFelt verdi={k.navn || s.navn} lagre={(v) => v && sett({ navn: v })} /></label>}
            {egen && <label className="velger liten"><span className="eyebrow">Sektor</span>
              <select value={k.sektor || ''} onChange={(e) => sett({ sektor: e.target.value })}>
                <option value="">Ikke satt</option>
                {marked.sektorer.map((x) => <option key={x.id} value={x.navn}>{x.navn}</option>)}
                {k.sektor && !marked.sektorer.some((x) => x.navn === k.sektor) && <option value={k.sektor}>{k.sektor}</option>}
              </select></label>}
            <label className="velger liten"><span className="eyebrow">Kundestatus</span>
              <select value={k.status || ''} onChange={(e) => sett({ status: e.target.value as KundeStatus | '' })}>
                {STATUSER.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}
              </select>
            </label>
            <label className="velger liten"><span className="eyebrow">Salgsfase</span>
              <select value={k.fase || ''} onChange={(e) => sett({ fase: e.target.value as PitchFase | '' })}>
                <option value="">Ikke i salgsoppfølging</option>
                {faseValg(k.fase).map((x) => <option key={x} value={x}>{faseNavn(x)}</option>)}
              </select>
            </label>
            <div className="velger liten"><span className="eyebrow">Ansvarlig rådgiver</span><TeamVelger verdi={k.ansvarlig} sett={(v) => sett({ ansvarlig: v })} /></div>
            <div className="velger liten"><span className="eyebrow">Siste kontakt</span><DatoFelt verdi={k.sistKontakt} lagre={(v) => sett({ sistKontakt: v })} /></div>
            <div className="velger liten"><span className="eyebrow">Avtalt møte (uten detaljer)</span><DatoFelt verdi={k.avtaltMote} lagre={(v) => sett({ avtaltMote: v })} /></div>
            {!helse && <label className="velger liten bred"><span className="eyebrow">Vinkel</span><FritekstFelt verdi={k.vinkel || ''} lagre={(v) => sett({ vinkel: v })} /></label>}
            {!helse && <label className="velger liten bred"><span className="eyebrow">Merknad</span><FritekstFelt verdi={k.merknad || ''} lagre={(v) => sett({ merknad: v })} /></label>}
          </div>
          {feil && <p className="feilmelding">{feil}</p>}
          <p className="dempet liten-tekst">Endringene lagres med en gang. {egen ? 'Selskapet er lagt inn av teamet uten org.nr.' : 'Navn, ledelse og regnskap kommer fra Brønnøysundregistrene og oppdateres automatisk.'}{k.endret ? ` Sist endret ${datoKort(k.endret.slice(0, 10))}${k.endretAv ? ` av ${k.endretAv}` : ''}.` : ''}</p>
        </div>
      )}
      <nav className="profil-nav" aria-label="Seksjoner i profilen">
        {SEKSJONER.filter(([id]) => !((egen || !helse) && id === 'analyse')).map(([id, navn]) => <button key={id} className="lenkeknapp" onClick={() => { if (id === 'analyse') setVisAnalyse(true); setTimeout(() => til(id), 50); }}>{navn}</button>)}
      </nav>

      <div className="rutenett-sidepanel">
        <div>
          <div id="profil-om"><Seksjon tittel="Om selskapet" hoyre={<KildeMerke auto />}>
            {egen ? <Tomt tekst="Selskapet er lagt inn av teamet uten org.nr., så det finnes ingen data fra Brønnøysund." knapp={<button className="knapp knapp--stille" onClick={() => registrer('selskap', { navn: s.navn })}>Søk opp i Brønnøysund</button>} />
              : !helse ? <SektorOm s={s} />
              : r ? <OmSelskapet s={s} r={r} sektor={sektor} /> : <p className="laster"><span className="spinner" /> Laster …</p>}
          </Seksjon></div>

          <div id="profil-dialog"><Seksjon tittel="Vår dialog" hoyre={<button className="knapp liten" onClick={() => registrer('mote', { nokkel: s.nokkel })}>+ Registrer møte</button>}>
            <div className="dialog-neste">
              <span className="eyebrow">Neste steg</span>
              <NesteSteg nokkel={s.nokkel} k={k} />
            </div>
            <h4 className="eyebrow">Kommende møter</h4>
            {kommende.length ? <MoteListe moter={kommende} slett={(m) => lagre(s.nokkel, { slettMote: m.id })} /> : <p className="dempet liten-tekst">Ingen kommende møter.</p>}
            <h4 className="eyebrow">Møtehistorikk</h4>
            {holdt.length ? <MoteListe moter={holdt} slett={(m) => lagre(s.nokkel, { slettMote: m.id })} />
              : <Tomt tekst="Ingen møter registrert med selskapet ennå." knapp={<button className="knapp knapp--stille" onClick={() => registrer('mote', { nokkel: s.nokkel })}>+ Registrer møte</button>} />}
          </Seksjon></div>

          <div id="profil-aktuelt"><Seksjon tittel="Aktuelt" hoyre={<KildeMerke auto />}>
            {egen ? <p className="tomt">Ingen automatisk innhentede saker for selskaper lagt inn uten org.nr.</p>
              : !helse ? <SektorAktueltProfil nokkel={s.nokkel} />
              : !acc ? <p className="laster"><span className="spinner" /> Laster …</p>
              : !harAktuelt ? <p className="tomt">Ingenting nytt i Nye metoder, hos DMP, EMA, i mediene eller på Stortinget akkurat nå.</p> : (
                <>
                  {(r?.anl.length || sig?.saksliste.length || sig?.bla.length) ? (
                    <ul className="anledninger kompakt">
                      {sig?.saksliste.map((t, i) => <li key={'s' + i} style={{ ['--af' as string]: '#C77D1A' }}><span className="anledning-type">På saksliste</span><p><b>{t.forum} {datoKort(t.dato)}</b>: {t.tittel.slice(0, 180)} {t.url && <a href={t.url} target="_blank" rel="noreferrer">Saksliste</a>}</p></li>)}
                      {sig?.bla.map((b, i) => <li key={'b' + i} style={{ ['--af' as string]: '#2F86B8' }}><span className="anledning-type">Blå resept</span><p><b>{b.preparat}</b> ({b.sykdom?.toLowerCase()}), {b.status?.toLowerCase()}{BLA_STATUS_FORKLARING[b.status || ''] ? `. ${BLA_STATUS_FORKLARING[b.status || '']}` : ''}</p></li>)}
                      {r!.anl.slice(0, 6).map((a, i) => (
                        <li key={i} style={{ ['--af' as string]: a.farge }}>
                          <span className="anledning-type">{a.type}</span>
                          <p><b>{a.navn}</b> {a.tekst}{a.url && <> <a href={a.url} target="_blank" rel="noreferrer">{a.urlTekst || 'Kilde'}</a></>}</p>
                        </li>
                      ))}
                    </ul>
                  ) : null}
                  {politikk.length > 0 && <>
                    <h4 className="eyebrow">I politikken</h4>
                    <ul className="kortliste">{politikk.map(({ e, manuell }) => <li key={e.id}><span className="dempet liten-tekst">{e.dato ? datoKort(String(e.dato).slice(0, 10)) : ''}</span> <a href={sakLenke(e.id)}>{e.tittel}</a> <PolKilde type={manuell ? 'manuell' : 'auto'} tittel={manuell ? 'Koblet av teamet' : 'Navnet står i saken. Feil kobling kan fjernes på saken.'} /></li>)}</ul>
                  </>}
                  {omtale.length > 0 && <>
                    <h4 className="eyebrow">I mediene siste seks måneder</h4>
                    <ul className="kortliste">{omtale.map((n) => <li key={n.url}><span className="dempet liten-tekst">{datoKort(n.d.slice(0, 10))}</span> <a href={n.url} target="_blank" rel="noreferrer">{n.t}</a></li>)}</ul>
                  </>}
                </>
              )}
          </Seksjon></div>
        </div>

        <div>
          <div id="profil-kontakter"><Seksjon tittel={`Kontaktpersoner (${k.kontakter?.length || 0})`} hoyre={<KildeMerke />}><KontaktListe s={s} /></Seksjon></div>
          <div id="profil-notater"><Seksjon tittel={`Notater (${k.notater?.length || 0})`} hoyre={<KildeMerke />}><Notater nokkel={s.nokkel} /></Seksjon></div>
        </div>
      </div>

      {!egen && helse && (
        <div id="profil-analyse">
          <Seksjon tittel="Full analyse" hoyre={<button className="lenkeknapp" onClick={() => setVisAnalyse(!visAnalyse)}>{visAnalyse ? 'Skjul' : 'Vis analysen'}</button>}>
            {visAnalyse ? <Selskapsradar fast={s.nokkel} /> : <p className="dempet liten-tekst">Metoder i Nye metoder, pipeline, EMA, blå resept, konkurrenter, tidslinje, grafer og all omtale i politikken og mediene.</p>}
          </Seksjon>
        </div>
      )}
    </div>
  );
}

function MoteListe({ moter, slett }: { moter: KundeMote[]; slett: (m: KundeMote) => void }) {
  return (
    <ul className="profil-moter">
      {moter.map((m) => (
        <li key={m.id}>
          <span className="mote-tid">{ukedag(m.dato)} {datoKort(m.dato)}{m.tid ? `, kl. ${m.tid}` : ''}</span>
          <div>
            <b>{m.tema}</b>
            <div className="dempet liten-tekst">{[m.deltakere && `Fra WA: ${m.deltakere}`, m.eksterne && `Fra selskapet: ${m.eksterne}`, m.sted].filter(Boolean).join(' · ')}</div>
            {m.nesteSteg && <div className="liten-tekst">Neste steg: {m.nesteSteg}</div>}
            <button className="lenkeknapp liten" onClick={() => confirm(`Er du sikker på at du vil slette møtet «${m.tema}» ${datoKort(m.dato)}?\n\nMøtet forsvinner for hele teamet og kan ikke hentes tilbake.`) && slett(m)}>Slett</button>
          </div>
        </li>
      ))}
    </ul>
  );
}

function FritekstFelt({ verdi, lagre }: { verdi: string; lagre: (v: string) => void }) {
  const [v, setV] = useState(verdi);
  useEffect(() => { setV(verdi); }, [verdi]);
  return <input value={v} onChange={(e) => setV(e.target.value)} onBlur={() => v.trim() !== verdi && lagre(v.trim())} />;
}
