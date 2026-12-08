'use client';
// WA Helse › Politikk › Saker og debatter › Alle saker: én samlet, søkbar strøm av saker, høringer, spørsmål og
// regjeringsinitiativer, nyeste først. Sesjon og kategori ligger under «Flere filtre» øverst.
import { useMemo, useState } from 'react';
import { useData, ElementListe, Segment } from '../felles';
import { sok } from '@/lib/analyse';
import type { Element } from '@/lib/types';

type Valg = 'alle' | 'sak' | 'horing' | 'sporsmal' | 'regjering';
const VALG: { id: Valg; navn: string }[] = [
  { id: 'alle', navn: 'Alt' }, { id: 'sak', navn: 'Stortingssaker' }, { id: 'horing', navn: 'Høringer' },
  { id: 'sporsmal', navn: 'Spørsmål' }, { id: 'regjering', navn: 'Regjeringen' },
];
const passer = (v: Valg, e: Element) => v === 'alle' || (v === 'sporsmal' ? ['skriftlig', 'muntlig', 'interpellasjon'].includes(e.type) : e.type === v);

export function AlleSaker() {
  const { data, filtrert } = useData();
  const [valg, setValg] = useState<Valg>('alle');
  const [tekst, setTekst] = useState('');
  const liste = useMemo(() => {
    const l = filtrert.filter((e) => passer(valg, e));
    return (tekst.trim() ? sok(l, tekst.trim(), data) : l).slice().sort((a, b) => (b.dato || '').localeCompare(a.dato || ''));
  }, [filtrert, valg, tekst, data]);
  return (
    <>
      <div className="lokale-filtre filterrad-kompakt">
        <input className="sokefelt" type="search" value={tekst} onChange={(e) => setTekst(e.target.value)}
          placeholder="Søk etter tema, politiker eller parti, for eksempel «kreft» eller «Høyre»" aria-label="Søk i sakene" />
        <Segment etikett="Type" verdi={valg} sett={setValg} valg={VALG} />
      </div>
      <p className="dempet liten-tekst">{liste.length} treff, nyeste først. Debattene ligger under «Debatter».</p>
      <ElementListe liste={liste} tom="Ingen saker passer søket. Prøv et annet ord, eller endre sesjon under «Flere filtre»." />
    </>
  );
}
