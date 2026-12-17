'use client';
// Aktuelt, Salgsmuligheter og Selskapsprofil for WA Maritim og WA Kritisk infrastruktur.
// Bygd på samme mønster som i WA Helse, men med kildene som finnes her: fagmediene, Stortinget og departementet,
// høringsinnspill, anbud, tidlige signaler (maritim) og tall fra Brønnøysund.
import { useEffect, useMemo, useState } from 'react';
import { useData, Seksjon, Segment, Stat } from '../felles';
import { useLat } from './Innspill';
import { useNyheter, kildeFarge } from './Nyheter';
import { useKunder, Notater, IkkeAktivert, STATUS_NAVN, STATUS_FARGE, alleMoter, periodeGrenser, gjelder, ukenummer, ukedag, iso } from './kunder';
import { KontaktListe, FASE_NAVN, FASE_FARGE } from './KundeKontakter';
import { SelskapNavn, PersonVelger, usePerson, apneKundekort } from './KundeOversikt';
import { Logo } from './Marked';
import { useSendt } from '../GlobalSok';
import { datoKort } from '@/lib/analyse';
import { S, api } from '@/lib/sektor';
import { signalerFor, TREFF_FARGE, TREFF_NAVN, type AnbudKort, type Signaler, type TidligSignal, type Treff } from '@/lib/sektorSignal';
import type { InnspillData, KundeStatus, MarkedData, Selskap } from '@/lib/types';
import type { SektorKategori } from '@/lib/sektorMarked';
import { helSetning } from '@/lib/tekst';

type Data = MarkedData & { kategorier: SektorKategori[] };
const mill = (n?: number | null) => (n == null ? '–' : `${(n / 1e6).toLocaleString('nb-NO', { maximumFractionDigits: Math.abs(n) >= 1e10 ? 0 : 1 })} mill.`);
const helg = () => [0, 6].includes(new Date().getDay());

/** Laster alt som trengs for signalene og regner dem ut for alle selskaper. */
export function useSignaler() {
  const { data } = useData();
  const { data: marked } = useLat<Data>(api('marked'));
  const { data: innspill } = useLat<InnspillData>(api('innspill'));
  const harAnbud = S().id === 'kritisk' || S().id === 'maritim';
  // Uten anbud eller tidlige signaler brukes en adresse som allerede er lastet (hooks kan ikke være betinget)
  const { data: anbud } = useLat<{ anbud: AnbudKort[] }>(harAnbud ? api('anbud') : api('marked'));
  const { data: tidlige } = useLat<{ signaler: TidligSignal[] }>(S().id === 'maritim' ? api('signaler') : api('marked'));
  const { liste: nyheter, lastet } = useNyheter();
  const signaler = useMemo(() => {
    if (!marked) return null;
    const kilder = { nyheter, elementer: data.elementer, innspill, anbud: harAnbud ? anbud?.anbud || [] : [], tidlige: S().id === 'maritim' ? tidlige?.signaler || [] : [] };
    return new Map(marked.selskaper.map((s) => [s.nokkel, signalerFor(s, kilder)]));
  }, [marked, nyheter, data.elementer, innspill, anbud, tidlige, harAnbud]);
  return { marked, signaler, klar: !!marked && lastet && !!signaler };
}

export function TreffRad({ t, s, status }: { t: Treff; s?: Selskap; status?: KundeStatus }) {
  const { data } = useData();
  const kilde = t.type === 'nyhet' ? data.nyhetskilder?.find((k) => k.id === t.kilde)?.navn || t.kilde : t.kilde;
  return (
    <li className={status === 'kunde' || status === 'prospekt' ? 'uthevet' : ''}>
      <span className="besl-merke" style={{ ['--bf' as string]: t.type === 'nyhet' ? kildeFarge(t.kilde, data.nyhetskilder) : TREFF_FARGE[t.type] }}>{kilde}</span>
      <div>
        {t.url ? <a href={t.url} target="_blank" rel="noreferrer"><b>{t.tittel}</b></a> : <b>{t.tittel}</b>}
        {t.tekst && <span className="liten-tekst"> {helSetning(t.tekst, 160)}</span>}
        <div className="liten-tekst dempet">{s && <><SelskapNavn s={s} status={status} liten /> · </>}{datoKort(t.dato)}</div>
      </div>
    </li>
  );
}

