// Selskapene radaren kan koble signaler til. Ingen nytt selskapsregister: listen settes sammen av de eksisterende
// registrene (Marked i WA Helse, selskapslistene i WA Maritim og WA Kritisk, selskaper teamet har lagt til og CRM-et),
// med organisasjonsnummer som nøkkel. Eksponeringsprofilen (radarens tillegg) ligger privat i Blob og kan rettes manuelt.
import helseMarked from '@/data/marked.json';
import maritimCfg from '@/config/maritim/selskaper.json';
import kritiskCfg from '@/config/kritisk/selskaper.json';
import maritimTall from '@/data/maritim/marked.json';
import kritiskTall from '@/data/kritisk/marked.json';
import { lesKunder, kunderAktivert, type KundeSektor } from '@/lib/kundeLager';
import { lesEkstra, type EkstraSektor } from '@/lib/markedEkstra';
import type { KundeInfo, Selskap } from '@/lib/types';
import { bransjerForNace, type Profil, type RadarSelskap } from './typer';
import { univers } from '@/lib/pa/univers';
import { underForNace } from './sektorer';

type CfgSelskap = { id: string; navn: string; orgnr?: string; om?: string };
type Tall = { selskaper: { id: string; orgnr?: string; bransje?: string; offisieltNavn?: string }[] };
const naceAv = (b?: string) => { const m = /^(\d{2}\.\d{1,3})\s*(.*)$/.exec(b || ''); return m ? { kode: m[1], tekst: b! } : null; };

/** De faste registrene (bygget inn ved publisering) */
function faste() {
  const ut = new Map<string, RadarSelskap>();
  const legg = (orgnr: string | undefined, navn: string, register: string, bransje?: string, formaal?: string) => {
    if (!orgnr || !/^\d{9}$/.test(orgnr)) return;
    const x = ut.get(orgnr) || { orgnr, navn, registre: [], nace: [], naceTekst: [], kunde: [], bransjer: [] };
    if (!x.registre.includes(register)) x.registre.push(register);
    const n = naceAv(bransje);
    if (n && !x.nace.includes(n.kode)) { x.nace.push(n.kode); x.naceTekst.push(n.tekst); }
    if (formaal && !x.formaal) x.formaal = formaal.slice(0, 400);
    ut.set(orgnr, x);
  };
  for (const s of (helseMarked as unknown as { selskaper: Selskap[] }).selskaper) legg(s.orgnr, s.navn, 'WA Helse', s.bransje, s.formaal);
  for (const [cfg, tall, navn] of [[maritimCfg, maritimTall, 'WA Maritim'], [kritiskCfg, kritiskTall, 'WA Kritisk infrastruktur']] as const) {
    const t = new Map((tall as unknown as Tall).selskaper.map((x) => [x.id, x]));
    for (const s of (cfg as unknown as { selskaper: CfgSelskap[] }).selskaper) legg(s.orgnr, s.navn, navn, t.get(s.id)?.bransje, s.om);
  }
  // Markedsregisteret i WA Public Affairs (bredt univers fra Brønnøysund). Bare navn og næring; ingen kundestatus.
  for (const s of univers().liste) {
    legg(s.orgnr, s.navn, 'Markedsregisteret', s.nace ? `${s.nace} ${s.naceTekst || ''}`.trim() : undefined, s.formaal);
    const x = ut.get(s.orgnr); if (x) { x.form = s.form; x.under = s.under; x.lisenser = s.sektorregistre?.length ? [...(s.lisenser || []), ...s.sektorregistre] : s.lisenser; x.ikkeSalg = s.salg === false || undefined; if (s.alias?.length) x.alias = s.alias; }
  }
  // Offentlige og administrative aktører (helseforetak, direktorater, kommuner) er med i de andre registrene, men er
  // ikke en del av markedsuniverset og skal aldri bli automatiske salgsmuligheter
  const iUnivers = new Set(univers().liste.map((s) => s.orgnr));
  for (const x of ut.values()) if (!iUnivers.has(x.orgnr) && erOffentlig(x.navn, x.nace)) x.offentlig = true;
  return ut;
}
/** Offentlig forvaltning ut fra navn og næringskode (for selskaper som ikke står i markedsregisteret) */
export const erOffentlig = (navn: string, nace: string[] = []) =>
  nace.some((k) => k.startsWith('84')) || /(?<![\p{L}])(?:R?HF|helseforetak|sykehuset?|universitetssykehus|kommune|fylkeskommune|direktorat(?:et)?|tilsynet|departement(?:et)?|etaten|statsforvalter(?:en)?|Statens [\p{L}]+|Nav)(?![\p{L}])/iu.test(navn) && !/apotek/i.test(navn);
