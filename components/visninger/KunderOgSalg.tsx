'use client';
// WA Helse › Kunder og salg: Oversikt, Selskaper (register med profil) og det som binder fanene sammen.
// Alt bygger på de samme kundedataene som før (privat Vercel Blob via /api/kunder). Ingenting lagres på nytt
// eller i et parallelt register: status, fase, ansvarlig, kontakter, møter og notater hentes og lagres der de alltid har ligget.
import { S, api } from '@/lib/sektor';
import { useEffect, useMemo, useState } from 'react';
import { Seksjon, Stat } from '../felles';
import { useLat } from './Innspill';
import { useSendt } from '../GlobalSok';
import { NyttMote, useAlleSelskaper } from './NyttSelskap';
import { KontaktListe, Kontaktinfo, DatoFelt, FASE_NAVN, FASE_FARGE, Avatar } from './KundeKontakter';
import { TeamVelger } from './Team';
import { SelskapNavn, usePerson, PersonVelger, apneKundekort, apneSelskap } from './KundeOversikt';
import {
  useKunder, STATUS_NAVN, STATUS_FARGE, alleMoter, periodeGrenser, gjelder, iso, ukedag, ukenummer, MoteDager, IkkeAktivert, Notater,
  oppfolgingsbehov, iAktivProsess, statusPasser, useSektorFilter, useStatusFilter, SektorVelger, StatusVelger, KildeMerke, type Behov,
} from './kunder';
import { datoKort } from '@/lib/analyse';
import { analyserSelskap, type Anledning } from '@/lib/selskapsanalyse';
import type { AccessData, KundeInfo, KundeStatus, MarkedData, PitchFase, Selskap } from '@/lib/types';

const helg = () => [0, 6].includes(new Date().getDay());
const BEHOV_FARGE: Record<Behov['type'], string> = { mote: '#C77D1A', tilbud: '#7A4FB0', ny: '#2F86B8', kontakt: '#B0601A', kunde: '#2E9E6E', ansvarlig: '#8A877F' };
const BEHOV_NAVN: Record<Behov['type'], string> = { mote: 'Etter møtet', tilbud: 'Tilbud sendt', ny: 'Skal kontaktes', kontakt: 'Følg opp', kunde: 'Kundepleie', ansvarlig: 'Mangler ansvarlig' };
const FASER = Object.keys(FASE_NAVN) as PitchFase[];
const sektorerMedEgne = (m: MarkedData) => [...m.sektorer, { id: 'egen', navn: 'Egne selskaper og organisasjoner' }];

/** Sterkeste salgsgrunner per selskap (samme regler som Salgsmuligheter og Selskapsradaren). */
function useAnledninger(marked?: MarkedData | null, acc?: AccessData | null) {
  return useMemo(() => {
    const m = new Map<string, { anl: Anledning[]; poeng: number }>();
    if (!marked || !acc) return m;
    for (const s of marked.selskaper) {
      const anl = analyserSelskap(s, acc).anl.filter((a) => a.vekt >= 1.5);
      if (anl.length) m.set(s.nokkel, { anl, poeng: anl.slice(0, 3).reduce((p, a, i) => p + a.vekt / (i + 1), 0) });
    }
    return m;
  }, [marked, acc]);
}

