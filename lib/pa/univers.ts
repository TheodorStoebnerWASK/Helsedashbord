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

// Sektorplassering bygger ikke bare på næringskoden. For holdingselskaper, konsulent-, eiendoms- og agenturhandelskoder, som sier
// lite om hva virksomheten faktisk driver med, leses også formålet i Enhetsregisteret. Treffer formålet tydelig én
// sektor (minst to ulike sektorord), legges den sektoren først. Næringskoden beholdes som tilleggssektor.
const GENERISK_NACE = /^(64\.2|64\.3|70\.1|70\.2|74\.9|82\.|46\.9|68\.2)/;
const SEKTORORD = (sektorCfg as unknown as { sektorer: { id: string; ord: string[]; tverrgaende?: boolean }[] }).sektorer
  .filter((x) => !x.tverrgaende && HOVED_AV[x.id])
  .map((x) => ({ id: x.id, rx: new RegExp(`(?<![\\p{L}\\d])(?:${x.ord.join('|')})`, 'giu') }));
export function underFraFormaal(formaal?: string): string | undefined {
  if (!formaal || formaal.length < 20) return undefined;
  const treff = SEKTORORD.map((x) => ({ id: x.id, n: new Set((formaal.match(x.rx) || []).map((m) => m.toLowerCase())).size })).filter((x) => x.n >= 2).sort((a, b) => b.n - a.n);
  if (!treff.length || (treff[1] && treff[1].n === treff[0].n)) return undefined;
  return treff[0].id;
}

export interface Aar { aar: number; valuta: string; omsetning: number | null; driftsresultat: number | null; resultat: number | null }
export interface UniversSelskap {
  orgnr: string; navn: string; form?: string; nace?: string; naceTekst?: string; nace2?: string; instsektor?: string; ansatte: number | null;
  kommune?: string; fylke?: string; hjemmeside?: string; stiftet?: string; konsern?: boolean; formaal?: string;
  under: string[]; hoved: string[]; registre: string[];
  regnskap?: Aar[]; konsernRegnskap?: Aar[]; regnskapHentet?: string; omsetningNok: number | null; logo?: string;
  lisenser?: string[];
  /** Hvordan hovedsektoren er satt når den ikke kommer fra næringskoden: «formål» eller «reserve» */
  sektorKilde?: string;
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

// Førsteord som ikke sier noe om hvilken virksomhet det er
const GENERISKE_ORD = new Set(['norsk', 'norske', 'norges', 'nordic', 'norway', 'norge', 'nord', 'stiftelsen', 'selskapet', 'gruppen', 'group', 'holding', 'international', 'scandinavian', 'skandinavisk', 'vest', 'øst', 'sør', 'midt', 'oslo', 'bergen', 'stavanger', 'trondheim', 'tromsø', 'statens', 'fylkes', 'felles', 'første', 'global', 'nasjonal', 'nasjonale', 'brødrene', 'eiendom', 'eiendomsselskap', 'service', 'consult', 'invest', 'energi', 'kraft', 'transport', 'bygg', 'entreprenør']);
let CACHE: { tid: number; oppdatert?: string; liste: UniversSelskap[]; per: Map<string, UniversSelskap> } | null = null;
export function univers() {
  if (CACHE && Date.now() - CACHE.tid < 10 * 60_000) return CACHE;
  const fil = join(process.cwd(), 'data/pa/marked.json');
  let d: { oppdatert?: string; selskaper: UniversSelskap[] } = { selskaper: [] };
  try { if (existsSync(fil)) d = JSON.parse(readFileSync(fil, 'utf8')); } catch { /* tomt univers */ }
  const liste: UniversSelskap[] = d.selskaper.map((s) => {
    const u = !s.hoved?.length ? reserveUnder(s) : undefined;
    let kl: { under?: string[]; hoved?: string[]; sektorKilde?: string } = u && HOVED_AV[u] ? { under: [u], hoved: [HOVED_AV[u]], sektorKilde: 'reserve' } : {};
    if ((!s.hoved?.length && !u) || GENERISK_NACE.test(s.nace || '')) {
      const f = underFraFormaal(s.formaal);
      if (f && f !== s.under?.[0]) {
        const under = [f, ...(kl.under || s.under || []).filter((x) => x !== f)];
        kl = { under, hoved: [...new Set(under.map((x) => HOVED_AV[x]).filter(Boolean))], sektorKilde: 'formål' };
      }
    }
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
  // Logo arves innen samme virksomhet: fra morselskapet / samme nettdomene, og fra et selskap i samme konsern og
  // hovedsektor med samme særpregede førsteord i navnet («Mowi Markets Norway AS» får logoen til «Mowi ASA»)
  const perOrg = new Map(liste.map((s) => [s.orgnr, s]));
  for (const g of grupper.values()) { const l = g.find((x) => x.logo)?.logo; if (l) for (const x of g) if (!x.logo) x.logo = l; }
  for (const s of liste) if (!s.logo && s.medlemAv) s.logo = perOrg.get(s.medlemAv)?.logo;
  const ord1 = (n: string) => { const w = n.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').split(/\s+/)[0] || ''; return w.length >= 4 && !GENERISKE_ORD.has(w) ? w : ''; };
  const familie = new Map<string, UniversSelskap>();
  for (const s of [...liste].sort((a, b) => (b.omsetningNok ?? -1) - (a.omsetningNok ?? -1))) { const w = ord1(s.navn); if (w && (s.konsernRegnskap?.length || /^\S+\s+(?:AS|ASA)$/iu.test(s.navn.trim())) && !familie.has(w)) familie.set(w, s); }
  // Den største konsernspissen per navn er kilden; har den ingen logo, arves ingenting.
  // Kilden må være konsernspissen (konsernregnskap) eller hete bare «<navn> AS/ASA», ikke et søsterselskap med eget merke
  for (const s of liste) { if (s.logo) continue; const f = familie.get(ord1(s.navn)); if (f?.logo && (s.konsern || f.hoved[0] === s.hoved[0])) s.logo = f.logo; }
  CACHE = { tid: Date.now(), oppdatert: d.oppdatert, liste, per: perOrg };
  return CACHE;
}
