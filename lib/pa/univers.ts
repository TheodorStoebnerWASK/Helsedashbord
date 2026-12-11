// Selskapsuniverset i WA Public Affairs (data/pa/marked.json, bygget av scripts/pa-selskaper.mjs fra Enhetsregisteret
// og Regnskapsregisteret). Dette er et markedsregister, ikke en salgsliste: at et selskap finnes her gjør det ikke til
// prospekt. Organisasjonsnummer er felles nøkkel mot CRM-ene, radaren og de andre dashbordene.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';

export interface Aar { aar: number; valuta: string; omsetning: number | null; driftsresultat: number | null; resultat: number | null }
export interface UniversSelskap {
  orgnr: string; navn: string; form?: string; nace?: string; naceTekst?: string; nace2?: string; instsektor?: string; ansatte: number | null;
  kommune?: string; fylke?: string; hjemmeside?: string; stiftet?: string; konsern?: boolean; formaal?: string;
  under: string[]; hoved: string[]; registre: string[];
  regnskap?: Aar[]; konsernRegnskap?: Aar[]; regnskapHentet?: string; omsetningNok: number | null; logo?: string;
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
  const liste = d.selskaper.map((s) => ({ ...s, navn: visNavn(s.navn), kommune: s.kommune ? visNavn(s.kommune) : s.kommune }));
  CACHE = { tid: Date.now(), oppdatert: d.oppdatert, liste, per: new Map(liste.map((s) => [s.orgnr, s])) };
  return CACHE;
}
