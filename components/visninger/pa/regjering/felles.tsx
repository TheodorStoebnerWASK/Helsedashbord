'use client';
// Felles for Regjeringen-fanen i WA Public Affairs: departementene, datalastere (regjeringen.no-arkivet, statsforvaltningen
// fra Enhetsregisteret og organisasjonskartene fra Forvaltningsdatabasen), kompakte lokale filtre per underfane,
// gjenkjenning av dokumentnumre, gruppering av dubletter, begrunnelse for vesentlige endringer og korte forklaringer.
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { useData } from '../../../felles';
import type { Element } from '@/lib/types';
import cfg from '@/config/pa/etater.json';
import { FolgKnapp } from '../overvaking/felles';

// ---------- Departementene ----------
export interface Dep { navn: string; rent: string; kort: string; nokkel: string; rss: number | null; orgnr?: string; url?: string; rolle?: string; kat: string[] }
// Departementets politikkområde i dashbordet (samme inndeling som komiteene)
export const DEP_KAT: Record<number, string[]> = { 165: ['arbeid'], 298: ['familie'], 750: ['energi'], 216: ['okonomi'], 380: ['utenriks'], 421: ['helse'], 463: ['justis'], 668: ['energi'], 504: ['kommunal'], 545: ['familie'], 586: ['utdanning'], 627: ['naering'], 709: ['naering'], 791: ['samferdsel'], 833: ['utenriks'], 875: ['kontroll'] };
const kortAv = (navn: string) => /\(([^)]+)\)/.exec(navn)?.[1] || navn;
export const rentNavn = (navn: string) => navn.replace(/\s*\(.*\)\s*/, '').trim();
export const DEPER: Dep[] = (cfg.etater as { navn: string; rss?: number | null; orgnr?: string; url?: string; rolle?: string }[]).map((d) => ({
  navn: d.navn, rent: rentNavn(d.navn), kort: kortAv(d.navn), nokkel: kortAv(d.navn).toLowerCase(), rss: d.rss ?? null, orgnr: d.orgnr, url: d.url, rolle: d.rolle,
  kat: d.rss ? DEP_KAT[d.rss] || [] : /digitalisering/i.test(d.navn) ? ['kommunal'] : [],
}));
export const depAvRss = (rss?: number) => DEPER.find((d) => d.rss === rss);
export const depAvOrgnr = (o?: string) => DEPER.find((d) => d.orgnr === o);

// ---------- Datalastere (lastes én gang per økt og deles mellom underfanene) ----------
const lager = new Map<string, Promise<unknown>>();
export function useFil<T>(url: string) {
  const [d, setD] = useState<T | null>(null);
  const [feil, setFeil] = useState('');
  useEffect(() => {
    if (!lager.has(url)) lager.set(url, fetch(url).then((r) => (r.ok ? r.json() : Promise.reject(new Error(String(r.status))))));
    lager.get(url)!.then((x) => setD(x as T)).catch((e) => { lager.delete(url); setFeil(`Kunne ikke hente data (${(e as Error).message}).`); });
  }, [url]);
  return { d, feil };
}
export interface ArkivPost { id: string; dep?: number; t: string; b?: string; u: string; d: string; k: string; n?: 1 }
export const useArkiv = () => useFil<{ antall: number; poster: ArkivPost[] }>('/api/pa/regjeringsarkiv');
export interface SfEnhet { n: string; t: string; f?: string; o?: string; a?: number; nk?: string; w?: string; k?: string; r?: string; s?: string; d?: string; eier?: string; l?: string; lg?: string }
export interface SfFil { oppdatert: string; kilde: string; enheter: Record<string, SfEnhet> }
export const useStatsforvaltning = () => useFil<SfFil>('/api/pa/statsforvaltning');
export interface FdbNode { id: number; n: string; tf?: number; c?: FdbNode[] }
export interface FdbEnhet { n: string; kort?: string; tf?: number; tfFra?: string; cofog?: string; etablert?: string; forNavn?: string; orgnr: string[]; over?: number; overNavn?: string; tildelingsbrev: { aar: number; url: string }[]; endringer: { dato: string; type: string; tekst?: string }[] }
export interface FdbFil { oppdatert: string | null; kilde: string; koder: Record<string, string>; departementer: Record<string, { id: number; navn?: string; kort?: string; etablert?: string; forlopere?: string[]; tre?: FdbNode; tidspunkt?: string }>; enheter: Record<string, FdbEnhet> }
export const useFdb = () => useFil<FdbFil>('/api/pa/forvaltningsdatabasen');

