// Selskapsuniverset i WA Public Affairs (data/pa/marked.json, bygget av scripts/pa-selskaper.mjs fra Enhetsregisteret
// og Regnskapsregisteret). Dette er et markedsregister, ikke en salgsliste: at et selskap finnes her gjør det ikke til
// prospekt. Organisasjonsnummer er felles nøkkel mot CRM-ene, radaren og de andre dashbordene.
import { readFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import sektorCfg from '@/config/pa/radar-sektorer.json';
import registerCfg from '@/config/pa/selskapsregister.json';

// Intern styring av registeret (config/pa/selskapsregister.json): om virksomheten kan inngå i salgsarbeidet,
// dokumenterte konsernkoblinger og sektorplassering der næringskoden gir feil bilde
const REG = registerCfg as unknown as {
  salg: { orgnr: string; salg: boolean; grunn: string }[];
  konsern: { orgnr: string; spiss: string; juridiskMor?: string; salgsinngang?: string; grunnlag: string; kilde?: string }[];
  sektor: { orgnr: string; under: string[]; grunn: string }[];
  alias: { orgnr: string; alias: string[] }[];
};
const ALIAS_REG = new Map(REG.alias.map((x) => [x.orgnr, x.alias]));
const SALG_REG = new Map(REG.salg.map((x) => [x.orgnr, x]));
const SEKTOR_REG = new Map(REG.sektor.map((x) => [x.orgnr, x]));
/** Standardregler når virksomheten ikke er vurdert enkeltvis. Organisasjonsform, omsetning og ansatte avgjør ikke alene. */
function salgFor(s: { orgnr: string; nace?: string; form?: string; navn: string }): { salg: boolean; grunn?: string } {
  const r = SALG_REG.get(s.orgnr);
  if (r) return { salg: r.salg, grunn: r.grunn };
  const n = s.nace || '';
  if (n.startsWith('84')) return { salg: false, grunn: 'Offentlig myndighet' };
  if (n.startsWith('94.2')) return { salg: false, grunn: 'Fagforening eller arbeidstakerorganisasjon' };
  if (n.startsWith('73.1') && !SEKTOR_REG.has(s.orgnr)) return { salg: false, grunn: 'Kommunikasjons- eller reklamebyrå (konkurrent)' };
  if (n.startsWith('93.1') && s.form === 'FLI') return { salg: false, grunn: 'Idrettslag eller lokal klubb' };
  if (n.startsWith('01.6') && s.form === 'SA' && /avl[øo]y?s|landbrukst[je]*enest/i.test(s.navn)) return { salg: false, grunn: 'Lokalt avløserlag' };
  if (n.startsWith('85.1') && /barnehage(?:\s|$)/iu.test(s.navn)) return { salg: false, grunn: 'Enkeltbarnehage; salgsinngangen er kjeden eller barnehageorganisasjonen' };
  if ((n.startsWith('85.2') || n.startsWith('85.3')) && ['STI', 'FLI', 'ANNA', 'SA'].includes(s.form || '')) return { salg: false, grunn: 'Enkeltskole; rammevilkårene følges via skoleorganisasjonene' };
  if (n.startsWith('78') && s.form === 'NUF') return { salg: false, grunn: 'Utenlandsk bemanningsenhet uten selvstendig norsk beslutningsmandat' };
  if (/studentsamskipnad/i.test(s.navn)) return { salg: false, grunn: 'Forvaltningsnær institusjon (studentsamskipnad)' };
  return { salg: true };
}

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
  regnskap?: Aar[]; konsernRegnskap?: Aar[]; regnskapHentet?: string; regnskapUstottet?: string; omsetningNok: number | null; logo?: string;
  lisenser?: string[];
  /** Registreringer i offentlige sektorregistre (Nkoms datasenteroperatører m.fl.): dokumentert regulatorisk eksponering */
  sektorregistre?: string[];
  /** Hvordan hovedsektoren er satt når den ikke kommer fra næringskoden: «formål» eller «reserve» */
  sektorKilde?: string;
  /** Dokumentert konsernkobling (selskapsregisteret): medlemAv er konsernspissen. Bare disse slår sammen salgsarbeidet
   *  (ett selskap per konsern i pitchlisten). */
  medlemAv?: string; medlemmer?: string[];
  /** Juridisk morselskap og felles salgsinngang når de er dokumentert og skiller seg fra konsernspissen */
  juridiskMor?: string; salgsinngang?: string;
  /** Ubekreftet konsernkobling (samme nettdomene eller samme særpregede navn, begge i konsern). Brukes bare for å unngå
   *  dobbelttelling i summer og vises som forslag. Slår ikke sammen salgsarbeid. */
  muligDelAv?: string;
  /** Internt: om virksomheten kan inngå i salgsarbeidet. false = bare politisk aktør (analyse, interessentkart, høringer). */
  salg: boolean; salgGrunn?: string;
  /** Grunnlaget for en konsernkobling fra selskapsregisteret */
  konsernGrunnlag?: string;
  /** Merkevarer, produktnavn og tidligere navn (selskapsregisteret). Brukes i søk og navnetreff. */
  alias?: string[];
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
const GENERISKE_ORD = new Set(['norsk', 'norske', 'norges', 'nordic', 'norway', 'norge', 'nord', 'stiftelsen', 'selskapet', 'gruppen', 'group', 'holding', 'international', 'scandinavian', 'skandinavisk', 'vest', 'øst', 'sør', 'midt', 'oslo', 'bergen', 'stavanger', 'trondheim', 'tromsø', 'statens', 'fylkes', 'felles', 'første', 'global', 'nasjonal', 'nasjonale', 'brødrene', 'eiendom', 'eiendomsselskap', 'service', 'consult', 'invest', 'energi', 'kraft', 'transport', 'bygg', 'entreprenør', 'atlantic', 'arctic', 'polar', 'nordisk', 'viking', 'ocean', 'coast', 'fjord', 'seafood', 'havbruk', 'fiskeri', 'marine', 'maritime', 'shipping', 'rederi', 'helse', 'medical', 'pharma', 'data', 'digital', 'teknikk', 'technology', 'solutions', 'partner', 'partners', 'capital', 'finans', 'forsikring', 'sparebank', 'sparebanken', 'landbruk', 'agro', 'food', 'mat', 'media', 'elektro', 'industri', 'industrier', 'produkter', 'systems', 'nordland', 'troms', 'finnmark', 'rogaland', 'agder', 'innlandet', 'viken', 'vestland', 'hordaland', 'møre', 'trøndelag', 'akershus', 'buskerud', 'østfold', 'vestfold', 'telemark', 'hedmark', 'oppland', 'advokatfirmaet', 'advokatfirma', 'studentsamskipnaden', 'institutt', 'instituttet', 'baker', 'bakeri', 'hotelldrift', 'hotell', 'hotel', 'north', 'south', 'west', 'east', 'island', 'klinikk', 'tannlege', 'legesenter', 'barnehage', 'skole', 'stiftelse', 'kommunale', 'interkommunalt', 'sykehus', 'senter', 'revisjon', 'regnskap', 'eiendomsmegler', 'megler', 'rørlegger', 'elektriker', 'maskin', 'auto', 'bil', 'båt', 'fisk', 'laks', 'salmon', 'sea', 'blue', 'green', 'nova', 'nordre', 'søndre', 'øvre', 'nedre', 'store', 'lille', 'nye', 'gamle', 'aker', 'hovedorganisasjonen', 'kpmg']);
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
    // Vakt og sikkerhetstjenester (næring 80) er skilt fra forsvarsindustrien
    if ((s.nace || '').startsWith('80') && s.under?.includes('forsvar')) {
      const under = ['vakt', ...s.under.filter((x) => x !== 'forsvar' && x !== 'vakt')];
      kl = { ...kl, under: kl.under ? ['vakt', ...kl.under.filter((x) => x !== 'forsvar' && x !== 'vakt')] : under, hoved: kl.hoved || s.hoved };
    }
    const rs = SEKTOR_REG.get(s.orgnr);
    if (rs) {
      const under = [...rs.under, ...(kl.under || s.under || []).filter((x) => !rs.under.includes(x) && !['radgivning', 'forskning', 'bygg'].includes(x))];
      kl = { under, hoved: [...new Set(under.map((x) => HOVED_AV[x]).filter(Boolean))], sektorKilde: 'register' };
    }
    const sg = salgFor(s);
    return { ...s, ...kl, navn: visNavn(s.navn), kommune: s.kommune ? visNavn(s.kommune) : s.kommune, salg: sg.salg, salgGrunn: sg.grunn, alias: ALIAS_REG.get(s.orgnr) };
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
    for (const x of rest) x.muligDelAv = spiss.orgnr;
  }
  // Samme konsern under flere navn («Mowi ASA», «Mowi Markets Norway AS», «Mowi Feed AS»): selskapene med samme
  // særpregede førsteord samles under konsernspissen, slik at listene viser ett morselskap. Spissen er den med
  // konsernregnskap (størst konsernomsetning), ellers den som heter bare «<navn> AS/ASA». Datterselskapene telles ikke
  // i summene når spissen har konsernregnskap, og vises bare når man ber om alle selskaper i konsern eller søker.
  const perOrg = new Map(liste.map((s) => [s.orgnr, s]));
  const ord1 = (n: string) => { const w = n.toLowerCase().replace(/[^\p{L}\p{N}\s-]/gu, '').split(/\s+/)[0] || ''; return w.length >= 4 && !GENERISKE_ORD.has(w) ? w : ''; };
  const konsernOms = (s: UniversSelskap) => s.konsernRegnskap?.[0]?.omsetning ?? -1;
  const familie = new Map<string, UniversSelskap>();
  const kandidater = liste.filter((s) => ord1(s.navn) && (s.konsernRegnskap?.length || /^\S+\s+(?:AS|ASA)$/iu.test(s.navn.trim())))
    .sort((a, b) => Number(!!b.konsernRegnskap?.length) - Number(!!a.konsernRegnskap?.length) || konsernOms(b) - konsernOms(a) || (b.omsetningNok ?? -1) - (a.omsetningNok ?? -1));
  for (const s of kandidater) { const w = ord1(s.navn); if (!familie.has(w)) familie.set(w, s); }
  const bart = (n: string) => /^\S+\s+(?:AS|ASA)$/iu.test(n.trim());
  for (const s of liste) {
    const f = familie.get(ord1(s.navn));
    if (!f || f === s) continue;
    // Samvirker (SA) er selvstendige, selv om navnet er felles («Coop Øst SA»)
    if (s.form === 'SA' || f.form === 'SA') continue;
    // Samme hovedsektor, eller et datterselskap i konsern under et morselskap som heter bare «Mowi ASA» og har konsernregnskap
    const samme = f.hoved[0] === s.hoved[0];
    if (!samme && !(s.konsern && f.konsernRegnskap?.length && bart(f.navn))) continue;
    s.muligDelAv = f.orgnr;
  }
  // Dokumenterte konsernkoblinger fra selskapsregisteret (årsrapport, konsernregnskap eller eierdokument)
  for (const k of REG.konsern) {
    const x = perOrg.get(k.orgnr); if (!x || !perOrg.has(k.spiss) || k.spiss === k.orgnr) continue;
    x.medlemAv = k.spiss; x.konsernGrunnlag = k.grunnlag; delete x.muligDelAv;
    if (k.juridiskMor && k.juridiskMor !== k.spiss) x.juridiskMor = k.juridiskMor;
    if (k.salgsinngang && k.salgsinngang !== k.spiss) x.salgsinngang = k.salgsinngang;
  }
  // Kjeder (datter av et selskap som selv er datter) peker til øverste spiss; medlemslistene bygges på nytt.
  // Ubekreftede koblinger følger dokumenterte koblinger oppover, men aldri omvendt.
  const rot = (s: UniversSelskap, n = 0): UniversSelskap => (s.medlemAv && n < 5 && perOrg.get(s.medlemAv) && perOrg.get(s.medlemAv) !== s ? rot(perOrg.get(s.medlemAv)!, n + 1) : s);
  const rotMulig = (s: UniversSelskap, n = 0): UniversSelskap => { const m = s.medlemAv || s.muligDelAv; const p = m ? perOrg.get(m) : undefined; return p && p !== s && n < 5 ? rotMulig(p, n + 1) : s; };
  for (const s of liste) { delete s.medlemmer; }
  for (const s of liste) { if (!s.medlemAv) continue; const r = rot(s); if (r === s) { delete s.medlemAv; continue; } s.medlemAv = r.orgnr; (r.medlemmer ||= []).push(s.orgnr); }
  for (const s of liste) { if (!s.muligDelAv) continue; const r = rotMulig(s); if (r === s || s.medlemAv === r.orgnr) delete s.muligDelAv; else s.muligDelAv = r.orgnr; }
  // Logo arves fra morselskapet og innen samme nettdomene
  for (const g of grupper.values()) { const l = g.find((x) => x.logo)?.logo; if (l) for (const x of g) if (!x.logo) x.logo = l; }
  for (const s of liste) if (!s.logo && s.medlemAv) s.logo = perOrg.get(s.medlemAv)?.logo;
  CACHE = { tid: Date.now(), oppdatert: d.oppdatert, liste, per: perOrg };
  return CACHE;
}
