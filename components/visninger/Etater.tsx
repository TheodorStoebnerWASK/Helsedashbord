'use client';
// Etatoversikt: departementer, direktorater, tilsyn og etater som er viktige for dashbordets fagfelt.
import { useMemo, useState } from 'react';
import { useData, Seksjon } from '../felles';
import { S } from '@/lib/sektor';
import helse from '@/config/etater.json';
import maritim from '@/config/maritim/etater.json';
import kritisk from '@/config/kritisk/etater.json';

interface Etat { navn: string; type?: string; rolle?: string; url?: string }
const LISTER: Record<string, Etat[]> = { helse: helse.etater, maritim: maritim.etater, kritisk: kritisk.etater };
const REKKEFOLGE = ['Departement', 'Direktorat', 'Tilsyn', 'Etat'];
const gruppe = (t?: string) => (/^departement/i.test(t || '') ? 'Departementer' : /direktorat/i.test(t || '') ? 'Direktorater' : /tilsyn|klagenemnd/i.test(t || '') ? 'Tilsyn og klageorganer' : /etat|forvaltning/i.test(t || '') ? 'Etater og statlig forvaltning' : 'Statlige selskaper og andre');

/** Kort navn til søk i sakene: «Nasjonal sikkerhetsmyndighet (NSM)» → «Nasjonal sikkerhetsmyndighet» og «NSM». */
const sokeord = (navn: string) => {
  const kort = /\(([^)]+)\)/.exec(navn)?.[1];
  const hoved = navn.replace(/\s*\(.*\)\s*/, '').replace(/\s*\/.*$/, '').trim();
  return [hoved, kort].filter((x): x is string => !!x && x.length > 2);
};

export function Etater() {
  const { filtrert } = useData();
  const [q, setQ] = useState('');
  const liste = LISTER[S().id] || [];
  const omtale = useMemo(() => Object.fromEntries(liste.map((e) => {
    const ord = sokeord(e.navn).map((o) => o.toLowerCase());
    return [e.navn, filtrert.filter((x) => ord.some((o) => `${x.tittel} ${x.beskrivelse || ''}`.toLowerCase().includes(o))).length];
  })), [liste, filtrert]);
  const vis = liste.filter((e) => !q || `${e.navn} ${e.rolle} ${e.type}`.toLowerCase().includes(q.toLowerCase()));
  const grupper = [...new Set(vis.map((e) => gruppe(e.type)))].sort((a, b) => {
    const i = (g: string) => { const n = REKKEFOLGE.findIndex((r) => g.toLowerCase().startsWith(r.toLowerCase())); return n < 0 ? 9 : n; };
    return i(a) - i(b);
  });
  return (
    <>
      <div className="lokale-filtre">
        <input className="sokefelt" type="search" placeholder="Søk i etatene" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Søk i etatene" />
      </div>
      {grupper.map((g) => (
        <Seksjon key={g} tittel={g}>
          <div className="etat-rutenett">
            {vis.filter((e) => gruppe(e.type) === g).map((e) => (
              <article key={e.navn} className="etat-kort">
                <h3>{e.url ? <a href={e.url} target="_blank" rel="noreferrer">{e.navn} ↗</a> : e.navn}</h3>
                {e.type && <p className="eyebrow">{e.type}</p>}
                {e.rolle && <p>{e.rolle}</p>}
                <p className="dempet liten-tekst">{omtale[e.navn] ? `Nevnt i ${omtale[e.navn]} saker, spørsmål eller dokumenter i valgt periode` : 'Ikke nevnt i sakene i valgt periode'}</p>
              </article>
            ))}
          </div>
        </Seksjon>
      ))}
      <p className="dempet liten-tekst">Listen ligger i config{S().id === 'helse' ? '' : `/${S().id}`}/etater.json og kan endres der.</p>
    </>
  );
}
