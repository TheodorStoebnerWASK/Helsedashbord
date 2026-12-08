'use client';
// WA Helse › Politikk › Politiske saker: stortingssaker, høringer, spørsmål, debatter og regjeringsdokumenter i én liste,
// med søk, filtre og en egen side per sak.
import { useEffect, useMemo, useState } from 'react';
import { useData, Segment, useUnderside, PartiMerke, Portrett } from '../../felles';
import { useLat } from '../Innspill';
import { api } from '@/lib/sektor';
import { datoKort } from '@/lib/analyse';
import { PARTIER, PARTI_REKKEFOLGE } from '@/lib/parti';
import { partiI, perioder, sakStatus, sesjonerI, sokTekst, elementTekst, taStart, TEMADEF, treffTema, treffTemaDebatt, temaDef, iDag, type SakStatus } from '@/lib/politikk';
import type { DebattData, Debattdel, Element } from '@/lib/types';
import { SPORSMAL_TYPER } from '@/lib/types';
import { KortListe, PolRad, polType, POL_TYPE_NAVN, type PolType } from './felles';
import { SakDetalj } from './SakDetalj';

type TypeValg = 'alle' | PolType | 'viktige';
const TYPEVALG: { id: TypeValg; navn: string }[] = [
  { id: 'alle', navn: 'Alle' }, { id: 'sak', navn: 'Stortingssaker' }, { id: 'horing', navn: 'Høringer' },
  { id: 'sporsmal', navn: 'Spørsmål' }, { id: 'debatt', navn: 'Debatter' }, { id: 'regjering', navn: 'Regjeringen' },
];
type Status = '' | SakStatus | 'besvart' | 'ubesvart' | 'kommende' | 'avholdt';

export interface DebattRad { id: string; dato?: string; sesjon: string; ref: string; del: Debattdel; refTittel: string }
export function debattRader(d: DebattData | null): DebattRad[] {
  if (!d) return [];
  return Object.entries(d).flatMap(([ref, r]) => r.deler.map((del, i) => ({ id: `debatt-${ref}-${i}`, dato: r.dato, sesjon: r.sesjon, ref, del, refTittel: r.tittel })));
}

export function PolitiskeSaker() {
  const [under, setUnder] = useUnderside();
  if (under && !under.startsWith('type:')) return <SakDetalj id={under} tilbake={() => setUnder('')} />;
  return <SakListe startType={under.startsWith('type:') ? under.slice(5) : ''} />;
}