/** Sikkerhetskopien: når den sist ble tatt og hvor mye som er registrert, så alle kan se at dataene er intakte. */
export function Sikkerhetskopi() {
  const [d, setD] = useState<{ aktivert: boolean; na?: Record<string, number>; kopier: { tidspunkt: string; filer: Record<string, Record<string, number>> }[]; antall?: number } | null>(null);
  useEffect(() => { fetch('/api/kunder/sikkerhetskopi', { cache: 'no-store' }).then((r) => r.json()).then(setD).catch(() => {}); }, []);
  if (!d?.aktivert || !d.na) return null;
  const siste = d.kopier[0];
  const f = siste?.filer['kunder/kunder.json'];
  return (
    <p className="dempet liten-tekst">
      Registrert nå: {d.na.selskaper} selskaper ({d.na.medStatus} med kundestatus, {d.na.medAnsvarlig} med ansvarlig), {d.na.moter} møter, {d.na.kontakter} kontaktpersoner og {d.na.notater} notater.
      {siste ? ` Siste sikkerhetskopi ${new Date(siste.tidspunkt).toLocaleString('nb-NO', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}${f ? ` (${f.selskaper} selskaper, ${f.moter} møter, ${f.kontakter} kontakter, ${f.notater} notater)` : ''}. Det tas en kopi automatisk hver dag, og de siste ${Math.min(60, d.antall || 60)} beholdes.` : ' Den første sikkerhetskopien tas i dag.'}
    </p>
  );
}

