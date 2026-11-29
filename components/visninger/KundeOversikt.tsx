'use client';
import { useEffect, useMemo, useState } from 'react';
import { Seksjon, Segment, Stat } from '../felles';
import { useLat } from './Innspill';
import {
  useKunder, STATUS_NAVN, STATUS_FARGE, alleMoter, periodeGrenser, waPersoner, gjelder, ukeStart, ukenummer, iso,
  MoteDager, NyttMote, IkkeAktivert, type Periode,
} from './kunder';
import { datoKort } from '@/lib/analyse';
import { rxAv, kommendeSakslister, kundeSignaler, BLA_STATUS_FORKLARING } from '@/lib/kundesignal';
import type { AccessData, KundeStatus, MarkedData, Selskap } from '@/lib/types';

/** Åpner kundekortet for et selskap. */
export function apneKundekort(nokkel: string) {
  try { sessionStorage.setItem('kunde-valgt', nokkel); } catch { /* ok */ }
  location.hash = 'kunder/kundekort';
}
/** Åpner selskapsradaren (analysen) for et selskap. */
export function apneProfil(nokkel: string) {
  try { sessionStorage.setItem('kunde-valgt', nokkel); } catch { /* ok */ }
  location.hash = 'kunder/radar';
}

export function SelskapNavn({ s, status }: { s: Selskap; status?: KundeStatus }) {
  return (
    <span className="selskap-navn">
      {s.logo ? <img className="logo" src={s.logo} alt="" width={28} height={28} /> : <span className="logo tom">{s.navn.slice(0, 2)}</span>}
      <button className="navnlenke" onClick={() => apneKundekort(s.nokkel)}>{s.navn}</button>
      {status && <span className="status-merke" style={{ ['--sf' as string]: STATUS_FARGE[status] }}>{STATUS_NAVN[status]}</span>}
    </span>
  );
}

const PERIODER: { id: Periode; navn: string }[] = [
  { id: 'uke', navn: 'Denne uken' }, { id: 'nesteuke', navn: 'Neste uke' }, { id: 'maned', navn: 'Denne måneden' },
  { id: 'nestemaned', navn: 'Neste måned' }, { id: 'kommende', navn: 'Alle kommende' }, { id: 'siste30', navn: 'Siste 30 dager' },
];
const PERSON = 'wa-helse-person';

/**
 * Kundeoversikt: møter denne uken og måneden, hvem som har ansvar for hvilke kunder, og det som er aktuelt
 * for hver kunde. Under: kommende sakslister og blåreseptsaker for alle selskaper.
 */
