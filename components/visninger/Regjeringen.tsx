'use client';
import { useMemo, useState } from 'react';
import { S } from '@/lib/sektor';
import { useData, Seksjon, ElementListe, Chips, Segment } from '../felles';
import { Graf } from '../Graf';
import { kategoriOverTid } from '@/lib/byggere';
import { telle } from '@/lib/analyse';
import { HodLedelse } from '../HodLedelse';

const DEP_NAVN: Record<number, string> = {
  421: 'Helse- og omsorgsdepartementet', 709: 'Nærings- og fiskeridepartementet', 791: 'Samferdselsdepartementet', 750: 'Energidepartementet', 463: 'Justis- og beredskapsdepartementet',
  875: 'Statsministerens kontor', 165: 'Arbeids- og inkluderingsdepartementet', 298: 'Barne- og familiedepartementet', 216: 'Finansdepartementet', 380: 'Forsvarsdepartementet',
  668: 'Klima- og miljødepartementet', 504: 'Kommunal- og distriktsdepartementet', 545: 'Kultur- og likestillingsdepartementet', 586: 'Kunnskapsdepartementet',
  627: 'Landbruks- og matdepartementet', 833: 'Utenriksdepartementet',
};

export function Regjeringen() {
  const c = useData();
  const alleReg = useMemo(() => c.filtrert.filter((e) => e.type === 'regjering'), [c.filtrert]);
  const deper = useMemo(() => [...telle(alleReg.filter((e) => e.dep), (e) => String(e.dep)).entries()].sort((a, b) => b[1] - a[1]), [alleReg]);
  const [dep, setDep] = useState('');
  const reg = useMemo(() => (dep ? alleReg.filter((e) => String(e.dep) === dep) : alleReg), [alleReg, dep]);
  const typer = useMemo(() => [...telle(reg, (e) => e.dokType).entries()].sort((a, b) => b[1] - a[1]), [reg]);
  const [valgt, setValgt] = useState<string[]>([]);
  const liste = valgt.length ? reg.filter((e) => valgt.includes(e.dokType || '')) : reg;
  const spec = useMemo(
    () => kategoriOverTid(reg, c, { id: `reg-tid-${dep}`, tittel: `${dep ? DEP_NAVN[Number(dep)] : S().dep}: publisert per måned`, undertittel: 'Nyheter, pressemeldinger og dokumenter fordelt på kategori' }),
    [reg, c, dep],
  );
  return (
    <>
      <HodLedelse />
      {deper.length > 5 && (
        <div className="lokale-filtre">
          <select className="sesjonvelger" aria-label="Departement" value={dep} onChange={(e) => { setDep(e.target.value); setValgt([]); }}>
            <option value="">Alle departementer ({alleReg.length})</option>
            {deper.map(([d, n]) => <option key={d} value={d!}>{DEP_NAVN[Number(d)] || d} ({n})</option>)}
          </select>
        </div>
      )}
      {deper.length > 1 && deper.length <= 5 && (
        <div className="lokale-filtre">
          <Segment etikett="Departement" verdi={dep} sett={(v) => { setDep(v); setValgt([]); }} valg={[{ id: '', navn: `Alle (${alleReg.length})` }, ...deper.map(([d, n]) => ({ id: d!, navn: `${DEP_NAVN[Number(d)] || d} (${n})` }))]} />
        </div>
      )}
      <div className="rutenett-2">
        <Graf spec={spec} />
        <div className="infoboks">
          <h3>Om kilden</h3>
          <p>Hentes fra regjeringen.no sine RSS-strømmer for {S().id === 'pa' ? 'alle departementene' : S().dep}{S().id === 'kritisk' ? ' (Justis- og beredskapsdepartementet bare når saken gjelder kritisk infrastruktur)' : ''}: nyheter og pressemeldinger, høringer, NOU-er, proposisjoner, stortingsmeldinger, strategier og forskrifter.</p>
          <p className="dempet">RSS-strømmene viser bare de siste ca. 100 publiseringene. Dashbordet lagrer alt fortløpende, så historikken bygges opp og blir mer komplett for hver dag. Nyheter før mai 2026 kan derfor mangle.</p>
          <p><a href={S().depUrl} target="_blank" rel="noreferrer">{S().dep} på regjeringen.no ↗</a></p>
        </div>
      </div>
      <Seksjon tittel={dep ? `Publisert av ${DEP_NAVN[Number(dep)]}` : deper.length > 1 ? 'Publisert av departementene' : 'Publisert av departementet'}>
        <Chips valg={typer.map(([t, n]) => ({ id: t!, navn: `${t} (${n})` }))} valgt={valgt} sett={setValgt} />
        <ElementListe liste={liste} />
      </Seksjon>
    </>
  );
}
