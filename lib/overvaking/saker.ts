// Fulgte saker: alt vi kan dokumentere om én politisk prosess. «Samme prosess» bygger bare på dokumenterte koblinger
// (Stortingets saks-id, sakene en høring gjelder, Stortingets relaterte saker og dokumentnumre som Prop. 12 L (2026–2027)
// eller NOU 2026: 3). Saker som bare handler om det samme temaet, vises for seg som tematisk relaterte.
import { hentStortingSak, type StortingSak } from '@/lib/stortingSak';
import { korpus, elementer, komiteNavn, personNavn, salen, depNavn } from './korpus';
import type { Dok, FulgtSak, SakArt } from './typer';
import { horingStatus } from '@/lib/horing';

export interface Lenke { tittel: string; url?: string; intern?: string; dato?: string; type?: string; status?: string; grunn?: string }
export interface SakDetalj {
  art: SakArt; ref: string; tittel: string; url?: string; intern?: string;
  status?: string; type?: string; komite?: string; departement?: string; saksordforere: string[]; henvisning?: string;
  /** Hendelser i saksgangen med dato, eldste først */
  hendelser: { dato: string; tekst: string; url?: string }[];
  /** Dokumenter i prosessen. nokkel brukes til å se hva som er nytt siden sist. */
  dokumenter: { nokkel: string; tekst: string; url?: string; dato?: string; type?: string }[];
  frister: { dato: string; tekst: string }[];
  vedtak?: string; anmodning?: boolean;
  sammeProsess: Lenke[]; tematisk: Lenke[];
  siste?: { dato?: string; tekst: string };
  merknad?: string;
}

// ---------- Dokumentnumre ----------
export function dokNr(tekst: string): string[] {
  const ut = new Set<string>();
  for (const m of tekst.matchAll(/NOU\s*(\d{4})\s*:\s*(\d{1,3})/gi)) ut.add(`NOU ${m[1]}: ${Number(m[2])}`);
  for (const m of tekst.matchAll(/Prop\.\s*(\d{1,3})\s*(LS|L|S)\s*\((\d{4})\s*[–-]\s*(\d{4})\)/gi)) ut.add(`Prop. ${Number(m[1])} ${m[2].toUpperCase()} (${m[3]}–${m[4]})`);
  for (const m of tekst.matchAll(/Meld\.\s*St\.\s*(\d{1,3})\s*\((\d{4})\s*[–-]\s*(\d{4})\)/gi)) ut.add(`Meld. St. ${Number(m[1])} (${m[2]}–${m[3]})`);
  return [...ut];
}