/** Aktuelt: ukens møter og det siste om kundene og prospektene (eller alle selskaper). */
export function SektorAktuelt() {
  const { marked, signaler, klar } = useSignaler();
  const { data: kunder } = useKunder();
  const [person, setPerson] = usePerson();
  const [utvalg, setUtvalg] = useState<'mine' | 'alle' | ''>('');
  const [type, setType] = useState<Treff['type'] | ''>('');
  const [antall, setAntall] = useState(30);
  const idag = iso(new Date());

  const folger = useMemo(() => {
    const m = new Map<string, KundeStatus>();
    for (const [n, k] of Object.entries(kunder?.kunder || {})) if ((k.status === 'kunde' || k.status === 'prospekt' || k.fase) && gjelder(person, k.ansvarlig)) m.set(n, k.status || 'prospekt');
    return m;
  }, [kunder, person]);
  if (!klar || !marked || !signaler) return <p className="laster"><span className="spinner" /> Laster …</p>;

  const harKunder = folger.size > 0;
  const modus = utvalg || (harKunder ? 'mine' : 'alle');
  const bare = modus === 'mine';
  const statusAv = (s: Selskap) => kunder?.kunder[s.nokkel]?.status;
  const fra90 = iso(new Date(Date.now() - 90 * 864e5));
  const alle = [...signaler.values()].filter((x) => !bare || folger.has(x.s.nokkel))
    .flatMap((x) => x.treff.filter((t) => t.type !== 'regnskap' && t.dato >= fra90).map((t) => ({ t, s: x.s })))
    .sort((a, b) => b.t.dato.localeCompare(a.t.dato));
  const liste = alle.filter((x) => !type || x.t.type === type);
  const tell = (t: Treff['type']) => alle.filter((x) => x.t.type === t).length;
  const moter = alleMoter(kunder);
  const [fra, til] = periodeGrenser(helg() ? 'nesteuke' : 'uke');
  const ukensMoter = moter.filter((m) => m.dato >= fra && m.dato <= til && m.dato >= idag && gjelder(person, m.deltakere, m.ansvarlig));
  const selskapAv = new Map(marked.selskaper.map((s) => [s.nokkel, s]));
  const hvem = bare ? (person ? `${person}s kunder og prospekter` : 'kunder og prospekter') : 'alle selskaper';
  const mestOmtalt = [...signaler.values()].filter((x) => !bare || folger.has(x.s.nokkel)).filter((x) => x.poeng > 0).sort((a, b) => b.poeng - a.poeng).slice(0, 10);
  const TYPER: { id: Treff['type'] | ''; navn: string }[] = [
    { id: '', navn: `Alt (${alle.length})` }, { id: 'nyhet', navn: `I mediene (${tell('nyhet')})` }, { id: 'politikk', navn: `Politikk (${tell('politikk')})` },
    { id: 'innspill', navn: `Høringsinnspill (${tell('innspill')})` }, ...(S().id !== 'helse' ? [{ id: 'anbud' as const, navn: `Anbud (${tell('anbud')})` }] : []),
    ...(S().id === 'maritim' ? [{ id: 'signal' as const, navn: `Tidlige signaler (${tell('signal')})` }] : []),
  ];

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
            <ul>{ukensMoter.slice(0, 5).map((m) => {
              const s = selskapAv.get(m.nokkel!);
              return (
                <li key={m.id}>
                  <span className="mote-tid">{ukedag(m.dato)} {datoKort(m.dato)}{m.tid ? ` kl. ${m.tid}` : ''}</span>
                  {s ? <button className="navnlenke" onClick={() => apneKundekort(s.nokkel)}><b>{s.navn}</b></button> : <b>{m.nokkel}</b>}
                  <span className="dempet">{m.tema}</span>
                </li>
              );
            })}</ul>
          )}
        </div>
      )}
      <div className="stats kompakt">
        <Stat tall={tell('nyhet')} etikett="saker i fagmediene" hint={`siste 90 dager, ${hvem}`} />
        <Stat tall={tell('politikk')} etikett="omtaler i Stortinget og departementet" hint="siste 90 dager" />
        <Stat tall={tell('innspill')} etikett="høringsinnspill" hint="siste 90 dager" />
        {S().id === 'kritisk' ? <Stat tall={tell('anbud')} etikett="anbud lyst ut" hint="siste 90 dager" /> : <Stat tall={ukensMoter.length} etikett="møter denne uken" />}
      </div>
      <div className="rutenett-sidepanel">
        <Seksjon tittel={`Siste om ${hvem}`}>
          <div className="lokale-filtre"><Segment etikett="Kilde" verdi={type} sett={setType} valg={TYPER} /></div>
          {liste.length === 0 ? <p className="tomt">Ingen treff for {hvem} de siste 90 dagene.{bare ? ' Velg «Alle selskaper» for å se hele markedet.' : ''}</p> : (
            <ul className="besl-liste">{liste.slice(0, antall).map((x, i) => <TreffRad key={i} t={x.t} s={x.s} status={statusAv(x.s)} />)}</ul>
          )}
          {antall < liste.length && <button className="knapp knapp-lys vis-flere" onClick={() => setAntall(antall + 50)}>Vis flere ({liste.length - antall} igjen)</button>}{antall > 30 && <button className="knapp knapp-lys vis-flere" onClick={() => setAntall(30)}>Vis færre</button>}
        </Seksjon>
        <Seksjon tittel="Mest aktivitet">
          {mestOmtalt.length === 0 ? <p className="tomt">Ingen aktivitet ennå.</p> : (
            <ul className="kortliste">{mestOmtalt.map((x) => (
              <li key={x.s.nokkel}>
                <SelskapNavn s={x.s} status={statusAv(x.s)} />
                <div className="dempet liten-tekst">{x.grunner.slice(0, 2).join(' · ')}</div>
              </li>
            ))}</ul>
          )}
          <p className="dempet liten-tekst">Treff på selskapsnavnet i titler og ingresser. Korte eller vanlige navn kan gi falske treff eller bli oversett.</p>
        </Seksjon>
      </div>
    </>
  );
}

