'use client';
// WA Public Affairs › Oversikt › Store endringer: vesentlige politiske og regulatoriske utviklingstrekk. Dokumenter som
// hører til samme politiske prosess (høring, proposisjon, stortingssak, høring i komiteen) vises som én sak der
// datagrunnlaget gjør det mulig å koble dem, med status, ansvarlig og neste kjente milepæl.
import { useEffect, useMemo, useState } from 'react';
import { useData, Segment } from '../../../felles';
import type { Data, Element } from '@/lib/types';
import { depAvRss } from '../regjering/felles';
import { utvikling, fristFor, kortTittel, usePaStart, dagerSiden } from './felles';
import { useHusk } from '../../../husk';

type Fase = 'forslag' | 'horing' | 'vedtatt';
const FASE_NAVN: Record<Fase, string> = { forslag: 'Forslag', horing: 'Høring', vedtatt: 'Vedtatt' };

interface Prosess {
  key: string; tittel: string; docs: Element[]; sist: string; stor: boolean; fase: Fase; status: string;
  ansvarlig: string[]; neste?: { dato: string; tekst: string }; om?: string; kategori?: string; koblet: boolean;
}

/** Normalisert tittel for å koble dokumenter i samme prosess (høring, proposisjon og stortingssak har ofte samme navn). */
const norm = (t: string) => t.toLowerCase()
  .replace(/^(h[øo]y?ring(snotat)?\s*(om|av|-|–|:)?\s*)+/, '')
  .replace(/^prop\.\s*\d+\s*[lsk]+\s*\(\d{4}\s*[-–]\s*\d{4}\)\s*/, '')
  .replace(/^(forslag (til|om)\s+)/, '')
  .replace(/[«»"'.,:;–-]/g, ' ').replace(/\s+/g, ' ').trim();

const datoKort = (s: string) => new Date(s).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' });

function byggProsesser(data: Data): Prosess[] {
  const nå = new Date().toISOString();
  const grupper = new Map<string, Element[]>();
  const tittelTil = new Map<string, string>();
  const legg = (k: string, e: Element) => { (grupper.get(k) || grupper.set(k, []).get(k)!).push(e); };
  // 1. Stortingssakene først: de er ankeret for prosessen
  for (const e of data.elementer) if (e.type === 'sak' && utvikling(e)) { legg(e.id, e); tittelTil.set(norm(e.tittel), e.id); }
  // 2. Komitéhøringer knyttes til saken de gjelder
  for (const e of data.elementer) if (e.type === 'horing') { const s = e.saker?.map((x) => `sak-${x}`).find((x) => grupper.has(x)); if (s) legg(s, e); }
  // 3. Regjeringens dokumenter knyttes på tittel når den er lik, ellers egen prosess
  for (const e of data.elementer) {
    if (e.type !== 'regjering' || !utvikling(e)) continue;
    const n = norm(e.tittel);
    const k = tittelTil.get(n) || `t:${n}`;
    if (!tittelTil.has(n)) tittelTil.set(n, k);
    legg(k, e);
  }
  const salen = data.kalender?.salen || [];
  return [...grupper.entries()].map(([key, docs]) => {
    docs.sort((a, b) => (a.dato || '').localeCompare(b.dato || ''));
    const sak = docs.find((d) => d.type === 'sak');
    const reg = docs.filter((d) => d.type === 'regjering');
    const sist = [...docs].filter((d) => (d.dato || '') <= nå).map((d) => d.dato || '').sort().pop() || docs[0].dato || '';
    // Status og fase
    let fase: Fase = 'forslag'; let status = 'Foreslått';
    const horing = reg.filter((d) => d.dokType === 'Høring');
    const apenFrist = [...horing, ...docs.filter((d) => d.type === 'horing')].map(fristFor).filter((f): f is string => !!f && f >= nå).sort()[0];
    if (sak?.status === 'Behandlet') { fase = 'vedtatt'; status = sak.sakType === 'Lovsak' ? 'Lovendring vedtatt av Stortinget' : 'Behandlet av Stortinget'; }
    else if (sak) { status = 'Til behandling på Stortinget'; }
    else if (reg.some((d) => d.dokType === 'Forskrift')) { fase = 'vedtatt'; status = 'Forskrift fastsatt eller endret'; }
    else if (horing.length) { fase = 'horing'; const kjentFrist = [...horing].map(fristFor).some(Boolean);
      // Departementenes høringer varer normalt minst seks uker. Uten kjent frist: «på høring» de første 6 ukene, deretter «trolig avsluttet».
      const sisteHoring = horing[horing.length - 1].dato || '';
      status = apenFrist ? 'På høring' : kjentFrist ? 'Høringsfristen er ute' : (Date.now() - Date.parse(sisteHoring)) < 42 * 864e5 ? 'Sendt på høring (frist ikke oppgitt i dataene)' : 'Høringen er trolig avsluttet'; }
    else if (reg.some((d) => d.dokType === 'Proposisjon')) status = 'Lagt fram for Stortinget';
    else if (reg.some((d) => d.dokType === 'Stortingsmelding')) status = 'Melding til Stortinget';
    else if (reg.some((d) => d.dokType === 'NOU')) status = 'Utredning (NOU)';
    else if (reg.some((d) => d.dokType === 'Strategi/plan')) status = 'Strategi eller plan';
    // Neste kjente milepæl
    const kandidater: { dato: string; tekst: string }[] = [];
    if (apenFrist) kandidater.push({ dato: apenFrist, tekst: 'Høringsfrist' });
    for (const d of docs) if (d.type === 'horing') for (const t of d.tider || []) if (t.tid >= nå && !/skriftlig/i.test(t.sted || '')) kandidater.push({ dato: t.tid, tekst: 'Høring i komiteen' });
    if (sak?.status !== 'Behandlet' && sak?.frister?.avgivelsesfrist && sak.frister.avgivelsesfrist >= nå.slice(0, 10)) kandidater.push({ dato: sak.frister.avgivelsesfrist, tekst: 'Komiteen avgir innstilling' });
    if (sak) for (const s of salen) if (`sak-${s.sakId}` === sak.id && s.dato >= nå) kandidater.push({ dato: s.dato, tekst: 'Behandling i Stortingssalen' });
    const neste = kandidater.sort((a, b) => a.dato.localeCompare(b.dato))[0];
    const ansvar = [...new Set([...reg.map((d) => depAvRss(d.dep)?.rent).filter((x): x is string => !!x), ...(sak?.komite && data.komiteNavn[sak.komite] ? [data.komiteNavn[sak.komite]] : [])])];
    const om = reg.find((d) => d.beskrivelse)?.beskrivelse?.split(/(?<=[a-zæøå)]{2}[.!?])\s+(?=[A-ZÆØÅ])/)[0] || (sak && sak.fullTittel !== sak.tittel ? sak.fullTittel : undefined);
    return {
      key, tittel: kortTittel((sak || docs[docs.length - 1]).tittel), docs, sist, stor: docs.some((d) => d.storEndring), fase, status, ansvarlig: ansvar,
      neste, om, kategori: (sak || docs[0]).kategori, koblet: new Set(docs.map((d) => d.type)).size > 1,
    };
  });
}

const DOK_NAVN = (e: Element) => (e.type === 'sak' ? `Stortingssak${e.henvisning ? ` (${e.henvisning.split(',')[0]})` : ''}` : e.type === 'horing' ? 'Høring i komiteen' : e.dokType === 'Høring' ? 'Høring fra departementet' : e.dokType || 'Dokument');

export function PaEndringer() {
  const { data, katNavn, katFarge } = useData();
  const start = usePaStart('oversikt/endringer');
  const [fase, setFase] = useState<'' | Fase>('');
  const [periode, setPeriode] = useHusk<'7' | '30' | '90' | 'alle'>('oversikt/Endringer:periode', '30');
  const [kunStore, setKunStore] = useState(true);
  const [kat, setKat] = useHusk('oversikt/Endringer:kat', '');
  const [sok, setSok] = useHusk('oversikt/Endringer:sok', '');
  const [antall, setAntall] = useState(12);
  useEffect(() => {
    if (!start) return;
    if (start.periode) setPeriode(String(start.periode) as typeof periode);
    if (start.store !== undefined) setKunStore(!!start.store);
    if (start.kat) setKat(String(start.kat));
    if (start.type) setFase(start.type === 'horing' ? 'horing' : start.type === 'vedtak' || start.type === 'lov' ? 'vedtatt' : 'forslag');
  }, [start]);
  const alle = useMemo(() => byggProsesser(data), [data]);
  const q = sok.trim().toLowerCase();
  const utvalg = alle.filter((p) => (!kunStore || p.stor) && (!fase || p.fase === fase) && (!kat || p.kategori === kat)
    && (periode === 'alle' || dagerSiden(p.sist) <= Number(periode))
    && (!q || `${p.tittel} ${p.om || ''} ${p.ansvarlig.join(' ')}`.toLowerCase().includes(q)))
    .sort((a, b) => b.sist.localeCompare(a.sist));
  const tell = (f: Fase) => alle.filter((p) => (!kunStore || p.stor) && p.fase === f && (!kat || p.kategori === kat) && (periode === 'alle' || dagerSiden(p.sist) <= Number(periode))).length;
  return (
    <div className="pa-endringer">
      <div className="lokale-filtre">
        <Segment etikett="Fase" verdi={fase} sett={(v) => { setFase(v); setAntall(12); }} valg={[{ id: '', navn: 'Alle' }, ...(['forslag', 'horing', 'vedtatt'] as Fase[]).map((f) => ({ id: f, navn: `${FASE_NAVN[f]} (${tell(f)})` }))]} />
        <Segment etikett="Periode" verdi={periode} sett={setPeriode} valg={[{ id: '7', navn: '7 dager' }, { id: '30', navn: '30 dager' }, { id: '90', navn: '90 dager' }, { id: 'alle', navn: 'Hele perioden' }]} />
      </div>
      <div className="lokale-filtre">
        <input className="sokefelt" type="search" placeholder="Søk i sakene" value={sok} onChange={(e) => setSok(e.target.value)} />
        <label className="velger liten"><span className="eyebrow">Politikkområde</span>
          <select value={kat} onChange={(e) => setKat(e.target.value)}><option value="">Alle</option>{data.taksonomi.kategorier.map((k) => <option key={k.id} value={k.id}>{k.navn}</option>)}</select>
        </label>
        <label className="bryter"><input type="checkbox" checked={kunStore} onChange={(e) => setKunStore(e.target.checked)} /> Bare store endringer</label>
      </div>
      <p className="dempet liten-tekst pa-forklaring">En høring om en lovendring er ikke det samme som en vedtatt lovendring: fasen viser hvor langt saken har kommet. Dokumenter med samme tittel eller som hører til samme stortingssak, er koblet automatisk. «Stor endring» er en automatisk vurdering ut fra innholdet (for eksempel lov- og forskriftsendringer, reformer og finansiering).</p>
      {utvalg.length === 0 && <p className="tomt">Ingen saker i utvalget.</p>}
      <ul className="pa-prosesser">
        {utvalg.slice(0, antall).map((p) => (
          <li key={p.key} className={`pa-prosess fase-${p.fase}`}>
            <div className="pa-prosess-hode">
              <span className={`fase-merke fase-${p.fase}`}>{FASE_NAVN[p.fase]}</span>
              <span className="pa-prosess-status">{p.status}</span>
              {p.kategori && <span className="merke"><i className="prikk" style={{ background: katFarge(p.kategori) }} />{katNavn(p.kategori)}</span>}
              <span className="dempet liten-tekst">Sist oppdatert {datoKort(p.sist)}</span>
            </div>
            <a className="pa-prosess-tittel" href={p.docs[p.docs.length - 1].url} target="_blank" rel="noreferrer">{p.tittel}</a>
            {p.om && <p className="pa-prosess-om">{p.om.length > 220 ? p.om.slice(0, 220) + ' …' : p.om}</p>}
            <dl className="pa-prosess-fakta">
              <div><dt>Ansvarlig</dt><dd>{p.ansvarlig.join(', ') || 'Ukjent'}</dd></div>
              <div><dt>Neste kjente milepæl</dt><dd>{p.neste ? `${p.neste.tekst} ${datoKort(p.neste.dato)}` : 'Ingen kjent dato'}</dd></div>
            </dl>
            <details className="pa-prosess-dok">
              <summary>{p.docs.length} {p.docs.length === 1 ? 'dokument' : 'dokumenter'}{p.koblet ? ' · koblet automatisk' : ''}</summary>
              <ol>
                {p.docs.map((d) => (
                  <li key={d.id}><span className="dempet">{d.dato ? datoKort(d.dato) : ''}</span> <span className="eyebrow">{DOK_NAVN(d)}</span> <a href={d.url} target="_blank" rel="noreferrer">{kortTittel(d.tittel)}</a></li>
                ))}
              </ol>
            </details>
          </li>
        ))}
      </ul>
      {utvalg.length > antall && <button className="knapp knapp--stille vis-flere" onClick={() => setAntall(antall + 20)}>Vis flere ({utvalg.length - antall} til)</button>}
    </div>
  );
}
