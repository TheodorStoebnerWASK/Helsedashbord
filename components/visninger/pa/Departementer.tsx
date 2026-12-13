'use client';
// WA Public Affairs: alle departementene som kort, og en profil per departement med interne faner: oversikt,
// politisk ledelse, embetsverket, underliggende virksomheter, politiske prosesser, budsjett og dokumenter.
import { useEffect, useMemo, useState } from 'react';
import { useData, Seksjon, ElementListe, Stat, Segment, useUnderside } from '../../felles';
import { Graf } from '../../Graf';
import { NyhetRad, useNyheter } from '../Nyheter';
import { api } from '@/lib/sektor';
import type { GrafSpec } from '@/lib/graf';
import { partiKort } from '@/lib/parti';
import { mndNavn, mndNokkel, maneder } from '@/lib/analyse';
import paData from '@/data/pa/etater.json';
import { useBudsjettposter } from './okonomi/felles';
import { DEPER, usePubliseringer, useStatsforvaltning, useFdb, grupper, vesentlig, PubListe, Kilde, datoKort, sokTreff, CsvKnapp, lastNedCsv, type Dep } from './regjering/felles';
import { useHoringer, STATUS_NAVN, dagerTil } from './regjering/Horinger';
import { byggTre, OrgKart } from './regjering/Statsforvaltning';
import { PersonKort, rolleGruppe } from './regjering/Ledelse';
import { useProsess, Tidslinje, prosessStatus, faserFor, MiniTidslinje } from './regjering/Utredninger';
import { useHusk } from '../../husk';

interface DepTall { leder?: string; ansatte?: number; hjemmeside?: string; logo?: string }
interface Budsjett { aar: number; navn: string; departementer: { navn: string; utgifter: number; inntekter: number; utgifterUtenLan: number; kapitler: { nr: number; navn: string; kat: string; b: number; poster: { nr: number; navn: string; b: number }[] }[] }[] }
const TALL = paData as Record<string, DepTall>;

const mrd = (mill: number) => `${(mill / 1000).toLocaleString('nb-NO', { maximumFractionDigits: mill >= 100000 ? 0 : 1 })} mrd. kr`;
const lenke = (u?: string) => (u ? (u.startsWith('http') ? u : `https://${u}`) : undefined);

function useBudsjett() {
  const [b, setB] = useState<Budsjett | null>(null);
  useEffect(() => { fetch(api('budsjett')).then((r) => r.json()).then((j) => setB(j.budsjetter?.[0] || null)).catch(() => {}); }, []);
  return b;
}

const SORT = [{ id: 'navn', navn: 'Navn' }, { id: 'budsjett', navn: 'Budsjett' }, { id: 'horinger', navn: 'Åpne høringer' }, { id: 'aktivitet', navn: 'Aktivitet siste 90 dager' }];

/** Statsrådens portrett (regjeringen.no), riksvåpenet bare når bilde mangler. */
function DepBilde({ personer, stor }: { personer: { navn: string; bilde?: string }[]; stor?: boolean }) {
  const medBilde = personer.filter((p) => p.bilde).slice(0, 2);
  const b = stor ? 64 : 44;
  if (!medBilde.length) return <img src="/logo/riksvapen.png" alt="" width={b - 4} height={b} className="dep-logo" />; // eslint-disable-line @next/next/no-img-element
  return <span className="dep-portretter">{medBilde.map((p) => <img key={p.navn} src={`/ledelse/${p.bilde}`} alt={p.navn} width={b * 0.8} height={b} className="dep-portrett" />)}</span>; // eslint-disable-line @next/next/no-img-element
}

