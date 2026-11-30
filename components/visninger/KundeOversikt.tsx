'use client';
import { useEffect, useMemo, useState } from 'react';
import { Seksjon, Segment, Stat } from '../felles';
import { useLat } from './Innspill';
import { sendTil } from '../GlobalSok';
import {
  useKunder, STATUS_NAVN, STATUS_FARGE, alleMoter, periodeGrenser, waPersoner, gjelder, ukeStart, ukenummer, iso, ukedag,
  MoteDager, NyttMote, IkkeAktivert, type Periode,
} from './kunder';
import { datoKort } from '@/lib/analyse';
import { rxAv, kommendeSakslister, kundeSignaler } from '@/lib/kundesignal';
import { delTittel } from '@/lib/selskapsanalyse';
import type { AccessData, KundeData, KundeStatus, MarkedData, Selskap } from '@/lib/types';

/** Åpner kundekortet for et selskap. */
export function apneKundekort(nokkel: string) {
  sendTil('kunde-valgt', nokkel);
  location.hash = 'kunder/kundekort';
}
/** Åpner selskapsradaren (analysen) for et selskap. */
export function apneProfil(nokkel: string) {
  sendTil('kunde-valgt', nokkel);
  location.hash = 'kunder/radar';
}

export function SelskapNavn({ s, status, liten }: { s: Selskap; status?: KundeStatus; liten?: boolean }) {
  return (
    <span className={`selskap-navn firmanavn${liten ? ' liten' : ''}`}>
      {s.logo ? <img className="logo" src={s.logo} alt="" width={liten ? 18 : 28} height={liten ? 18 : 28} /> : <span className="logo tom">{s.navn.slice(0, 2)}</span>}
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
const helg = () => [0, 6].includes(new Date().getDay());
const dagerFra = (n: number) => iso(new Date(Date.now() + n * 86400000));

/** «Hvem hos WA»: valget huskes og følger med mellom underfanene. */
function usePerson() {
  const [person, setRaw] = useState('');
  useEffect(() => { try { setRaw(localStorage.getItem(PERSON) || ''); } catch { /* ok */ } }, []);
  const sett = (v: string) => { setRaw(v); try { localStorage.setItem(PERSON, v); } catch { /* ok */ } };
  return [person, sett] as const;
}

function PersonVelger({ person, sett, kunder }: { person: string; sett: (v: string) => void; kunder?: KundeData | null }) {
  const personer = useMemo(() => waPersoner(kunder), [kunder]);
  if (!kunder?.aktivert || !personer.length) return null;
  return (
    <label className="velger">
      <span className="eyebrow">Hvem hos WA</span>
      <select value={person} onChange={(e) => sett(e.target.value)}>
        <option value="">Hele teamet</option>
        {personer.map((p) => <option key={p} value={p}>{p}</option>)}
      </select>
    </label>
  );
}

/** Kobler et firmanavn eller et merkenavn til et selskap i markedsdataene. */
function useFinnSelskap(marked?: MarkedData | null, acc?: AccessData | null) {
  return useMemo(() => {
    const liste = (marked?.selskaper || []).map((s) => ({ s, rx: rxAv(s.match) }));
    const register = new Map((acc?.emaRegister || []).map((r) => [r.n.toLowerCase(), r.i || '']));
    return (tekst?: string, merke?: string) => {
      const kandidat = [tekst, merke ? register.get(merke.toLowerCase()) : undefined].filter(Boolean) as string[];
      for (const t of kandidat) { const f = liste.find((x) => x.rx && x.rx.test(t)); if (f) return f.s; }
      return undefined;
    };
  }, [marked, acc]);
}

const BSF: Record<string, { navn: string; farge: string }> = {
  innfort: { navn: 'Innført', farge: '#2E9E6E' }, 'ikke-innfort': { navn: 'Ikke innført', farge: '#E5402A' }, annet: { navn: 'Annet', farge: '#8A877F' },
};
const BF: Record<string, { navn: string; farge: string }> = {
  full: { navn: 'Full vurdering', farge: '#2F86B8' }, forenklet: { navn: 'Forenklet vurdering', farge: '#2F86B8' }, prisnotat: { navn: 'Prisnotat', farge: '#2F86B8' },
  'ikke-oppdrag': { navn: 'Ikke oppdrag', farge: '#8A877F' }, avsluttet: { navn: 'Avsluttet', farge: '#8A877F' }, utsatt: { navn: 'Utsatt', farge: '#DDA21A' },
  opprettholdt: { navn: 'Opprettholdt', farge: '#8A877F' }, orientering: { navn: 'Orientering', farge: '#8A877F' }, annet: { navn: 'Annet', farge: '#8A877F' },
};
const EMA_MERKE: Record<string, { navn: string; farge: string }> = {
  godkjent: { navn: 'Godkjent i EU', farge: '#2E9E6E' }, opinion: { navn: 'Positiv CHMP', farge: '#8A5AB0' },
  avslag: { navn: 'Avslag', farge: '#E5402A' }, trukket: { navn: 'Trukket', farge: '#8A877F' },
};
const BLA_MERKE = (status?: string) =>
  /§2|forhåndsgodkjent/i.test(status || '') ? { navn: 'Innvilget', farge: '#2E9E6E' }
  : /avslag/i.test(status || '') ? { navn: 'Avslag', farge: '#E5402A' }
  : /§3|individuell/i.test(status || '') ? { navn: 'Individuell stønad', farge: '#DDA21A' }
  : /ferdigstilt/i.test(status || '') ? { navn: 'Ferdig vurdert', farge: '#3D99C7' }
  : { navn: status || 'Avsluttet', farge: '#8A877F' };
type Kilde = 'bsf' | 'bf' | 'ema' | 'bla';
interface BeslRad { merke: { navn: string; farge: string }; navn: string; tekst: string; url?: string; s?: Selskap; firma: string; ekstra: string }
interface BeslGruppe { id: string; tittel: string; lenke?: { href: string; tekst: string }; rader: BeslRad[] }

/**
 * Aktuelt: det som skjer med kundenes saker. Siste beslutninger i Nye metoder, kommende sakslister,
 * blå resept hos DMP og nytt fra EMA, med en smal stripe over ukens møter øverst.
 */
export function KundeOversikt() {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: acc } = useLat<AccessData>('/api/access');
  const { data: kunder } = useKunder();
  const [person, setPerson] = usePerson();
  const [utvalg, setUtvalg] = useState<'mine' | 'alle' | ''>('');
  const [kilde, setKilde] = useState<Kilde>('bsf');
  const [antallMoter, setAntallMoter] = useState(3);
  const [alleSaker, setAlleSaker] = useState(false);
  const finnSelskap = useFinnSelskap(marked, acc);
  const idag = iso(new Date());

  // Selskapene vi følger: kunder og prospekter (filtrert på ansvarlig hvis en person er valgt)
  const folger = useMemo(() => {
    const m = new Map<string, KundeStatus>();
    for (const [n, k] of Object.entries(kunder?.kunder || {})) if ((k.status === 'kunde' || k.status === 'prospekt') && gjelder(person, k.ansvarlig)) m.set(n, k.status);
    return m;
  }, [kunder, person]);
  const harKunder = folger.size > 0;
  const modus = utvalg || (harKunder ? 'mine' : 'alle');
  const bare = modus === 'mine';
  const statusAv = (s?: Selskap) => (s ? kunder?.kunder[s.nokkel]?.status : undefined);
  const tell = (s?: Selskap) => !bare || (!!s && folger.has(s.nokkel));

  // Siste seks måneder fra alle fire kilder, gruppert per møte (Nye metoder) eller per måned (EMA, DMP)
  const alleGrupper = useMemo(() => {
    const ut: Record<Kilde, BeslGruppe[]> = { bsf: [], bf: [], ema: [], bla: [] };
    if (!acc) return ut;
    const fra = dagerFra(-183);
    for (const k of ['bsf', 'bf'] as const) {
      const moter = (k === 'bsf' ? acc.beslutningsforum : acc.bestillerforum) || [];
      ut[k] = moter.filter((m) => m.dato >= fra && m.saker?.length).sort((a, b) => b.dato.localeCompare(a.dato)).map((m) => ({
        id: m.dato, tittel: `${k === 'bsf' ? 'Beslutningsforum' : 'Bestillerforum'} ${datoKort(m.dato)}`,
        lenke: m.dokumenter.protokoll ? { href: m.dokumenter.protokoll, tekst: 'Protokoll (PDF)' } : undefined,
        rader: m.saker!.map((x) => {
          const metode = acc.metoder?.[x.ider[0]];
          const { navn, indikasjon } = delTittel(x.tittel);
          return {
            merke: (k === 'bsf' ? BSF : BF)[x.status] || BF.annet, navn, tekst: indikasjon,
            url: `https://www.nyemetoder.no/metoder/${x.ider[0].toLowerCase()}/`,
            s: finnSelskap(metode?.selskap, /\(([^)]+)\)/.exec(x.tittel)?.[1]), firma: metode?.selskap || 'Selskap ikke oppgitt', ekstra: x.ider.join(', '),
          };
        }),
      }));
    }
    const perMaaned = (rader: (BeslRad & { dato: string })[], navn: string) => {
      const g = new Map<string, BeslRad[]>();
      for (const r of rader.sort((a, b) => b.dato.localeCompare(a.dato))) g.set(r.dato.slice(0, 7), [...(g.get(r.dato.slice(0, 7)) || []), r]);
      return [...g].map(([m, r]) => ({ id: m, tittel: `${navn}, ${new Date(m + '-15').toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' })}`, rader: r }));
    };
    ut.ema = perMaaned((acc.ema || []).filter((e) => e.dato >= fra && !e.generisk).map((e) => ({
      dato: e.dato, merke: EMA_MERKE[e.type], navn: e.navn, url: e.url,
      tekst: [e.virkestoff, e.omrade.slice(0, 2).join(', ')].filter(Boolean).join(' · '),
      s: finnSelskap(e.innehaver), firma: e.innehaver || '',
      ekstra: `${datoKort(e.dato)}${e.orphan ? ' · orphan' : ''}${e.biotilsvarende ? ' · biotilsvarende' : ''} · ${e.nm?.length ? `i Nye metoder (${e.nm.join(', ')})` : 'ikke i Nye metoder ennå'}`,
    })), 'EMA');
    ut.bla = perMaaned((acc.blaresept?.status || []).filter((b) => b.avsluttet && b.avsluttet >= fra).map((b) => ({
      dato: b.avsluttet!, merke: BLA_MERKE(b.status), navn: b.preparat, tekst: [b.sykdom, b.indikasjon].filter(Boolean).join(' · '),
      s: finnSelskap(b.firma, b.preparat), firma: b.firma || '',
      ekstra: `${datoKort(b.avsluttet!)}${b.dager ? ` · ${b.dager} dager hos DMP` : ''}`,
    })), 'Blå resept');
    return ut;
  }, [acc, finnSelskap]);

  const kommende = useMemo(() => (acc ? kommendeSakslister(acc) : []), [acc]);
  const moter = useMemo(() => alleMoter(kunder), [kunder]);

  if (!marked || !acc) return <p className="laster"><span className="spinner" /> Laster …</p>;
  const selskapAv = new Map(marked.selskaper.map((s) => [s.nokkel, s]));
  const [fra, til] = periodeGrenser(helg() ? 'nesteuke' : 'uke');
  const ukensMoter = moter.filter((m) => m.dato >= fra && m.dato <= til && m.dato >= idag && gjelder(person, m.deltakere, m.ansvarlig));

  const filtrer = (g: BeslGruppe[]) => g.map((x) => ({ ...x, rader: x.rader.filter((r) => tell(r.s)) })).filter((x) => x.rader.length);
  const grupper = filtrer(alleGrupper[kilde]);
  const antall = (k: Kilde) => filtrer(alleGrupper[k]).reduce((n, g) => n + g.rader.length, 0);
  const visGrupper = grupper.length ? (bare ? grupper : grupper.slice(0, 3)) : bare ? alleGrupper[kilde].slice(0, 1) : [];
  const sakslister = kommende.map(({ forum: f, mote }) => ({
    forum: f, mote,
    saker: mote.sakslisteSaker!.map((x) => ({ ...x, s: finnSelskap(acc.metoder?.[x.ider[0]]?.selskap, /\(([^)]+)\)/.exec(x.tittel)?.[1]) })).filter((x) => tell(x.s)),
  })).filter((x) => x.saker.length);
  const aapneBla = (acc.blaresept?.status || []).filter((b) => !b.avsluttet).map((b) => ({ b, s: finnSelskap(b.firma, b.preparat) }))
    .filter(({ s }) => tell(s))
    .sort((a, b) => Number(b.b.status === 'Klokkestopp') - Number(a.b.status === 'Klokkestopp') || (b.b.dager || 0) - (a.b.dager || 0));
  const antSaksliste = sakslister.reduce((n, x) => n + x.saker.length, 0);
  const hvem = bare ? (person ? `${person}s kunder og prospekter` : 'kunder og prospekter') : 'alle selskaper';
  const KILDER: { id: Kilde; navn: string }[] = [
    { id: 'bsf', navn: `Beslutningsforum (${antall('bsf')})` }, { id: 'bf', navn: `Bestillerforum (${antall('bf')})` },
    { id: 'ema', navn: `EMA (${antall('ema')})` }, { id: 'bla', navn: `Blå resept (${antall('bla')})` },
  ];
  const tomTekst: Record<Kilde, string> = { bsf: 'beslutninger i Beslutningsforum', bf: 'saker i Bestillerforum', ema: 'nytt fra EMA', bla: 'avgjorte blåreseptsaker hos DMP' };
  const fullside: Record<Kilde, [string, string]> = { bsf: ['#access/beslutning', 'Access › Nye metoder'], bf: ['#access/bestilling', 'Access › Nye metoder'], ema: ['#access/ema', 'Access › EMA'], bla: ['#access/blaresept', 'Access › Blå resept'] };

  return (
    <>
      {kunder && !kunder.aktivert && <IkkeAktivert />}
      <div className="lokale-filtre">
        <PersonVelger person={person} sett={setPerson} kunder={kunder} />
        {harKunder && <Segment etikett="Vis saker for" verdi={modus} sett={setUtvalg} valg={[{ id: 'mine', navn: 'Kunder og prospekter' }, { id: 'alle', navn: 'Alle selskaper' }]} />}
      </div>

      {kunder?.aktivert && (
        <div className="motestripe">
          <div className="motestripe-hode">
            <b>{ukensMoter.length === 0 ? `Ingen møter ${helg() ? 'neste uke' : 'resten av uken'}` : `${ukensMoter.length} ${ukensMoter.length === 1 ? 'møte' : 'møter'} ${helg() ? 'neste uke' : 'denne uken'}`}</b>
            <span className="dempet">uke {ukenummer(new Date(fra))}{person ? ` · ${person}` : ''}</span>
            <a className="lenkeknapp" href="#kunder/moter">Alle møter →</a>
          </div>
          {ukensMoter.length > 0 && (
            <ul>
              {ukensMoter.slice(0, antallMoter).map((m) => {
                const s = selskapAv.get(m.nokkel!);
                return (
                  <li key={m.id}>
                    <span className="mote-tid">{ukedag(m.dato)} {datoKort(m.dato)}{m.tid ? ` kl. ${m.tid}` : ''}</span>
                    {s ? <button className="navnlenke" onClick={() => apneKundekort(s.nokkel)}><b>{s.navn}</b></button> : <b>{m.nokkel}</b>}
                    <span className="dempet">{m.tema}</span>
                  </li>
                );
              })}
              {ukensMoter.length > antallMoter && <li><button className="lenkeknapp" onClick={() => setAntallMoter(99)}>og {ukensMoter.length - antallMoter} til</button></li>}
            </ul>
          )}
        </div>
      )}

      <div className="stats kompakt">
        <Stat tall={antall('bsf')} etikett="beslutninger i Beslutningsforum" hint={`siste seks måneder, ${hvem}`} />
        <Stat tall={antSaksliste} etikett="saker på kommende sakslister" hint={hvem} />
        <Stat tall={aapneBla.length} etikett="åpne blåreseptsaker hos DMP" hint={`${aapneBla.filter((x) => x.b.status === 'Klokkestopp').length} med klokkestopp`} />
        <Stat tall={antall('ema')} etikett="nytt fra EMA" hint={`siste seks måneder, ${hvem}`} />
      </div>

      <div className="rutenett-sidepanel">
        <Seksjon tittel="Siste beslutninger">
          <div className="lokale-filtre"><Segment etikett="Kilde" verdi={kilde} sett={setKilde} valg={KILDER} /></div>
          {grupper.length === 0 && (
            <p className="tomt">Ingen {tomTekst[kilde]} for {hvem} de siste seks månedene.{bare && alleGrupper[kilde].length ? ' Her er det siste for alle selskaper:' : ''}</p>
          )}
          {visGrupper.map((g) => (
            <div key={g.id} className="besl-mote">
              <h4>{g.tittel} <span className="dempet">({g.rader.length})</span> {g.lenke && <a className="lenkeknapp liten" href={g.lenke.href} target="_blank" rel="noreferrer">{g.lenke.tekst}</a>}</h4>
              <ul className="besl-liste">
                {g.rader.map((r, i) => {
                  const kst = statusAv(r.s);
                  return (
                    <li key={i} className={kst === 'kunde' || kst === 'prospekt' ? 'uthevet' : ''}>
                      <span className="besl-merke" style={{ ['--bf' as string]: r.merke.farge }}>{r.merke.navn}</span>
                      <div>
                        {r.url ? <a href={r.url} target="_blank" rel="noreferrer"><b>{r.navn}</b></a> : <b>{r.navn}</b>} <span className="liten-tekst">{r.tekst.slice(0, 170)}{r.tekst.length > 170 ? ' …' : ''}</span>
                        <div className="liten-tekst dempet">{r.s ? <SelskapNavn s={r.s} status={kst} liten /> : r.firma} · {r.ekstra}</div>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ))}
          {grupper.length > visGrupper.length && <p className="dempet liten-tekst">Viser de tre siste. Alt finner du under <a href={fullside[kilde][0]}>{fullside[kilde][1]}</a>.</p>}
        </Seksjon>

        <div>
          <Seksjon tittel={`Blå resept hos DMP (${aapneBla.length} åpne)`}>
            {aapneBla.length === 0 ? <p className="tomt">Ingen åpne saker for {hvem}.</p> : (
              <ul className="kortliste">{aapneBla.slice(0, bare ? 99 : 15).map(({ b, s }, i) => {
                const st = statusAv(s);
                return (
                  <li key={i} className={`${st === 'kunde' || st === 'prospekt' ? 'uthevet ' : ''}signal ${b.status === 'Klokkestopp' ? 'oransje' : 'bla'}`}>
                    <b>{b.preparat}</b> · {b.sykdom} · <em>{b.status}</em>
                    <div className="dempet liten-tekst">{s ? <SelskapNavn s={s} status={st} liten /> : b.firma}{b.dager ? ` · ${b.dager} dager hos DMP` : ''}</div>
                  </li>
                );
              })}</ul>
            )}
            {!bare && aapneBla.length > 15 && <p className="dempet liten-tekst">Viser 15 av {aapneBla.length}. Alle under <a href="#access/blaresept">Access › Blå resept</a>.</p>}
            {acc.blaresept && <p className="dempet liten-tekst">Klokkestopp betyr at DMP venter på svar fra firmaet. Kilde: <a href={acc.blaresept.kilde} target="_blank" rel="noreferrer">DMP</a>. Avgjorte saker ligger under «Blå resept» i Siste beslutninger.</p>}
          </Seksjon>
          <Seksjon tittel="Kommende sakslister">
            {sakslister.length === 0 ? (
              <p className="tomt">
                {kommende.length ? `Ingen saker for ${hvem} på sakslistene som er publisert.` : 'Ingen sakslister for kommende møter er publisert ennå. De kommer cirka en uke før møtet'}
                {!kommende.length && acc.moteplan?.beslutningsforum.find((d) => d >= idag) ? ` (neste møte i Beslutningsforum ${datoKort(acc.moteplan.beslutningsforum.find((d) => d >= idag)!)}).` : !kommende.length ? '.' : ''}
              </p>
            ) : sakslister.map(({ forum: f, mote, saker }) => (
              <div key={f + mote.dato} className="mote">
                <h4>{f} {datoKort(mote.dato)} {mote.dokumenter.saksliste && <a className="lenkeknapp liten" href={mote.dokumenter.saksliste} target="_blank" rel="noreferrer">Saksliste (PDF)</a>}</h4>
                <ul className="kortliste">{(bare || alleSaker ? saker : [...saker].sort((p, q) => Number(!!statusAv(q.s)) - Number(!!statusAv(p.s))).slice(0, 5)).map((x, i) => {
                  const st = statusAv(x.s);
                  return (
                    <li key={i} className={st === 'kunde' || st === 'prospekt' ? 'uthevet' : ''}>
                      <b>{x.ider.join(', ')}</b> {x.tittel.slice(0, 140)}{x.tittel.length > 140 ? ' …' : ''}
                      {x.s && <div><SelskapNavn s={x.s} status={st} liten /></div>}
                    </li>
                  );
                })}</ul>
                {!bare && !alleSaker && saker.length > 5 && <button className="lenkeknapp" onClick={() => setAlleSaker(true)}>Vis alle {saker.length} sakene</button>}
              </div>
            ))}
          </Seksjon>
        </div>
      </div>
    </>
  );
}

/** Møter: kalenderen for uken og måneden, med nytt møte og filter på hvem hos WA. */
export function KundeMoter() {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: kunder, lagre } = useKunder();
  const [person, setPerson] = usePerson();
  const [periode, setPeriode] = useState<Periode>(() => (helg() ? 'nesteuke' : 'uke'));
  const [nyttMote, setNyttMote] = useState(false);
  const moter = useMemo(() => alleMoter(kunder), [kunder]);

  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;
  const selskapAv = new Map(marked.selskaper.map((s) => [s.nokkel, s]));
  const [fra, til] = periodeGrenser(periode);
  const iPeriode = moter.filter((m) => m.dato >= fra && m.dato <= til && gjelder(person, m.deltakere, m.ansvarlig));
  const antall = (p: Periode) => { const [f, t] = periodeGrenser(p); return moter.filter((m) => m.dato >= f && m.dato <= t && gjelder(person, m.deltakere, m.ansvarlig)).length; };
  const periodeTekst = periode === 'uke' || periode === 'nesteuke'
    ? `Uke ${ukenummer(new Date(fra))}, ${datoKort(fra)} til ${datoKort(til)}`
    : periode === 'kommende' ? 'Fra i dag' : `${datoKort(fra)} til ${datoKort(til)}`;

  return (
    <>
      <div className="lokale-filtre"><PersonVelger person={person} sett={setPerson} kunder={kunder} /></div>
      <div className="stats kompakt">
        <Stat tall={antall('uke')} etikett="møter denne uken" hint={`uke ${ukenummer(ukeStart())}`} />
        <Stat tall={antall('nesteuke')} etikett="møter neste uke" />
        <Stat tall={antall('maned')} etikett="møter denne måneden" />
        <Stat tall={antall('nestemaned')} etikett="møter neste måned" />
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
    </>
  );
}

/** Kunder og ansvar: alle kunder og prospekter med ansvarlig, neste møte og det som er aktuelt, og fordelingen i teamet. */
export function KundeListe() {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: acc } = useLat<AccessData>('/api/access');
  const { data: kunder } = useKunder();
  const [person, setPerson] = usePerson();
  const [filter, setFilter] = useState<'alle' | KundeStatus>('alle');
  const idag = iso(new Date());

  const rader = useMemo(() => {
    if (!marked || !acc || !kunder) return [];
    return marked.selskaper.filter((s) => kunder.kunder[s.nokkel]?.status).map((s) => {
      const k = kunder.kunder[s.nokkel];
      return { s, k, neste: (k.moter || []).find((m) => m.dato >= idag), ...kundeSignaler(s, acc) };
    }).sort((a, b) => (a.neste?.dato || '9999').localeCompare(b.neste?.dato || '9999') || b.saksliste.length - a.saksliste.length || a.s.navn.localeCompare(b.s.navn, 'nb'));
  }, [marked, acc, kunder, idag]);

  if (!marked || !acc || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;
  const vis = rader.filter((x) => (filter === 'alle' || x.k.status === filter) && gjelder(person, x.k.ansvarlig));
  const telle = (st: KundeStatus) => rader.filter((x) => x.k.status === st && gjelder(person, x.k.ansvarlig)).length;
  const ansvar = new Map<string, Selskap[]>();
  for (const x of rader) if (x.k.status !== 'tidligere') for (const p of (x.k.ansvarlig || 'Ingen ansvarlig').split(/,|\bog\b|&|\//).map((t) => t.trim()).filter(Boolean)) ansvar.set(p, [...(ansvar.get(p) || []), x.s]);

  return (
    <>
      <div className="lokale-filtre">
        <PersonVelger person={person} sett={setPerson} kunder={kunder} />
        <Segment etikett="Vis" verdi={filter} sett={setFilter} valg={[{ id: 'alle', navn: 'Alle' }, { id: 'kunde', navn: 'Kunder' }, { id: 'prospekt', navn: 'Prospekter' }, { id: 'tidligere', navn: 'Tidligere' }]} />
      </div>
      <div className="stats kompakt">
        <Stat tall={telle('kunde')} etikett="kunder" />
        <Stat tall={telle('prospekt')} etikett="prospekter" />
        <Stat tall={vis.filter((x) => x.neste).length} etikett="med planlagt møte" />
        <Stat tall={vis.filter((x) => x.k.status !== 'tidligere' && !x.k.ansvarlig).length} etikett="uten ansvarlig" />
      </div>
      <div className="rutenett-sidepanel">
        <Seksjon tittel={`Kunder og prospekter (${vis.length})`}>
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
  );
}