/** Salgsmuligheter: selskaper som ikke er kunder, rangert etter hvor mye som skjer rundt dem. */
export function SektorSalg() {
  const { marked, signaler, klar } = useSignaler();
  const { data: kunder } = useKunder();
  const [vis, setVis] = useState<'nye' | 'alle'>('nye');
  const [kat, setKat] = useState('');
  const [antall, setAntall] = useState(25);
  if (!klar || !marked || !signaler) return <p className="laster"><span className="spinner" /> Laster …</p>;
  const k = (s: Selskap) => kunder?.kunder[s.nokkel];
  const liste = [...signaler.values()]
    .filter((x) => x.poeng > 0 && (!kat || x.s.sektor === kat) && (vis === 'alle' || (k(x.s)?.status !== 'kunde' && !k(x.s)?.fase)))
    .sort((a, b) => b.poeng - a.poeng || (b.s.omsetningNok || 0) - (a.s.omsetningNok || 0));
  const storeUten = marked.selskaper.filter((s) => (!kat || s.sektor === kat) && !k(s)?.status && !k(s)?.fase && s.omsetningNok)
    .sort((a, b) => b.omsetningNok! - a.omsetningNok!).slice(0, 12);

  return (
    <>
      <div className="lokale-filtre">
        <Segment etikett="Vis" verdi={vis} sett={setVis} valg={[{ id: 'nye', navn: 'Ikke kunde eller i pitch' }, { id: 'alle', navn: 'Alle selskaper' }]} />
        <label className="velger">
          <span className="eyebrow">Kategori</span>
          <select value={kat} onChange={(e) => setKat(e.target.value)}>
            <option value="">Alle kategorier</option>
            {marked.kategorier.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}
          </select>
        </label>
      </div>
      <div className="stats kompakt">
        <Stat tall={liste.length} etikett="selskaper med aktivitet" hint="siste år" />
        <Stat tall={liste.filter((x) => x.treff.some((t) => t.type === 'innspill')).length} etikett="har levert høringsinnspill" />
        <Stat tall={liste.filter((x) => x.treff.some((t) => t.type === 'politikk')).length} etikett="nevnt i politikken" />
        <Stat tall={liste.filter((x) => x.treff.some((t) => t.type === 'regnskap')).length} etikett="store regnskapsendringer" />
      </div>
      <div className="rutenett-sidepanel">
        <Seksjon tittel="Mulige inngangsvinkler">
          {liste.length === 0 ? <p className="tomt">Ingen selskaper med aktivitet i utvalget.</p> : (
            <ul className="salg-liste">{liste.slice(0, antall).map((x, i) => <SalgRad key={x.s.nokkel} x={x} nr={i + 1} />)}</ul>
          )}
          {antall < liste.length && <button className="knapp knapp-lys vis-flere" onClick={() => setAntall(antall + 25)}>Vis flere ({liste.length - antall} igjen)</button>}{antall > 30 && <button className="knapp knapp-lys vis-flere" onClick={() => setAntall(30)}>Vis færre</button>}
        </Seksjon>
        <Seksjon tittel="Største selskaper uten kontakt">
          <ul className="kortliste">{storeUten.map((s) => (
            <li key={s.nokkel}><SelskapNavn s={s} liten /> <span className="dempet liten-tekst">{mill(s.omsetningNok)} kr · {s.under || ''}</span></li>
          ))}</ul>
          <p className="dempet liten-tekst">Rangert etter omsetning i Norge. Ikke registrert som kunde, prospekt eller i pitch.</p>
        </Seksjon>
      </div>
      <p className="dempet liten-tekst">Poeng: høringsinnspill teller mest, deretter omtale i Stortinget og fra departementet, anbud{S().id === 'maritim' ? ', tidlige signaler' : ''}, store endringer i regnskapet og saker i fagmediene. Treffene er på selskapsnavnet.</p>
    </>
  );
}

