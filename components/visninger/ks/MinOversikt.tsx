'use client';
// Min oversikt: én rådgivers kunder, prospekter, møter og oppfølginger. Bygger på registrert ansvarlig og møtedeltakelse,
// så ingenting må registreres på nytt. Åpnes fra snarveien øverst og ved å klikke på et profilbilde på forsiden.
import { S, api } from '@/lib/sektor';
import { useMemo } from 'react';
import { Seksjon, Stat } from '../../felles';
import { useUnderside } from '../../felles';
import { useLat } from '../Innspill';
import { useAlleSelskaper } from '../NyttSelskap';
import { useKunder, iso, ukedag, IkkeAktivert } from '../kunder';
import { datoKort } from '@/lib/analyse';
import { analyserSelskap, type Anledning } from '@/lib/selskapsanalyse';
import { team, finnTeam } from '@/lib/team';
import type { AccessData, KundeInfo, MarkedData, Selskap } from '@/lib/types';
import { useMeg, registrer, oppgave, nesteMote, sisteKontakt, faseNavn, FASE_FARGE, OPPGAVE_NAVN, OPPGAVE_FARGE } from './felles';
import { Firma, NesteSteg } from './Salgsoppfolging';
import { HvemErDu } from './Registrering';
import { FulgtPolitikk } from '../pol/Folg';
import { useSignaler, TreffRad } from '../KunderSektor';