let FASTE: Map<string, RadarSelskap> | null = null;
/** Nøkkel i CRM-et → org.nr. (WA Helse bruker org.nr. som nøkkel; Maritim og Kritisk bruker id fra selskapslisten) */
let NOKKEL: Map<string, string> | null = null;
function nøkler() {
  if (NOKKEL) return NOKKEL;
  NOKKEL = new Map();
  for (const s of (helseMarked as unknown as { selskaper: Selskap[] }).selskaper) if (s.orgnr) NOKKEL.set(`helse:${s.nokkel}`, s.orgnr);
  for (const s of (maritimCfg as unknown as { selskaper: CfgSelskap[] }).selskaper) if (s.orgnr) NOKKEL.set(`maritim:${s.id}`, s.orgnr);
  for (const s of (kritiskCfg as unknown as { selskaper: CfgSelskap[] }).selskaper) if (s.orgnr) NOKKEL.set(`kritisk:${s.id}`, s.orgnr);
  return NOKKEL;
}

export const SEKTORNAVN: Record<string, string> = { helse: 'WA Helse', maritim: 'WA Maritim', kritisk: 'WA Kritisk infrastruktur', pa: 'WA Public Affairs' };
const CRM: KundeSektor[] = ['helse', 'maritim', 'kritisk', 'pa'];

/** Alle selskaper med kundestatus og profil. Leser CRM og tilleggsselskaper fra Blob (privat). */
export async function alleSelskaper(profiler: Record<string, Profil>): Promise<RadarSelskap[]> {
  if (!FASTE) FASTE = faste();
  const ut = new Map<string, RadarSelskap>([...FASTE].map(([k, v]) => [k, { ...v, registre: [...v.registre], nace: [...v.nace], naceTekst: [...v.naceTekst], kunde: [] }]));
  const N = nøkler();
  if (kunderAktivert()) {
    // Selskaper teamet har lagt til i Marked i hvert dashbord
    const ekstra = await Promise.all((['helse', 'maritim', 'kritisk'] as EkstraSektor[]).map((s) => lesEkstra(s).catch(() => ({ data: {} as Record<string, Selskap> }))));
    ekstra.forEach((e, i) => {
      for (const s of Object.values(e.data)) {
        if (!s.orgnr) continue;
        const x = ut.get(s.orgnr) || { orgnr: s.orgnr, navn: s.navn, registre: [], nace: [], naceTekst: [], kunde: [], bransjer: [] };
        const reg = `${SEKTORNAVN[['helse', 'maritim', 'kritisk'][i]]} (lagt til)`;
        if (!x.registre.includes(reg)) x.registre.push(reg);
        const n = naceAv(s.bransje); if (n && !x.nace.includes(n.kode)) { x.nace.push(n.kode); x.naceTekst.push(n.tekst); }
        if (s.formaal && !x.formaal) x.formaal = s.formaal;
        ut.set(s.orgnr, x);
      }
    });
    // Kundestatus fra CRM-ene
    const kunder = await Promise.all(CRM.map((s) => lesKunder(s).catch(() => ({} as Record<string, KundeInfo>))));
    kunder.forEach((data, i) => {
      const sektor = CRM[i];
      for (const [nøkkel, k] of Object.entries(data)) {
        const orgnr = /^\d{9}$/.test(nøkkel) ? nøkkel : N.get(`${sektor}:${nøkkel}`);
        if (!orgnr || (!k.status && !k.fase && !k.ansvarlig)) continue;
        const x = ut.get(orgnr) || { orgnr, navn: k.navn || orgnr, registre: [], nace: [], naceTekst: [], kunde: [], bransjer: [] };
        x.kunde.push({ sektor, status: k.status, ansvarlig: k.ansvarlig });
        ut.set(orgnr, x);
      }
    });
  }
  // Profilene: radarens eget tillegg, og selskaper lagt til direkte i radaren (org.nr. fra Brønnøysund)
  for (const p of Object.values(profiler)) {
    const x = ut.get(p.orgnr) || { orgnr: p.orgnr, navn: p.navn || p.brreg?.navn || p.orgnr, registre: [], nace: [], naceTekst: [], kunde: [], bransjer: [] };
    if (p.lagtTil && !x.registre.includes('Radar (lagt til)')) x.registre.push('Radar (lagt til)');
    x.profil = p;
    for (const [i, k] of (p.brreg?.nace || []).entries()) if (!x.nace.includes(k)) { x.nace.push(k); x.naceTekst.push(p.brreg?.naceTekst?.[i] || k); }
    if (p.nace) for (const k of p.nace) if (!x.nace.includes(k)) { x.nace.push(k); x.naceTekst.push(k); }
    if (!x.formaal && p.brreg?.formaal) x.formaal = p.brreg.formaal;
    ut.set(p.orgnr, x);
  }
  for (const x of ut.values()) {
    x.bransjer = x.profil?.bransjer?.length ? x.profil.bransjer : bransjerForNace(x.nace);
    if (!x.under?.length) x.under = underForNace(x.nace);
    if (x.offentlig === undefined && !x.registre.includes('Markedsregisteret') && erOffentlig(x.navn, x.nace)) x.offentlig = true;
  }
  return [...ut.values()].sort((a, b) => a.navn.localeCompare(b.navn, 'nb'));
}