function SakListe({ startType }: { startType: string }) {
  const { data } = useData();
  const { data: deb } = useLat<DebattData>(api('debatter'));
  const [q, setQ] = useState('');
  const [type, setType] = useState<TypeValg>((startType as TypeValg) || 'alle');
  const [status, setStatus] = useState<Status>('');
  const [periode, setPeriode] = useState<string>(data.meta.periode);
  const [parti, setParti] = useState('');
  const [politiker, setPolitiker] = useState('');
  const [tema, setTema] = useState('');
  const [dokType, setDokType] = useState('');
  const [flere, setFlere] = useState(false);

  // Lenker fra Oversikt (for eksempel «saker til behandling») setter utvalget
  useEffect(() => {
    const bruk = () => { const v = taStart('polalle'); if (v) { setType((v.type as TypeValg) || 'alle'); setStatus((v.status as Status) || ''); if (v.tema) setTema(v.tema); if (v.q) setQ(v.q); } };
    bruk();
    const lytt = (e: Event) => { if ((e as CustomEvent).detail === 'polalle') bruk(); };
    window.addEventListener('pol-start', lytt);
    return () => window.removeEventListener('pol-start', lytt);
  }, []);
  useEffect(() => { if (startType) setType(startType as TypeValg); }, [startType]);

  const ses = useMemo(() => new Set(periode === 'alle' ? data.meta.sesjoner : sesjonerI(data, periode)), [data, periode]);
  const pers = useMemo(() => Object.entries(data.personer).sort((a, b) => a[1].navn.localeCompare(b[1].navn, 'nb')), [data]);
  const polId = useMemo(() => pers.find(([, p]) => p.navn.toLowerCase() === politiker.trim().toLowerCase())?.[0], [pers, politiker]);
  const td = tema ? temaDef(tema) : undefined;
  const per = periode === 'alle' ? undefined : periode;

  const elementer = useMemo(() => {
    if (type === 'debatt') return [];
    const s = q.trim() ? sokTekst(q) : null;
    return data.elementer.filter((e) => {
      if (!ses.has(e.sesjon)) return false;
      if (type === 'viktige') { if (!e.storEndring) return false; }
      else if (type !== 'alle' && polType(e) !== type) return false;
      if (status) {
        if (e.type === 'sak' && ['til', 'behandlet', 'trukket'].includes(status)) { if (sakStatus(e) !== status) return false; }
        else if (SPORSMAL_TYPER.includes(e.type) && (status === 'besvart' || status === 'ubesvart')) { if ((status === 'besvart') !== !!e.besvartDato) return false; }
        else if (e.type === 'horing' && (status === 'kommende' || status === 'avholdt')) { const k = (e.frist && e.frist.slice(0, 10) >= iDag()) || e.tider?.some((t) => t.tid.slice(0, 10) >= iDag()); if ((status === 'kommende') !== !!k) return false; }
        else return false;
      }
      if (dokType && (e.dokType || '') !== dokType) return false;
      if (td && !treffTema(td, e)) return false;
      const hvem = [e.fra, ...(e.forslagstillere || []), ...(e.saksordforere || [])].filter(Boolean) as string[];
      if (polId && !hvem.includes(polId)) return false;
      if (parti && !hvem.some((id) => partiI(data, id, per) === parti)) return false;
      if (s && !s(`${elementTekst(e)} ${e.henvisning || ''} ${e.til || ''} ${hvem.map((id) => `${data.personer[id]?.navn} ${PARTIER[partiI(data, id, per) || '']?.navn || ''}`).join(' ')}`)) return false;
      return true;
    }).sort((a, b) => String(b.dato).localeCompare(String(a.dato)));
  }, [data, ses, type, status, dokType, td, polId, parti, q, per]);

  const debatter = useMemo(() => {
    if (type !== 'debatt' && type !== 'alle') return [];
    if (status || dokType) return [];
    const s = q.trim() ? sokTekst(q) : null;
    return debattRader(deb).filter((r) => ses.has(r.sesjon)
      && (!td || treffTemaDebatt(td, r.del))
      && (!polId || r.del.innlegg.some((i) => i.p === polId))
      && (!parti || r.del.innlegg.some((i) => i.parti === parti))
      && (!s || s(`${r.del.tittel} ${r.del.innlegg.map((i) => `${i.navn} ${i.tekst}`).join(' ')}`)))
      .sort((a, b) => String(b.dato).localeCompare(String(a.dato)));
  }, [deb, type, status, dokType, ses, td, polId, parti, q]);

  // «Alle» viser debattene blandet inn etter dato
  const liste: (Element | DebattRad)[] = useMemo(() => (type === 'debatt' ? debatter : type === 'alle' ? [...elementer, ...debatter].sort((a, b) => String(b.dato).localeCompare(String(a.dato))) : elementer), [type, elementer, debatter]);

  const statusValg: { id: Status; navn: string }[] = type === 'sak' ? [{ id: '', navn: 'Alle' }, { id: 'til', navn: 'Til behandling' }, { id: 'behandlet', navn: 'Ferdigbehandlet' }, { id: 'trukket', navn: 'Trukket eller bortfalt' }]
    : type === 'sporsmal' ? [{ id: '', navn: 'Alle' }, { id: 'besvart', navn: 'Besvart' }, { id: 'ubesvart', navn: 'Ubesvart' }]
    : type === 'horing' ? [{ id: '', navn: 'Alle' }, { id: 'kommende', navn: 'Kommende' }, { id: 'avholdt', navn: 'Gjennomført' }] : [];
  const dokTyper = useMemo(() => [...new Set(data.elementer.filter((e) => (type === 'alle' || polType(e) === type) && e.dokType).map((e) => e.dokType!))].sort(), [data, type]);
  const aktiveFlere = [periode !== data.meta.periode, !!parti, !!politiker, !!tema, !!dokType].filter(Boolean).length;
  const nullstill = () => { setQ(''); setStatus(''); setPeriode(data.meta.periode); setParti(''); setPolitiker(''); setTema(''); setDokType(''); };
  const harFilter = !!(q || status || aktiveFlere);

  return (
    <div className="pol-saker">
      <input className="stort-sok" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søk etter sak, tema, politiker eller parti ..." aria-label="Søk i politiske saker" />
      <div className="lokale-filtre">
        <Segment etikett="Type" verdi={type === 'viktige' ? 'alle' : type} sett={(v) => { setType(v); setStatus(''); setDokType(''); }} valg={TYPEVALG} />
        {statusValg.length > 0 && <Segment etikett="Status" verdi={status} sett={setStatus} valg={statusValg} />}
        <button className="knapp knapp--stille" aria-expanded={flere} onClick={() => setFlere(!flere)}>Flere filtre{aktiveFlere ? ` (${aktiveFlere})` : ''}</button>
        {harFilter && <button className="lenkeknapp" onClick={nullstill}>Nullstill</button>}
      </div>
      {type === 'viktige' && <p className="merknad">Viser bare saker som automatisk er vurdert som mulig store endringer (nøkkelord eller KI). <button className="lenkeknapp" onClick={() => setType('alle')}>Vis alle</button></p>}
      {flere && (
        <div className="flere-filtre">
          <label className="velger"><span className="eyebrow">Stortingsperiode</span>
            <select value={periode} onChange={(e) => setPeriode(e.target.value)}>
              {perioder(data).slice().reverse().map((p) => <option key={p.id} value={p.id}>{p.navn}{p.pagar ? ' (nå)' : ''}</option>)}
              <option value="alle">Alle perioder</option>
            </select>
          </label>
          <label className="velger"><span className="eyebrow">Parti</span>
            <select value={parti} onChange={(e) => setParti(e.target.value)}>
              <option value="">Alle partier</option>
              {PARTI_REKKEFOLGE.filter((p) => PARTIER[p]).map((p) => <option key={p} value={p}>{PARTIER[p].navn}</option>)}
            </select>
          </label>
          <label className="velger"><span className="eyebrow">Politiker</span>
            <input list="pol-personer" value={politiker} onChange={(e) => setPolitiker(e.target.value)} placeholder="Skriv et navn" />
            <datalist id="pol-personer">{pers.map(([id, p]) => <option key={id} value={p.navn} />)}</datalist>
          </label>
          <label className="velger"><span className="eyebrow">Tema</span>
            <select value={tema} onChange={(e) => setTema(e.target.value)}>
              <option value="">Alle temaer</option>
              {TEMADEF.slice().sort((a, b) => a.navn.localeCompare(b.navn, 'nb')).map((t) => <option key={t.id} value={t.id}>{t.navn}</option>)}
            </select>
          </label>
          {dokTyper.length > 1 && (
            <label className="velger"><span className="eyebrow">Dokumenttype</span>
              <select value={dokType} onChange={(e) => setDokType(e.target.value)}>
                <option value="">Alle</option>
                {dokTyper.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
            </label>
          )}
        </div>
      )}
      <p className="dempet liten-tekst treff-linje">
        {liste.length} treff{periode !== 'alle' ? ` i stortingsperioden ${periode.replace('-', '–')}` : ''}, nyeste først.
        {type === 'sak' && ' Status er Stortingets egen: «Ferdigbehandlet» betyr at Stortinget har gjort vedtak. Hva som ble vedtatt, står på saken.'}
        {(type === 'debatt' || type === 'alle') && !deb && ' Henter debattene …'}
      </p>
      <KortListe liste={liste} start={25} render={(x) => ('del' in x ? <DebattRadVis key={x.id} r={x} /> : <PolRad key={x.id} e={x} />)} />
    </div>
  );
}

/** En debatt i listen: tittel, hvem som deltok, og innleggene når den åpnes. */
export function DebattRadVis({ r }: { r: DebattRad }) {
  const { data } = useData();
  const [apen, setApen] = useState(false);
  const sak = r.del.sakId ? data.elementer.find((e) => e.id === `sak-${r.del.sakId}`) : undefined;
  const talere = [...new Map(r.del.innlegg.filter((i) => i.p || i.navn).map((i) => [i.p || i.navn, i])).values()];
  return (
    <li className="pol-rad">
      <div className="pol-rad-meta"><span className="pol-type pol-type-debatt">{r.del.type === 'spørretime' ? 'Spørretimen' : 'Debatt'}</span><time>{r.dato ? datoKort(r.dato.slice(0, 10)) : ''}</time></div>
      <div className="pol-rad-innhold">
        <button className="pol-rad-tittel lenkeknapp" aria-expanded={apen} onClick={() => setApen(!apen)}>{r.del.tittel}</button>
        <div className="pol-rad-bunn">
          <span className="dempet liten-tekst">{r.del.innlegg.length} innlegg</span>
          {talere.slice(0, 5).map((i) => <span key={i.p || i.navn} className="pol-hvem">{i.p && data.personer[i.p] && <Portrett id={i.p} str={20} />}{i.navn} <PartiMerke parti={i.parti} /></span>)}
          {talere.length > 5 && <span className="dempet liten-tekst">og {talere.length - 5} til</span>}
          {sak && <a className="liten-tekst" href={`#politikk/polalle/${sak.id}`}>Til saken</a>}
        </div>
        {apen && <Innlegg del={r.del} />}
      </div>
    </li>
  );
}

export function Innlegg({ del, maks = 40 }: { del: Debattdel; maks?: number }) {
  const { data } = useData();
  return (
    <ol className="innlegg-liste">
      {del.innlegg.slice(0, maks).map((i, n) => (
        <li key={n} className={i.type === 'replikk' ? 'replikk' : ''}>
          <p className="innlegg-hvem">{i.p && data.personer[i.p] && <Portrett id={i.p} str={20} />}<b>{i.navn}</b> <PartiMerke parti={i.parti} />{i.type === 'replikk' && <span className="dempet liten-tekst"> replikk</span>}</p>
          <p className="innlegg-tekst">{i.tekst}{i.lengde > i.tekst.length ? ' …' : ''}</p>
        </li>
      ))}
      {del.innlegg.length > maks && <li className="dempet liten-tekst">og {del.innlegg.length - maks} innlegg til (se referatet på stortinget.no)</li>}
    </ol>
  );
}

export { POL_TYPE_NAVN };
