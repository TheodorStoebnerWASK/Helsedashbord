'use client';
// Bygg eget flertall: klikk partiene av og på og se om de til sammen har flertall (85 av 169).
// Brukes med faktiske mandater (Stortinget nå) og med mandater beregnet fra målingene.
// Mandatene er nøklet på dashbordets parti-id (A, H, FrP …).
import { useMemo, useState } from 'react';
import { PARTI_REKKEFOLGE, partiFarge, partiKort, partiLogo } from '@/lib/parti';
import { KONSTELLASJONER, TYPE_NAVN } from './malinger/felles';

const FLERTALL = 85;
const navn = (id: string) => (id === 'A' ? 'Ap' : partiKort(id));

export function ByggFlertall({ mandater, start = ['A', 'Sp', 'SV'], kompakt }: { mandater: Record<string, number>; start?: string[]; kompakt?: boolean }) {
  const rang = (k: string) => { const i = PARTI_REKKEFOLGE.indexOf(k); return i < 0 ? 99 : i; };
  const partier = useMemo(() => Object.entries(mandater).filter(([, n]) => n > 0).sort((a, b) => rang(a[0]) - rang(b[0])).map(([id]) => id), [mandater]);
  const [valgt, setValgt] = useState<string[]>(() => start.filter((p) => (mandater[p] || 0) > 0));
  const totalt = partier.reduce((a, p) => a + mandater[p], 0) || 169;
  const sum = valgt.reduce((a, p) => a + (mandater[p] || 0), 0);
  const flertall = sum >= FLERTALL;
  const kjent = KONSTELLASJONER.find((k) => k.partier.length === valgt.length && k.partier.every((x) => valgt.includes(x)));
  const veksle = (p: string) => setValgt((v) => (v.includes(p) ? v.filter((x) => x !== p) : [...v, p]));
  const forslag = KONSTELLASJONER.filter((k) => k.partier.some((p) => (mandater[p] || 0) > 0));
  return (
    <div className={`bygg-flertall${kompakt ? ' kompakt' : ''}`}>
      <div className="bf-status">
        <span className="bf-sum">{sum}</span>
        <span className="bf-tekst">
          <b className={flertall ? 'bf-ja' : 'bf-nei'}>{!valgt.length ? 'Velg partier' : flertall ? 'Flertall' : 'Ikke flertall'}</b>
          <span className="dempet">{!valgt.length ? `${FLERTALL} av ${totalt} gir flertall` : flertall ? `${sum - FLERTALL + 1} over grensen på ${FLERTALL}` : `mangler ${FLERTALL - sum} til ${FLERTALL}`}</span>
          {valgt.length > 0 && <span className="dempet liten-tekst">{kjent ? `${TYPE_NAVN[kjent.type]}${kjent.periode ? `, ${kjent.periode}` : ''}` : 'Bare et regnestykke, ikke et etablert samarbeid'}</span>}
        </span>
      </div>
      <div className="bf-skala">
        <div className="bf-stolpe" role="img" aria-label={`${sum} av ${totalt} mandater valgt`}>
          {partier.filter((p) => valgt.includes(p)).map((p) => <i key={p} style={{ width: `${(mandater[p] / totalt) * 100}%`, background: partiFarge(p) }} title={`${navn(p)}: ${mandater[p]}`} />)}
          <span className="bf-linje" style={{ left: `${(FLERTALL / totalt) * 100}%` }} />
        </div>
        <div className="bf-akse"><span>0</span><span style={{ left: `${(FLERTALL / totalt) * 100}%` }}>{FLERTALL}</span><span>{totalt}</span></div>
      </div>
      <div className="bf-partier" role="group" aria-label="Velg partier">
        {partier.map((p) => {
          const l = partiLogo(p); const på = valgt.includes(p);
          return (
            <button key={p} className={`bf-parti${på ? ' på' : ''}`} aria-pressed={på} onClick={() => veksle(p)} style={{ ['--pf' as string]: partiFarge(p) }} title={`${på ? 'Fjern' : 'Legg til'} ${navn(p)}`}>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              {l ? <img src={l.src} alt="" style={{ width: Math.round(18 * Math.min(l.forhold, 2)) }} /> : <span className="bf-kort">{navn(p)}</span>}
              <span className="bf-n">{mandater[p]}</span>
            </button>
          );
        })}
      </div>
      {!kompakt && (
        <div className="bf-forslag">
          {forslag.map((k) => <button key={k.id} className={`bf-forslag-knapp${kjent?.id === k.id ? ' valgt' : ''}`} onClick={() => setValgt(k.partier.filter((p) => (mandater[p] || 0) > 0))}>{k.navn.replace(/ \(.*\)$/, '')}</button>)}
          <button className="bf-forslag-knapp bf-nullstill" onClick={() => setValgt([])}>Nullstill</button>
        </div>
      )}
    </div>
  );
}