export function Departementer() {
  const { data } = useData();
  const [valgt, setValgt] = useUnderside();
  const budsjett = useBudsjett();
  const { liste: pubs } = usePubliseringer();
  const { horinger } = useHoringer();
  const { d: sf } = useStatsforvaltning();
  const [sok, setSok] = useHusk('Departementer:sok', '');
  const [sort, setSort] = useHusk('Departementer:sort', 'navn');
  const ledelse = (d: Dep) => (data.hod?.personer || []).filter((p) => (p.departement || '').startsWith(d.rent));
  const for90 = new Date(Date.now() - 91 * 86400000).toISOString();
  const rader = useMemo(() => DEPER.map((d) => {
    const sr = (data.hod?.personer || []).filter((p) => p.statsraad && (p.departement || '').startsWith(d.rent));
    const b = budsjett?.departementer.find((x) => x.navn === d.rent);
    const ves = d.rss ? grupper(pubs.filter((p) => p.dep === d.rss && p.dato >= for90)).filter((g) => vesentlig(g.hoved)).length : 0;
    const hor = d.rss ? horinger.filter((h) => h.p.dep === d.rss && h.status === 'apen').length : 0;
    const virk = sf && d.orgnr ? Object.values(sf.enheter).filter((e) => e.d === d.orgnr && e.t !== 'domstol').length : 0;
    return { d, sr, b, ves, hor, virk };
  }), [data.hod, budsjett, pubs, horinger, sf, for90]);
  const dep = DEPER.find((d) => d.nokkel === valgt.toLowerCase());
  if (dep) return <Departement key={dep.nokkel} dep={dep} lukk={() => setValgt('')} budsjett={budsjett} />;
  const vis = rader.filter((r) => sokTreff(`${r.d.rent} ${r.d.kort} ${r.sr.map((p) => p.navn).join(' ')} ${ledelse(r.d).map((p) => p.navn).join(' ')}`, sok))
    .sort((a, b) => sort === 'budsjett' ? (b.b?.utgifter || 0) - (a.b?.utgifter || 0) : sort === 'horinger' ? b.hor - a.hor : sort === 'aktivitet' ? b.ves - a.ves : a.d.rent.localeCompare(b.d.rent, 'nb'));
  const bNavn = budsjett?.navn.replace(/ \(.*\)/, '');

  return (
    <>
      <div className="st-filter reg-filter">
        <label className="velger st-sok"><span className="eyebrow">Søk</span><input type="search" value={sok} placeholder="Departement eller statsråd" onChange={(e) => setSok(e.target.value)} /></label>
        <label className="velger"><span className="eyebrow">Sorter etter</span><select value={sort} onChange={(e) => setSort(e.target.value)}>{SORT.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}</select></label>
        <CsvKnapp onClick={() => lastNedCsv('departementer', ['Departement', 'Statsråd', 'Utgifter (mill. kr)', 'Vesentlige saker 90 d', 'Åpne høringer', 'Underliggende virksomheter'], vis.map((r) => [r.d.rent, r.sr.map((p) => p.navn).join(', '), r.b?.utgifter, r.ves, r.hor, r.virk]))} />
      </div>
      <div className="dep-rutenett">
        {vis.map(({ d, sr, b, ves, hor, virk }) => (
          <button key={d.navn} className="dep-kort" onClick={() => setValgt(d.nokkel)}>
            <DepBilde personer={sr} />
            <span className="dep-tekst">
              <strong>{d.rent}</strong>
              <span className="dep-statsrad">{sr.map((p) => <span key={p.navn}>{p.navn} <span className="dempet">({partiKort(p.parti)})</span></span>)}</span>
              <span className="dep-nokkel">
                {b && <span title={`Utgifter på departementets budsjettområde i ${budsjett!.navn}`}><b>{mrd(b.utgifter)}</b> budsjett</span>}
                <span><b>{ves}</b> vesentlige saker</span>
                <span><b>{hor}</b> åpne høringer</span>
                {virk > 0 && <span><b>{virk}</b> virksomheter</span>}
              </span>
            </span>
          </button>
        ))}
      </div>
      {!vis.length && <p className="tomt">Ingen treff.</p>}
      <p className="dempet liten-tekst">Budsjett: utgifter på departementets budsjettområde i {bNavn || 'statsbudsjettet'} (Gul bok), inkludert lån og fond. Vesentlige saker: siste 90 dager. Åpne høringer: med kjent frist som ikke er passert. Virksomheter: direkte underliggende virksomheter i Enhetsregisteret, uten domstolene.</p>
    </>
  );
}

type Fane = 'oversikt' | 'ledelse' | 'embetsverk' | 'virksomheter' | 'budsjett' | 'prosesser' | 'horinger' | 'dokumenter';
const FANER: { id: Fane; navn: string }[] = [
  { id: 'oversikt', navn: 'Oversikt og aktuelle saker' }, { id: 'ledelse', navn: 'Politisk ledelse' }, { id: 'embetsverk', navn: 'Administrativ ledelse og avdelinger' },
  { id: 'virksomheter', navn: 'Underliggende virksomheter' }, { id: 'budsjett', navn: 'Budsjett og tildelingsbrev' }, { id: 'prosesser', navn: 'Pågående politiske prosesser' },
  { id: 'horinger', navn: 'Høringer og frister' }, { id: 'dokumenter', navn: 'Publiseringer' },
];
const minneFane = new Map<string, Fane>();

