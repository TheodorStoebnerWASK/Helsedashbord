// Grunnlaget overvåkingen søker i: alt dashbordet allerede henter fra Stortinget, regjeringen.no og nyhetsstrømmene,
// samlet i én liste uten dubletter. Bygges én gang per serverinstans fra datafilene som følger med hver publisering,
// så nye treff kommer automatisk når dataene oppdateres.
import dash from '@/data/pa/dashboard.json';
import arkiv from '@/data/pa/regjeringen-arkiv.json';
import nyheter from '@/data/pa/nyheter.json';
import etater from '@/config/pa/etater.json';
import type { Element, Person } from '@/lib/types';
import type { Dok } from './typer';
import { teksterFor, type Tekster } from './sok';

type Dash = { elementer: Element[]; personer: Record<string, Person>; komiteNavn: Record<string, string>; nyhetskilder: { id: string; navn: string; gruppe?: string }[]; kalender?: { salen?: { dato: string; sakId?: number; tekst: string }[] }; meta: { oppdatert: string } };
type Post = { dep?: number; tittel: string; beskrivelse?: string; lenke: string; dato: string; type: string; feed?: string };
type Nyhet = { k: string; t: string; i?: string; d: string; kat?: string | null; tem?: string[] };
const D = dash as unknown as Dash;

// ---------- Departementer ----------
export interface DepInfo { id: number; navn: string; kort: string }
/** Departementene med regjeringen.no-id (Digitaliserings- og forvaltningsdepartementet har ingen egen strøm og får 0). */
export const DEPARTEMENTER: DepInfo[] = (etater.etater as { navn: string; rss?: number | null; gruppe?: string; type?: string }[])
  .filter((e) => e.type === 'Departement' || e.gruppe === 'Departementer')
  .map((e) => ({ id: e.rss ?? 0, navn: e.navn.replace(/\s*\(.*\)\s*/, ''), kort: /\(([^)]+)\)/.exec(e.navn)?.[1] || e.navn }));
const STATSRAD_DEP: Record<string, string> = {
  statsministeren: 'SMK', 'fiskeri- og havministeren': 'NFD', næringsministeren: 'NFD', utviklingsministeren: 'UD', 'forsknings- og høyere utdanningsministeren': 'KD',
};
/** Departementet et spørsmål er stilt til, ut fra statsrådens tittel («justis- og beredskapsministeren»). */
function depForStatsrad(til?: string): number | undefined {
  const t = (til || '').toLowerCase().trim();
  if (!t) return undefined;
  const kort = STATSRAD_DEP[t];
  if (kort) return DEPARTEMENTER.find((d) => d.kort === kort)?.id;
  const navn = t.replace(/ministeren$/, 'departementet');
  return DEPARTEMENTER.find((d) => d.navn.toLowerCase() === navn)?.id;
}

// Regionavisene dekker ett område; Stortingets valgdistrikter bruker de gamle fylkesnavnene
const AVIS_FYLKE: Record<string, string[]> = { bt: ['Hordaland'], adressa: ['Sør-Trøndelag'], aftenbladet: ['Rogaland'], fvn: ['Vest-Agder'], itromso: ['Troms'] };
export const FYLKER = [...new Set(Object.values(D.personer).map((p) => p.fylke).filter(Boolean) as string[])].sort((a, b) => a.localeCompare(b, 'nb'));
export const KOMITEER = Object.entries(D.komiteNavn).map(([id, navn]) => ({ id, navn })).sort((a, b) => a.navn.localeCompare(b.navn, 'nb'));

// ---------- Dokumenttyper ----------
const SAK_TYPE: Record<string, string> = { Representantforslag: 'representantforslag', Proposisjon: 'proposisjon', Innstilling: 'innstilling', 'Riksrevisjon/kontroll': 'kontroll', Innberetning: 'kontroll', Melding: 'melding', Grunnlovsforslag: 'grunnlovsforslag' };
const REG_TYPE: Record<string, string> = { Høring: 'horing', Proposisjon: 'proposisjon', Stortingsmelding: 'melding', NOU: 'nou', Rapport: 'rapport', 'Strategi/plan': 'strategi', Forskrift: 'forskrift', Nyhet: 'pressemelding', Presseinvitasjon: 'presseinvitasjon', Dokument: 'dokument' };
const REG_NAVN: Record<string, string> = { Høring: 'Høring', Proposisjon: 'Proposisjon', Stortingsmelding: 'Stortingsmelding', NOU: 'NOU', Rapport: 'Rapport', 'Strategi/plan': 'Strategi eller plan', Forskrift: 'Forskrift', Nyhet: 'Pressemelding', Presseinvitasjon: 'Presseinvitasjon', Dokument: 'Dokument' };
const ST_NAVN: Record<string, string> = { skriftlig: 'Skriftlig spørsmål', muntlig: 'Muntlig spørsmål', interpellasjon: 'Interpellasjon', horing: 'Komitéhøring' };

const renUrl = (u: string) => u.replace(/[?&]utm_[^&]*/g, '').replace(/\?$/, '').replace(/\/$/, '').toLowerCase();
const fylkerFor = (ider: (string | undefined)[]) => [...new Set(ider.map((p) => (p ? D.personer[p]?.fylke : undefined)).filter(Boolean) as string[])];

