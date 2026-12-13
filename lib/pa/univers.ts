// Selskapsuniverset i WA Public Affairs (data/pa/marked.json, bygget av scripts/pa-selskaper.mjs fra Enhetsregisteret
// og Regnskapsregisteret). Dette er et markedsregister, ikke en salgsliste: at et selskap finnes her gjør det ikke til
// prospekt. Organisasjonsnummer er felles nøkkel mot CRM-ene, radaren og de andre dashbordene.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import sektorCfg from '@/config/pa/radar-sektorer.json';

// Reserveklassifisering for virksomheter uten treff på næringskoden (se «reserve» i radar-sektorer.json)
const CFG = sektorCfg as unknown as { hovedsektorer: { id: string; under: string[] }[]; reserve?: { orgnr: Record<string, string>; nace: Record<string, string> } };
const HOVED_AV: Record<string, string> = Object.fromEntries(CFG.hovedsektorer.flatMap((h) => h.under.map((u) => [u, h.id])));
function reserveUnder(s: { orgnr: string; nace?: string }): string | undefined {
  const r = CFG.reserve; if (!r) return undefined;
  if (r.orgnr[s.orgnr]) return r.orgnr[s.orgnr];
  const p = Object.keys(r.nace).filter((k) => s.nace?.startsWith(k)).sort((a, b) => b.length - a.length)[0];
  return p ? r.nace[p] : undefined;
}

export interface Aar { aar: number; valuta: string; omsetning: number | null; driftsresultat: number | null; resultat: number | null }
export interface UniversSelskap {
  orgnr: string; navn: string; form?: string; nace?: string; naceTekst?: string; nace2?: string; instsektor?: string; ansatte: number | null;
  kommune?: string; fylke?: string; hjemmeside?: string; stiftet?: string; konsern?: boolean; formaal?: string;
  under: string[]; hoved: string[]; registre: string[];
  regnskap?: Aar[]; konsernRegnskap?: Aar[]; regnskapHentet?: string; omsetningNok: number | null; logo?: string;
  lisenser?: string[];
  /** Konsern: juridiske enheter med samme nettdomene som begge er registrert i konsern. Den største er konsernspiss
   *  i registeret; de andre peker på den og telles ikke i summene når spissen har konsernregnskap. */
  medlemAv?: string; medlemmer?: string[];
}

const SMÅ = new Set(['AS', 'ASA', 'SA', 'NUF', 'BA', 'DA', 'ANS', 'KS', 'SF', 'HF', 'RHF', 'IKS', 'KF', 'AB', 'AG', 'ASA.', 'II', 'III', 'IV']);
const SMÅORD = new Set(['og', 'i', 'for', 'av', 'på', 'til', 'med', 'de', 'der', 'den', 'det', 'of', 'and', 'the']);
/** Brønnøysund skriver navn med store bokstaver. «NORSK HYDRO ASA» → «Norsk Hydro ASA», «DNB BANK ASA» → «DNB Bank ASA». */
export function visNavn(n: string): string {
  if (!n || n !== n.toUpperCase()) return n;
  return n.split(/(\s+|-|\/)/).map((w, i) => {
    if (!/\p{L}/u.test(w)) return w;
    if (SMÅ.has(w)) return w;
    // Forkortelser uten vokaler (DNB, KLP, NHO) beholdes
    if (w.length <= 4 && !/[AEIOUYÆØÅ]/.test(w)) return w;
    const l = w.toLowerCase();
    if (i > 0 && SMÅORD.has(l)) return l;
    return l.charAt(0).toUpperCase() + l.slice(1);
  }).join('');
}

let CACHE: { tid: number; oppdatert?: string; liste: UniversSelskap[]; per: Map<string, UniversSelskap> } | null = null;
export function univers() {
  if (CACHE && Date.now() - CACHE.tid < 10 * 60_000) return CACHE;
  const fil = join(process.cwd(), 'data/pa/marked.json');
  let d: { oppdatert?: string; selskaper: UniversSelskap[] } = { selskaper: [] };
  try { if (existsSync(fil)) d = JSON.parse(readFileSync(fil, 'utf8')); } catch { /* tomt univers */ }
  const liste: UniversSelskap[] = d.selskaper.map((s) => {
    const u = !s.hoved?.length ? reserveUnder(s) : undefined;
    const kl = u && HOVED_AV[u] ? { under: [u], hoved: [HOVED_AV[u]] } : {};
    return { ...s, ...kl, navn: visNavn(s.navn), kommune: s.kommune ? visNavn(s.kommune) : s.kommune };
  });
  // Samme virksomhet gjennom flere juridiske enheter: grupperes på nettdomene når enhetene er i konsern
  const domene = (h?: string) => { if (!h) return ''; const d = h.toLowerCase().replace(/^https?:\/\//, '').replace(/^www\./, '').split(/[/?#]/)[0]; const del = d.split('.'); return del.length >= 2 ? del.slice(-2).join('.') : ''; };
  const grupper = new Map<string, UniversSelskap[]>();
  for (const s of liste) { const dm = domene(s.hjemmeside); if (dm && s.konsern) grupper.set(dm, [...(grupper.get(dm) || []), s]); }
  for (const g of grupper.values()) {
    if (g.length < 2) continue;
    g.sort((a, b) => (b.konsernRegnskap?.length ? 1 : 0) - (a.konsernRegnskap?.length ? 1 : 0) || (b.omsetningNok ?? -1) - (a.omsetningNok ?? -1) || (b.ansatte ?? 0) - (a.ansatte ?? 0));
    const [spiss, ...rest] = g;
    spiss.medlemmer = rest.map((x) => x.orgnr);
    for (const x of rest) x.medlemAv = spiss.orgnr;
  }
  CACHE = { tid: Date.now(), oppdatert: d.oppdatert, liste, per: new Map(liste.map((s) => [s.orgnr, s])) };
  return CACHE;
}
