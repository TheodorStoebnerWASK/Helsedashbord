'use client';
// Etatoversikt: departementer, direktorater, tilsyn og etater som er viktige for dashbordets fagfelt.
// Én rad per etat med logo (eller fargemerke), rolle, leder fra Brønnøysund og hvor ofte den nevnes i sakene.
import { useMemo, useState } from 'react';
import { useData, Seksjon } from '../felles';
import { S } from '@/lib/sektor';
import helse from '@/config/etater.json';
import maritim from '@/config/maritim/etater.json';
import kritisk from '@/config/kritisk/etater.json';
import helseData from '@/data/etater.json';
import maritimData from '@/data/maritim/etater.json';
import kritiskData from '@/data/kritisk/etater.json';
import pa from '@/config/pa/etater.json';
import paData from '@/data/pa/etater.json';

interface Etat { navn: string; type?: string; rolle?: string; url?: string; orgnr?: string; leder?: string }
interface EtatTall { leder?: string; ansatte?: number; hjemmeside?: string; logo?: string; kommune?: string; offisieltNavn?: string }
const LISTER: Record<string, Etat[]> = { helse: helse.etater, maritim: maritim.etater, kritisk: kritisk.etater, pa: pa.etater as Etat[] };
const TALL: Record<string, Record<string, EtatTall>> = { helse: helseData, maritim: maritimData, kritisk: kritiskData, pa: paData as Record<string, EtatTall> };

const GRUPPER = [
  { id: 'Departementer', farge: '#2F86B8', leder: 'Departementsråd' },
  { id: 'Direktorater', farge: '#2E9E6E', leder: 'Direktør' },
  { id: 'Tilsyn og klageorganer', farge: '#E5402A', leder: 'Direktør' },
  { id: 'Etater og statlig forvaltning', farge: '#DDA21A', leder: 'Leder' },
  { id: 'Statlige selskaper og andre', farge: '#8A5AB0', leder: 'Administrerende direktør' },
];
const gruppe = (t?: string) => (/^departement/i.test(t || '') ? 'Departementer' : /direktorat/i.test(t || '') ? 'Direktorater' : /tilsyn|klagenemnd|klageorgan/i.test(t || '') ? 'Tilsyn og klageorganer' : /etat|forvaltning/i.test(t || '') ? 'Etater og statlig forvaltning' : 'Statlige selskaper og andre');
const gruppeInfo = (t?: string) => GRUPPER.find((g) => g.id === gruppe(t))!;

/** Kort navn til søk i sakene: «Nasjonal sikkerhetsmyndighet (NSM)» → «Nasjonal sikkerhetsmyndighet» og «NSM». */
const sokeord = (navn: string) => {
  const kort = /\(([^)]+)\)/.exec(navn)?.[1];
  const hoved = navn.replace(/\s*\(.*\)\s*/, '').replace(/\s*\/.*$/, '').trim();
  return [hoved, kort].filter((x): x is string => !!x && x.length > 2);
};
/** Merket når logo mangler: forkortelsen i parentes, ellers forbokstavene. */
const DEP_KORT: Record<string, string> = {
  'Helse- og omsorgsdepartementet': 'HOD', 'Nærings- og fiskeridepartementet': 'NFD', 'Samferdselsdepartementet': 'SD', 'Energidepartementet': 'ED',
  'Klima- og miljødepartementet': 'KLD', 'Forsvarsdepartementet': 'FD', 'Finansdepartementet': 'FIN', 'Kommunal- og distriktsdepartementet': 'KDD',
  'Justis- og beredskapsdepartementet': 'JD', 'Digitaliserings- og forvaltningsdepartementet': 'DFD',
};
const merke = (navn: string) => {
  if (DEP_KORT[navn]) return DEP_KORT[navn];
  const kort = /\(([^)]+)\)/.exec(navn)?.[1];
  if (kort && kort.length <= 5) return kort;
  const ord = navn.replace(/\(.*\)/, '').split(/[\s-]+/).filter((o) => o && !/^(og|for|i|av|til)$/i.test(o));
  return (ord.length === 1 ? ord[0].slice(0, 3) : ord.map((o) => o[0]).join('').slice(0, 4)).toUpperCase();
};
const lenke = (u?: string) => (u ? (u.startsWith('http') ? u : `https://${u}`) : undefined);