// ---------- Publiseringer: arkivet fra regjeringen.no slått sammen med dashbordets elementer ----------
/** omtaler: dokumenttypen en nyhet handler om (en pressemelding om en høring er en nyhet som omtaler en høring, ikke en egen høring). */
export interface Pub { id: string; dep?: number; tittel: string; beskrivelse?: string; url: string; dato: string; type: string; nyhet: boolean; kategori: string; el?: Element; omtaler?: string }
/** Nyheter fra nyhetsstrømmen er nyheter, også når tittelen nevner en høring, strategi, rapport eller forskrift. */
const somNyhet = (type: string, nyhet: boolean) => (nyhet && type !== 'Nyhet' && type !== 'Presseinvitasjon' ? { type: 'Nyhet', omtaler: type } : { type, omtaler: undefined });
export function usePubliseringer() {
  const { data } = useData();
  const { d, feil } = useArkiv();
  const liste = useMemo(() => {
    const el = new Map(data.elementer.filter((e) => e.type === 'regjering').map((e) => [e.id.replace('regjering-', ''), e]));
    const ut: Pub[] = [];
    const sett = new Set<string>();
    for (const p of d?.poster || []) {
      const e = el.get(p.id);
      sett.add(p.id);
      ut.push({ id: p.id, dep: p.dep, tittel: p.t, beskrivelse: p.b, url: p.u, dato: p.d, ...somNyhet(p.k, !!p.n), nyhet: !!p.n, kategori: e?.kategori || (p.dep ? DEP_KAT[p.dep]?.[0] : '') || 'kontroll', el: e });
    }
    // Elementer som ennå ikke er med i det bygde arkivet
    for (const [id, e] of el) if (!sett.has(id)) ut.push({ id, dep: e.dep, tittel: e.tittel, beskrivelse: e.beskrivelse, url: e.url || '', dato: e.dato || '', type: e.dokType || 'Dokument', nyhet: e.dokType === 'Nyhet', kategori: e.kategori, el: e });
    return ut.sort((a, b) => b.dato.localeCompare(a.dato));
  }, [d, data.elementer]);
  return { liste, laster: !d && !feil, feil };
}

// ---------- Dokumenttyper ----------
export const PUBTYPER: { id: string; navn: string; test: (p: Pub) => boolean }[] = [
  { id: 'nyhet', navn: 'Nyheter og pressemeldinger', test: (p) => p.type === 'Nyhet' && !/^(tale|innlegg|foredrag|åpningstale|hilsningstale|appell)\b|\btale (ved|på|til|under)\b/i.test(p.tittel) },
  { id: 'tale', navn: 'Taler og innlegg', test: (p) => (p.type === 'Nyhet' || p.type === 'Dokument') && /^(tale|innlegg|foredrag|åpningstale|hilsningstale|appell)\b|\btale (ved|på|til|under)\b/i.test(p.tittel) },
  { id: 'invitasjon', navn: 'Presseinvitasjoner', test: (p) => p.type === 'Presseinvitasjon' },
  { id: 'horing', navn: 'Høringer', test: (p) => p.type === 'Høring' },
  { id: 'prop', navn: 'Proposisjoner', test: (p) => p.type === 'Proposisjon' },
  { id: 'forskrift', navn: 'Forskrifter', test: (p) => p.type === 'Forskrift' },
  { id: 'meld', navn: 'Stortingsmeldinger', test: (p) => p.type === 'Stortingsmelding' },
  { id: 'nou', navn: 'NOU-er', test: (p) => p.type === 'NOU' },
  { id: 'strategi', navn: 'Strategier og handlingsplaner', test: (p) => p.type === 'Strategi/plan' },
  { id: 'rapport', navn: 'Rapporter og utredninger', test: (p) => p.type === 'Rapport' },
  { id: 'annet', navn: 'Andre dokumenter', test: (p) => p.type === 'Dokument' && !/^(tale|innlegg|foredrag)\b/i.test(p.tittel) },
];
export const pubType = (p: Pub) => PUBTYPER.find((t) => t.test(p))?.navn || p.type;