// ---------------------------------------------------------------------------------------------------------
// 1. Oversikt
// ---------------------------------------------------------------------------------------------------------
export function KsOversikt() {
  const { data: marked } = useLat<MarkedData>(api('marked'));
  const { data: acc } = useLat<AccessData>(S().id === 'helse' ? '/api/access' : '');
  const { data: kunder } = useKunder();
  const [person, setPerson] = usePerson();
  const [sektor, setSektor] = useSektorFilter();
  const [status, setStatus] = useStatusFilter();
  const [antBehov, setAntBehov] = useState(10);
  const alle = useAlleSelskaper(marked, kunder);
  const anledninger = useAnledninger(marked, acc);
  const idag = iso(new Date());

  if (!marked || !acc || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;
  const k = (n: string) => kunder.kunder[n];
  const passer = (s: Selskap) => (!sektor || s.sektor === sektor) && statusPasser(status, k(s.nokkel)) && gjelder(person, k(s.nokkel)?.ansvarlig);
  const selskapAv = new Map(alle.map((s) => [s.nokkel, s]));

  // Ukens møter
  const [fra, til] = periodeGrenser(helg() ? 'nesteuke' : 'uke');
  const moter = alleMoter(kunder).filter((m) => m.dato >= fra && m.dato <= til && m.dato >= idag && gjelder(person, m.deltakere, m.ansvarlig)
    && (!sektor || selskapAv.get(m.nokkel)?.sektor === sektor) && statusPasser(status, k(m.nokkel)));

  // Krever oppmerksomhet (det teamet har registrert)
  const behov = alle.filter(passer).map((s) => ({ s, b: oppfolgingsbehov(k(s.nokkel), idag) })).filter((x): x is { s: Selskap; b: Behov } => !!x.b)
    .sort((a, b) => a.b.prio - b.b.prio || (k(a.s.nokkel)?.sistKontakt || '').localeCompare(k(b.s.nokkel)?.sistKontakt || ''));
  const aktive = alle.filter((s) => passer(s) && iAktivProsess(k(s.nokkel)));

  // Utvikling hos kunder og prospekter (automatisk innhentet)
  const folger = alle.filter((s) => (k(s.nokkel)?.status === 'kunde' || k(s.nokkel)?.status === 'prospekt') && passer(s));
  const utvikling = folger.map((s) => ({ s, a: anledninger.get(s.nokkel) })).filter((x) => x.a).sort((a, b) => b.a!.poeng - a.a!.poeng);
  // Nye salgsmuligheter: selskaper uten status med sterk grunn nå
  const nye = marked.selskaper.filter((s) => !k(s.nokkel)?.status && (!sektor || s.sektor === sektor) && anledninger.has(s.nokkel))
    .map((s) => ({ s, a: anledninger.get(s.nokkel)! })).sort((a, b) => b.a.poeng - a.a.poeng);

  return (
    <>
      <div className="lokale-filtre">
        <PersonVelger person={person} sett={setPerson} kunder={kunder} />
        <SektorVelger verdi={sektor} sett={setSektor} sektorer={sektorerMedEgne(marked)} />
        <StatusVelger verdi={status} sett={setStatus} />
      </div>

      <div className="motestripe">
        <div className="motestripe-hode">
          <b>{moter.length === 0 ? `Ingen møter ${helg() ? 'neste uke' : 'resten av uken'}` : `${moter.length} ${moter.length === 1 ? 'møte' : 'møter'} ${helg() ? 'neste uke' : 'denne uken'}`}</b>
          <span className="dempet">uke {ukenummer(new Date(fra))}{person ? ` · ${person}` : ''}</span>
          <a className="lenkeknapp" href="#kunder/moter">Alle møter →</a>
        </div>
        {moter.length > 0 && (
          <ul>
            {moter.map((m) => {
              const s = selskapAv.get(m.nokkel);
              return (
                <li key={m.nokkel + m.id}>
                  <span className="mote-tid">{ukedag(m.dato)} {datoKort(m.dato)}{m.tid ? ` kl. ${m.tid}` : ''}</span>
                  <button className="navnlenke" onClick={() => apneSelskap(m.nokkel)}><b>{s?.navn || m.nokkel}</b></button>
                  <span className="dempet">{m.tema}{m.deltakere ? ` · ${m.deltakere}` : ''}</span>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      <div className="stats kompakt">
        <Stat tall={moter.length} etikett={helg() ? 'møter neste uke' : 'møter resten av uken'} />
        <Stat tall={aktive.length} etikett="i aktiv oppfølging" hint="kunder, prospekter og selskaper med fase" />
        <Stat tall={behov.length} etikett="trenger oppfølging" hint={`${behov.filter((x) => x.b.prio <= 2).length} haster`} />
        <Stat tall={utvikling.length} etikett="kunder og prospekter med nytt" hint="i Nye metoder, DMP eller EMA" />
        <Stat tall={nye.length} etikett="nye salgsmuligheter" hint="selskaper uten status med en grunn nå" />
      </div>

      <div className="rutenett-sidepanel">
        <Seksjon tittel={`Krever oppmerksomhet (${behov.length})`} hoyre={<KildeMerke />}>
          {behov.length === 0 ? <p className="tomt">Ingenting som haster{person ? ` for ${person}` : ''}. Alle aktive selskaper har en avtale eller nylig kontakt.</p> : (
            <ul className="behov-liste">
              {behov.slice(0, antBehov).map(({ s, b }) => {
                const ki = k(s.nokkel)!;
                return (
                  <li key={s.nokkel}>
                    <span className="besl-merke" style={{ ['--bf' as string]: BEHOV_FARGE[b.type] }}>{BEHOV_NAVN[b.type]}</span>
                    <div>
                      <SelskapNavn s={s} status={ki.status} liten />
                      <div className="liten-tekst">{b.tekst}</div>
                      <div className="dempet liten-tekst">{[ki.fase && FASE_NAVN[ki.fase], ki.ansvarlig ? `ansvarlig ${ki.ansvarlig}` : 'ingen ansvarlig', ki.sistKontakt && `sist kontakt ${datoKort(ki.sistKontakt)}`].filter(Boolean).join(' · ')}</div>
                      {ki.kommentar && <div className="dempet liten-tekst">«{ki.kommentar.slice(0, 140)}{ki.kommentar.length > 140 ? ' …' : ''}»</div>}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {behov.length > antBehov && <button className="lenkeknapp" onClick={() => setAntBehov(antBehov + 20)}>Vis {Math.min(20, behov.length - antBehov)} til</button>}
          <p className="dempet liten-tekst">Bygger på fase, siste kontakt, avtalt møte, møtene og ansvarlig slik teamet har registrert dem. Oppdater i <a href="#kunder/pitch">Salgsoppfølging</a>.</p>
        </Seksjon>

        <div>
          <Seksjon tittel="Nytt hos kunder og prospekter" hoyre={<KildeMerke auto />}>
            {utvikling.length === 0 ? <p className="tomt">Ingen nye saker for {folger.length ? 'kundene og prospektene' : 'selskaper med kundestatus'} akkurat nå.</p> : (
              <ul className="kortliste">
                {utvikling.slice(0, 8).map(({ s, a }) => (
                  <li key={s.nokkel}>
                    <SelskapNavn s={s} status={k(s.nokkel)?.status} liten />
                    {a!.anl.slice(0, 2).map((x, i) => <div key={i} className="liten-tekst"><span className="anledning-type" style={{ color: x.farge }}>{x.type}</span> {x.navn} {x.tekst.slice(0, 110)}{x.tekst.length > 110 ? ' …' : ''}</div>)}
                  </li>
                ))}
              </ul>
            )}
            <p className="dempet liten-tekst">Detaljene om Nye metoder, DMP og EMA ligger under <a href="#kunder/regulatorisk">Salgsmuligheter › Regulatoriske saker</a>.</p>
          </Seksjon>
          <Seksjon tittel="Nye salgsmuligheter" hoyre={<KildeMerke auto />}>
            {nye.length === 0 ? <p className="tomt">Ingen nye akkurat nå.</p> : (
              <ul className="kortliste">
                {nye.slice(0, 6).map(({ s, a }) => (
                  <li key={s.nokkel}>
                    <SelskapNavn s={s} liten />
                    <div className="liten-tekst"><span className="anledning-type" style={{ color: a.anl[0].farge }}>{a.anl[0].type}</span> {a.anl[0].navn} {a.anl[0].tekst.slice(0, 110)}{a.anl[0].tekst.length > 110 ? ' …' : ''}</div>
                  </li>
                ))}
              </ul>
            )}
            <p className="dempet liten-tekst"><a href="#kunder/salg">Alle {nye.length} salgsmulighetene →</a></p>
          </Seksjon>
        </div>
      </div>
      <Sikkerhetskopi />
    </>
  );
}

// ---------------------------------------------------------------------------------------------------------
// 3. Selskaper: register og profil
// ---------------------------------------------------------------------------------------------------------
export function KsSelskaper() {
  const { data: marked } = useLat<MarkedData>(api('marked'));
  const { data: kunder } = useKunder();
  const [person, setPerson] = usePerson();
  const [sektor, setSektor] = useSektorFilter();
  const [status, setStatus] = useStatusFilter();
  const [visning, setVisning] = useState<'register' | 'kontakter'>('register');
  const [sok, setSok] = useState('');
  const [antall, setAntall] = useState(60);
  const [valgt, setValgt] = useState('');
  const alle = useAlleSelskaper(marked, kunder);
  useSendt('crm-valgt', (v) => { setValgt(v); setVisning('register'); window.scrollTo({ top: 0 }); });
  const idag = iso(new Date());

  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;
  const s = valgt ? alle.find((x) => x.nokkel === valgt) : undefined;
  if (s) return <SelskapProfil s={s} marked={marked} tilbake={() => setValgt('')} />;

  const k = (n: string) => kunder.kunder[n];
  const q = sok.trim().toLowerCase();
  const rang: Record<string, number> = { kunde: 0, prospekt: 1, tidligere: 2 };
  const liste = alle.filter((x) => (!sektor || x.sektor === sektor) && statusPasser(status, k(x.nokkel)) && gjelder(person, k(x.nokkel)?.ansvarlig)
      && (!q || [x.navn, x.ledelse?.dagligLeder, ...(k(x.nokkel)?.kontakter || []).flatMap((p) => [p.navn, p.epost])].some((t) => t?.toLowerCase().includes(q))))
    .sort((a, b) => (rang[k(a.nokkel)?.status || ''] ?? 3) - (rang[k(b.nokkel)?.status || ''] ?? 3) || a.navn.localeCompare(b.navn, 'nb'));
  const sektorer = sektorerMedEgne(marked);
  const tell = (st: KundeStatus) => alle.filter((x) => k(x.nokkel)?.status === st).length;

  return (
    <>
      <div className="lokale-filtre">
        <input className="sokefelt" type="search" placeholder="Søk etter selskap, person eller e-post …" value={sok} onChange={(e) => setSok(e.target.value)} />
        <PersonVelger person={person} sett={setPerson} kunder={kunder} />
        <SektorVelger verdi={sektor} sett={setSektor} sektorer={sektorer} />
        <StatusVelger verdi={status} sett={setStatus} />
      </div>
      <div className="stats kompakt">
        <Stat tall={alle.length} etikett="selskaper i registeret" hint={`${alle.filter((x) => x.sektor === 'egen').length} lagt inn av teamet`} />
        <Stat tall={tell('kunde')} etikett="kunder" />
        <Stat tall={tell('prospekt')} etikett="prospekter" />
        <Stat tall={tell('tidligere')} etikett="tidligere kunder" />
        <Stat tall={Object.values(kunder.kunder).reduce((a, x) => a + (x.kontakter?.length || 0), 0)} etikett="kontaktpersoner" />
      </div>
      <div className="lokale-filtre">
        <div className="segment" role="group" aria-label="Visning">
          <button className={visning === 'register' ? 'på' : ''} onClick={() => setVisning('register')}>Register</button>
          <button className={visning === 'kontakter' ? 'på' : ''} onClick={() => setVisning('kontakter')}>Kontaktinfo</button>
        </div>
      </div>
      {visning === 'kontakter' ? <Kontaktinfo /> : (
        <Seksjon tittel={`Selskaper (${liste.length})`}>
          {liste.length === 0 ? <p className="tomt">Ingen treff med disse filtrene.</p> : (
            <div className="pitch-rull">
              <table className="tabell bred register">
                <thead><tr><th>Selskap</th><th>Sektor</th><th>Status</th><th>Ansvarlig hos WA</th><th>Fase</th><th>Kontakter</th><th>Neste møte</th><th>Siste kontakt</th></tr></thead>
                <tbody>
                  {liste.slice(0, antall).map((x) => {
                    const ki = k(x.nokkel);
                    const neste = (ki?.moter || []).find((m) => m.dato >= idag)?.dato || (ki?.avtaltMote && ki.avtaltMote >= idag ? ki.avtaltMote : undefined);
                    return (
                      <tr key={x.nokkel} className="klikkbar" onClick={() => setValgt(x.nokkel)}>
                        <td><b>{x.navn}</b>{x.sektor === 'egen' && <span className="dempet liten-tekst"> (lagt inn av teamet)</span>}</td>
                        <td className="dempet">{sektorer.find((y) => y.id === x.sektor)?.navn}</td>
                        <td>{ki?.status && <span className="status-merke" style={{ ['--sf' as string]: STATUS_FARGE[ki.status] }}>{STATUS_NAVN[ki.status]}</span>}</td>
                        <td>{ki?.ansvarlig && <span className="ansvarlig-celle"><Avatar navn={ki.ansvarlig} str={22} /> {ki.ansvarlig}</span>}</td>
                        <td>{ki?.fase && <span style={{ color: FASE_FARGE[ki.fase] }}>{FASE_NAVN[ki.fase]}</span>}</td>
                        <td>{ki?.kontakter?.length || ''}</td>
                        <td>{neste ? datoKort(neste) : ''}</td>
                        <td>{ki?.sistKontakt ? datoKort(ki.sistKontakt) : ''}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {liste.length > antall && <button className="knapp knapp--stille" onClick={() => setAntall(antall + 100)}>Vis flere ({liste.length - antall} til)</button>}{antall > 60 && <button className="knapp knapp--stille" onClick={() => setAntall(60)}>Vis færre</button>}
          <p className="dempet liten-tekst">Klikk på et selskap for profilen: kontaktpersoner, ansvarlig, status, saker, salgsmuligheter, møter og notater. Selskapene kommer fra markedslisten (Brønnøysund) og fra det teamet har lagt inn selv.</p>
        </Seksjon>
      )}
    </>
  );
}

/** Profilen til ett selskap i Kunder og salg. Alt teamet har registrert, og det som er hentet automatisk, hver for seg. */
function SelskapProfil({ s, marked, tilbake }: { s: Selskap & { egenSektor?: string }; marked: MarkedData; tilbake: () => void }) {
  const { data: acc } = useLat<AccessData>(S().id === 'helse' ? '/api/access' : '');
  const { data: kunder, lagre, feil } = useKunder();
  const [nyttMote, setNyttMote] = useState(false);
  const [kommentar, setKommentar] = useState('');
  const k: KundeInfo = kunder?.kunder[s.nokkel] || ({} as KundeInfo);
  useEffect(() => { setKommentar(k.kommentar || ''); }, [k.kommentar]);
  const idag = iso(new Date());
  const anl = useMemo(() => (acc && !s.nokkel.startsWith('egen-') ? analyserSelskap(s, acc, { marked }).anl : []), [acc, s, marked]);
  const sett = (felt: Parameters<typeof lagre>[1]['felt']) => lagre(s.nokkel, { felt });
  const sektor = s.sektor === 'egen' ? s.egenSektor || 'Lagt inn av teamet' : marked.sektorer.find((x) => x.id === s.sektor)?.navn;
  const moter = (k.moter || []).map((m) => ({ ...m, nokkel: s.nokkel }));
  const kommende = moter.filter((m) => m.dato >= idag);
  const holdt = moter.filter((m) => m.dato < idag).reverse();
  const behov = oppfolgingsbehov(k, idag);

  return (
    <>
      <p><button className="lenkeknapp" onClick={tilbake}>← Alle selskaper</button></p>
      <div className="kunde-hode">
        {s.logo ? <img className="logo stor" src={s.logo} alt="" /> : <span className="logo stor tom">{s.navn.slice(0, 2)}</span>}
        <div>
          <p className="eyebrow">{[sektor, s.gruppe].filter(Boolean).join(' · ')}</p>
          <h2>{s.navn} {k.status && <span className="status-merke" style={{ ['--sf' as string]: STATUS_FARGE[k.status] }}>{STATUS_NAVN[k.status]}</span>}</h2>
          {behov && <p className="liten-tekst"><span className="besl-merke" style={{ ['--bf' as string]: BEHOV_FARGE[behov.type] }}>{BEHOV_NAVN[behov.type]}</span> {behov.tekst}</p>}
          <p className="kunde-lenker">
            {!s.nokkel.startsWith('egen-') && <a className="knapp" href={`/rapport?selskap=${s.nokkel}`} target="_blank" rel="noreferrer">Selskapsrapport (PDF)</a>}
            {!s.nokkel.startsWith('egen-') && <button className="navnlenke" onClick={() => apneKundekort(s.nokkel)}>Markedsprofil</button>}
            <a href="#kunder/pitch">Salgsoppfølging</a>
          </p>
        </div>
      </div>

      <div className="rutenett-sidepanel">
        <div>
          <Seksjon tittel="Kunde og salg" hoyre={<KildeMerke />}>
            <div className="profil-felt">
              <label className="velger liten"><span className="eyebrow">Kundestatus</span>
                <select value={k.status || ''} onChange={(e) => sett({ status: e.target.value as KundeStatus | '' })}>
                  <option value="">Ingen</option>
                  {(['kunde', 'prospekt', 'tidligere'] as KundeStatus[]).map((x) => <option key={x} value={x}>{STATUS_NAVN[x]}</option>)}
                </select>
              </label>
              <label className="velger liten"><span className="eyebrow">Fase</span>
                <select value={k.fase || ''} onChange={(e) => sett({ fase: e.target.value as PitchFase | '' })} style={k.fase ? { borderColor: FASE_FARGE[k.fase], color: FASE_FARGE[k.fase] } : undefined}>
                  <option value="">Ikke satt</option>
                  {FASER.map((x) => <option key={x} value={x}>{FASE_NAVN[x]}</option>)}
                </select>
              </label>
              <div className="velger liten"><span className="eyebrow">Ansvarlig hos WA</span><TeamVelger verdi={k.ansvarlig} sett={(v) => sett({ ansvarlig: v })} /></div>
              <div className="velger liten"><span className="eyebrow">Siste kontakt</span><DatoFelt verdi={k.sistKontakt} lagre={(v) => sett({ sistKontakt: v })} /></div>
              <div className="velger liten"><span className="eyebrow">Avtalt møte</span><DatoFelt verdi={k.avtaltMote} lagre={(v) => sett({ avtaltMote: v })} /></div>
            </div>
            <label className="profil-kommentar"><span className="eyebrow">Kommentar / neste steg</span>
              <textarea rows={2} value={kommentar} placeholder="Neste steg …" onChange={(e) => setKommentar(e.target.value)} onBlur={() => kommentar !== (k.kommentar || '') && sett({ kommentar })} />
            </label>
            {feil && <p className="feilmelding">{feil}</p>}
            {k.endret && <p className="dempet liten-tekst">Sist endret {datoKort(k.endret.slice(0, 10))}{k.endretAv ? ` av ${k.endretAv}` : ''}.</p>}
          </Seksjon>

          <Seksjon tittel={`Møter (${moter.length})`} hoyre={<button className="knapp" onClick={() => setNyttMote(!nyttMote)}>{nyttMote ? 'Lukk' : 'Nytt møte'}</button>}>
            {nyttMote && <NyttMote nokkel={s.nokkel} ferdig={() => setNyttMote(false)} />}
            <h4 className="eyebrow">Kommende</h4>
            <MoteDager moter={kommende} slett={(m) => lagre(s.nokkel, { slettMote: m.id })} tomt="Ingen kommende møter." />
            <h4 className="eyebrow">Gjennomført</h4>
            <MoteDager moter={holdt} slett={(m) => lagre(s.nokkel, { slettMote: m.id })} tomt="Ingen møter registrert ennå." />
          </Seksjon>

          <Seksjon tittel={`Notater og kommentarer (${k.notater?.length || 0})`} hoyre={<KildeMerke />}><Notater nokkel={s.nokkel} /></Seksjon>
        </div>

        <div>
          <Seksjon tittel="Kontaktpersoner"><KontaktListe s={s} /></Seksjon>
          <Seksjon tittel="Saker og salgsmuligheter" hoyre={<KildeMerke auto />}>
            {s.nokkel.startsWith('egen-') ? <p className="tomt">Selskapet er lagt inn av teamet og står ikke i markedslisten, så det finnes ingen automatisk innhentede saker.</p>
              : !acc ? <p className="laster"><span className="spinner" /> Laster …</p>
              : anl.length === 0 ? <p className="tomt">Ingenting i Nye metoder, hos DMP eller EMA akkurat nå.</p> : (
                <ul className="anledninger kompakt">
                  {anl.slice(0, 8).map((a, i) => (
                    <li key={i} style={{ ['--af' as string]: a.farge }}>
                      <span className="anledning-type">{a.type}</span>
                      <p><b>{a.navn}</b> {a.tekst}{a.url && <> <a href={a.url} target="_blank" rel="noreferrer">{a.urlTekst || 'Kilde'}</a></>}</p>
                    </li>
                  ))}
                </ul>
              )}
          </Seksjon>
        </div>
      </div>
    </>
  );
}