function Departement({ dep, lukk, budsjett }: { dep: Dep; lukk: () => void; budsjett: Budsjett | null }) {
  const { data } = useData();
  const t = TALL[dep.orgnr || ''] || {};
  const navn = dep.rent;
  const [fane, setFaneS] = useState<Fane>(() => minneFane.get(dep.nokkel) || 'oversikt');
  const setFane = (f: Fane) => { minneFane.set(dep.nokkel, f); setFaneS(f); };
  const ledelse = (data.hod?.personer || []).filter((p) => (p.departement || '').startsWith(navn));
  const statsrader = ledelse.filter((p) => p.statsraad);
  const titler = statsrader.map((p) => `${p.rolle.toLowerCase()}en`);
  const { liste: allePubs } = usePubliseringer();
  const pubs = useMemo(() => (dep.rss ? allePubs.filter((p) => p.dep === dep.rss) : []), [allePubs, dep]);
  const publisert = useMemo(() => (dep.rss ? data.elementer.filter((e) => e.type === 'regjering' && e.dep === dep.rss) : []), [data.elementer, dep]);
  const sporsmal = useMemo(() => data.elementer.filter((e) => ['skriftlig', 'muntlig', 'interpellasjon'].includes(e.type) && titler.includes((e.til || '').toLowerCase())),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [data.elementer, titler.join()]);
  const saker = useMemo(() => data.elementer.filter((e) => (e.type === 'sak' || e.type === 'horing') && dep.kat.includes(e.kategori)), [data.elementer, dep]);
  const aapne = saker.filter((e) => e.type === 'sak' && (e.status === 'Til behandling' || e.status === 'Varslet'));
  const { liste: nyheter } = useNyheter();
  const omtale = useMemo(() => {
    const ord = [navn, dep.kort.length > 2 ? dep.kort : '', ...ledelse.map((p) => p.navn)].filter((x) => x && x !== navn.split(' ')[0]);
    const rx = new RegExp(ord.map((o) => o.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|'), 'i');
    return nyheter.filter((n) => rx.test(`${n.t} ${n.i || ''}`));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [nyheter, navn]);
  const b = budsjett?.departementer.find((x) => x.navn === navn);
  const for90 = new Date(Date.now() - 91 * 86400000).toISOString();
  const aktuelle = useMemo(() => grupper(pubs.filter((p) => p.dato >= for90 && vesentlig(p))), [pubs, for90]);
  const { horinger } = useHoringer();
  const depHor = useMemo(() => (dep.rss ? horinger.filter((h) => h.p.dep === dep.rss) : []), [horinger, dep]);
  const apneHor = depHor.filter((h) => h.status === 'apen');
  const antall: Partial<Record<Fane, number>> = { ledelse: ledelse.length, horinger: apneHor.length };

  return (
    <>
      <div className="lokale-filtre">
        <button className="knapp knapp--naken" onClick={lukk}>← Alle departementene</button>
      </div>
      <div className="dep-hode">
        <DepBilde personer={statsrader} stor />
        <div>
          <h2 className="pa-tittel">{navn}</h2>
          {dep.rolle && <p>{dep.rolle}</p>}
          <p className="dempet liten-tekst">{[statsrader.map((p) => `${p.rolle}: ${p.navn}`).join(', '), t.leder && `Departementsråd: ${t.leder}`, t.ansatte && `${t.ansatte.toLocaleString('nb-NO')} ansatte`].filter(Boolean).join(' · ')}{lenke(dep.url) && <> · <a href={lenke(dep.url)} target="_blank" rel="noreferrer">regjeringen.no ↗</a></>}</p>
        </div>
      </div>
      <div className="dep-faner"><Segment etikett="Profil" verdi={fane} sett={setFane} valg={FANER.map((f) => ({ id: f.id, navn: antall[f.id] ? `${f.navn} (${antall[f.id]})` : f.navn }))} /></div>

      {fane === 'oversikt' && (
        <>
          <div className="stats kompakt">
            {b && <Stat tall={mrd(b.utgifter)} etikett={`utgifter i ${budsjett!.navn.replace(/ \(.*\)/, '')}`} onClick={() => setFane('budsjett')} />}
            <Stat tall={aktuelle.length} etikett="vesentlige saker siste 3 mnd." onClick={() => setFane('prosesser')} />
            <Stat tall={apneHor.length} etikett="åpne høringer" hint="Med kjent frist" onClick={() => setFane('horinger')} />
            <Stat tall={aapne.length} etikett="saker på området til behandling på Stortinget" onClick={() => setFane('prosesser')} />
            <Stat tall={sporsmal.length} etikett="spørsmål til statsråden" hint={`${sporsmal.filter((e) => e.type === 'skriftlig' && !e.besvartDato).length} venter på svar`} onClick={() => setFane('ledelse')} />
          </div>
          <Seksjon tittel="Aktuelle saker" hoyre={<span className="dempet liten-tekst">Vesentlige forslag og dokumenter siste 3 måneder</span>}>
            <PubListe grupper={aktuelle} side={6} visDep={false} tom={dep.rss ? 'Ingen vesentlige forslag eller dokumenter de siste tre månedene.' : 'Departementet har ikke egen strøm på regjeringen.no.'} />
          </Seksjon>
          <Prioriteringer dep={dep} />
          <Aktivitet dep={dep} publisert={publisert} sporsmal={sporsmal} />
          <Seksjon tittel={`I mediene (${omtale.length})`} hoyre={<a className="lenkeknapp" href="#nyheter">Alle nyheter</a>}>
            {omtale.length ? <ul className="elementer">{omtale.slice(0, 8).map((n) => <NyhetRad key={n.url} n={n} />)}</ul> : <p className="tomt">Ingen omtale i de politiske nyhetene de siste ukene.</p>}
          </Seksjon>
        </>
      )}

      {fane === 'ledelse' && (
        <>
          {statsrader.map((sr) => {
            const egne = ledelse.filter((p) => !p.statsraad && (p.under ? p.under === sr.navn : statsrader.length === 1 || sr === statsrader[0]));
            return (
              <Seksjon key={sr.navn} tittel={statsrader.length > 1 ? sr.rolle : 'Statsråd, statssekretærer og politiske rådgivere'}>
                <div className="person-rutenett"><PersonKort p={sr} />{egne.sort((a, c) => (rolleGruppe(a) > rolleGruppe(c) ? -1 : 1)).map((p) => <PersonKort key={p.navn + p.rolle} p={p} />)}</div>
              </Seksjon>
            );
          })}
          {!statsrader.length && <p className="tomt">Ingen politisk ledelse registrert.</p>}
          {data.hod?.sistKontrollert && <p className="dempet liten-tekst">Slik regjeringen.no viser dem, kontrollert {datoKort(data.hod.sistKontrollert)}. Offisiell kontaktinformasjon står på personens side på regjeringen.no (klikk på personen).</p>}
          <Seksjon tittel={`Spørsmål fra Stortinget til statsråden (${sporsmal.length})`}>
            <ElementListe liste={sporsmal} side={10} tom="Ingen spørsmål i perioden." />
          </Seksjon>
        </>
      )}

      {fane === 'embetsverk' && <Embetsverk dep={dep} leder={t.leder} ansatte={t.ansatte} />}
      {fane === 'virksomheter' && <Virksomheter dep={dep} />}
      {fane === 'prosesser' && <Prosesser dep={dep} pubs={pubs} saker={saker} />}
      {fane === 'budsjett' && <><DepBudsjett dep={dep} b={b} budsjett={budsjett} /><Tildelingsbrev dep={dep} /></>}
      {fane === 'horinger' && <DepHoringer liste={depHor} />}
      {fane === 'dokumenter' && <Dokumenter dep={dep} pubs={pubs} publisert={publisert} />}
      <p className="dempet liten-tekst dep-koblinger">Se også: <a href="#okonomi/budsjett">Økonomi</a> · <a href="#regjering/rforvaltning">Statsforvaltningen</a> · <a href="#regjering/rledelse">Politisk ledelse</a> · <a href="#stortinget/saker">Stortingets saker</a></p>
    </>
  );
}

function Prioriteringer({ dep }: { dep: Dep }) {
  const { liste } = usePubliseringer();
  const docs = useMemo(() => grupper(liste.filter((p) => p.dep === dep.rss && (p.type === 'Stortingsmelding' || p.type === 'Strategi/plan') && !p.nyhet && !/^presseinvitasjon/i.test(p.tittel) && p.dato >= new Date(Date.now() - 2 * 365 * 86400000).toISOString())).slice(0, 5), [liste, dep]);
  if (!docs.length) return null;
  return (
    <Seksjon tittel="Sentrale politiske prioriteringer" hoyre={<span className="dempet liten-tekst">Meldinger og strategier siste to år</span>}>
      <ul className="reg-punkter">{docs.map((g) => <li key={g.hoved.id}><span className="dempet liten-tekst">{datoKort(g.hoved.dato)} · {g.hoved.type === 'Strategi/plan' ? 'Strategi eller plan' : 'Stortingsmelding'}</span><a href={g.hoved.url} target="_blank" rel="noreferrer">{g.hoved.tittel}</a>{g.hoved.beskrivelse && <span className="dempet liten-tekst">{g.hoved.beskrivelse.slice(0, 200)}</span>}</li>)}</ul>
    </Seksjon>
  );
}

function Aktivitet({ dep, publisert, sporsmal }: { dep: Dep; publisert: { dato?: string }[]; sporsmal: { dato?: string }[] }) {
  const spec: GrafSpec = useMemo(() => {
    const mnd = maneder().slice(-18);
    return {
      id: `dep-aktivitet-${dep.kort}`, tittel: `${dep.rent}: aktivitet per måned`, form: 'stolpe', kilde: 'Stortinget og regjeringen.no',
      kategorier: mnd.map(mndNavn),
      serier: [
        { navn: 'Publisert på regjeringen.no', farge: '#2F86B8', data: mnd.map((m) => publisert.filter((e) => e.dato && mndNokkel(e.dato) === m).length) },
        { navn: 'Spørsmål til statsråden', farge: '#E5402A', data: mnd.map((m) => sporsmal.filter((e) => e.dato && mndNokkel(e.dato) === m).length) },
      ],
    };
  }, [publisert, sporsmal, dep]);
  return <details className="sekundaer"><summary>Aktivitet per måned</summary><Graf spec={spec} /></details>;
}

function Embetsverk({ dep, leder, ansatte }: { dep: Dep; leder?: string; ansatte?: number }) {
  const { d: sf } = useStatsforvaltning();
  const { d: fdb } = useFdb();
  const { rot } = useMemo(() => (dep.orgnr ? byggTre(dep.orgnr, sf, fdb, true) : { rot: null }), [dep, sf, fdb]);
  const avd = rot?.c.length || 0;
  return (
    <>
      <Seksjon tittel="Administrativ ledelse">
        <div className="stats kompakt">
          {leder && <Stat tall={leder} etikett="departementsråd" hint="Øverste embetsperson, daglig leder i Enhetsregisteret" />}
          {ansatte ? <Stat tall={ansatte.toLocaleString('nb-NO')} etikett="ansatte i departementet" hint="Enhetsregisteret" /> : null}
          {avd > 0 && <Stat tall={avd} etikett="avdelinger og enheter" hint="Forvaltningsdatabasen" />}
        </div>
      </Seksjon>
      <h3 className="pa-kort-tittel">Avdelinger og ansvarsområder</h3>
      {rot && avd > 0 ? <OrgKart rot={rot} tittel={`Embetsverket i ${dep.rent}`} kilde="Forvaltningsdatabasen (Sikt)" /> : <p className="dempet">{fdb?.oppdatert ? 'Avdelingene er ikke registrert i Forvaltningsdatabasen.' : 'Avdelingene og seksjonene hentes fra Forvaltningsdatabasen ved neste ukentlige oppdatering.'}</p>}
      <p className="dempet liten-tekst">Navnene på ekspedisjonssjefene og avdelingsdirektørene står på departementets organisasjonsside på regjeringen.no, som ikke kan hentes automatisk. {dep.url && <a href={`${lenke(dep.url)}org/`} target="_blank" rel="noreferrer">Se organisasjonen på regjeringen.no ↗</a>}</p>
      {fdb?.oppdatert && <Kilde kilde="Forvaltningsdatabasen (Sikt) og Enhetsregisteret" oppdatert={fdb.oppdatert} />}
    </>
  );
}

function Virksomheter({ dep }: { dep: Dep }) {
  const { d: sf } = useStatsforvaltning();
  const { d: fdb } = useFdb();
  const { rot, kilde } = useMemo(() => (dep.orgnr ? byggTre(dep.orgnr, sf, fdb) : { rot: null, kilde: 'brreg' as const }), [dep, sf, fdb]);
  if (!sf) return <p className="laster"><span className="spinner" /> Henter statsforvaltningen …</p>;
  return (
    <>
      {rot && rot.c.length ? <OrgKart rot={rot} koder={fdb?.koder} tittel={`Underliggende virksomheter: ${dep.rent}`} kilde={kilde === 'fdb' ? 'Forvaltningsdatabasen (Sikt) og Enhetsregisteret' : 'Enhetsregisteret, overordnet enhet (Brønnøysundregistrene)'} /> : <p className="tomt">Ingen underliggende virksomheter registrert.</p>}
      <p className="dempet liten-tekst">Klikk på en virksomhet for profilen: tilknytningsform, styring, budsjett, tildelingsbrev og publiseringer. Se også <a href="#regjering/rforvaltning">Statsforvaltningen</a>.</p>
    </>
  );
}

function Prosesser({ dep, pubs, saker }: { dep: Dep; pubs: ReturnType<typeof usePubliseringer>['liste']; saker: ReturnType<typeof useData>['data']['elementer'] }) {
  const prosess = useProsess();
  const [vis, setVis] = useState<'regjering' | 'stortinget'>('regjering');
  const for2 = new Date(Date.now() - 2 * 365 * 86400000).toISOString();
  const docs = useMemo(() => grupper(pubs.filter((p) => ['Høring', 'Proposisjon', 'Stortingsmelding', 'NOU'].includes(p.type) && p.dato >= for2)), [pubs, for2]);
  const [antall, setAntall] = useState(15);
  return (
    <>
      <div className="lokale-filtre"><Segment etikett="Vis" verdi={vis} sett={setVis} valg={[{ id: 'regjering', navn: `Høringer, NOU-er, proposisjoner og meldinger (${docs.length})` }, { id: 'stortinget', navn: `Saker og høringer på Stortinget (${saker.length})` }]} /></div>
      {vis === 'regjering' && (
        <>
          <p className="dempet liten-tekst">Siste to år. Åpne prosessen for å se dokumenterte steg videre (høring, proposisjon, Stortingets behandling).</p>
          <ul className="elementer">{docs.slice(0, antall).map((g) => <ProsessRad key={g.hoved.id} p={g.hoved} steg={prosess(g.hoved)} />)}</ul>
          {!docs.length && <p className="tomt">{dep.rss ? 'Ingen dokumenter de siste to årene.' : 'Departementet har ikke egen strøm på regjeringen.no.'}</p>}
          {antall < docs.length && <button className="knapp knapp-lys vis-flere" onClick={() => setAntall(antall + 30)}>Vis flere ({docs.length - antall} igjen)</button>}
          <p className="dempet liten-tekst">Alle høringer: <a href="#regjering/rhoringer">Høringer</a>. Alle utredninger: <a href="#regjering/rutredninger">Utredninger og strategier</a>.</p>
        </>
      )}
      {vis === 'stortinget' && <ElementListe liste={saker} tom="Ingen saker eller høringer på området." />}
    </>
  );
}
function ProsessRad({ p, steg }: { p: ReturnType<typeof usePubliseringer>['liste'][number]; steg: ReturnType<ReturnType<typeof useProsess>> }) {
  const [apen, setApen] = useState(false);
  const v = vesentlig(p);
  const st = prosessStatus(p, steg);
  return (
    <li className="element reg-pub">
      <div className="element-meta"><span className="type type-regjering">{p.type}</span><time>{datoKort(p.dato)}</time><span className={`reg-pstatus reg-pstatus-${st.klasse}`}>{p.type === 'Høring' && st.klasse === 'levert' ? 'Sendt på høring' : st.status}</span><MiniTidslinje faser={faserFor(p, steg)} /></div>
      <div className="element-innhold">
        <p className="element-tittel"><a href={p.url} target="_blank" rel="noreferrer">{p.tittel}</a></p>
        {v && <span className="reg-vesentlig">{v.grunn}</span>}
        <button className="lenkeknapp liten" aria-expanded={apen} onClick={() => setApen(!apen)}>{apen ? 'Skjul prosessen' : 'Vis prosessen'}</button>
        {apen && <Tidslinje start={{ navn: p.type, dato: p.dato }} steg={steg} />}
      </div>
    </li>
  );
}

function DepBudsjett({ dep, b, budsjett }: { dep: Dep; b?: Budsjett['departementer'][number]; budsjett: Budsjett | null }) {
  const bp = useBudsjettposter();
  const [visKap, setVisKap] = useState<number | null>(null);
  const [alleKap, setAlleKap] = useState(false);
  const kode = bp ? Object.entries(bp.navn.dep).find(([, n]) => n === dep.rent)?.[0] : undefined;
  // Historikk: alle poster som i dag hører til departementet (DFØ fører alle år på dagens struktur)
  const historikk: GrafSpec | null = useMemo(() => {
    if (!bp || !kode) return null;
    const aar = [...new Set([...bp.forslagAar.map(String), ...Object.keys(bp.props)])].sort();
    const sum = (a: string, k: number) => { let s = 0, har = false; for (const p of Object.values(bp.poster)) if (p.d === kode && Number(p.k) < 3000 && !p.x) { const v = p.v[a]?.[k]; if (v != null) { s += v; har = true; } } return har ? Math.round(s / 1e5) / 10 : null; };
    const forslag = aar.map((a) => sum(a, 0));
    const regnskap = aar.map((a) => (Number(a) <= bp.sisteRegnskap ? sum(a, 4) : null));
    if (forslag.filter((x) => x != null).length < 2) return null;
    return { id: `dep-budsjett-hist-${dep.kort}`, tittel: `${dep.rent}: budsjett over tid`, undertittel: 'Milliarder kroner, sammenlignbare utgifter, dagens departementsstruktur', kilde: 'Gul bok (forslag) og DFØ (regnskap)', form: 'linje', datatype: 'registerdata', kobleHull: true,
      merknad: `${bp.avgrensning} Regnskapet for ${bp.regnskapDelvis} er ikke komplett.`, desimaler: 1,
      kategorier: aar, serier: [{ navn: 'Regjeringens forslag', farge: '#2F86B8', data: forslag }, { navn: 'Regnskap', farge: '#E5402A', data: regnskap }] };
  }, [bp, kode, dep]);
  const kapGraf: GrafSpec | null = useMemo(() => {
    if (!b) return null;
    const topp = b.kapitler.filter((k) => k.nr < 3000).sort((x, y) => y.b - x.b).slice(0, 15);
    return { id: `dep-budsjett-${dep.kort}`, tittel: `Største utgiftskapitler i ${budsjett!.navn}`, undertittel: 'Millioner kroner', kilde: 'Gul bok', form: 'liggende', kategorier: topp.map((k) => `${k.nr} ${k.navn}`), serier: [{ navn: 'Bevilgning', farge: '#2F86B8', data: topp.map((k) => Math.round(k.b)) }] };
  }, [b, budsjett, dep]);
  const virk = useMemo(() => (bp && kode ? Object.entries(bp.virksomheter).filter(([, v]) => v.d === kode).map(([id, v]) => ({ id, v, siste: Object.keys(v.aar).sort().pop()! })).sort((x, y) => (y.v.aar[y.siste] || 0) - (x.v.aar[x.siste] || 0)).slice(0, 12) : []), [bp, kode]);
  const kap = b?.kapitler.find((k) => k.nr === visKap);
  if (!b && !historikk) return <p className="dempet">Departementet har ikke eget budsjettområde i Gul bok, eller budsjettet kunne ikke knyttes automatisk til departementet. Se <a href="#okonomi/budsjett">Økonomi › Statsbudsjettet</a>.</p>;
  return (
    <>
      <div className="stats kompakt">
        {b && <Stat tall={mrd(b.utgifter)} etikett={`utgifter i ${budsjett!.navn.replace(/ \(.*\)/, '')}`} hint={b.utgifterUtenLan !== b.utgifter ? `${mrd(b.utgifterUtenLan)} uten lån og fond` : undefined} />}
        {b && <Stat tall={b.kapitler.length} etikett="budsjettkapitler" />}
      </div>
      <div className="rutenett-2">
        {historikk && <Graf spec={historikk} />}
        {kapGraf && <Graf spec={kapGraf} />}
      </div>
      {b && (
        <Seksjon tittel={`Budsjettet kapittel for kapittel (${b.kapitler.length})`} hoyre={<span className="dempet liten-tekst">Klikk på et kapittel for postene</span>}>
          <div className="tabell-rull">
            <table className="pa-tabell">
              <thead><tr><th>Kap.</th><th>Navn</th><th>Programkategori</th><th style={{ textAlign: 'right' }}>Mill. kr</th></tr></thead>
              <tbody>
                {(alleKap ? b.kapitler : [...b.kapitler].sort((x, y) => y.b - x.b).slice(0, 12)).map((k) => (
                  <tr key={k.nr} className="klikkbar" onClick={() => setVisKap(visKap === k.nr ? null : k.nr)}>
                    <td>{k.nr}</td><td>{k.navn}{k.nr >= 3000 && <span className="dempet"> (inntekt)</span>}</td><td className="dempet">{k.kat}</td><td style={{ textAlign: 'right' }}>{k.b.toLocaleString('nb-NO')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {b.kapitler.length > 12 && <button className="knapp knapp-lys vis-flere" onClick={() => setAlleKap(!alleKap)}>{alleKap ? 'Vis de 12 største' : `Vis alle ${b.kapitler.length} kapitlene i nummerrekkefølge`}</button>}
          {kap && (
            <div className="infoboks">
              <h3>Kap. {kap.nr} {kap.navn}</h3>
              <ul className="enkel-liste">{kap.poster.map((p) => <li key={p.nr}>Post {p.nr} {p.navn}: <strong>{p.b.toLocaleString('nb-NO')} mill. kr</strong></li>)}</ul>
            </div>
          )}
        </Seksjon>
      )}
      {virk.length > 0 && (
        <Seksjon tittel="Utgifter per underliggende virksomhet" hoyre={<span className="dempet liten-tekst">Statsregnskapet, siste år med tall</span>}>
          <ul className="reg-virk-liste">{virk.map(({ id, v, siste }) => <li key={id}><a href={`#regjering/rforvaltning/${id}`}>{v.n}</a> <span className="dempet liten-tekst">{(v.aar[siste] / 1e6).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} mrd. kr i {siste}</span></li>)}</ul>
        </Seksjon>
      )}
      <p className="dempet liten-tekst">Endringer fra år til år, poster og tilskuddsordninger: <a href="#okonomi/bendring">Økonomi › Endringer og historikk</a> og <a href="#okonomi/bpost">Søk i poster</a>.</p>
    </>
  );
}

function Dokumenter({ dep, pubs, publisert }: { dep: Dep; pubs: ReturnType<typeof usePubliseringer>['liste']; publisert: ReturnType<typeof useData>['data']['elementer'] }) {
  const [vis, setVis] = useState<'styring' | 'alt'>('styring');
  const styring = useMemo(() => grupper(pubs.filter((p) => ['Strategi/plan', 'Rapport', 'Stortingsmelding', 'NOU'].includes(p.type))), [pubs]);
  return (
    <>
      <div className="lokale-filtre"><Segment etikett="Vis" verdi={vis} sett={setVis} valg={[{ id: 'styring', navn: `Strategier, planer, meldinger og rapporter (${styring.length})` }, { id: 'alt', navn: `Alt publisert (${publisert.length})` }]} /></div>
      {vis === 'styring' && <PubListe grupper={styring} side={15} visDep={false} tom={dep.rss ? 'Ingen dokumenter.' : 'Departementet har ikke egen strøm på regjeringen.no.'} />}
      <p className="dempet liten-tekst">Høringer har egen fane. Alle departementenes publiseringer: <a href="#regjering/rpubliseringer">Publiseringer</a>.</p>
      {vis === 'alt' && <ElementListe liste={publisert} tom={dep.rss ? 'Ingenting publisert i perioden.' : 'Departementet har ikke egen nyhetsstrøm på regjeringen.no ennå.'} />}
    </>
  );
}

function Tildelingsbrev({ dep }: { dep: Dep }) {
  const { d: fdb } = useFdb();
  const { d: sf } = useStatsforvaltning();
  const tildeling = useMemo(() => Object.values(fdb?.enheter || {}).filter((x) => x.tildelingsbrev.length && x.orgnr.some((o) => sf?.enheter[o]?.d === dep.orgnr)).map((x) => ({ x, orgnr: x.orgnr.find((o) => sf?.enheter[o]) })).sort((a, b) => a.x.n.localeCompare(b.x.n, 'nb')), [fdb, sf, dep]);
  return (
    <Seksjon tittel={`Tildelingsbrev (${tildeling.length})`}>
      {tildeling.length ? (
        <ul className="reg-virk-liste">{tildeling.map(({ x, orgnr }) => <li key={x.n}>{orgnr ? <a href={`#regjering/rforvaltning/${orgnr}`}>{x.n}</a> : x.n} <span className="liten-tekst">{x.tildelingsbrev.slice(0, 4).map((t) => <a key={t.aar} href={t.url} target="_blank" rel="noreferrer" className="reg-brev">{t.aar}</a>)}</span></li>)}</ul>
      ) : <p className="dempet">{fdb?.oppdatert ? 'Ingen tildelingsbrev registrert for virksomhetene under departementet.' : 'Tildelingsbrevene hentes fra Forvaltningsdatabasen ved neste ukentlige oppdatering.'}</p>}
      <p className="dempet liten-tekst">Tildelingsbrev som PDF fra Forvaltningsdatabasen. Årsrapportene publiseres på virksomhetenes nettsteder og hentes ikke automatisk.</p>
    </Seksjon>
  );
}

function DepHoringer({ liste }: { liste: ReturnType<typeof useHoringer>['horinger'] }) {
  const tre = new Date(Date.now() - 91 * 864e5).toISOString();
  const apne = liste.filter((h) => h.status === 'apen').sort((a, b) => a.frist!.localeCompare(b.frist!));
  const ukjent = liste.filter((h) => h.status === 'ukjent' && h.p.dato >= tre).sort((a, b) => b.p.dato.localeCompare(a.p.dato));
  const avsl = liste.filter((h) => h.status !== 'apen' && !ukjent.includes(h)).sort((a, b) => (b.frist || b.p.dato).localeCompare(a.frist || a.p.dato)).slice(0, 10);
  const tabell = (l: typeof liste, tom: string) => l.length ? (
    <div className="tabell-ramme"><table className="tabell kompakt reg-horinger">
      <thead><tr><th>Høring</th><th>Publisert</th><th>Frist</th><th className="tall">Dager</th><th>Status</th></tr></thead>
      <tbody>{l.map((h) => { const d = h.frist ? dagerTil(h.frist) : null; return (
        <tr key={h.p.id} className={d != null && d >= 0 && d <= 7 ? 'snart' : ''}>
          <td><a href={h.p.url} target="_blank" rel="noreferrer">{h.p.tittel}</a></td><td className="nowrap">{datoKort(h.p.dato)}</td><td className="nowrap">{h.frist ? datoKort(h.frist) : <span className="dempet">Ikke oppgitt</span>}</td>
          <td className="tall">{d != null && d >= 0 ? d : ''}</td><td><span className={`reg-hstatus reg-hstatus-${h.status}`}>{STATUS_NAVN[h.status]}</span></td>
        </tr>); })}</tbody>
    </table></div>) : <p className="tomt">{tom}</p>;
  return (
    <>
      <Seksjon tittel={`Åpne høringer med kjent frist (${apne.length})`}>{tabell(apne, 'Ingen åpne høringer med kjent frist.')}</Seksjon>
      {ukjent.length > 0 && <Seksjon tittel={`Sendt på høring siste 3 måneder, frist ikke oppgitt i kilden (${ukjent.length})`}>{tabell(ukjent, '')}</Seksjon>}
      <Seksjon tittel="Siste avsluttede høringer">{tabell(avsl, 'Ingen avsluttede høringer.')}</Seksjon>
      <p className="dempet liten-tekst">Dokumenter, høringssvar og koblinger til lov og forskrift: <a href="#regjering/rhoringer">Høringer</a>.</p>
    </>
  );
}