// ---------- Dokumentnumre: NOU 2025: 3, Prop. 12 L (2025–2026), Meld. St. 5 (2025–2026) ----------
export function dokNr(tekst: string): string[] {
  const ut = new Set<string>();
  for (const m of tekst.matchAll(/NOU\s*(\d{4})\s*:\s*(\d{1,3})/gi)) ut.add(`NOU ${m[1]}: ${Number(m[2])}`);
  for (const m of tekst.matchAll(/Prop\.\s*(\d{1,3})\s*(LS|L|S)\s*\((\d{4})\s*[–-]\s*(\d{4})\)/gi)) ut.add(`Prop. ${Number(m[1])} ${m[2].toUpperCase()} (${m[3]}–${m[4]})`);
  for (const m of tekst.matchAll(/Meld\.\s*St\.\s*(\d{1,3})\s*\((\d{4})\s*[–-]\s*(\d{4})\)/gi)) ut.add(`Meld. St. ${Number(m[1])} (${m[2]}–${m[3]})`);
  return [...ut];
}
/** Normaliserer Stortingets henvisning («Prop. 33 L (2026–2027)») til samme form som dokNr. */
export const henvisningNr = (h?: string) => (h ? dokNr(h) : []);

// ---------- Høringsfrist der den står i beskrivelsen ----------
const MND = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
export function horingsfrist(p: { beskrivelse?: string; dato: string }): string | null {
  const t = p.beskrivelse || '';
  const setn = t.split(/(?<=[.!?)])\s+(?=[A-ZÆØÅ(])/).filter((s) => /frist/i.test(s));
  if (!setn.length) return null;
  const pubAar = Number(p.dato.slice(0, 4));
  let funnet: string | null = null;
  for (const s of setn) {
    const kand: { i: number; iso: string }[] = [];
    for (const m of s.matchAll(/(\d{1,2})\.\s*(januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember)(?:\s+(\d{4}))?/gi)) {
      const mnd = MND.indexOf(m[2].toLowerCase()) + 1;
      let aar = m[3] ? Number(m[3]) : pubAar;
      if (!m[3] && `${aar}-${String(mnd).padStart(2, '0')}` < p.dato.slice(0, 7)) aar++;
      kand.push({ i: m.index || 0, iso: `${aar}-${String(mnd).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}` });
    }
    for (const m of s.matchAll(/(\d{1,2})\.(\d{1,2})\.(\d{4}|\d{2})?/g)) {
      const mnd = Number(m[2]); if (mnd < 1 || mnd > 12) continue;
      let aar = m[3] ? Number(m[3].length === 2 ? `20${m[3]}` : m[3]) : NaN;
      if (Number.isNaN(aar)) { const senere = /(\d{4})/.exec(s.slice((m.index || 0) + m[0].length)); aar = senere ? Number(senere[1]) : pubAar; }
      kand.push({ i: m.index || 0, iso: `${aar}-${String(mnd).padStart(2, '0')}-${String(Number(m[1])).padStart(2, '0')}` });
    }
    // Ved «utsatt fra X til Y» gjelder den siste datoen i setningen
    if (kand.length) funnet = kand.sort((a, b) => a.i - b.i)[kand.length - 1].iso;
  }
  return funnet;
}