function fraElement(e: Element): Dok | null {
  if (!e.url && e.type !== 'sak') return null;
  const base = { id: e.id, dato: e.dato || '', kat: e.kategori, url: e.url || '' };
  if (e.type === 'sak') {
    const sakId = Number(e.id.replace('sak-', ''));
    const typer = [SAK_TYPE[e.dokType || ''] || 'sak'];
    if (/innst\./i.test(e.henvisning || '') && !typer.includes('innstilling')) typer.push('innstilling');
    if (e.status === 'Behandlet') typer.push('vedtak');
    return {
      ...base, kilde: 'stortinget', utgiver: 'Stortinget', typer, typeNavn: `${e.dokType || 'Sak'}${e.status ? ` · ${e.status.toLowerCase()}` : ''}`,
      tittel: e.tittel, ingress: [e.fullTittel && e.fullTittel !== e.tittel ? e.fullTittel : '', e.henvisning || ''].filter(Boolean).join('. '),
      emneord: e.emner, intern: `#stortinget/saker/${e.id}`, komite: e.komite, sakId, fylker: fylkerFor(e.forslagstillere || []),
      frist: e.frister?.avgivelsesfrist || e.frister?.horingsfrist,
    };
  }
  if (e.type === 'horing') {
    return { ...base, kilde: 'stortinget', utgiver: 'Stortinget', typer: ['horing'], typeNavn: ST_NAVN.horing, tittel: e.tittel, komite: e.komite, saker: e.saker, frist: e.frist, intern: e.saker?.length ? `#stortinget/saker/sak-${e.saker[0]}` : undefined };
  }
  if (e.type === 'regjering') {
    const t = e.dokType || 'Dokument';
    return { ...base, kilde: 'regjeringen', utgiver: 'regjeringen.no', typer: [REG_TYPE[t] || 'dokument'], typeNavn: REG_NAVN[t] || t, tittel: e.tittel, ingress: e.beskrivelse, dep: e.dep };
  }
  // Spørsmål: tittelen er selve spørsmålsteksten
  return { ...base, kilde: 'stortinget', utgiver: 'Stortinget', typer: [e.type], typeNavn: ST_NAVN[e.type] || 'Spørsmål', tittel: e.tittel, ingress: e.til ? `Til ${e.til}` : undefined, dep: depForStatsrad(e.til), fylker: fylkerFor([e.fra]) };
}

export interface Korpus { dok: Dok[]; tekst: Map<string, Tekster>; perId: Map<string, Dok>; oppdatert: string }
let cache: Korpus | null = null;

export function korpus(): Korpus {
  if (cache) return cache;
  const ut: Dok[] = [];
  const sett = new Set<string>();
  const leggTil = (d: Dok | null) => {
    if (!d || !d.tittel) return;
    const k = d.url ? renUrl(d.url) : d.id;
    if (sett.has(k) || sett.has(d.id)) return;
    sett.add(k); sett.add(d.id);
    ut.push(d);
  };
  for (const e of D.elementer) leggTil(fraElement(e));
  // Dokumenter fra regjeringen.no som ikke er med i elementene (eldre og alle dokumenttyper)
  for (const [id, p] of Object.entries(arkiv as Record<string, Post>)) {
    const t = p.feed === 'Nyhet' && p.type !== 'Presseinvitasjon' ? 'Nyhet' : p.type;
    leggTil({ id: `regjering-${id}`, kilde: 'regjeringen', utgiver: 'regjeringen.no', typer: [REG_TYPE[t] || 'dokument'], typeNavn: REG_NAVN[t] || t, dato: p.dato, tittel: p.tittel, ingress: p.beskrivelse?.replace(/\s+/g, ' '), url: p.lenke, dep: p.dep });
  }
  const kildeNavn = new Map(D.nyhetskilder.map((k) => [k.id, k.navn]));
  for (const [url, n] of Object.entries(nyheter as Record<string, Nyhet>)) {
    leggTil({ id: `nyhet-${hash(renUrl(url))}`, kilde: 'media', utgiver: kildeNavn.get(n.k) || n.k, typer: ['artikkel'], typeNavn: 'Nyhetsartikkel', dato: n.d, tittel: n.t, ingress: n.i, url, kat: n.kat ?? undefined, fylker: AVIS_FYLKE[n.k] });
  }
  ut.sort((a, b) => b.dato.localeCompare(a.dato));
  cache = { dok: ut, tekst: new Map(ut.map((d) => [d.id, teksterFor(d)])), perId: new Map(ut.map((d) => [d.id, d])), oppdatert: D.meta.oppdatert };
  return cache;
}

/** Kort, stabil hash (FNV-1a) for id-er fra adresser. */
function hash(s: string) {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 0x01000193); }
  return (h >>> 0).toString(36);
}

export const komiteNavn = (id?: string) => (id ? D.komiteNavn[id] : undefined);
export const personNavn = (id: string) => D.personer[id]?.navn || id;
export const elementer = () => D.elementer;
export const salen = () => D.kalender?.salen || [];
export const depNavn = (id?: number) => DEPARTEMENTER.find((d) => d.id === id)?.navn;