/** utvalg: bare etater av noen typer (WA Helse skiller helseforetakene fra etatene) */
export function Etater({ utvalg }: { utvalg?: (type?: string) => boolean } = {}) {
  const { filtrert, data } = useData();
  const [q, setQ] = useState('');
  const [valgtGruppe, setValgtGruppe] = useState('');
  const liste = (LISTER[S().id] || []).filter((x) => !utvalg || utvalg(x.type));
  const tall = TALL[S().id] || {};
  const omtale = useMemo(() => Object.fromEntries(liste.map((e) => {
    const ord = sokeord(e.navn).map((o) => o.toLowerCase());
    return [e.navn, filtrert.filter((x) => ord.some((o) => `${x.tittel} ${x.beskrivelse || ''}`.toLowerCase().includes(o))).length];
  })), [liste, filtrert]);
  // Statsrådene i departementene dashbordet følger (fra politisk ledelse)
  const statsrader = (e: Etat) => (data.hod?.personer || []).filter((p) => p.statsraad && (S().id === 'pa'
    ? (p.departement || '').startsWith(e.navn.replace(/\s*\(.*\)\s*/, ''))
    : (((p as { dep?: string }).dep || data.hod?.kilde) === e.url)));

  const vis = liste.filter((e) => (!q || `${e.navn} ${e.rolle} ${e.type} ${tall[e.orgnr || '']?.leder || ''}`.toLowerCase().includes(q.toLowerCase())) && (!valgtGruppe || gruppe(e.type) === valgtGruppe));
  const grupper = GRUPPER.filter((g) => vis.some((e) => gruppe(e.type) === g.id));
  const maks = Math.max(1, ...liste.map((e) => omtale[e.navn] || 0));

  return (
    <>
      <div className="lokale-filtre">
        <div className="etat-grupper" role="group" aria-label="Type">
          <button className={!valgtGruppe ? 'valgt' : ''} onClick={() => setValgtGruppe('')}>Alle ({liste.length})</button>
          {GRUPPER.filter((g) => liste.some((e) => gruppe(e.type) === g.id)).map((g) => (
            <button key={g.id} className={valgtGruppe === g.id ? 'valgt' : ''} onClick={() => setValgtGruppe(valgtGruppe === g.id ? '' : g.id)}>
              <i className="prikk" style={{ background: g.farge }} /> {g.id} ({liste.filter((e) => gruppe(e.type) === g.id).length})
            </button>
          ))}
        </div>
        <input className="sokefelt" type="search" placeholder="Søk i etatene eller på leder" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Søk i etatene" />
      </div>
      {grupper.map((g) => (
        <Seksjon key={g.id} tittel={g.id}>
          <ul className="etat-liste" style={{ ['--etat' as string]: g.farge }}>
            {vis.filter((e) => gruppe(e.type) === g.id).map((e) => {
              const t = tall[e.orgnr || ''] || {};
              const leder = e.leder || t.leder;
              const sr = g.id === 'Departementer' ? statsrader(e) : [];
              const n = omtale[e.navn] || 0;
              const nett = lenke(e.url) || lenke(t.hjemmeside);
              return (
                <li key={e.navn} className="etat-rad">
                  <span className="etat-logo">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    {t.logo ? <img src={t.logo} alt="" width={44} height={44} /> : <span className="etat-merke">{merke(e.navn)}</span>}
                  </span>
                  <div className="etat-hoved">
                    <h3>{nett ? <a href={nett} target="_blank" rel="noreferrer">{e.navn}</a> : e.navn}</h3>
                    <p className="eyebrow">{[e.type, t.kommune && t.kommune.charAt(0) + t.kommune.slice(1).toLowerCase()].filter(Boolean).join(' · ')}</p>
                    {e.rolle && <p className="etat-rolle">{e.rolle}</p>}
                  </div>
                  <div className="etat-ledelse">
                    {sr.map((p) => <p key={p.navn}><span className="eyebrow">{p.rolle}</span><b>{p.navn}</b></p>)}
                    {leder && <p><span className="eyebrow">{gruppeInfo(e.type).leder}</span><b>{leder}</b></p>}
                    {t.ansatte != null && <p className="dempet liten-tekst">{t.ansatte.toLocaleString('nb-NO')} ansatte</p>}
                  </div>
                  <div className="etat-omtale" title="Nevnt i saker, spørsmål og dokumenter i valgt periode">
                    <b>{n}</b>
                    <span className="etat-stolpe"><i style={{ width: `${(n / maks) * 100}%` }} /></span>
                    <span className="dempet liten-tekst">omtaler</span>
                  </div>
                </li>
              );
            })}
          </ul>
        </Seksjon>
      ))}
      <p className="dempet liten-tekst">Leder og antall ansatte fra Enhetsregisteret i Brønnøysund (daglig leder slik den er registrert). Omtaler er treff på navnet eller forkortelsen i saker, spørsmål og dokumenter i valgt periode. Listen ligger i config{S().id === 'helse' ? '' : `/${S().id}`}/etater.json og kan endres der.</p>
    </>
  );
}