export function KundeOversikt() {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: acc } = useLat<AccessData>('/api/access');
  const { data: kunder, lagre } = useKunder();
  const [filter, setFilter] = useState<'alle' | KundeStatus>('alle');
  // I helgen er det neste uke som er interessant
  const [periode, setPeriode] = useState<Periode>(() => ([0, 6].includes(new Date().getDay()) ? 'nesteuke' : 'uke'));
  const [person, setPersonRaw] = useState('');
  const [nyttMote, setNyttMote] = useState(false);
  useEffect(() => { try { setPersonRaw(localStorage.getItem(PERSON) || ''); } catch { /* ok */ } }, []);
  const setPerson = (v: string) => { setPersonRaw(v); try { localStorage.setItem(PERSON, v); } catch { /* ok */ } };

  const selskapAv = useMemo(() => new Map((marked?.selskaper || []).map((s) => [s.nokkel, s])), [marked]);
  // Koble et firmanavn eller en metode til et selskap i markedsdataene
  const finnSelskap = useMemo(() => {
    const liste = (marked?.selskaper || []).map((s) => ({ s, rx: rxAv(s.match) }));
    const register = new Map((acc?.emaRegister || []).map((r) => [r.n.toLowerCase(), r.i || '']));
    return (tekst?: string, merke?: string) => {
      const kandidat = [tekst, merke ? register.get(merke.toLowerCase()) : undefined].filter(Boolean) as string[];
      for (const t of kandidat) { const f = liste.find((x) => x.rx && x.rx.test(t)); if (f) return f.s; }
      return undefined;
    };
  }, [marked, acc]);

  const moter = useMemo(() => alleMoter(kunder), [kunder]);
  const personer = useMemo(() => waPersoner(kunder), [kunder]);
  const idag = iso(new Date());

  const rader = useMemo(() => {
    if (!marked || !acc || !kunder) return [];
    return marked.selskaper.filter((s) => kunder.kunder[s.nokkel]?.status).map((s) => {
      const k = kunder.kunder[s.nokkel];
      return { s, k, neste: (k.moter || []).find((m) => m.dato >= idag), ...kundeSignaler(s, acc) };
    }).sort((a, b) => (a.neste?.dato || '9999').localeCompare(b.neste?.dato || '9999') || b.saksliste.length - a.saksliste.length || a.s.navn.localeCompare(b.s.navn, 'nb'));
  }, [marked, acc, kunder, idag]);

  const kommende = useMemo(() => (acc ? kommendeSakslister(acc) : []), [acc]);

  if (!marked || !acc) return <p className="laster"><span className="spinner" /> Laster …</p>;
  const [fra, til] = periodeGrenser(periode);
  const iPeriode = moter.filter((m) => m.dato >= fra && m.dato <= til && gjelder(person, m.deltakere, m.ansvarlig));
  const antall = (p: Periode) => { const [f, t] = periodeGrenser(p); return moter.filter((m) => m.dato >= f && m.dato <= t && gjelder(person, m.deltakere, m.ansvarlig)).length; };
  const vis = rader.filter((x) => (filter === 'alle' || x.k.status === filter) && gjelder(person, x.k.ansvarlig));
  const telle = (st: KundeStatus) => rader.filter((x) => x.k.status === st && gjelder(person, x.k.ansvarlig)).length;
  const blaSaker = acc.blaresept?.status || [];
  const u = ukeStart();
  const periodeTekst = periode === 'uke' || periode === 'nesteuke'
    ? `Uke ${ukenummer(new Date(fra))}, ${datoKort(fra)} til ${datoKort(til)}`
    : periode === 'kommende' ? `Fra i dag` : `${datoKort(fra)} til ${datoKort(til)}`;
  // Ansvar i teamet: person → kunder
  const ansvar = new Map<string, Selskap[]>();
  for (const x of rader) if (x.k.status !== 'tidligere') for (const p of (x.k.ansvarlig || 'Ingen ansvarlig').split(/,|\bog\b|&|\//).map((t) => t.trim()).filter(Boolean)) ansvar.set(p, [...(ansvar.get(p) || []), x.s]);

  return (
    <>
      {kunder && !kunder.aktivert && <IkkeAktivert />}
      {kunder?.aktivert && (
        <>
          <div className="lokale-filtre">
            <label className="velger">
              <span className="eyebrow">Hvem hos WA</span>
              <select value={person} onChange={(e) => setPerson(e.target.value)}>
                <option value="">Hele teamet</option>
                {personer.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
          </div>
          <div className="stats kompakt seks">
            <Stat tall={antall('uke')} etikett="møter denne uken" hint={`uke ${ukenummer(u)}`} />
            <Stat tall={antall('nesteuke')} etikett="møter neste uke" />
            <Stat tall={antall('maned')} etikett="møter denne måneden" />
            <Stat tall={telle('kunde')} etikett="kunder" />
            <Stat tall={telle('prospekt')} etikett="prospekter" />
            <Stat tall={vis.reduce((a, x) => a + x.saksliste.length, 0)} etikett="kundesaker på sakslister" hint="kommende møter i Nye metoder" />
          </div>

          <Seksjon tittel="Møter" hoyre={<button className="knapp" onClick={() => setNyttMote(!nyttMote)}>{nyttMote ? 'Lukk' : 'Nytt møte'}</button>}>
            {nyttMote && <NyttMote selskaper={marked.selskaper} ferdig={() => setNyttMote(false)} />}
            <div className="lokale-filtre">
              <Segment etikett="Periode" verdi={periode} sett={setPeriode} valg={PERIODER} />
            </div>
            <p className="dempet liten-tekst">{periodeTekst} · {iPeriode.length} {iPeriode.length === 1 ? 'møte' : 'møter'}{person ? ` for ${person}` : ''}</p>
            <MoteDager
              moter={periode === 'siste30' ? [...iPeriode].reverse() : iPeriode}
              selskap={(m) => { const s = selskapAv.get(m.nokkel!); return s ? <SelskapNavn s={s} status={kunder.kunder[s.nokkel]?.status} /> : m.nokkel; }}
              slett={(m) => lagre(m.nokkel!, { slettMote: m.id })}
              tomt={`Ingen møter ${PERIODER.find((p) => p.id === periode)!.navn.toLowerCase()}${person ? ` for ${person}` : ''}. Legg inn møter med «Nytt møte» eller fra kundekortet.`}
            />
          </Seksjon>

          <div className="rutenett-sidepanel">
            <Seksjon tittel="Kunder og prospekter">
              <div className="lokale-filtre">
                <Segment etikett="Vis" verdi={filter} sett={setFilter} valg={[{ id: 'alle', navn: 'Alle' }, { id: 'kunde', navn: 'Kunder' }, { id: 'prospekt', navn: 'Prospekter' }, { id: 'tidligere', navn: 'Tidligere' }]} />
              </div>
              {vis.length === 0 ? (
                <p className="tomt">{rader.length ? 'Ingen treff med dette filteret.' : 'Ingen selskaper er markert ennå. Gå til «Kundekort», velg et selskap og marker det som kunde eller prospekt.'}</p>
              ) : (
                <table className="tabell">
                  <thead><tr><th>Selskap</th><th>Ansvarlig hos WA</th><th>Neste møte</th><th>Aktuelt nå</th></tr></thead>
                  <tbody>{vis.map(({ s, k, neste, saksliste, bla, vurdering }) => (
                    <tr key={s.nokkel}>
                      <td><SelskapNavn s={s} status={k.status} />{k.kontakt && <div className="dempet liten-tekst">Kontakt: {k.kontakt}</div>}</td>
                      <td className="liten-tekst">{k.ansvarlig || <span className="dempet">Ikke satt</span>}</td>
                      <td className="liten-tekst">{neste ? <><b>{datoKort(neste.dato)}</b>{neste.tid ? ` kl. ${neste.tid}` : ''}<div className="dempet">{neste.tema}</div></> : <span className="dempet">Ingen planlagt</span>}</td>
                      <td className="liten-tekst">
                        {saksliste.map((t, i) => <div key={i} className="signal oransje">På sakslisten {datoKort(t.dato)}: {t.tittel.split(/\s+(?:til|som|i kombinasjon)\s/)[0]}</div>)}
                        {bla.map((b, i) => <div key={i} className="signal bla">Blå resept: {b.preparat}, {b.status?.toLowerCase()}</div>)}
                        {vurdering.length > 0 && <div>{vurdering.length} {vurdering.length === 1 ? 'metode' : 'metoder'} under vurdering i Nye metoder</div>}
                        {!saksliste.length && !bla.length && !vurdering.length && <span className="dempet">Ingenting akkurat nå</span>}
                      </td>
                    </tr>
                  ))}</tbody>
                </table>
              )}
            </Seksjon>
            <Seksjon tittel="Ansvar i teamet">
              {ansvar.size === 0 ? <p className="tomt">Sett «Ansvarlig hos WA» på kundekortene, så vises fordelingen her.</p> : (
                <ul className="ansvar">
                  {[...ansvar].sort((a, b) => (a[0] === 'Ingen ansvarlig' ? 1 : b[0] === 'Ingen ansvarlig' ? -1 : b[1].length - a[1].length)).map(([p, liste]) => (
                    <li key={p}>
                      <button className="navnlenke" onClick={() => setPerson(p === 'Ingen ansvarlig' ? '' : p)}><b>{p}</b></button> <span className="dempet">({liste.length})</span>
                      <div className="liten-tekst">{liste.map((s, i) => <span key={s.nokkel}>{i > 0 && ', '}<button className="navnlenke" onClick={() => apneKundekort(s.nokkel)}>{s.navn}</button></span>)}</div>
                    </li>
                  ))}
                </ul>
              )}
            </Seksjon>
          </div>
        </>
      )}

      <div className="rutenett-2">
        <Seksjon tittel="Kommende sakslister i Nye metoder">
          {kommende.length === 0 ? (
            <p className="tomt">Ingen sakslister for kommende møter er publisert ennå. De kommer cirka en uke før møtet{acc.moteplan?.beslutningsforum.find((d) => d >= idag) ? ` (neste møte ${datoKort(acc.moteplan.beslutningsforum.find((d) => d >= idag)!)})` : ''}.</p>
          ) : kommende.map(({ forum, mote }) => (
            <div key={forum + mote.dato} className="mote">
              <h4>{forum} {datoKort(mote.dato)} {mote.dokumenter.saksliste && <a className="lenkeknapp liten" href={mote.dokumenter.saksliste} target="_blank" rel="noreferrer">Saksliste (PDF)</a>}</h4>
              <ul className="kortliste">{mote.sakslisteSaker!.map((x, i) => {
                const merke = /\(([^)]+)\)/.exec(x.tittel)?.[1];
                const sel = finnSelskap(acc.metoder?.[x.ider[0]]?.selskap, merke);
                const st = sel ? kunder?.kunder[sel.nokkel]?.status : undefined;
                return (
                  <li key={i} className={st === 'kunde' || st === 'prospekt' ? 'uthevet' : ''}>
                    <b>{x.ider.join(', ')}</b> {x.tittel.slice(0, 160)}{x.tittel.length > 160 ? ' …' : ''}
                    {sel && <div><SelskapNavn s={sel} status={st} /></div>}
                  </li>
                );
              })}</ul>
            </div>
          ))}
        </Seksjon>
        <Seksjon tittel={`Blå resept: saker hos DMP (${blaSaker.length})`}>
          {blaSaker.length === 0 ? <p className="tomt">Ingen data fra DMP ennå.</p> : (
            <ul className="kortliste">{[...blaSaker].sort((a, b) => Number(!!a.avsluttet) - Number(!!b.avsluttet) || (b.akseptert || '').localeCompare(a.akseptert || '')).map((b, i) => {
              const sel = finnSelskap(b.firma, b.preparat);
              const st = sel ? kunder?.kunder[sel.nokkel]?.status : undefined;
              return (
                <li key={i} className={st === 'kunde' || st === 'prospekt' ? 'uthevet' : ''}>
                  <b>{b.preparat}</b> · {b.sykdom} · <em>{b.status}</em>{b.avsluttet ? ` ${datoKort(b.avsluttet)}` : ''}
                  <div className="dempet liten-tekst">{sel ? <SelskapNavn s={sel} status={st} /> : b.firma}{BLA_STATUS_FORKLARING[b.status || ''] ? ` · ${BLA_STATUS_FORKLARING[b.status || '']}` : ''}{b.dager ? ` · ${b.dager} dager hos DMP` : ''}</div>
                </li>
              );
            })}</ul>
          )}
          {acc.blaresept && <p className="dempet liten-tekst">Kilde: <a href={acc.blaresept.kilde} target="_blank" rel="noreferrer">DMPs saksbehandlingsstatus for folketrygden</a>. Klokkestopp betyr at DMP venter på firmaet.</p>}
        </Seksjon>
      </div>
    </>
  );
}
