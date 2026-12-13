'use client';
// Høringer i Stortingets komiteer: kalender, åpne innspillsfrister, kommende muntlige høringer, gjennomførte høringer
// og høringsinnspill med søk på organisasjon. Regjeringens offentlige høringer ligger under Regjeringen.
import { useMemo, useState } from 'react';
import { useData, Seksjon, Stat, ElementListe, Segment } from '../../../felles';
import { Innspill } from '../../Innspill';
import { datoTid } from '@/lib/analyse';
import type { Element } from '@/lib/types';
import { useInnspillPa, dagerTil } from './felles';
import { FolgKnapp } from '../overvaking/felles';
import { useHusk } from '../../../husk';

const SPESIELLE = new Set(['KOR', 'EOS', 'UUFK', 'FULLMAKT', 'VALG']);

export function Horinger() {
  const { data, filtrert } = useData();
  const { d: inn, feil } = useInnspillPa();
  const [vis, setVis] = useHusk<'kalender' | 'gjennomfort' | 'innspill'>('stortinget/Horinger:vis', 'kalender');
  const [komite, setKomite] = useHusk('stortinget/Horinger:komite', '');
  const na = new Date().toISOString();
  const alle = useMemo(() => filtrert.filter((e) => e.type === 'horing' && (!komite || e.komite === komite)), [filtrert, komite]);
  const tid = (e: Element) => e.tider?.find((t) => t.sted !== 'skriftlig')?.tid;
  const frister = alle.filter((e) => e.frist && e.frist >= na).sort((a, b) => a.frist!.localeCompare(b.frist!));
  const muntlige = alle.filter((e) => (tid(e) || '') >= na).sort((a, b) => tid(a)!.localeCompare(tid(b)!));
  const gjennomfort = alle.filter((e) => e.horingStatus === 'Avholdt' || ((tid(e) || e.frist || '9999') < na));
  const harInnspill = inn && Object.keys(inn).length > 0;
  return (
    <>
      <div className="lokale-filtre">
        <Segment etikett="Vis" verdi={vis} sett={setVis} valg={[{ id: 'kalender', navn: 'Kalender og frister' }, { id: 'gjennomfort', navn: `Gjennomførte (${gjennomfort.length})` }, { id: 'innspill', navn: 'Høringsinnspill' }]} />
        <label className="velger"><span className="eyebrow">Komité</span>
          <select value={komite} onChange={(e) => setKomite(e.target.value)}><option value="">Alle komiteer</option>{Object.entries(data.komiteNavn).filter(([k]) => !SPESIELLE.has(k)).map(([k, n]) => <option key={k} value={k}>{n}</option>)}</select>
        </label>
      </div>
      <div className="stats kompakt">
        <Stat tall={frister.length} etikett="åpne innspillsfrister" />
        <Stat tall={muntlige.length} etikett="kommende muntlige høringer" />
        <Stat tall={gjennomfort.length} etikett="gjennomførte høringer" hint="i valgt periode" />
        <Stat tall={harInnspill ? Object.values(inn!).reduce((a, h) => a + h.innspill.length, 0).toLocaleString('nb-NO') : feil ? 'Feil' : inn ? '–' : '…'} etikett="skriftlige innspill hentet" />
      </div>
      {vis === 'kalender' && <>
        <div className="rutenett-2">
          <Seksjon tittel={`Åpne innspillsfrister (${frister.length})`}>
            {frister.length ? <ul className="kalender stor">{frister.map((h) => <HoringRad key={h.id} h={h} dato={h.frist!} etikett="Frist" />)}</ul> : <p className="tomt">Ingen åpne innspillsfrister i utvalget.</p>}
          </Seksjon>
          <Seksjon tittel={`Kommende muntlige høringer (${muntlige.length})`}>
            {muntlige.length ? <ul className="kalender stor">{muntlige.map((h) => <HoringRad key={h.id} h={h} dato={tid(h)!} etikett="Høring" />)}</ul> : <p className="tomt">Ingen kommende muntlige høringer i utvalget.</p>}
          </Seksjon>
        </div>
        <p className="dempet liten-tekst">Fristene står også i <a href="#oversikt/kalender">Kalenderen</a> sammen med debatter og frister for innstilling. Dette er høringer i Stortingets komiteer. Regjeringens offentlige høringer ligger under <a href="#regjering/regjeringen">Regjeringen</a>.</p>
      </>}
      {vis === 'gjennomfort' && <Seksjon tittel={`Gjennomførte høringer (${gjennomfort.length})`}><ElementListe liste={gjennomfort} side={15} tom="Ingen gjennomførte høringer i utvalget." /></Seksjon>}
      {vis === 'innspill' && (feil ? <p className="advarsel">Feil ved datainnhenting: {feil}</p> : inn && !harInnspill ? <p className="tomt">Høringsinnspillene for WA Public Affairs er ikke hentet ennå. De hentes ved neste daglige oppdatering (alle komiteer, med et kort utdrag av hvert innspill).</p> : <>
        <p className="dempet liten-tekst">Søk på en organisasjon eller et selskap for å se hvilke høringer de har levert innspill til eller deltatt i. Utdragene er korte; hele innspillet ligger på stortinget.no.</p>
        <Innspill />
      </>)}
    </>
  );
}

function HoringRad({ h, dato, etikett }: { h: Element; dato: string; etikett: string }) {
  const { data } = useData();
  const d = dagerTil(dato);
  return (
    <li>
      <time className={d >= 0 && d <= 7 ? 'haster' : ''}>{etikett} {datoTid(dato)}{d >= 0 ? ` (om ${d} d)` : ''}</time>
      <a href={h.url} target="_blank" rel="noreferrer">{h.tittel}</a>
      <span className="dempet liten-tekst">
        {data.komiteNavn[h.komite || '']}{h.skriftlig ? ' · skriftlig høring' : ''}{h.tider?.find((t) => t.sted && t.sted !== 'skriftlig')?.sted ? ` · ${h.tider.find((t) => t.sted && t.sted !== 'skriftlig')!.sted}` : ''}
        {h.saker?.length ? <> · <a href={`#stortinget/saker/sak-${h.saker[0]}`}>saken</a></> : null}
      </span>
      <FolgKnapp art="horing" nr={h.id.replace('horing-', '')} />
    </li>
  );
}