// Høringsfrist der den står i ingressen fra regjeringen.no («Høringsfristen er 1. mars 2027»)
const MND = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
export function horingsfrist(beskrivelse: string | undefined, publisert: string): string | null {
  const setn = (beskrivelse || '').split(/(?<=[.!?)])\s+(?=[A-ZÆØÅ(])/).filter((s) => /frist/i.test(s));
  const pubAar = Number(publisert.slice(0, 4));
  let funnet: string | null = null;
  for (const s of setn) {
    const kand: { i: number; iso: string }[] = [];
    for (const m of s.matchAll(/(\d{1,2})\.\s*(januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember)(?:\s+(\d{4}))?/gi)) {
      const mnd = MND.indexOf(m[2].toLowerCase()) + 1;
      let aar = m[3] ? Number(m[3]) : pubAar;
      if (!m[3] && `${aar}-${String(mnd).padStart(2, '0')}` < publisert.slice(0, 7)) aar++;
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

const dag = (s?: string) => (s || '').slice(0, 10);
const iDag = () => new Date().toISOString().slice(0, 10);
const lenke = (d: Dok, grunn?: string): Lenke => ({ tittel: d.tittel, url: d.url, intern: d.intern, dato: d.dato, type: d.typeNavn, grunn });
const ord = (t: string) => new Set(t.toLowerCase().split(/[^a-zæøå0-9]+/).filter((w) => w.length > 4).map((w) => w.slice(0, 7)));
function likhet(a: Set<string>, b: Set<string>) { let f = 0; for (const x of a) if (b.has(x)) f++; return f / Math.max(1, Math.min(a.size, b.size)); }

async function stortingSak(id: string): Promise<{ s?: StortingSak; feil?: string }> {
  try { return { s: await hentStortingSak(id) }; } catch (e) { return { feil: (e as Error).message }; }
}

/** Regjeringsdokumenter og Stortingets saker som har samme dokumentnummer. */
function perNr(): { reg: Map<string, Dok[]>; sak: Map<string, Dok> } {
  const reg = new Map<string, Dok[]>(), sak = new Map<string, Dok>();
  for (const d of korpus().dok) {
    if (d.kilde === 'regjeringen') for (const n of dokNr(`${d.tittel} ${d.ingress || ''}`)) reg.set(n, [...(reg.get(n) || []), d]);
    if (d.sakId) for (const n of dokNr(d.ingress || '')) sak.set(n, d);
  }
  return { reg, sak };
}
let nrCache: ReturnType<typeof perNr> | null = null;
const nr = () => (nrCache ??= perNr());

async function sakDetalj(ref: string): Promise<SakDetalj> {
  const id = Number(ref);
  const e = elementer().find((x) => x.id === `sak-${ref}`);
  const { s, feil } = await stortingSak(ref);
  const hendelser = (s?.steg || []).flatMap((st) => st.hendelser.filter((h) => h.dato).map((h) => ({ dato: h.dato!, tekst: `${h.navn}${h.dok ? `: ${h.dok}` : ''}`, url: h.url })));
  const sett = new Set<string>();
  const unik = hendelser.filter((h) => { const k = `${h.dato}|${h.tekst}`; if (sett.has(k)) return false; sett.add(k); return true; }).sort((a, b) => a.dato.localeCompare(b.dato));
  const dokumenter = (s?.dokumenter || []).filter((d) => d.tekst || d.url).map((d) => ({ nokkel: d.url || d.tekst!, tekst: d.tekst || d.url!, url: d.url, type: d.type }));
  for (const h of unik) if (h.url && !dokumenter.some((d) => d.nokkel === h.url)) dokumenter.push({ nokkel: h.url, tekst: h.tekst, url: h.url, type: undefined, ...{ dato: h.dato } });
  const frister: SakDetalj['frister'] = [];
  if (e?.frister?.horingsfrist) frister.push({ dato: e.frister.horingsfrist, tekst: 'Frist for høringsinnspill til komiteen' });
  if (e?.frister?.avgivelsesfrist) frister.push({ dato: e.frister.avgivelsesfrist, tekst: 'Frist for komiteens innstilling' });
  for (const k of salen().filter((x) => x.sakId === id)) frister.push({ dato: dag(k.dato), tekst: 'Behandling i Stortinget' });
  for (const h of unik) if (h.dato > iDag() && !frister.some((f) => f.dato === h.dato)) frister.push({ dato: h.dato, tekst: h.tekst });
  // Samme prosess: høringer om saken, Stortingets relaterte saker og regjeringens dokumenter med samme nummer
  const k = korpus();
  const samme: Lenke[] = [];
  for (const d of k.dok) if (d.saker?.includes(id)) samme.push(lenke(d, 'Høring i komiteen om saken'));
  for (const r of s?.relaterte || []) { const d = k.perId.get(`sak-${r.id}`); samme.push(d ? lenke(d, 'Relatert sak ifølge Stortinget') : { tittel: r.tittel || `Sak ${r.id}`, url: `https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${r.id}`, grunn: 'Relatert sak ifølge Stortinget' }); }
  for (const n of dokNr(e?.henvisning || s?.henvisning || '')) for (const d of nr().reg.get(n) || []) samme.push(lenke(d, `Samme dokumentnummer (${n})`));
  // Tematisk relatert: andre saker med flere av de samme emneordene fra Stortinget
  const emner = new Set(e?.emner || s?.emner || []);
  const tematisk = emner.size >= 2 ? k.dok.filter((d) => d.sakId && d.sakId !== id && (d.emneord || []).filter((x) => emner.has(x)).length >= Math.min(3, emner.size))
    .slice(0, 6).map((d) => lenke(d, `Felles emneord: ${(d.emneord || []).filter((x) => emner.has(x)).slice(0, 3).join(', ')}`)) : [];
  const vedtak = s?.kortvedtak || s?.vedtak;
  const siste = unik.filter((h) => h.dato <= iDag()).at(-1);
  return {
    art: 'sak', ref, tittel: e?.tittel || s?.korttittel || `Sak ${ref}`, url: e?.url || `https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${ref}`, intern: `#stortinget/saker/sak-${ref}`,
    status: e?.status || (s?.ferdig ? 'Behandlet' : s?.status), type: e?.dokType, komite: komiteNavn(e?.komite), saksordforere: (e?.saksordforere || []).map(personNavn),
    henvisning: e?.henvisning || s?.henvisning, hendelser: unik, dokumenter, frister: frister.sort((a, b) => a.dato.localeCompare(b.dato)),
    vedtak: vedtak ? vedtak.slice(0, 900) : undefined, anmodning: /ber regjeringen/i.test(`${s?.vedtak || ''} ${s?.kortvedtak || ''}`),
    sammeProsess: dedup(samme), tematisk, siste: siste ? { dato: siste.dato, tekst: siste.tekst } : undefined,
    merknad: feil ? `Saksgangen kunne ikke hentes fra Stortinget akkurat nå (${feil}). Viser det vi har lagret.` : undefined,
  };
}

async function horingDetalj(ref: string): Promise<SakDetalj> {
  const e = elementer().find((x) => x.id === `horing-${ref}`);
  const saker = e?.saker || [];
  // En komitéhøring er et steg i saken den gjelder: dokumentene og hendelsene hentes fra saken
  const sak = saker.length === 1 ? await sakDetalj(String(saker[0])) : null;
  const frister: SakDetalj['frister'] = [];
  if (e?.frist) frister.push({ dato: dag(e.frist), tekst: e.skriftlig ? 'Frist for skriftlige innspill' : 'Frist for påmelding og innspill' });
  for (const t of e?.tider || []) if (t.sted && t.sted !== 'skriftlig') frister.push({ dato: dag(t.tid), tekst: `Muntlig høring (${t.sted})` });
  const k = korpus();
  return {
    art: 'horing', ref, tittel: e?.tittel || `Høring ${ref}`, url: e?.url, intern: saker[0] ? `#stortinget/saker/sak-${saker[0]}` : undefined,
    status: e ? horingStatus(e) : undefined, type: 'Komitéhøring', komite: komiteNavn(e?.komite), saksordforere: sak?.saksordforere || [], henvisning: sak?.henvisning,
    hendelser: sak?.hendelser || [], dokumenter: sak?.dokumenter || [], frister: [...frister, ...(sak?.frister || [])].filter((f, i, a) => a.findIndex((g) => g.dato === f.dato) === i).sort((a, b) => a.dato.localeCompare(b.dato)),
    vedtak: sak?.vedtak, sammeProsess: dedup(saker.map((id) => { const d = k.perId.get(`sak-${id}`); return d ? lenke(d, 'Saken høringen gjelder') : { tittel: `Sak ${id}`, url: `https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${id}`, grunn: 'Saken høringen gjelder' }; }).concat(sak?.sammeProsess || [])),
    tematisk: sak?.tematisk || [], siste: sak?.siste, merknad: sak?.merknad,
  };
}

async function regjeringDetalj(ref: string): Promise<SakDetalj> {
  const k = korpus();
  const d = k.perId.get(`regjering-${ref}`);
  if (!d) return { art: 'regjering', ref, tittel: 'Dokumentet finnes ikke lenger i datagrunnlaget', saksordforere: [], hendelser: [], dokumenter: [], frister: [], sammeProsess: [], tematisk: [] };
  const egne = dokNr(d.tittel);
  const alle = dokNr(`${d.tittel} ${d.ingress || ''}`);
  const samme: Lenke[] = [];
  const dokumenter: SakDetalj['dokumenter'] = [{ nokkel: d.url, tekst: d.tittel, url: d.url, dato: dag(d.dato), type: d.typeNavn }];
  const hendelser: SakDetalj['hendelser'] = [{ dato: dag(d.dato), tekst: `${d.typeNavn} publisert`, url: d.url }];
  const sett = new Set([d.id]);
  for (const n of alle) for (const q of nr().reg.get(n) || []) {
    if (sett.has(q.id)) continue;
    sett.add(q.id);
    samme.push(lenke(q, `Samme dokumentnummer (${n})`));
    dokumenter.push({ nokkel: q.url, tekst: q.tittel, url: q.url, dato: dag(q.dato), type: q.typeNavn });
    hendelser.push({ dato: dag(q.dato), tekst: `${q.typeNavn}: ${q.tittel}`, url: q.url });
  }
  // Stortingets behandling av proposisjonen eller meldingen
  let status = d.typer.includes('horing') ? 'Høring' : d.typeNavn;
  const nrSt = [...egne, ...samme.flatMap((l) => dokNr(l.tittel))];
  let komite: string | undefined, ordforere: string[] = [];
  for (const n of nrSt) {
    const s = nr().sak.get(n);
    if (!s || sett.has(s.id)) continue;
    sett.add(s.id);
    const e = elementer().find((x) => x.id === s.id);
    samme.push({ ...lenke(s, `Stortingets behandling av ${n}`), status: e?.status });
    status = `Stortinget: ${(e?.status || 'til behandling').toLowerCase()}`;
    komite = komiteNavn(e?.komite);
    ordforere = (e?.saksordforere || []).map(personNavn);
    hendelser.push({ dato: dag(s.dato), tekst: `Stortinget: ${e?.status || 'registrert'}`, url: s.url });
  }
  const frister: SakDetalj['frister'] = [];
  const hf = d.typer.includes('horing') ? horingsfrist(d.ingress, d.dato) : null;
  if (hf) frister.push({ dato: hf, tekst: 'Høringsfrist' });
  for (const l of samme) { const q = k.perId.get(korpusId(l)); if (q?.typer.includes('horing')) { const f = horingsfrist(q.ingress, q.dato); if (f) frister.push({ dato: f, tekst: 'Høringsfrist' }); } }
  const ordD = ord(d.tittel);
  const tematisk = k.dok.filter((q) => q.kilde === 'regjeringen' && !sett.has(q.id) && q.kat && q.kat === d.kat && !q.typer.includes('pressemelding') && likhet(ordD, ord(q.tittel)) >= 0.5)
    .slice(0, 6).map((q) => lenke(q, 'Lignende tittel og samme politikkområde'));
  hendelser.sort((a, b) => a.dato.localeCompare(b.dato));
  const siste = hendelser.filter((h) => h.dato <= iDag()).at(-1);
  return {
    art: 'regjering', ref, tittel: d.tittel, url: d.url, status, type: d.typeNavn, departement: depNavn(d.dep), komite, saksordforere: ordforere,
    henvisning: egne.join(', ') || undefined, hendelser, dokumenter, frister: frister.filter((f, i, a) => a.findIndex((g) => g.dato === f.dato) === i).sort((a, b) => a.dato.localeCompare(b.dato)),
    sammeProsess: dedup(samme), tematisk, siste: siste ? { dato: siste.dato, tekst: siste.tekst } : undefined,
    merknad: hf || !d.typer.includes('horing') ? undefined : 'Høringsfristen står ikke i ingressen vi har fra regjeringen.no. Se høringssiden for fristen.',
  };
}
const korpusId = (l: Lenke) => korpus().dok.find((d) => d.url === l.url)?.id || '';
function dedup(l: Lenke[]) { const s = new Set<string>(); return l.filter((x) => { const k = x.url || x.intern || x.tittel; if (s.has(k)) return false; s.add(k); return true; }); }

export async function detalj(f: Pick<FulgtSak, 'art' | 'ref'>): Promise<SakDetalj> {
  return f.art === 'sak' ? sakDetalj(f.ref) : f.art === 'horing' ? horingDetalj(f.ref) : regjeringDetalj(f.ref);
}

/** Grunnlaget for en ny fulgt sak: tittel og adresse ut fra id-en. Null hvis saken ikke finnes. */
export function finnSak(art: SakArt, ref: string): { tittel: string; url?: string } | null {
  if (!/^\d{1,12}$/.test(ref)) return null;
  const d = korpus().perId.get(art === 'sak' ? `sak-${ref}` : art === 'horing' ? `horing-${ref}` : `regjering-${ref}`);
  if (d) return { tittel: d.tittel, url: d.url };
  return art === 'sak' ? { tittel: `Sak ${ref}`, url: `https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${ref}` } : null;
}