export function MinOversikt() {
  const [id] = useUnderside();
  const [meg] = useMeg();
  const { data: marked } = useLat<MarkedData>(api('marked'));
  const { data: acc } = useLat<AccessData>(S().id === 'helse' ? '/api/access' : '');
  const { data: kunder } = useKunder();
  const alle = useAlleSelskaper(marked, kunder);
  const p = (id && team().find((x) => x.id === id)) || meg;
  const idag = iso(new Date());
  const mine = useMemo(() => (p ? alle.map((s) => ({ s, k: kunder?.kunder[s.nokkel] })).filter((x): x is { s: Selskap; k: KundeInfo } => !!x.k && finnTeam(x.k.ansvarlig)?.id === p.id) : []), [alle, kunder, p]);
  const nytt = useMemo(() => {
    if (!acc) return [];
    return mine.filter(({ k }) => k.status === 'kunde' || k.status === 'prospekt').flatMap(({ s }) => {
      if (s.nokkel.startsWith('egen-')) return [];
      const anl = analyserSelskap(s, acc).anl.filter((a) => a.vekt >= 1.5);
      return anl.length ? [{ s, anl }] : [];
    }).sort((a, b) => b.anl[0].dato.localeCompare(a.anl[0].dato));
  }, [mine, acc]);
  const muligheter = useMemo(() => {
    if (!acc || !marked || !p) return [];
    // Nye salgsmuligheter i sektorene rådgiveren jobber mest med, blant selskaper uten status
    const sektorer = new Map<string, number>();
    for (const { s } of mine) sektorer.set(s.sektor, (sektorer.get(s.sektor) || 0) + 1);
    return marked.selskaper.filter((s) => !kunder?.kunder[s.nokkel]?.status && (!sektorer.size || sektorer.has(s.sektor)))
      .map((s) => ({ s, anl: analyserSelskap(s, acc).anl.filter((a) => a.vekt >= 1.5) })).filter((x) => x.anl.length)
      .sort((a, b) => b.anl[0].vekt - a.anl[0].vekt).slice(0, 5);
  }, [acc, marked, kunder, mine, p]);

  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;
  if (!p) return (
    <div className="hvem-boks">
      <HvemErDu />
      <p className="dempet liten-tekst">Velg deg selv for å se dine kunder, prospekter og møter. Valget huskes på denne maskinen. Du kan også velge en kollega under.</p>
      <div className="team-oversikt">{team().map((x) => <a key={x.id} className="team-kort" href={`#kunder/mitt/${x.id}`}><img src={`/team/${x.id}.jpg`} alt="" width={44} height={44} /><span><b>{x.navn}</b></span></a>)}</div>
    </div>
  );

  const deltar = (m: { deltakere?: string; ansvarlig?: string }) => [m.deltakere, m.ansvarlig].some((t) => (t || '').toLowerCase().includes(p.navn.toLowerCase()));
  const moter = alle.flatMap((s) => (kunder.kunder[s.nokkel]?.moter || []).filter((m) => m.dato >= idag && (deltar(m) || finnTeam(kunder.kunder[s.nokkel]?.ansvarlig)?.id === p.id)).map((m) => ({ m, s })))
    .sort((a, b) => (a.m.dato + (a.m.tid || '')).localeCompare(b.m.dato + (b.m.tid || '')));
  const kundeListe = mine.filter(({ k }) => k.status === 'kunde');
  const prospekter = mine.filter(({ k }) => k.status === 'prospekt' || (!k.status && k.fase && k.fase !== 'ikke-na'));
  const oppgaver = mine.map((x) => ({ ...x, o: oppgave(x.k, idag) })).filter((x) => x.o).sort((a, b) => a.o!.prio - b.o!.prio);
  const egen = meg?.id === p.id;

  const Liste = ({ rader, tom }: { rader: { s: Selskap; k: KundeInfo }[]; tom: string }) => rader.length === 0 ? <p className="tomt">{tom}</p> : (
    <ul className="min-liste">
      {rader.map(({ s, k }) => {
        const n = nesteMote(k, idag); const sist = sisteKontakt(k, idag);
        return (
          <li key={s.nokkel}>
            <Firma s={s} liten />
            <span className="dempet liten-tekst">{[k.fase && <span key="f" style={{ color: FASE_FARGE[k.fase] }}>{faseNavn(k.fase)}</span>, n ? `møte ${datoKort(n)}` : sist ? `sist kontakt ${datoKort(sist)}` : 'ingen kontakt registrert'].filter(Boolean).reduce<React.ReactNode[]>((a, x, i) => (i ? [...a, ' · ', x] : [x]), [])}</span>
            {k.nesteSteg && <span className="liten-tekst">Neste steg: {k.nesteSteg}{k.nesteDato ? ` (innen ${datoKort(k.nesteDato)})` : ''}</span>}
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <div className="min-hode">
        <img src={`/team/${p.id}.jpg`} alt="" width={64} height={64} />
        <div>
          <h2>{egen ? 'Min oversikt' : p.fullt}</h2>
          <p className="dempet liten-tekst">{egen ? p.fullt : 'Kunder, prospekter, møter og oppfølginger der vedkommende er ansvarlig eller deltar.'}</p>
        </div>
        <div className="min-bytt">
          {team().map((x) => <a key={x.id} className={x.id === p.id ? 'valgt' : ''} href={`#kunder/mitt/${x.id}`} title={x.fullt}><img src={`/team/${x.id}.jpg`} alt={x.navn} width={30} height={30} /></a>)}
        </div>
      </div>
      <div className="stats kompakt">
        <Stat tall={moter.length} etikett="kommende møter" onClick={() => document.getElementById('min-moter')?.scrollIntoView({ behavior: 'smooth' })} />
        <Stat tall={kundeListe.length} etikett="kunder" onClick={() => document.getElementById('min-kunder')?.scrollIntoView({ behavior: 'smooth' })} />
        <Stat tall={prospekter.length} etikett="prospekter" onClick={() => document.getElementById('min-kunder')?.scrollIntoView({ behavior: 'smooth' })} />
        <Stat tall={oppgaver.length} etikett="bør følges opp" onClick={() => document.getElementById('min-oppfolging')?.scrollIntoView({ behavior: 'smooth' })} />
      </div>
      <div className="rutenett-2">
        <div>
          <div id="min-moter"><Seksjon tittel={`Kommende møter (${moter.length})`} hoyre={<button className="knapp liten" onClick={() => registrer('mote')}>+ Nytt møte</button>}>
            {moter.length === 0 ? <p className="tomt">Ingen kommende møter.</p> : (
              <ul className="forside-moter">
                {moter.slice(0, 10).map(({ m, s }) => (
                  <li key={s.nokkel + m.id}>
                    <span className="mote-tid">{ukedag(m.dato)} {datoKort(m.dato)}{m.tid ? `, kl. ${m.tid}` : ''}</span>
                    <span className="forside-mote-tekst"><Firma s={s} liten /><span className="dempet liten-tekst">{[m.tema, m.deltakere].filter(Boolean).join(' · ')}</span></span>
                  </li>
                ))}
              </ul>
            )}
          </Seksjon></div>
          <div id="min-oppfolging"><Seksjon tittel={`Selskaper ${egen ? 'jeg' : 'vedkommende'} bør følge opp (${oppgaver.length})`}>
            {oppgaver.length === 0 ? <p className="tomt">Ingenting som haster.</p> : (
              <ul className="behov-liste">
                {oppgaver.slice(0, 10).map(({ s, k, o }) => (
                  <li key={s.nokkel}>
                    <span className="besl-merke" style={{ ['--bf' as string]: OPPGAVE_FARGE[o!.type] }}>{OPPGAVE_NAVN[o!.type]}</span>
                    <div><Firma s={s} liten /><div className="liten-tekst">{o!.tekst}</div><NesteSteg nokkel={s.nokkel} k={k} kompakt /></div>
                  </li>
                ))}
              </ul>
            )}
          </Seksjon></div>
        </div>
        <div>
          <div id="min-kunder"><Seksjon tittel={`${egen ? 'Mine kunder' : 'Kunder'} (${kundeListe.length})`}><Liste rader={kundeListe} tom="Ingen kunder med denne rådgiveren som ansvarlig." /></Seksjon></div>
          <Seksjon tittel={`${egen ? 'Mine prospekter' : 'Prospekter'} (${prospekter.length})`} hoyre={<button className="knapp liten" onClick={() => registrer('prospekt')}>+ Legg til prospekt</button>}>
            <Liste rader={prospekter} tom="Ingen prospekter med denne rådgiveren som ansvarlig." />
          </Seksjon>
        </div>
      </div>
      {S().id !== 'helse' ? <SektorNytt mine={mine} /> : <div className="rutenett-2">
        <Seksjon tittel="Nytt hos selskapene">
          {!acc ? <p className="laster"><span className="spinner" /> Laster …</p> : nytt.length === 0 ? <p className="tomt">Ingen nye regulatoriske hendelser for kundene og prospektene.</p> : (
            <ul className="kortliste">{nytt.slice(0, 8).map(({ s, anl }) => <li key={s.nokkel}><Firma s={s} liten />{anl.slice(0, 2).map((a, i) => <Hendelse key={i} a={a} />)}</li>)}</ul>
          )}
        </Seksjon>
        <Seksjon tittel="Aktuelle salgsmuligheter" hoyre={<a className="lenkeknapp" href="#kunder/salg">Alle salgsmuligheter</a>}>
          {!acc ? <p className="laster"><span className="spinner" /> Laster …</p> : muligheter.length === 0 ? <p className="tomt">Ingen nye salgsmuligheter i sektorene akkurat nå.</p> : (
            <ul className="kortliste">{muligheter.map(({ s, anl }) => <li key={s.nokkel}><Firma s={s} liten /><Hendelse a={anl[0]} /></li>)}</ul>
          )}
          <p className="dempet liten-tekst">Selskaper uten kundestatus, i sektorene der {egen ? 'du' : 'rådgiveren'} har kunder og prospekter.</p>
        </Seksjon>
      </div>}
      {egen && S().id === 'helse' && <FulgtPolitikk />}
    </>
  );
}

function Hendelse({ a }: { a: Anledning }) {
  return <div className="liten-tekst"><span className="anledning-type" style={{ color: a.farge }}>{a.type}</span> {a.navn} {a.tekst.slice(0, 120)}{a.tekst.length > 120 ? ' …' : ''} <span className="dempet">({datoKort(a.dato.slice(0, 10))})</span></div>;
}

/** WA Maritim og WA Kritisk infrastruktur: det siste om rådgiverens kunder og prospekter, og selskaper uten status som omtales mye. */
function SektorNytt({ mine }: { mine: { s: Selskap; k: KundeInfo }[] }) {
  const { signaler, klar } = useSignaler();
  const { data: kunder } = useKunder();
  const grense = iso(new Date(Date.now() - 45 * 864e5));
  const nytt = useMemo(() => (signaler ? mine.filter(({ k }) => k.status === 'kunde' || k.status === 'prospekt')
    .flatMap(({ s }) => (signaler.get(s.nokkel)?.treff || []).filter((t) => t.dato >= grense && t.type !== 'regnskap').slice(0, 2).map((t) => ({ s, t })))
    .sort((a, b) => b.t.dato.localeCompare(a.t.dato)) : []), [signaler, mine, grense]);
  const muligheter = useMemo(() => {
    if (!signaler) return [];
    const sektorer = new Set(mine.map(({ s }) => s.sektor));
    return [...signaler.values()].filter((x) => !kunder?.kunder[x.s.nokkel]?.status && (!sektorer.size || sektorer.has(x.s.sektor)) && x.poeng > 0)
      .sort((a, b) => b.poeng - a.poeng).slice(0, 5);
  }, [signaler, mine, kunder]);
  return (
    <div className="rutenett-2">
      <Seksjon tittel="Nytt hos selskapene">
        {!klar ? <p className="laster"><span className="spinner" /> Laster …</p> : nytt.length === 0 ? <p className="tomt">Ingen ny omtale av kundene og prospektene siste 45 dager.</p> : (
          <ul className="besl-liste">{nytt.slice(0, 8).map(({ s, t }, i) => <TreffRad key={i} t={t} s={s} status={kunder?.kunder[s.nokkel]?.status} />)}</ul>
        )}
      </Seksjon>
      <Seksjon tittel="Aktuelle salgsmuligheter" hoyre={<a className="lenkeknapp" href="#kunder/salg">Alle salgsmuligheter</a>}>
        {!klar ? <p className="laster"><span className="spinner" /> Laster …</p> : muligheter.length === 0 ? <p className="tomt">Ingen selskaper uten status skiller seg ut akkurat nå.</p> : (
          <ul className="kortliste">{muligheter.map((x) => <li key={x.s.nokkel}><Firma s={x.s} liten /><div className="liten-tekst dempet">{x.grunner.slice(0, 2).join(' · ')}</div></li>)}</ul>
        )}
        <p className="dempet liten-tekst">Selskaper uten kundestatus i sektorene der rådgiveren har kunder og prospekter, rangert etter omtale i mediene, på Stortinget, i høringer{S().id === 'kritisk' ? ' og anbud' : ''}.</p>
      </Seksjon>
    </div>
  );
}