// ---------- Vesentlige saker: hva som er nytt, sagt konkret ut fra kilden ----------
/** Første hele setning. Deler ikke ved «7. oktober», «nr. 2» eller forkortelser. */
export function forsteSetning(t?: string, maks = 220) {
  if (!t) return '';
  const s = t.replace(/\s+/g, ' ').trim().split(/(?<=[a-zæøå)»"]{2}[.!?])\s+(?=[A-ZÆØÅ«"])/)[0] || t;
  // Én hel setning vises helt opp til nesten dobbel ramme; bare lengre tekst kortes ved et ordskille
  return s.length > maks * 1.8 ? `${s.slice(0, maks).replace(/\s+\S*$/, '')} …` : s;
}
const lovNavn = (t: string) => /\b([\wæøåÆØÅ-]{3,}(?:loven|lova|lov)|[\wæøåÆØÅ-]*(?:forskriften|forskrifta|forskrift|forordningen|forordning|direktivet|direktiv))\b/i.exec(t)?.[1];
const GREP = /\b(foreslår|foreslo|legger fram|innfører|avvikler|fjerner|skjerper|strammer inn|øker|kutter|oppretter|legger ned|sender på høring|har bestemt|vedtok|fastsetter|fastsatt|setter av|bevilger|lanserer|utvider|forlenger|endrer|innføres|avvikles)\b/i;
/** Setningen i tittel eller ingress som sier hva som faktisk gjøres. */
function grepSetning(p: Pub) {
  const setn = [p.tittel, ...(p.beskrivelse || '').replace(/\s+/g, ' ').split(/(?<=[a-zæøå)»"]{2}[.!?])\s+(?=[A-ZÆØÅ«"])/)];
  return setn.find((x) => GREP.test(x) && x !== p.tittel) || setn.find((x) => GREP.test(x)) || '';
}
/** Sakstypen og hva som er nytt for saker som innebærer en dokumentert politisk eller regulatorisk utvikling. */
export function vesentlig(p: Pub): { grunn: string; nytt: string } | null {
  const t = p.tittel;
  const tekst = `${t} ${p.beskrivelse || ''}`;
  const nytt = forsteSetning(p.beskrivelse) || t;
  const nr = dokNr(t)[0];
  const lov = lovNavn(t);
  if (p.type === 'Proposisjon') {
    if (/\b\d+\s*(L|LS)\s*\(/.test(t)) return { grunn: `Lovforslag${nr ? ` (${nr})` : ''}`, nytt };
    if (/tilleggsbevilgning|omprioritering|revidert|statsbudsjett|nysaldering/i.test(t)) return { grunn: `Budsjettforslag${nr ? ` (${nr})` : ''}`, nytt };
    return { grunn: `Proposisjon${nr ? ` (${nr})` : ''}`, nytt };
  }
  if (p.type === 'Høring' && /(lov|lova|loven|forskrift|forordning|direktiv)/i.test(t)) return { grunn: /forskrift/i.test(t) ? 'Forskriftsforslag på høring' : /forordning|direktiv/i.test(t) ? 'EU/EØS-regelverk på høring' : 'Lovforslag på høring', nytt };
  if (p.type === 'NOU') return { grunn: `Utredning levert${nr ? ` (${nr})` : ''}`, nytt };
  if (p.type === 'Stortingsmelding') return { grunn: `Melding til Stortinget${nr ? ` (${nr})` : ''}`, nytt };
  if (p.type === 'Strategi/plan' && /\bstrategi(en|er|ar)?\b|handlingsplan|opptrappingsplan|tiltaksplan|nasjonal plan|veikart/i.test(t)) return { grunn: /handlingsplan|opptrappingsplan|tiltaksplan/i.test(t) ? 'Handlingsplan' : 'Strategi', nytt };
  if (p.type === 'Forskrift' && /fastsatt|fastset|vedtatt|endringer? i forskrift|ny forskrift/i.test(tekst)) return { grunn: `Forskrift fastsatt${lov ? `: ${lov}` : ''}`, nytt };
  if (p.type === 'Nyhet' && p.omtaler === 'Forskrift' && /fastsatt|fastset|trer i kraft|tek til å gjelde|gjelder fra/i.test(tekst)) return { grunn: 'Forskrift fastsatt', nytt };
  // Nyheter: bare når teksten beskriver et konkret grep, og da med setningen som sier hva grepet er
  if (p.nyhet && p.type === 'Nyhet' && GREP.test(tekst) && (p.el?.storEndring || /\b(lov|forskrift|avgift|skatt|milliard|millioner|reform|ordning|tilskudd|krav|regler)\b/i.test(tekst))) {
    const grunn = /\b(milliard|millioner|kroner|tilskudd|bevilg|setter av)\b/i.test(tekst) ? 'Finansiering' : /\b(lov|forskrift|regel|regelverk|krav|avgift|skatt)\b/i.test(tekst) ? 'Regelendring varslet' : 'Politisk tiltak';
    return { grunn, nytt: forsteSetning(grepSetning(p)) || nytt };
  }
  return null;
}

// ---------- Gruppering av publiseringer om samme sak (dubletter og nyhet + dokument) ----------
const STOPP = new Set(['og', 'i', 'på', 'til', 'for', 'om', 'av', 'med', 'en', 'et', 'ei', 'den', 'det', 'de', 'som', 'er', 'skal', 'vil', 'fra', 'ved', 'høring', 'høyring', 'forslag', 'endringer', 'endringar', 'endring', 'regjeringen', 'regjeringa', 'sender', 'nye', 'ny', 'nytt', 'regjeri', 'departe', 'foreslå', 'dette', 'med', 'vil']);
// Ordstammer (de første sju bokstavene), så bokmål og nynorsk og bøyningsformer regnes som like
export const ord = (t: string) => new Set(t.toLowerCase().replace(/høyring/g, 'høring').replace(/endringar/g, 'endringer').split(/[^a-zæøå0-9]+/).filter((w) => w.length > 2 && !STOPP.has(w)).map((w) => w.slice(0, 7)));
export function likhet(a: Set<string>, b: Set<string>) { let f = 0; for (const x of a) if (b.has(x)) f++; return f / Math.max(1, Math.min(a.size, b.size)); }
export interface Gruppe { hoved: Pub; andre: Pub[] }
export function grupper(liste: Pub[]): Gruppe[] {
  const ut: Gruppe[] = [];
  const merket = new Set<string>();
  const ordAv = new Map(liste.map((p) => [p.id, ord(`${p.tittel} ${forsteSetning(p.beskrivelse)}`)]));
  for (let i = 0; i < liste.length; i++) {
    const p = liste[i];
    if (merket.has(p.id)) continue;
    const g: Pub[] = [p];
    const nr = dokNr(p.tittel);
    for (let j = i + 1; j < liste.length && j < i + 60; j++) {
      const q = liste[j];
      if (merket.has(q.id) || q.dep !== p.dep) continue;
      if (Math.abs(new Date(p.dato).getTime() - new Date(q.dato).getTime()) > 3 * 86400000) continue;
      const qnr = dokNr(q.tittel);
      if (q.url === p.url || (nr.length && qnr.some((x) => nr.includes(x))) || likhet(ordAv.get(p.id)!, ordAv.get(q.id)!) >= 0.6) { g.push(q); merket.add(q.id); }
    }
    merket.add(p.id);
    const hoved = g.find((x) => !x.nyhet) || g[0];
    ut.push({ hoved, andre: g.filter((x) => x !== hoved) });
  }
  return ut;
}

// ---------- Periode ----------
export const PERIODER: { id: string; navn: string }[] = [
  { id: '30d', navn: 'Siste 30 dager' }, { id: '90d', navn: 'Siste 3 måneder' }, { id: '1y', navn: 'Siste 12 måneder' },
  { id: 'reg', navn: 'Regjeringen Støre (fra okt. 2021)' }, { id: '5y', navn: 'Siste 5 år' }, { id: 'alle', navn: 'All tilgjengelig historikk' },
];
export function iPeriode(dato: string, periode: string) {
  if (!dato) return false;
  if (periode === 'alle') return true;
  if (periode.startsWith('y:')) return dato.startsWith(periode.slice(2));
  if (periode === 'reg') return dato >= '2021-10-14';
  const dager = { '30d': 30, '90d': 91, '1y': 365, '5y': 1826 }[periode] || 99999;
  return new Date(dato).getTime() >= Date.now() - dager * 86400000;
}

// ---------- Kompakte lokale filtre (per underfane, huskes i økten) ----------
export interface RegF { sok: string; dep: string; omrade: string; periode: string; type: string; status: string }
const minne = new Map<string, RegF>();
/** Forhåndsvelg filtre på en underfane (brukes når et nøkkeltall åpner en annen side). */
export function forhandsvelg(id: string, f: Partial<RegF>) {
  minne.set(id, { sok: '', dep: '', omrade: '', periode: 'alle', type: '', status: '', ...(minne.get(id) || {}), ...f });
}
export function useRegFilter(id: string, start: Partial<RegF> = {}) {
  const std: RegF = { sok: '', dep: '', omrade: '', periode: 'alle', type: '', status: '', ...start };
  const [f, setF] = useState<RegF>(() => minne.get(id) || std);
  const sett = (n: Partial<RegF>) => setF((g) => { const x = { ...g, ...n }; minne.set(id, x); return x; });
  const nullstill = () => { minne.set(id, std); setF(std); };
  const aktive = (Object.keys(std) as (keyof RegF)[]).filter((k) => f[k] !== std[k]).length;
  return { f, sett, nullstill, aktive };
}
export const sokTreff = (tekst: string, sok: string) => { if (!sok) return true; const t = tekst.toLowerCase(); return sok.toLowerCase().split(/\s+/).filter(Boolean).every((w) => t.includes(w)); };
export const depTreff = (f: RegF, rss?: number, orgnr?: string) => !f.dep || DEPER.find((d) => d.nokkel === f.dep)?.[orgnr ? 'orgnr' : 'rss'] === (orgnr || rss);

export function FilterRad({ fl, felt, ekstra, sokTekst, perioder = PERIODER, aar }: {
  fl: ReturnType<typeof useRegFilter>; felt: ('sok' | 'dep' | 'omrade' | 'periode')[]; ekstra?: ReactNode; sokTekst?: string; perioder?: { id: string; navn: string }[]; aar?: string[];
}) {
  const { data } = useData();
  const { f, sett, nullstill, aktive } = fl;
  return (
    <div className="st-filter reg-filter">
      {felt.includes('sok') && (
        <label className="velger st-sok"><span className="eyebrow">Søk</span>
          <input type="search" value={f.sok} placeholder={sokTekst || 'Søk i tittel og ingress'} onChange={(e) => sett({ sok: e.target.value })} />
        </label>
      )}
      {felt.includes('dep') && (
        <label className="velger"><span className="eyebrow">Departement</span>
          <select value={f.dep} onChange={(e) => sett({ dep: e.target.value })}>
            <option value="">Alle departementer</option>
            {DEPER.map((d) => <option key={d.nokkel} value={d.nokkel}>{d.rent}</option>)}
          </select>
        </label>
      )}
      {felt.includes('omrade') && (
        <label className="velger"><span className="eyebrow">Politikkområde</span>
          <select value={f.omrade} onChange={(e) => sett({ omrade: e.target.value })}>
            <option value="">Alle områder</option>
            {data.taksonomi.kategorier.map((k) => <option key={k.id} value={k.id}>{k.navn}</option>)}
          </select>
        </label>
      )}
      {felt.includes('periode') && (
        <label className="velger"><span className="eyebrow">Tidsrom</span>
          <select value={f.periode} onChange={(e) => sett({ periode: e.target.value })}>
            {perioder.map((p) => <option key={p.id} value={p.id}>{p.navn}</option>)}
            {aar?.map((a) => <option key={a} value={`y:${a}`}>Året {a}</option>)}
          </select>
        </label>
      )}
      {ekstra}
      {aktive > 0 && <button className="knapp knapp--stille" onClick={nullstill}>Nullstill ({aktive})</button>}
    </div>
  );
}

// ---------- Korte forklaringer (kompetanseutvikling) ----------
// Målgruppen kjenner prosessene, så forklaringene vises ikke lenger. Komponentene beholdes for enkel gjenbruk.
export function Forklaring(_: { tittel: string; children: ReactNode; apen?: boolean }) { return null; }

/** Kilde og sist oppdatert, alltid synlig under data fra eksterne kilder. */
export function Kilde({ kilde, oppdatert, merknad }: { kilde: string; oppdatert?: string | null; merknad?: ReactNode }) {
  return <p className="dempet liten-tekst reg-kilde">Kilde: {kilde}.{oppdatert ? ` Sist oppdatert ${new Date(oppdatert).toLocaleDateString('nb-NO', { day: 'numeric', month: 'long', year: 'numeric' })}.` : ''}{merknad ? <> {merknad}</> : null}</p>;
}

export const datoKort = (iso?: string) => (iso ? new Date(iso).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' }) : '');

/** Last ned en tabell som CSV (åpnes i Excel). */
export function lastNedCsv(filnavn: string, hode: string[], rader: (string | number | undefined | null)[][]) {
  const esc = (v: unknown) => { const s = v == null ? '' : String(v); return /[;"\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s; };
  const tekst = '﻿' + [hode, ...rader].map((r) => r.map(esc).join(';')).join('\n');
  const a = document.createElement('a');
  a.href = URL.createObjectURL(new Blob([tekst], { type: 'text/csv;charset=utf-8' }));
  a.download = filnavn.endsWith('.csv') ? filnavn : `${filnavn}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
}
export function CsvKnapp({ onClick, tekst = 'Last ned (CSV)' }: { onClick: () => void; tekst?: string }) {
  return <button className="knapp knapp--stille liten" onClick={onClick}>{tekst}</button>;
}

/** Én publisering i kompakt form, med dubletter og begrunnelse for vesentlige endringer. */
export function PubRad({ p, andre = [], visGrunn = true, visDep = true, medBilde = false }: { p: Pub; andre?: Pub[]; visGrunn?: boolean; visDep?: boolean; medBilde?: boolean }) {
  const { katNavn, data } = useData();
  const [apen, setApen] = useState(false);
  const v = visGrunn ? vesentlig(p) : null;
  const dep = depAvRss(p.dep);
  return (
    <li className={`element reg-pub${v ? ' vesentlig' : ''}${medBilde ? ' reg-pub--bilde' : ''}`}>
      {medBilde && <PubBilde dep={dep} personer={data.hod?.personer || []} />}
      <div className="element-meta">
        <span className="type type-regjering">{pubType(p)}{p.omtaler ? ` om ${p.omtaler === 'Strategi/plan' ? 'strategi' : p.omtaler.toLowerCase()}` : ''}</span>
        <time>{datoKort(p.dato)}</time>
        {v && <span className="reg-vesentlig" title="Dokumentert politisk eller regulatorisk utvikling">{v.grunn}</span>}
      </div>
      <div className="element-innhold">
        <p className="element-tittel"><a href={p.url} target="_blank" rel="noreferrer">{p.tittel}</a></p>
        {(v ? v.nytt !== p.tittel && v.nytt : forsteSetning(p.beskrivelse, 260)) && <p className="reg-ingress">{v ? v.nytt : forsteSetning(p.beskrivelse, 260)}</p>}
        <div className="element-detaljer">
          {visDep && dep && <a className="dempet" href={`#regjering/etater/${dep.nokkel}`}>{dep.rent}</a>}
          {p.kategori && <span className="dempet">{katNavn(p.kategori)}</span>}
          {!p.nyhet && p.type !== 'Presseinvitasjon' && /^\d+$/.test(p.id) && <FolgKnapp art="regjering" nr={p.id} />}
          {andre.length > 0 && <button className="lenkeknapp liten" aria-expanded={apen} onClick={() => setApen(!apen)}>{apen ? 'Skjul' : `${andre.length} publisering${andre.length > 1 ? 'er' : ''} til om samme sak`}</button>}
        </div>
        {apen && <ul className="enkel-liste liten-tekst">{andre.map((q) => <li key={q.id}><span className="dempet">{pubType(q)}, {datoKort(q.dato)}:</span> <a href={q.url} target="_blank" rel="noreferrer">{q.tittel}</a></li>)}</ul>}
      </div>
    </li>
  );
}

/**
 * Bilde ved en publisering: portrettet av statsråden i departementet som publiserte (regjeringen.no sine egne
 * illustrasjonsbilder kan ikke hentes automatisk). Ellers regjeringens logo.
 */
function PubBilde({ dep, personer }: { dep?: Dep; personer: { navn: string; bilde?: string; statsraad?: boolean; rolle: string; departement?: string }[] }) {
  const sr = dep && personer.find((x) => (dep.kort === 'SMK' ? /^statsminister$/i.test(x.rolle) : x.statsraad && (x.departement || '').startsWith(dep.rent)) && x.bilde);
  // eslint-disable-next-line @next/next/no-img-element
  return sr ? <img className="reg-pub-bilde" src={`/ledelse/${sr.bilde}`} alt="" title={`${sr.navn}, ${dep!.rent}`} width={56} height={70} loading="lazy" />
    // eslint-disable-next-line @next/next/no-img-element
    : <img className="reg-pub-bilde reg-pub-bilde--logo" src="/ledelse/regjeringen-logo.png" alt="" width={56} height={70} loading="lazy" />;
}

export function PubListe({ grupper: g, side = 25, tom = 'Ingen treff.', visGrunn = true, visDep = true, medBilde = false }: { grupper: Gruppe[]; side?: number; tom?: string; visGrunn?: boolean; visDep?: boolean; medBilde?: boolean }) {
  const [antall, setAntall] = useState(side);
  if (!g.length) return <p className="tomt">{tom}</p>;
  return (
    <>
      <ul className="elementer">{g.slice(0, antall).map((x) => <PubRad key={x.hoved.id} p={x.hoved} andre={x.andre} visGrunn={visGrunn} visDep={visDep} medBilde={medBilde} />)}</ul>
      {antall < g.length && <button className="knapp knapp-lys vis-flere" onClick={() => setAntall(antall + side * 2)}>Vis flere ({g.length - antall} igjen)</button>}
    </>
  );
}

export function Laster({ feil, laster, tekst }: { feil?: string; laster: boolean; tekst?: string }) {
  if (feil) return <p className="advarsel">Feil ved datainnhenting: {feil}</p>;
  if (laster) return <p className="laster"><span className="spinner" /> {tekst || 'Henter data …'}</p>;
  return null;
}
