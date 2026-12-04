'use client';
import { useMemo, useState } from 'react';
import { Seksjon, Segment, Stat } from '../felles';
import { useLat } from './Innspill';
import { useKunder, STATUS_NAVN, STATUS_FARGE, waPersoner, useSektorFilter } from './kunder';
import { apneKundekort } from './KundeOversikt';
import { analyserSelskap, type Anledning } from '@/lib/selskapsanalyse';
import { datoKort } from '@/lib/analyse';
import type { AccessData, KundeInfo, MarkedData, Selskap } from '@/lib/types';

// Grupper av anledninger, for det enkle filteret øverst
const GRUPPER: { id: string; navn: string; test: (a: Anledning) => boolean }[] = [
  { id: 'alle', navn: 'Alle', test: () => true },
  { id: 'saksliste', navn: 'På sakslister', test: (a) => a.type.startsWith('På sakslisten') },
  { id: 'ikke', navn: 'Ikke innført', test: (a) => a.type === 'Ikke innført' },
  { id: 'bla', navn: 'Blå resept', test: (a) => /blå resept/i.test(a.type) },
  { id: 'eu', navn: 'Nytt fra EMA', test: (a) => /EU-godkjenning|CHMP/.test(a.type) },
  { id: 'venter', navn: 'Venter på beslutning', test: (a) => a.type === 'Venter på beslutning' },
  { id: 'fase3', navn: 'Fase 3 snart', test: (a) => a.type === 'Fase 3-resultat snart' },
];

const SORTERING = [
  { id: 'aktuell', navn: 'Mest aktuelle først' },
  { id: 'dato', navn: 'Nærmeste frist først' },
  { id: 'antall', navn: 'Flest grunner først' },
  { id: 'fersk', navn: 'Ferskeste først' },
  { id: 'navn', navn: 'Navn' },
] as const;
type Sortering = typeof SORTERING[number]['id'];

const DAG = 86400000;
const dagerTil = (iso: string) => (iso ? Math.round((Date.parse(iso.slice(0, 10)) - Date.parse(new Date().toISOString().slice(0, 10))) / DAG) : NaN);
// Saker som pågår (ikke en enkelt hendelse): datoen sier når saken startet, ikke når noe skjer
const pagar = (a: Anledning) => a.type === 'Venter på beslutning' || a.type === 'Blå resept under behandling';

/** Hvor tidskritisk en anledning er: etikett, nivå (for farge) og en faktor som brukes i rangeringen. */
function tid(a: Anledning) {
  const d = dagerTil(a.dato);
  if (pagar(a)) {
    const klokke = /klokkestopp/i.test(a.tekst);
    return { etikett: klokke ? 'Klokkestopp nå' : 'Pågår', niva: klokke ? 'haster' : 'aktuelt', faktor: 1, frist: Infinity, alder: Number.isNaN(d) ? 9999 : -d };
  }
  if (Number.isNaN(d)) return { etikett: '', niva: 'lengre', faktor: 0.9, frist: Infinity, alder: 9999 };
  if (d >= 0) {
    const etikett = d === 0 ? 'I dag' : d === 1 ? 'I morgen' : d <= 7 ? `Om ${d} dager` : d <= 60 ? `Om ${Math.round(d / 7)} uker` : `Om ${Math.round(d / 30)} mnd`;
    return { etikett, niva: d <= 14 ? 'haster' : d <= 60 ? 'snart' : 'lengre', faktor: d <= 14 ? 1.6 : d <= 60 ? 1.3 : 1, frist: d, alder: 0 };
  }
  const s = -d;
  const etikett = s <= 1 ? 'I går' : s <= 30 ? `${s} dager siden` : s <= 365 ? `${Math.round(s / 30)} mnd siden` : `${(s / 365).toFixed(1).replace('.', ',')} år siden`;
  return { etikett, niva: s <= 30 ? 'fersk' : s <= 180 ? 'aktuelt' : 'lengre', faktor: s <= 30 ? 1.3 : s <= 90 ? 1.1 : s <= 365 ? 1 : 0.8, frist: Infinity, alder: s };
}
const NIVA_NAVN: Record<string, string> = { haster: 'Haster', snart: 'Snart', fersk: 'Nytt', aktuelt: 'Aktuelt', lengre: 'Lengre sikt' };