/* eslint-disable @typescript-eslint/no-explicit-any */
async function json(url: string) {
  const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000), cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`${new URL(url).host} svarte ${r.status}`);
  return r.json();
}

/** Næringskoder, formål og nøkkeltall fra Enhetsregisteret */
export async function hentBrreg(orgnr: string): Promise<Profil['brreg']> {
  const e = await json(`https://data.brreg.no/enhetsregisteret/api/enheter/${orgnr}`);
  if (!e) throw new Error('Fant ikke org.nr. i Brønnøysund');
  const koder = [e.naeringskode1, e.naeringskode2, e.naeringskode3].filter(Boolean);
  return {
    navn: e.navn, nace: koder.map((k: any) => k.kode), naceTekst: koder.map((k: any) => `${k.kode} ${k.beskrivelse}`),
    formaal: ((e.vedtektsfestetFormaal || e.aktivitet || []) as string[]).join(' ').replace(/\s+/g, ' ').trim().slice(0, 600) || undefined,
    ansatte: e.antallAnsatte ?? undefined, hjemmeside: e.hjemmeside || undefined, hentet: new Date().toISOString(),
  };
}

/** Konsesjoner og registreringer i Finanstilsynets virksomhetsregister (tom liste hvis selskapet ikke står der) */
export async function hentFinanstilsynet(orgnr: string): Promise<Profil['finanstilsynet']> {
  const sok = await json(`https://api.finanstilsynet.no/registry/v2/legal-entities/search?query=${orgnr}&pageSize=5`);
  const treff = ((sok?.legalEntities || []) as any[]).filter((e) => e.organisationNumber === orgnr);
  if (!treff.length) return { lisenser: [], hentet: new Date().toISOString() };
  const d = await json(`https://api.finanstilsynet.no/registry/v2/legal-entities?ids=${treff.map((t) => t.legalEntityId).join(',')}`);
  const lisenser = new Set<string>();
  for (const e of (d?.legalEntities || []) as any[]) for (const l of e.licences || []) {
    const navn = l.licenceType?.name?.norwegian; if (!navn) continue;
    lisenser.add(l.serviceProviderType && l.serviceProviderType !== 'Licensee' && l.licensedEntity?.legalEntityName ? `${navn} (${l.serviceProviderType === 'Agent' ? 'agent for' : 'for'} ${l.licensedEntity.legalEntityName})` : navn);
  }
  return { lisenser: [...lisenser].slice(0, 20), hentet: new Date().toISOString() };
}