function SalgRad({ x, nr }: { x: Signaler; nr: number }) {
  const [apen, setApen] = useState(false);
  const { data: kunder } = useKunder();
  const k = kunder?.kunder[x.s.nokkel];
  return (
    <li>
      <div className="salg-hode">
        <span className="nr">{nr}</span>
        <Logo s={x.s} />
        <div>
          <SelskapNavn s={x.s} status={k?.status} />
          <div className="salg-grunner">{x.grunner.map((g) => <span key={g} className="tema-merke">{g}</span>)}</div>
        </div>
        <button className="lenkeknapp" onClick={() => setApen(!apen)}>{apen ? 'Skjul' : `Se ${x.treff.length} treff`}</button>
      </div>
      {apen && <ul className="besl-liste">{x.treff.slice(0, 12).map((t, i) => <TreffRad key={i} t={t} />)}</ul>}
    </li>
  );
}

/** Selskapsprofil: alt om ett selskap på én side. */
export function SektorProfil() {
  const { marked, signaler, klar } = useSignaler();
  const { data: kunder } = useKunder();
  const [valgt, setValgt] = useState('');
  useSendt('kunde-valgt', setValgt);
  const selskaper = useMemo(() => [...(marked?.selskaper || [])].sort((a, b) => a.navn.localeCompare(b.navn, 'nb')), [marked]);
  useEffect(() => {
    if (valgt || !selskaper.length || !kunder) return;
    const kunde = selskaper.find((s) => kunder.kunder[s.nokkel]?.status === 'kunde') || [...selskaper].sort((a, b) => (b.omsetningNok || 0) - (a.omsetningNok || 0))[0];
    setValgt(kunde.nokkel);
  }, [selskaper, kunder, valgt]);
  const [type, setType] = useState<Treff['type'] | ''>('');

  if (!klar || !marked || !signaler || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  const s = selskaper.find((x) => x.nokkel === valgt);
  const k = s && kunder.aktivert ? kunder.kunder[s.nokkel] : undefined;
  const sig = s ? signaler.get(s.nokkel) : undefined;
  const kat = marked.kategorier.find((x) => x.id === s?.sektor);
  const underInfo = kat?.under.find((u) => u.navn === s?.under);
  const gruppe = (st: KundeStatus) => selskaper.filter((x) => kunder.kunder[x.nokkel]?.status === st);
  const rs = s?.regnskap?.[0];
  const treff = (sig?.treff || []).filter((t) => !type || t.type === type);
  const typer = (['nyhet', 'politikk', 'innspill', 'signal', 'anbud', 'regnskap'] as const).filter((t) => sig?.treff.some((x) => x.type === t));

  return (
    <>
      <div className="lokale-filtre">
        <label className="velger">
          <span className="eyebrow">Selskap</span>
          <select value={valgt} onChange={(e) => { setValgt(e.target.value); setType(''); }}>
            {(['kunde', 'prospekt', 'tidligere'] as KundeStatus[]).map((st) => gruppe(st).length > 0 && (
              <optgroup key={st} label={st === 'tidligere' ? 'Tidligere kunder' : STATUS_NAVN[st] + 'r'}>
                {gruppe(st).map((x) => <option key={x.nokkel} value={x.nokkel}>{x.navn}</option>)}
              </optgroup>
            ))}
            {marked.kategorier.map((c) => (
              <optgroup key={c.id} label={c.navn}>
                {selskaper.filter((x) => x.sektor === c.id && !kunder.kunder[x.nokkel]?.status).map((x) => <option key={x.nokkel} value={x.nokkel}>{x.navn}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
      {s && (
        <>
          <div className="kunde-hode">
            <Logo s={s} />
            <div>
              <p className="eyebrow">{[kat?.navn, s.under].filter(Boolean).join(' › ')}</p>
              <h2>{s.navn} {k?.status && <span className="status-merke" style={{ ['--sf' as string]: STATUS_FARGE[k.status] }}>{STATUS_NAVN[k.status]}</span>}</h2>
              <p className="dempet">
                {[s.kommune, s.ansatte != null && `${s.ansatte.toLocaleString('nb-NO')} ansatte`, rs?.omsetning != null && `omsetning ${mill(rs.omsetning)} kr (${rs.aar})`, s.eierskap].filter(Boolean).join(' · ')}
              </p>
              <p className="kunde-lenker">
                {s.orgnr && <a href={`https://virksomhet.brreg.no/nb/oppslag/enheter/${s.orgnr}`} target="_blank" rel="noreferrer">Brønnøysund ↗</a>}
                {s.hjemmeside && <a href={s.hjemmeside.startsWith('http') ? s.hjemmeside : `https://${s.hjemmeside}`} target="_blank" rel="noreferrer">Nettsted ↗</a>}
              </p>
            </div>
          </div>
          <div className="rutenett-sidepanel">
            <div>
              <Seksjon tittel="Om selskapet">
                {s.om && <p>{s.om}</p>}
                <p className="liten-tekst dempet">
                  {s.offisieltNavn || s.navn}{s.orgnr ? ` · org.nr. ${s.orgnr}` : ''}{s.form ? ` · ${s.form}` : ''}{s.stiftet ? ` · stiftet ${s.stiftet.slice(0, 4)}` : ''}
                  {s.bransje && <><br />{s.bransje}</>}
                  {s.ledelse?.dagligLeder && <><br />Daglig leder: {s.ledelse.dagligLeder}</>}
                  {s.ledelse?.styreleder && <><br />Styreleder: {s.ledelse.styreleder}</>}
                </p>
                {!!s.regnskap?.length && (
                  <table className="tabell"><thead><tr><th>År</th><th className="hoyre">Omsetning</th><th className="hoyre">Driftsresultat</th><th className="hoyre">Årsresultat</th></tr></thead>
                    <tbody>{s.regnskap.map((r) => <tr key={r.aar}><td>{r.aar}</td><td className="hoyre">{mill(r.omsetning)}</td><td className="hoyre">{mill(r.driftsresultat)}</td><td className="hoyre">{mill(r.resultat)}</td></tr>)}</tbody>
                  </table>
                )}
                {(underInfo?.vinkler || kat?.vinkler) && <p className="liten-tekst"><b>Politiske inngangsvinkler:</b> {underInfo?.vinkler || kat?.vinkler}</p>}
              </Seksjon>
              <Seksjon tittel={`Aktuelt (${sig?.treff.length || 0})`}>
                {typer.length > 1 && <div className="lokale-filtre"><Segment etikett="Kilde" verdi={type} sett={setType} valg={[{ id: '' as const, navn: 'Alt' }, ...typer.map((t) => ({ id: t, navn: TREFF_NAVN[t] }))]} /></div>}
                {treff.length === 0 ? <p className="tomt">Ingen omtale i fagmediene, Stortinget eller fra departementet siste år.</p> : (
                  <ul className="besl-liste">{treff.slice(0, 40).map((t, i) => <TreffRad key={i} t={t} />)}</ul>
                )}
              </Seksjon>
            </div>
            <div>
              {kunder.aktivert && (
                <Seksjon tittel="Hos WA">
                  <p className="liten-tekst">
                    {k?.fase ? <><i className="prikk" style={{ background: FASE_FARGE[k.fase] }} /> {FASE_NAVN[k.fase]}{k.ansvarlig ? ` · ${k.ansvarlig}` : ''}</> : 'Ikke i pitch ennå.'}
                    {k?.vinkel && <><br /><b>Vinkel:</b> {k.vinkel}</>}
                    {k?.merknad && <><br /><b>Merknad:</b> {k.merknad}</>}
                  </p>
                </Seksjon>
              )}
              <Seksjon tittel="Kontaktpersoner">
                {kunder.aktivert ? <KontaktListe s={s} /> : (
                  <ul className="kortliste">
                    {s.ledelse?.dagligLeder && <li>{s.ledelse.dagligLeder}, daglig leder</li>}
                    {s.ledelse?.styreleder && <li>{s.ledelse.styreleder}, styreleder</li>}
                  </ul>
                )}
              </Seksjon>
              {kunder.aktivert && <Seksjon tittel={`Notater (${k?.notater?.length || 0})`}><Notater nokkel={s.nokkel} /></Seksjon>}
            </div>
          </div>
        </>
      )}
    </>
  );
}

// ---------- Byggeklosser til den felles selskapsprofilen og Min oversikt (Kunder og salg) ----------
/** Om selskapet: fakta og regnskap fra Brønnøysund, og de politiske inngangsvinklene for kategorien. */
export function SektorOm({ s }: { s: Selskap }) {
  const { data: marked } = useLat<Data>(api('marked'));
  const kat = marked?.kategorier.find((x) => x.id === s.sektor);
  const underInfo = kat?.under.find((u) => u.navn === s.under);
  const rs = s.regnskap?.[0];
  return (
    <>
      <p className="dempet">{[s.kommune, s.ansatte != null && `${s.ansatte.toLocaleString('nb-NO')} ansatte`, rs?.omsetning != null && `omsetning ${mill(rs.omsetning)} kr (${rs.aar})`, s.eierskap].filter(Boolean).join(' · ')}</p>
      {s.om && <p>{s.om}</p>}
      <p className="liten-tekst dempet">
        {s.offisieltNavn || s.navn}{s.orgnr ? ` · org.nr. ${s.orgnr}` : ''}{s.form ? ` · ${s.form}` : ''}{s.stiftet ? ` · stiftet ${s.stiftet.slice(0, 4)}` : ''}
        {s.bransje && <><br />{s.bransje}</>}
        {s.ledelse?.dagligLeder && <><br />Daglig leder: {s.ledelse.dagligLeder}</>}
        {s.ledelse?.styreleder && <><br />Styreleder: {s.ledelse.styreleder}</>}
      </p>
      {!!s.regnskap?.length && (
        <table className="tabell"><thead><tr><th>År</th><th className="hoyre">Omsetning</th><th className="hoyre">Driftsresultat</th><th className="hoyre">Årsresultat</th></tr></thead>
          <tbody>{s.regnskap.map((r) => <tr key={r.aar}><td>{r.aar}</td><td className="hoyre">{mill(r.omsetning)}</td><td className="hoyre">{mill(r.driftsresultat)}</td><td className="hoyre">{mill(r.resultat)}</td></tr>)}</tbody>
        </table>
      )}
      {(underInfo?.vinkler || kat?.vinkler) && <p className="liten-tekst"><b>Politiske inngangsvinkler:</b> {underInfo?.vinkler || kat?.vinkler}</p>}
      <p className="kunde-lenker">
        {s.orgnr && <a href={`https://virksomhet.brreg.no/nb/oppslag/enheter/${s.orgnr}`} target="_blank" rel="noreferrer">Brønnøysund ↗</a>}
        {s.hjemmeside && <a href={s.hjemmeside.startsWith('http') ? s.hjemmeside : `https://${s.hjemmeside}`} target="_blank" rel="noreferrer">Nettsted ↗</a>}
      </p>
    </>
  );
}

/** Aktuelt for ett selskap: fagmediene, Stortinget, departementet, høringsinnspill og (kritisk infrastruktur) anbud. */
export function SektorAktueltProfil({ nokkel }: { nokkel: string }) {
  const { signaler, klar } = useSignaler();
  const [type, setType] = useState<Treff['type'] | ''>('');
  const [antall, setAntall] = useState(12);
  if (!klar || !signaler) return <p className="laster"><span className="spinner" /> Laster …</p>;
  const sig = signaler.get(nokkel);
  const typer = (['nyhet', 'politikk', 'innspill', 'signal', 'anbud', 'regnskap'] as const).filter((t) => sig?.treff.some((x) => x.type === t));
  const treff = (sig?.treff || []).filter((t) => !type || t.type === type);
  return (
    <>
      {typer.length > 1 && <div className="lokale-filtre"><Segment etikett="Kilde" verdi={type} sett={(v) => { setType(v); setAntall(12); }} valg={[{ id: '' as const, navn: 'Alt' }, ...typer.map((t) => ({ id: t, navn: TREFF_NAVN[t] }))]} /></div>}
      {treff.length === 0 ? <p className="tomt">Ingen omtale i fagmediene, på Stortinget eller fra departementet siste år.</p> : (
        <ul className="besl-liste">{treff.slice(0, antall).map((t, i) => <TreffRad key={i} t={t} />)}</ul>
      )}
      {treff.length > antall && <button className="knapp knapp--stille" onClick={() => setAntall(antall + 20)}>Vis flere ({treff.length - antall} til)</button>}
    </>
  );
}