/** Kort setning om hvorfor anledningen gjør selskapet aktuelt nå. */
function hvorfor(a: Anledning) {
  const t = tid(a).etikett.toLowerCase();
  const n = a.navn;
  if (a.type.startsWith('På sakslisten')) return `${n} skal opp i ${a.type.replace('På sakslisten: ', '')} ${datoKort(a.dato)} (${t}). Selskapet trenger trolig hjelp før og etter beslutningen.`;
  if (a.type === 'Ikke innført') return `${n} ble ikke innført ${datoKort(a.dato)}. Selskapet kan komme tilbake med nytt pristilbud eller ny dokumentasjon.`;
  if (a.type === 'Venter på beslutning') return `${n} venter på beslutning i Nye metoder. Prosessen er i gang, og selskapet må posisjonere seg før beslutningen.`;
  if (a.type === 'Ny EU-godkjenning' || a.type === 'Positiv CHMP-opinion') return `${n} ${a.type === 'Ny EU-godkjenning' ? 'ble godkjent i EU' : 'fikk positiv anbefaling fra EMA'} ${datoKort(a.dato)}${a.vekt >= 2 ? ', men har ingen metode i Nye metoder ennå. Neste steg i Norge skal planlegges nå.' : '.'}`;
  if (a.type === 'Fase 3-resultat snart') return `Fase 3-resultat for ${n} ventes ${t}. Tidlig mulighet til å planlegge veien til norsk innføring.`;
  if (a.type === 'Blå resept under behandling') return `${n} er under behandling hos DMP${/klokkestopp/i.test(a.tekst) ? ' og står i klokkestopp: selskapet må svare på spørsmål nå' : ''}.`;
  if (a.type === 'Avslag blå resept') return `${n} fikk avslag på blå resept ${datoKort(a.dato)}. Selskapet kan trenge hjelp med ny søknad eller annen vei til refusjon.`;
  if (a.type === 'Blå resept avgjort') return `Blåreseptsaken for ${n} ble avgjort ${datoKort(a.dato)}.`;
  return `${n} ${a.tekst}`;
}

type Steg = { id: string; navn: string; tekst: string };
/** Anbefalt neste steg ut fra kundestatus, ansvarlig, fase i salgsoppfølgingen og hvor sterk grunnen er. */
function nesteSteg(k: KundeInfo | undefined, sterk: boolean, a: Anledning): Steg {
  const tema = a.type.startsWith('På sakslisten') ? 'den kommende beslutningen' : a.type.toLowerCase();
  if (k?.status === 'kunde') return k.ansvarlig
    ? { id: 'kunde', navn: 'Kontakt kunde', tekst: `${k.ansvarlig} bør ta kontakt om ${tema}.` }
    : { id: 'eierskap', navn: 'Avklar internt eierskap', tekst: 'Kunden har ingen ansvarlig i WA. Avklar hvem som tar kontakten.' };
  if (!sterk) return { id: 'folg', navn: 'Følg saken videre', tekst: 'Grunnen er ennå svak eller langt frem i tid. Følg med og ta kontakt når saken modnes.' };
  if (k?.status === 'prospekt') {
    if (!k.ansvarlig) return { id: 'eierskap', navn: 'Avklar internt eierskap', tekst: 'Prospektet har ingen ansvarlig i WA. Avklar hvem som tar kontakten.' };
    if (!k.fase) return { id: 'oppfolging', navn: 'Legg til i salgsoppfølging', tekst: `Prospekt med ${k.ansvarlig} som ansvarlig, men ikke i salgsoppfølgingen ennå.` };
    return { id: 'prospekt', navn: 'Kontakt prospekt', tekst: `${k.ansvarlig} bør ta kontakt om ${tema}.` };
  }
  return { id: 'oppfolging', navn: 'Legg til i salgsoppfølging', tekst: 'Ikke kunde eller prospekt ennå. Legg selskapet til i salgsoppfølgingen og sett ansvarlig.' };
}

interface Rad { s: Selskap; k: KundeInfo | undefined; anl: Anledning[]; hoved: Anledning; poeng: number; frist: number; alder: number; steg: Steg }

