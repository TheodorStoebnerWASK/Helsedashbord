'use client';
// Politikk › Kalender (WA Helse, WA Maritim, WA Kritisk infrastruktur): frister, behandlinger, beslutninger og budsjettåret, som liste eller måned.
import { useEffect, useMemo, useState } from 'react';
import { useData, Segment } from '../../felles';
import { useLat } from '../Innspill';
import { horingsfrist } from '../pa/regjering/felles';
import { S, api } from '@/lib/sektor';
import { iDag, kalenderHendelser, KAL_NAVN, taStart, type KalHendelse } from '@/lib/politikk';
import type { AccessData } from '@/lib/types';
import { sakLenke, useSelskapsKobling, KildeMerke } from './felles';
import { apneProfil } from '../ks/felles';

type Filter = 'alle' | 'storting' | 'regjering' | 'horinger' | 'budsjett' | 'legemiddel' | 'faste' | 'arrangementer' | 'frister';
const FILTER: { id: Filter; navn: string }[] = [
  { id: 'alle', navn: 'Alle' }, { id: 'storting', navn: 'Stortinget' }, { id: 'regjering', navn: 'Regjeringen' }, { id: 'horinger', navn: 'Høringer' },
  { id: 'budsjett', navn: 'Budsjettåret' }, { id: 'legemiddel', navn: 'Legemiddeltilgang' }, { id: 'faste', navn: 'Faste prosesser' }, { id: 'arrangementer', navn: 'Arrangementer' },
];
const passer = (f: Filter, h: KalHendelse) =>
  f === 'alle' ? true : f === 'storting' ? h.omrade === 'storting' : f === 'regjering' ? h.omrade === 'regjering' : f === 'horinger' ? ['horing', 'horingsfrist', 'regfrist'].includes(h.type)
  : f === 'budsjett' ? h.omrade === 'budsjett' : f === 'legemiddel' ? h.omrade === 'legemiddel' : f === 'faste' ? h.omrade === 'faste' : f === 'frister' ? ['horingsfrist', 'regfrist', 'innstilling'].includes(h.type) : false;
const OMRADE_NAVN: Record<KalHendelse['omrade'], string> = { storting: 'Politisk · Stortinget', regjering: 'Politisk · Regjeringen', budsjett: 'Budsjett', legemiddel: 'Regulatorisk · Nye metoder', faste: 'Fast prosess i sektoren' };

const dagTekst = (iso: string) => new Date(iso).toLocaleDateString('nb-NO', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'Europe/Oslo' });
const kl = (iso: string) => new Date(iso).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' });
const mndTekst = (k: string) => new Date(`${k}-15`).toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' });

