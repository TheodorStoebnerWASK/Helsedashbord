'use client';
// Anbud: offentlige kunngjøringer på kommunikasjon, rådgivning, beredskap og markedsføring (fra Doffin og TED).
// Kunngjøringer fra virksomheter innen kritisk infrastruktur merkes og kan vises alene.
import { useMemo } from 'react';
import { Segment, Stat } from '../felles';
import { useLat } from './Innspill';
import { useHusk } from '../husk';
import { datoKort } from '@/lib/analyse';
import { helSetning } from '@/lib/tekst';
import { S, api } from '@/lib/sektor';

interface Anbud {
  id: string; tittel: string; type: string; oppdragsgiver: string[]; sted?: string; publisert?: string; frist?: string;
  verdi?: number; valuta?: string; tjenester: string[]; omrader: string[]; vinnere: string[]; beskrivelse?: string; url: string; ki?: string;
}
interface AnbudData { oppdatert: string; kilde: string; anbud: Anbud[] }
// Merket som settes ut fra oppdragsgiver og ord i kunngjøringen: «ki» i Kritisk infrastruktur, «maritim» i WA Maritim (lagt i samme felt)
const MERKE: Record<string, { navn: string; forklaring: string }> = {
  kritisk: { navn: 'Kritisk infrastruktur', forklaring: '«Kritisk infrastruktur» settes ut fra oppdragsgiver (for eksempel Statens vegvesen, Avinor, Statnett, VA-selskaper og havner) og ord i kunngjøringen.' },
  maritim: { navn: 'Maritimt', forklaring: '«Maritimt» settes ut fra oppdragsgiver (for eksempel Sjøfartsdirektoratet, Kystverket, Fiskeridirektoratet, Mattilsynet, havner og ferjeselskaper) og maritime ord i tittelen.' },
};

const idag = () => new Date(Date.now() + 36e5).toISOString().slice(0, 10);
const dagerTil = (d: string) => Math.round((new Date(d + 'T12:00').getTime() - Date.now()) / 864e5);
const kr = (v?: number, valuta?: string) => (v ? `${v >= 1e6 ? `${(v / 1e6).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} mill.` : v.toLocaleString('nb-NO')} ${valuta === 'NOK' || !valuta ? 'kr' : valuta}` : '');
const OMRADER = ['Kommunikasjon og samfunnskontakt', 'Beredskap og krise', 'Markedsføring og kampanjer', 'Rådgivning og analyse', 'Arrangement og konferanser'];