/**
 * Salgsmuligheter: hvilke selskaper bør vi kontakte nå, og hvorfor. Rangert etter hvor sterke, nære og ferske grunnene er.
 * Bygger på de samme reglene som «Anledninger til kontakt» i selskapsprofilen.
 */
export function Salgsmuligheter() {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: acc } = useLat<AccessData>('/api/access');
  const { data: kunder, lagre } = useKunder();
  const [gruppe, setGruppe] = useState('alle');
  const [sektor, setSektor] = useSektorFilter();
  const [ansvarlig, setAnsvarlig] = useState('');
  const [status, setStatus] = useState('');
  const [sok, setSok] = useState('');
  const [medKunder, setMedKunder] = useState(false);
  const [sorter, setSorter] = useState<Sortering>('aktuell');
  const [flere, setFlere] = useState(false);
  const [antall, setAntall] = useState(20);

  const alle = useMemo(() => {
    if (!marked || !acc) return [];
    return marked.selskaper.map((s) => ({ s, anl: analyserSelskap(s, acc).anl.filter((a) => a.vekt >= 1.5) })).filter((x) => x.anl.length);
  }, [marked, acc]);

  if (!marked || !acc) return <p className="laster"><span className="spinner" /> Går gjennom alle selskapene …</p>;
  const personer = waPersoner(kunder);
  const ord = sok.trim().toLowerCase();
  const visKunder = medKunder || status === 'kunde';
  const grunnlag = alle.filter(({ s, anl }) => {
    const k = kunder?.kunder[s.nokkel];
    if (sektor && s.sektor !== sektor) return false;
    if (!visKunder && k?.status === 'kunde') return false;
    if (status && (status === 'uten' ? k?.status : k?.status !== status)) return false;
    if (ansvarlig && (ansvarlig === 'uten' ? k?.ansvarlig : !k?.ansvarlig?.toLowerCase().includes(ansvarlig.toLowerCase()))) return false;
    if (ord && !`${s.navn} ${anl.map((a) => `${a.navn} ${a.type} ${a.tekst}`).join(' ')}`.toLowerCase().includes(ord)) return false;
    return true;
  });
  const test = GRUPPER.find((g) => g.id === gruppe)!.test;
  const rader = grunnlag.map(({ s, anl: alleAnl }): Rad | null => {
    const k = kunder?.kunder[s.nokkel];
    const anl = alleAnl.filter(test)
      .map((a) => ({ a, v: a.vekt * tid(a).faktor }))
      .sort((x, y) => y.v - x.v).map((x) => x.a);
    if (!anl.length) return null;
    // Poeng: de tre sterkeste grunnene, vektet med hvor nære eller ferske de er, pluss litt for flere samtidige grunner
    const poeng = anl.slice(0, 3).reduce((p, a, i) => p + (a.vekt * tid(a).faktor) / (i + 1), 0) + Math.min(anl.length - 1, 3) * 0.4;
    const hoved = anl[0];
    const sterk = hoved.vekt * tid(hoved).faktor >= 2.4;
    return { s, k, anl, hoved, poeng, frist: Math.min(...anl.map((a) => tid(a).frist)), alder: Math.min(...anl.map((a) => tid(a).alder)), steg: nesteSteg(k, sterk, hoved) };
  }).filter((x): x is Rad => !!x).sort((a, b) =>
    sorter === 'dato' ? a.frist - b.frist || b.poeng - a.poeng
      : sorter === 'antall' ? b.anl.length - a.anl.length || b.poeng - a.poeng
        : sorter === 'fersk' ? a.alder - b.alder || b.poeng - a.poeng
          : sorter === 'navn' ? a.s.navn.localeCompare(b.s.navn, 'nb')
            : b.poeng - a.poeng);
  const tell = (g: string) => grunnlag.reduce((n, x) => n + Number(x.anl.some(GRUPPER.find((y) => y.id === g)!.test)), 0);
  const aktiveFiltre = [sektor, ansvarlig, status, ord, medKunder].filter(Boolean).length;
  const nullstill = () => { setSektor(''); setAnsvarlig(''); setStatus(''); setSok(''); setMedKunder(false); };

  return (
    <>
      <div className="stats kompakt seks">
        <Stat tall={grunnlag.length} etikett="selskaper å vurdere nå" />
        <Stat tall={tell('saksliste')} etikett="på kommende sakslister" />
        <Stat tall={tell('ikke')} etikett="med ikke innført" hint="siste 18 måneder" />
        <Stat tall={tell('bla')} etikett="med blåreseptsak" />
        <Stat tall={tell('eu')} etikett="med nytt fra EMA" hint="siste 12 måneder" />
        <Stat tall={tell('venter')} etikett="venter på beslutning" />
      </div>
      <div className="salg-filtre">
        <Segment etikett="Vis" verdi={gruppe} sett={(v) => { setGruppe(v); setAntall(20); }} valg={GRUPPER.map(({ id, navn }) => ({ id, navn: id === 'alle' ? navn : `${navn} (${tell(id)})` }))} />
        <div className="salg-filtre-rad">
          <label className="velger salg-sok">
            <span className="eyebrow">Søk</span>
            <input type="search" value={sok} placeholder="Selskap, legemiddel eller sak" onChange={(e) => setSok(e.target.value)} />
          </label>
          <label className="velger">
            <span className="eyebrow">Sorter</span>
            <select value={sorter} onChange={(e) => setSorter(e.target.value as Sortering)}>{SORTERING.map((s) => <option key={s.id} value={s.id}>{s.navn}</option>)}</select>
          </label>
          <button className={`knapp knapp--stille${flere ? ' aktiv' : ''}`} aria-expanded={flere} onClick={() => setFlere(!flere)}>{flere ? 'Skjul filtre' : `Flere filtre${aktiveFiltre ? ` (${aktiveFiltre})` : ''}`}</button>
          {aktiveFiltre > 0 && <button className="knapp knapp--stille" onClick={nullstill}>Nullstill</button>}
        </div>
        {flere && (
          <div className="salg-filtre-rad">
            <label className="velger">
              <span className="eyebrow">Sektor</span>
              <select value={sektor} onChange={(e) => setSektor(e.target.value)}>
                <option value="">Alle sektorer</option>
                {marked.sektorer.map((s) => <option key={s.id} value={s.id}>{s.navn}</option>)}
              </select>
            </label>
            <label className="velger">
              <span className="eyebrow">Ansvarlig i WA</span>
              <select value={ansvarlig} onChange={(e) => setAnsvarlig(e.target.value)}>
                <option value="">Alle</option>
                <option value="uten">Uten ansvarlig</option>
                {personer.map((p) => <option key={p} value={p}>{p}</option>)}
              </select>
            </label>
            <label className="velger">
              <span className="eyebrow">Kunde eller prospekt</span>
              <select value={status} onChange={(e) => setStatus(e.target.value)}>
                <option value="">Alle</option>
                <option value="prospekt">Prospekter</option>
                <option value="kunde">Kunder</option>
                <option value="tidligere">Tidligere kunder</option>
                <option value="uten">Uten status</option>
              </select>
            </label>
            <label className="bryter"><input type="checkbox" checked={visKunder} disabled={status === 'kunde'} onChange={(e) => setMedKunder(e.target.checked)} /> Ta med eksisterende kunder</label>
          </div>
        )}
      </div>
      <Seksjon tittel={`Hvem bør vi kontakte nå? (${rader.length})`}>
        {rader.length === 0 ? <p className="tomt">Ingen selskaper passer med disse filtrene.{aktiveFiltre > 0 && <> <button className="lenkeknapp" onClick={nullstill}>Nullstill filtrene</button></>}</p> : (
          <ol className="salgskort">
            {rader.slice(0, antall).map(({ s, k, anl, hoved, steg }, i) => {
              const t = tid(hoved);
              return (
                <li key={s.nokkel} className="salgskort-kort">
                  <div className="salgskort-hode">
                    <span className="salgskort-nr">{i + 1}</span>
                    {s.logo ? <img className="logo" src={s.logo} alt="" width={36} height={36} /> : <span className="logo tom">{s.navn.slice(0, 2)}</span>}
                    <div className="salgskort-navn">
                      <button className="navnlenke" onClick={() => apneKundekort(s.nokkel)}><b>{s.navn}</b></button>
                      <span className="salgskort-meta">
                        {k?.status ? <span className="status-merke" style={{ ['--sf' as string]: STATUS_FARGE[k.status] }}>{STATUS_NAVN[k.status]}</span> : <span className="status-merke tom">Ikke i oppfølging</span>}
                        <span>{marked.sektorer.find((x) => x.id === s.sektor)?.navn}</span>
                        <span>{k?.ansvarlig ? `Ansvarlig: ${k.ansvarlig}` : <em className="dempet">Ingen ansvarlig i WA</em>}</span>
                      </span>
                    </div>
                    {t.etikett && <span className={`tidsmerke tid-${t.niva}`} title={NIVA_NAVN[t.niva]}>{t.etikett}</span>}
                  </div>
                  <div className="salgskort-hvorfor" style={{ ['--af' as string]: hoved.farge }}>
                    <span className="eyebrow">Hvorfor nå · {hoved.type}</span>
                    <p>{hvorfor(hoved)}{hoved.url && <> <a href={hoved.url} target="_blank" rel="noreferrer">{hoved.urlTekst || 'Kilde'}</a></>}</p>
                  </div>
                  {anl.length > 1 && (
                    <details className="salgskort-flere">
                      <summary>{anl.length - 1} {anl.length === 2 ? 'grunn' : 'grunner'} til: {[...new Set(anl.slice(1).map((a) => a.type.replace(/^På sakslisten: .*/, 'På saksliste')))].join(', ')}</summary>
                      <ul className="anledninger kompakt">
                        {anl.slice(1, 8).map((a, j) => (
                          <li key={j} style={{ ['--af' as string]: a.farge }}>
                            <span className="anledning-type">{a.type}{tid(a).etikett ? ` · ${tid(a).etikett.toLowerCase()}` : ''}</span>
                            <p><b>{a.navn}</b> {a.tekst}{a.url && <> <a href={a.url} target="_blank" rel="noreferrer">{a.urlTekst || 'Kilde'}</a></>}</p>
                          </li>
                        ))}
                      </ul>
                    </details>
                  )}
                  <div className="salgskort-steg">
                    <div><span className={`steg-merke steg-${steg.id}`}>{steg.navn}</span> <span className="dempet">{steg.tekst}</span></div>
                    <div className="mulighet-knapper">
                      {kunder?.aktivert && steg.id === 'oppfolging' && <button className="knapp" onClick={() => lagre(s.nokkel, { felt: { status: k?.status || 'prospekt', fase: 'aktuell' } })}>Legg til i salgsoppfølging</button>}
                      {kunder?.aktivert && steg.id === 'folg' && !k?.status && <button className="knapp knapp--stille" onClick={() => lagre(s.nokkel, { felt: { status: 'prospekt' } })}>Gjør til prospekt</button>}
                      {k?.fase && <a className="knapp knapp--stille" href="#kunder/pitch">Se i salgsoppfølging</a>}
                      <button className="knapp knapp--stille" onClick={() => apneKundekort(s.nokkel)}>Åpne profil</button>
                      <a className="knapp knapp--stille" href={`/rapport?selskap=${s.nokkel}`} target="_blank" rel="noreferrer">Rapport (PDF)</a>
                    </div>
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {rader.length > antall && <button className="knapp knapp--stille" onClick={() => setAntall(antall + 20)}>Vis flere ({rader.length - antall} til)</button>}{antall > 20 && <button className="knapp knapp--stille" onClick={() => setAntall(20)}>Vis færre</button>}
        <details className="metodeboks">
          <summary>Slik rangeres listen</summary>
          <p className="dempet liten-tekst">«Mest aktuelle først» gir hvert selskap poeng etter de tre sterkeste grunnene. Sakslister veier tyngst, deretter klokkestopp hos DMP, ikke innført og avslag, nye EU-godkjenninger uten metode i Nye metoder og saker som venter på beslutning. Grunnene teller mer når beslutningen er nær (innen 14 dager mest, innen 60 dager litt mer) eller hendelsen er fersk (siste 30 dager mest), og mindre når den er over ett år gammel. Selskaper med flere grunner samtidig får litt ekstra. Anbefalt neste steg følger av kundestatus, om det finnes en ansvarlig i WA, om selskapet allerede er i salgsoppfølgingen og hvor sterk grunnen er. Alt er hentet automatisk fra Nye metoder, DMP, EMA og ClinicalTrials.gov. Sjekk detaljene før du tar kontakt.</p>
        </details>
      </Seksjon>
    </>
  );
}
