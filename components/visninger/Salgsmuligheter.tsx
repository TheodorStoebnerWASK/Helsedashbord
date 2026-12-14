'use client';
import { useMemo, useState } from 'react';
import { Seksjon, Segment } from '../felles';
import { useLat } from './Innspill';
import { useKunder, STATUS_NAVN, STATUS_FARGE, waPersoner, useSektorFilter } from './kunder';
import { apneKundekort } from './KundeOversikt';
import { registrer } from './ks/felles';
import { analyserSelskap, type Anledning } from '@/lib/selskapsanalyse';
import { accessVurdering, accessPoeng, FASE_NAVN, KATEGORI_NAVN, TJENESTER, type AccessFase, type AccessVurdering, type Kategori } from '@/lib/access';
import { datoKort } from '@/lib/analyse';
import type { AccessData, KundeInfo, MarkedData, Selskap } from '@/lib/types';

// Hendelsestyper (regulatoriske filtre under «Flere filtre»)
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
    if (!k.fase) return { id: 'oppfolging', navn: 'Legg til prospekt', tekst: `Prospekt med ${k.ansvarlig} som ansvarlig, men ikke i salgsoppfølgingen ennå.` };
    return { id: 'prospekt', navn: 'Kontakt prospekt', tekst: `${k.ansvarlig} bør ta kontakt om ${tema}.` };
  }
  return { id: 'oppfolging', navn: 'Legg til prospekt', tekst: 'Ikke kunde eller prospekt ennå. Legg selskapet til i salgsoppfølgingen og sett ansvarlig.' };
}

/** Fast id for én anledning, slik at en vurdering gjelder akkurat denne hendelsen. En ny hendelse dukker opp igjen. */
export const anlId = (a: Anledning) => `${a.type}|${a.navn}|${a.dato}`.slice(0, 120);

interface Rad { vurdert?: { av: string; dato: string }; s: Selskap; k: KundeInfo | undefined; anl: Anledning[]; hoved: Anledning; v: AccessVurdering; poeng: number; frist: number; alder: number; steg: Steg }
const FASER_UI: AccessFase[] = ['pre', 'under', 'etter', 'politisk'];
const KATEGORIER_UI: Kategori[] = ['kontakt', 'tidlig', 'politisk', 'folg'];
type KiSalg = { grunnlag: string; skjedd?: string; hvorforNa: string; tilbud: string[]; kategori?: Kategori; dato: string };

/**
 * Salgsmuligheter: hvilke selskaper bør vi kontakte nå, og hvorfor. Rangert etter hvor sterke, nære og ferske grunnene er.
 * Bygger på de samme reglene som «Anledninger til kontakt» i selskapsprofilen.
 */