export function PolKalender() {
  const { data } = useData();
  const { data: acc } = useLat<AccessData>(S().id === 'helse' ? '/api/access' : '');
  const [filter, setFilter] = useState<Filter>('alle');
  const [visning, setVisning] = useState<'liste' | 'maned'>('liste');
  const [passerte, setPasserte] = useState(false);
  const [mnd, setMnd] = useState(iDag().slice(0, 7));
  useEffect(() => {
    const bruk = () => { const v = taStart('kalender'); if (v?.vis) setFilter(v.vis as Filter); };
    bruk();
    const lytt = (e: Event) => { if ((e as CustomEvent).detail === 'kalender') bruk(); };
    window.addEventListener('pol-start', lytt);
    return () => window.removeEventListener('pol-start', lytt);
  }, []);
  const alle = useMemo(() => kalenderHendelser(data, acc, horingsfrist), [data, acc]);
  const na = iDag();
  const fra = passerte ? new Date(Date.now() - 30 * 864e5).toISOString().slice(0, 10) : na;
  const vis = alle.filter((h) => passer(filter, h));
  const liste = vis.filter((h) => h.dato.slice(0, 10) >= fra);
  const perMnd = new Map<string, KalHendelse[]>();
  for (const h of liste) { const k = h.dato.slice(0, 7); if (!perMnd.has(k)) perMnd.set(k, []); perMnd.get(k)!.push(h); }

  return (
    <div className="pol-kalender">
      <div className="lokale-filtre">
        <Segment etikett="Vis" verdi={filter === 'frister' ? 'alle' : filter} sett={setFilter} valg={FILTER.filter((f) => (f.id !== 'legemiddel' || S().id === 'helse') && (f.id !== 'faste' || !!data.kalender?.faste?.length))} />
        <Segment etikett="Visning" verdi={visning} sett={setVisning} valg={[{ id: 'liste', navn: 'Liste' }, { id: 'maned', navn: 'Måned' }]} />
        {visning === 'liste' && <label className="bryter"><input type="checkbox" checked={passerte} onChange={(e) => setPasserte(e.target.checked)} /> Ta med siste 30 dager</label>}
      </div>
      <p className="kal-forklaring liten-tekst">
        <span className="kal-nokkel kal-omrade-storting">Stortinget</span> <span className="kal-nokkel kal-omrade-regjering">Regjeringen</span> {S().id === 'helse' && <span className="kal-nokkel kal-omrade-legemiddel">Nye metoder</span>} <span className="kal-nokkel kal-omrade-budsjett">Budsjettåret</span>{data.kalender?.faste?.length ? <> <span className="kal-nokkel kal-omrade-faste">Faste prosesser</span></> : null}
        <span className="dempet"> «Bekreftet» er datoer fra Stortinget, regjeringen.no{S().id === 'helse' ? ' og nyemetoder.no' : ''}. «Omtrentlig» er anslag ut fra hvordan budsjettåret{data.kalender?.faste?.length ? ' og de faste prosessene' : ''} pleier å gå. Klokkeslett vises bare når kilden oppgir det.</span>
      </p>
      {filter === 'frister' && <p className="merknad">Viser frister: innspill til Stortinget, høringsfrister i departementet og frister for komiteens innstilling. <button className="lenkeknapp" onClick={() => setFilter('alle')}>Vis alt</button></p>}
      {filter === 'arrangementer' ? (
        <p className="tomt">Vi har foreløpig ingen datakilde for konferanser og arrangementer. Arrangementer vises her når en kilde er koblet til.</p>
      ) : visning === 'maned' ? (
        <Maned hendelser={vis} mnd={mnd} setMnd={setMnd} />
      ) : (
        <>
          {perMnd.size === 0 && <p className="tomt">Ingen hendelser i valgt utvalg.</p>}
          {[...perMnd.entries()].map(([m, l]) => (
            <section key={m} className="kal-mnd">
              <h3 className="kal-mnd-tittel">{mndTekst(m)}</h3>
              <ul className="kal-liste">{l.map((h) => <KalRad key={h.id} h={h} />)}</ul>
            </section>
          ))}
        </>
      )}
    </div>
  );
}

function KalRad({ h, startApen = false }: { h: KalHendelse; startApen?: boolean }) {
  const { data } = useData();
  const [apen, setApen] = useState(startApen);
  const e = h.element ? data.elementer.find((x) => x.id === h.element) : undefined;
  const passert = h.dato.slice(0, 10) < iDag();
  return (
    <li className={`kal-rad kal-omrade-${h.omrade}${passert ? ' passert' : ''}`}>
      <div className="kal-dato">{h.omtrentlig ? <>ca. {new Date(h.dato).toLocaleDateString('nb-NO', { month: 'short' })}</> : <>{dagTekst(h.dato)}{h.harTid && <span> kl. {kl(h.dato)}</span>}</>}</div>
      <div className="kal-innhold">
        <p className="kal-topp">
          <span className="kal-type">{KAL_NAVN[h.type]}</span>
          <span className={`dato-merke ${h.omtrentlig ? 'omtrentlig' : 'bekreftet'}`}>{h.omtrentlig ? 'Omtrentlig' : 'Bekreftet'}</span>
        </p>
        <button className="kal-tittel lenkeknapp" aria-expanded={apen} onClick={() => setApen(!apen)}>{h.tittel}</button>
        {apen && <KalDetalj h={h} harSak={!!e} />}
      </div>
    </li>
  );
}