export function Anbud() {
  const { data, feil } = useLat<AnbudData>(api('anbud'));
  const merke = MERKE[S().id] || MERKE.kritisk;
  const [vis, setVis] = useHusk('anbud.vis', 'apne');
  const [utvalg, setUtvalg] = useHusk('anbud.utvalg', 'ki');
  const [omrade, setOmrade] = useHusk('anbud.omrade', '');
  const [q, setQ] = useHusk('anbud.q', '');

  const alle = data?.anbud || [];
  const d0 = idag();
  // Samme anbud kan kunngjøres flere ganger (rettelser): behold den nyeste per tittel og oppdragsgiver
  const unike = useMemo(() => {
    const m = new Map<string, Anbud>();
    for (const a of alle) { const n = `${a.type}|${a.oppdragsgiver[0]}|${a.tittel}`; if (!m.has(n)) m.set(n, a); }
    return [...m.values()];
  }, [alle]);
  const erApen = (a: Anbud) => (a.type === 'Kunngjøring' && (a.frist ? a.frist >= d0 : !!a.publisert && dagerTil(a.publisert) > -45)) || (a.type === 'Forhåndskunngjøring' && !!a.publisert && dagerTil(a.publisert) > -180);
  const liste = unike.filter((a) => (vis === 'apne' ? erApen(a) : vis === 'tildelt' ? /tildeling/i.test(a.type) : true)
    && (utvalg === 'alle' || !!a.ki) && (!omrade || a.omrader.includes(omrade))
    && (!q || `${a.tittel} ${a.oppdragsgiver.join(' ')} ${a.beskrivelse || ''} ${a.vinnere.join(' ')}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => (vis === 'apne' ? (a.frist || '9999').localeCompare(b.frist || '9999') : (b.publisert || '').localeCompare(a.publisert || '')));

  if (feil) return <p className="feilmelding">Kunne ikke laste anbudene.</p>;
  if (!data) return <p className="laster"><span className="spinner" /> Laster …</p>;
  const apneKi = unike.filter((a) => erApen(a) && a.ki).length;
  const snart = unike.filter((a) => erApen(a) && a.frist && dagerTil(a.frist) <= 14).length;

  return (
    <>
      <div className="stats kompakt">
        <Stat tall={unike.filter(erApen).length} etikett="åpne anbud" hint="kommunikasjon, rådgivning, beredskap og markedsføring" onClick={() => { setVis('apne'); setUtvalg('alle'); }} />
        <Stat tall={apneKi} etikett={`åpne, ${merke.navn.toLowerCase()}`} onClick={() => { setVis('apne'); setUtvalg('ki'); }} />
        <Stat tall={snart} etikett="med frist innen 14 dager" />
      </div>
      <div className="lokale-filtre">
        <Segment etikett="Vis" verdi={vis} sett={setVis} valg={[{ id: 'apne', navn: 'Åpne' }, { id: 'tildelt', navn: 'Tildelt' }, { id: 'alle', navn: 'Alle siste år' }]} />
        {unike.some((a) => !a.ki) && <Segment etikett="Oppdragsgivere" verdi={utvalg} sett={setUtvalg} valg={[{ id: 'ki', navn: merke.navn }, { id: 'alle', navn: 'Alle offentlige' }]} />}
        <label className="velger">
          <span className="eyebrow">Type oppdrag</span>
          <select value={omrade} onChange={(e) => setOmrade(e.target.value)}>
            <option value="">Alle typer</option>
            {OMRADER.map((o) => <option key={o} value={o}>{o}</option>)}
          </select>
        </label>
        <input className="sokefelt" type="search" placeholder="Søk i tittel, oppdragsgiver eller vinner" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Søk i anbudene" />
      </div>
      {liste.length === 0 ? <p className="tomt">Ingen anbud med dette utvalget.</p> : (
        <ul className="elementer">
          {liste.slice(0, 200).map((a) => (
            <li key={a.id} className="element">
              <div className="element-meta">
                <span className="type">{a.type}</span>
                {a.publisert && <span>Publisert {datoKort(a.publisert)}</span>}
                {a.frist && <span className={`anbud-frist${a.frist >= d0 && dagerTil(a.frist) <= 14 ? ' snart' : ''}`}>Frist {datoKort(a.frist)}{a.frist >= d0 ? ` (om ${dagerTil(a.frist)} d.)` : ''}</span>}
                {a.verdi ? <span>Anslått {kr(a.verdi, a.valuta)}</span> : null}
              </div>
              <div>
                <h3 className="element-tittel"><a href={a.url} target="_blank" rel="noreferrer">{a.tittel} ↗</a></h3>
                <p className="liten-tekst"><b>{a.oppdragsgiver.join(', ')}</b>{a.sted ? ` · ${a.sted}` : ''}</p>
                {a.beskrivelse && <p className="liten-tekst dempet">{helSetning(a.beskrivelse, 320)}</p>}
                {a.vinnere.length > 0 && <p className="liten-tekst">Tildelt: <b>{a.vinnere.join(', ')}</b></p>}
                <div className="element-merker">
                  {a.omrader.map((o) => <span key={o} className="stikkord">{o}</span>)}
                  {a.ki && <span className="stikkord" title={`Gjenkjent på «${a.ki}»`}>{merke.navn}</span>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      <p className="dempet liten-tekst">
        Kilde: {data.kilde}, oppdatert {datoKort(data.oppdatert)}. {/doffin/i.test(data.kilde) ? 'Doffin har alle norske kunngjøringer, også de mindre; TED brukes i tillegg for anbud over EØS-terskelverdiene.' : 'TED har anbudene over EØS-terskelverdiene og oversetter titlene til engelsk; mindre anbud som bare kunngjøres på Doffin, kommer med når Doffin-nøkkelen er lagt inn.'}
        {merke.forklaring}
      </p>
    </>
  );
}