export function Salgsmuligheter() {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: acc } = useLat<AccessData>('/api/access');
  const { data: kunder, lagre } = useKunder();
  const [gruppe, setGruppe] = useState('alle');
  const [afase, setAfase] = useState<'' | AccessFase>('');
  const [kat, setKat] = useState<'' | Kategori>('');
  const [sektor, setSektor] = useSektorFilter();
  const [ansvarlig, setAnsvarlig] = useState('');
  const [status, setStatus] = useState('');
  const [sok, setSok] = useState('');
  const [medKunder, setMedKunder] = useState(false);
  const [sorter, setSorter] = useState<Sortering>('aktuell');
  const [flere, setFlere] = useState(false);
  const [antall, setAntall] = useState(20);
  const [visAvviste, setVisAvviste] = useState(false);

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
  const kiSalg = (acc as AccessData & { ki?: Record<string, unknown> }).ki || {};
  // Hver anledning får en Access-vurdering (fase, kategori, hvorfor nå, tilbud). Rangering: kategori først, så vekt og aktualitet.
  const alleRader = grunnlag.map(({ s, anl: alleAnl }): Rad | null => {
    const k = kunder?.kunder[s.nokkel];
    const vurd = k?.muligheter || {};
    const anl = alleAnl.filter(test).filter((a) => visAvviste || vurd[anlId(a)]?.s !== 'avvist')
      .map((a) => ({ a, v: accessVurdering(a) })).map((x) => ({ ...x, p: accessPoeng(x.a, x.v) }))
      .sort((x, y) => y.p - x.p);
    if (!anl.length) return null;
    const hoved = anl[0].a;
    let v = anl[0].v;
    // KI-agentens formulering brukes bare når den gjelder akkurat denne hendelsen
    const ki = kiSalg[`selskap-${s.nokkel}`] as unknown as KiSalg | undefined;
    if (ki && ki.grunnlag === anlId(hoved)) v = { ...v, hvorforNa: ki.hvorforNa || v.hvorforNa, tilbud: ki.tilbud.filter((t) => TJENESTER.has(t)).slice(0, 3).length ? ki.tilbud.filter((t) => TJENESTER.has(t)).slice(0, 3) : v.tilbud, kategori: ki.kategori || v.kategori };
    const kunde = k?.status === 'kunde' ? 1.5 : k?.status === 'prospekt' ? 0.8 : 0;
    const poeng0 = anl[0].p + anl.slice(1, 3).reduce((p, x, i) => p + x.p / (i + 3), 0) + kunde;
    const vd = vurd[anlId(hoved)];
    const poeng = vd ? poeng0 * 0.4 : poeng0;
    return { s, k, anl: anl.map((x) => x.a), hoved, v, poeng, frist: Math.min(...anl.map((x) => tid(x.a).frist)), alder: Math.min(...anl.map((x) => tid(x.a).alder)), steg: nesteSteg(k, v.kategori !== 'folg', hoved), vurdert: vd ? { av: vd.av, dato: vd.dato } : undefined };
  }).filter((x): x is Rad => !!x);
  const tellFase = (f: AccessFase) => alleRader.filter((x) => x.v.fase === f && (!kat || x.v.kategori === kat)).length;
  const tellKat = (c: Kategori) => alleRader.filter((x) => x.v.kategori === c && (!afase || x.v.fase === afase)).length;
  const rader = alleRader.filter((x) => (!afase || x.v.fase === afase) && (!kat || x.v.kategori === kat)).sort((a, b) =>
    sorter === 'dato' ? a.frist - b.frist || b.poeng - a.poeng
      : sorter === 'antall' ? b.anl.length - a.anl.length || b.poeng - a.poeng
        : sorter === 'fersk' ? a.alder - b.alder || b.poeng - a.poeng
          : sorter === 'navn' ? a.s.navn.localeCompare(b.s.navn, 'nb')
            : b.poeng - a.poeng);
  const avviste = grunnlag.reduce((n, x) => n + x.anl.filter((a) => kunder?.kunder[x.s.nokkel]?.muligheter?.[anlId(a)]?.s === 'avvist').length, 0);
  const tell = (g: string) => grunnlag.reduce((n, x) => n + Number(x.anl.some(GRUPPER.find((y) => y.id === g)!.test)), 0);
  const aktiveFiltre = [sektor, ansvarlig, status, ord, medKunder, visAvviste, gruppe !== 'alle'].filter(Boolean).length;
  const nullstill = () => { setSektor(''); setAnsvarlig(''); setStatus(''); setSok(''); setMedKunder(false); setVisAvviste(false); setGruppe('alle'); };

  return (
    <>
      <div className="salg-filtre">
        <Segment etikett="Tilgangsløp" verdi={afase || 'alle'} sett={(v) => { setAfase(v === 'alle' ? '' : v as AccessFase); setAntall(20); }} valg={[{ id: 'alle', navn: 'Alle' }, ...FASER_UI.map((f) => ({ id: f, navn: `${FASE_NAVN[f]} (${tellFase(f)})` }))]} />
        <Segment etikett="Vis" verdi={kat || 'alle'} sett={(v) => { setKat(v === 'alle' ? '' : v as Kategori); setAntall(20); }} valg={[{ id: 'alle', navn: 'Alle' }, ...KATEGORIER_UI.map((c) => ({ id: c, navn: `${KATEGORI_NAVN[c]} (${tellKat(c)})` }))]} />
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
              <span className="eyebrow">Hendelse</span>
              <select value={gruppe} onChange={(e) => { setGruppe(e.target.value); setAntall(20); }}>
                {GRUPPER.map((g) => <option key={g.id} value={g.id}>{g.id === 'alle' ? 'Alle hendelser' : `${g.navn} (${tell(g.id)})`}</option>)}
              </select>
            </label>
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
            <label className="bryter"><input type="checkbox" checked={visAvviste} onChange={(e) => setVisAvviste(e.target.checked)} /> Vis avviste{avviste ? ` (${avviste})` : ''}</label>
            <label className="bryter"><input type="checkbox" checked={visKunder} disabled={status === 'kunde'} onChange={(e) => setMedKunder(e.target.checked)} /> Ta med eksisterende kunder</label>
          </div>
        )}
      </div>
      <Seksjon tittel={`Hvem bør vi kontakte nå? (${rader.length})`}>
        {rader.length === 0 ? <p className="tomt">Ingen selskaper passer med disse filtrene.{aktiveFiltre > 0 && <> <button className="lenkeknapp" onClick={nullstill}>Nullstill filtrene</button></>}</p> : (
          <ol className="salgskort">
            {rader.slice(0, antall).map(({ s, k, anl, hoved, v, steg, vurdert }, i) => {
              const t = tid(hoved);
              const id = anlId(hoved);
              const vurd = k?.muligheter?.[id];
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
                    <span className="salgskort-merker">
                      <span className={`kat-merke kat-${v.kategori}`}>{KATEGORI_NAVN[v.kategori]}</span>
                      <span className="dempet liten-tekst">{FASE_NAVN[v.fase]}{t.etikett ? ` · ${t.etikett.toLowerCase()}` : ''}</span>
                    </span>
                  </div>
                  <dl className="salgskort-punkter" style={{ ['--af' as string]: hoved.farge }}>
                    <div>
                      <dt>Hva har skjedd?</dt>
                      <dd><b>{hoved.navn}</b> {hoved.tekst.replace(/\.$/, '')}{hoved.dato && !pagar(hoved) && !hoved.tekst.includes(datoKort(hoved.dato)) && hoved.type !== 'Fase 3-resultat snart' ? ` (${datoKort(hoved.dato)})` : ''}.{hoved.url && <> <a href={hoved.url} target="_blank" rel="noreferrer">{hoved.urlTekst || 'Kilde'}</a></>}</dd>
                    </div>
                    {v.hvorforNa && <div>
                      <dt>Hvorfor kontakte nå?</dt>
                      <dd>{v.hvorforNa}</dd>
                    </div>}
                    {v.tilbud.length > 0 && <div>
                      <dt>Hva kan vi tilby?</dt>
                      <dd className="tilbud">{v.tilbud.slice(0, 3).map((x) => <span key={x} className="tilbud-merke">{x}</span>)}</dd>
                    </div>}
                  </dl>
                  {vurdert && <p className="ok-melding liten-tekst">Vurdert av {vurdert.av} {datoKort(vurdert.dato.slice(0, 10))}. Kommer opp igjen hvis noe nytt skjer.</p>}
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
                    <div className="mulighet-knapper">
                      {kunder?.aktivert && steg.id === 'oppfolging' && <button className="knapp" onClick={() => registrer('prospekt', { nokkel: s.nokkel, navn: s.navn })}>Legg til prospekt</button>}
                      {kunder?.aktivert && <button className="knapp knapp--stille" onClick={() => registrer('mote', { nokkel: s.nokkel, navn: s.navn })}>+ Nytt møte</button>}
                      {kunder?.aktivert && steg.id === 'folg' && !k?.status && <button className="knapp knapp--stille" onClick={() => lagre(s.nokkel, { felt: { status: 'prospekt' } })}>Gjør til prospekt</button>}
                      {k?.fase && <a className="knapp knapp--stille" href="#kunder/pitch">Se i salgsoppfølging</a>}
                      <button className="knapp knapp--stille" onClick={() => apneKundekort(s.nokkel)}>Åpne profil</button>
                      <a className="knapp knapp--stille" href={`/rapport?selskap=${s.nokkel}`} target="_blank" rel="noreferrer">Rapport (PDF)</a>
                    </div>
                    {kunder?.aktivert && (
                      <div className="mulighet-knapper vurdering-knapper">
                        {vurd ? (
                          <>
                            <span className="dempet liten-tekst">{vurd.s === 'avvist' ? 'Avvist' : 'Vurdert'} av {vurd.av}</span>
                            <button className="knapp liten knapp--stille" onClick={() => lagre(s.nokkel, { mulighet: { id, s: '' } })}>Angre</button>
                          </>
                        ) : (
                          <>
                            <button className="knapp liten knapp--stille" onClick={() => lagre(s.nokkel, { mulighet: { id, s: 'vurdert' } })} title="Merk som vurdert. Selskapet flyttes lenger ned til noe nytt skjer.">Merk som vurdert</button>
                            <button className="knapp liten knapp--stille" onClick={() => lagre(s.nokkel, { mulighet: { id, s: 'avvist' } })} title="Skjul denne grunnen. Den kan vises igjen med «Vis avviste».">Avvis</button>
                          </>
                        )}
                      </div>
                    )}
                  </div>
                </li>
              );
            })}
          </ol>
        )}
        {rader.length > antall && <button className="knapp knapp--stille" onClick={() => setAntall(antall + 20)}>Vis flere ({rader.length - antall} til)</button>}{antall > 20 && <button className="knapp knapp--stille" onClick={() => setAntall(20)}>Vis færre</button>}
        <details className="metodeboks">
          <summary>Slik rangeres listen</summary>
          <p className="dempet liten-tekst">Kategori først (Kontakt nå, Tidlig mulighet og Politisk mulighet foran Følg videre), deretter hendelsens tyngde, hvor aktuell den er og eksisterende kunderelasjon. «Hva har skjedd?» er hentet fra Nye metoder, DMP, EMA og ClinicalTrials.gov. «Hvorfor kontakte nå?» og «Hva kan vi tilby?» er forslag ut fra Access-modellen, ikke bekreftede behov hos selskapet.</p>
        </details>
      </Seksjon>
    </>
  );
}