function KalDetalj({ h, harSak }: { h: KalHendelse; harSak: boolean }) {
  const { data } = useData();
  const { finn } = useSelskapsKobling();
  const e = h.element ? data.elementer.find((x) => x.id === h.element) : undefined;
  const sel = e ? finn(e) : [];
  return (
    <div className="kal-detalj">
      <p className="dempet liten-tekst">{OMRADE_NAVN[h.omrade]}</p>
      {h.gjelder && <p><b>Hva fristen gjelder:</b> {h.gjelder}</p>}
      {h.detalj && <p className="dempet">{h.detalj}</p>}
      {h.komite && h.komite !== data.komite.id && <p className="dempet">{data.komiteNavn[h.komite]}</p>}
      <p className="handlingsrad">
        {harSak && e && <a className="knapp knapp--stille" href={sakLenke(e.id)}>Åpne saken</a>}
        {h.url && <a className="knapp knapp--stille" href={h.url} target="_blank" rel="noreferrer">Dokumentasjon ↗</a>}
      </p>
      {sel.length > 0 && (
        <p className="liten-tekst"><span className="dempet">Selskaper i saken:</span> {sel.map(({ s, kilde }) => <span key={s.nokkel}><button className="lenkeknapp" onClick={() => apneProfil(s.nokkel)}>{s.navn}</button> <KildeMerke type={kilde} /> </span>)}</p>
      )}
    </div>
  );
}

/** Månedsvisning: ukedager i rutenett, hendelsene på dagen de skjer. */
function Maned({ hendelser, mnd, setMnd }: { hendelser: KalHendelse[]; mnd: string; setMnd: (m: string) => void }) {
  const [valgt, setValgt] = useState<KalHendelse | null>(null);
  const [y, m] = mnd.split('-').map(Number);
  const forste = new Date(Date.UTC(y, m - 1, 1));
  const start = (forste.getUTCDay() + 6) % 7; // mandag først
  const dager = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const flytt = (n: number) => { const d = new Date(Date.UTC(y, m - 1 + n, 1)); setMnd(d.toISOString().slice(0, 7)); setValgt(null); };
  const perDag = new Map<number, KalHendelse[]>();
  for (const h of hendelser) if (h.dato.slice(0, 7) === mnd) { const d = Number(h.dato.slice(8, 10)); if (!perDag.has(d)) perDag.set(d, []); perDag.get(d)!.push(h); }
  const ruter = [...Array(start).fill(null), ...Array.from({ length: dager }, (_, i) => i + 1)];
  const iDagNr = iDag().slice(0, 7) === mnd ? Number(iDag().slice(8, 10)) : 0;
  return (
    <div className="kal-maned">
      <div className="kal-maned-hode">
        <button className="knapp knapp--stille" onClick={() => flytt(-1)} aria-label="Forrige måned">←</button>
        <h3>{mndTekst(mnd)}</h3>
        <button className="knapp knapp--stille" onClick={() => flytt(1)} aria-label="Neste måned">→</button>
      </div>
      <div className="kal-rutenett" role="grid">
        {['man', 'tir', 'ons', 'tor', 'fre', 'lør', 'søn'].map((d) => <div key={d} className="kal-ukedag">{d}</div>)}
        {ruter.map((d, i) => (
          <div key={i} className={`kal-rute${d === iDagNr ? ' i-dag' : ''}${d ? '' : ' tom'}`}>
            {d && <span className="kal-rute-nr">{d}</span>}
            {d && (perDag.get(d) || []).slice(0, 4).map((h) => (
              <button key={h.id} className={`kal-hendelse kal-omrade-${h.omrade}`} title={`${KAL_NAVN[h.type]}: ${h.tittel}`} onClick={() => setValgt(h)}>{KAL_NAVN[h.type]}</button>
            ))}
            {d && (perDag.get(d) || []).length > 4 && <span className="dempet liten-tekst">+{perDag.get(d)!.length - 4}</span>}
          </div>
        ))}
      </div>
      {valgt && <ul className="kal-liste"><KalRad key={valgt.id} h={valgt} startApen /></ul>}
    </div>
  );
}
