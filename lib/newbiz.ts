// Leser WA Helse sitt newbiz-ark (.xlsx) i nettleseren og gjør det om til pitchdata.
// Ingenting fra arket lagres i repoet; radene sendes rett til den private kundelagringen.
import JSZip from 'jszip';
import { rxAv } from './kundesignal';
import { finnTeam } from './team';
import type { PitchFase, Selskap } from './types';

export interface NewbizRad {
  sektor: string; selskap: string; kontaktperson?: string; kontaktinfo?: string;
  ansvarlig?: string; dato?: string; status?: string; kommentar?: string;
  /** Valgfrie kolonner: stilling, egen e-post- og telefonkolonne, og neste steg */
  rolle?: string; epost?: string; telefon?: string; nesteSteg?: string;
}

const attr = (tag: string, navn: string) => tag.match(new RegExp(`\\b${navn}="([^"]*)"`))?.[1];
const xmlTekst = (s: string) => s.replace(/<[^>]+>/g, '').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(Number(d)))
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
const kolonne = (ref: string) => ref.replace(/\d+/g, '').split('').reduce((a, c) => a * 26 + c.charCodeAt(0) - 64, 0) - 1;

/** Leser første ark (eller arket som heter noe med «newbiz») til en tabell av tekst og tall. */
export async function lesXlsx(fil: ArrayBuffer, arkRx = /newbiz/i): Promise<(string | number | null)[][]> {
  const zip = await JSZip.loadAsync(fil);
  const delte = [...((await zip.file('xl/sharedStrings.xml')?.async('string')) || '').matchAll(/<si>([\s\S]*?)<\/si>/g)].map((m) => xmlTekst(m[1]));
  const wb = (await zip.file('xl/workbook.xml')?.async('string')) || '';
  const rels = (await zip.file('xl/_rels/workbook.xml.rels')?.async('string')) || '';
  const ark = [...wb.matchAll(/<sheet\b[^>]*>/g)].map((m) => ({ navn: attr(m[0], 'name') || '', rid: attr(m[0], 'r:id') || '' }));
  const valgt = ark.find((a) => arkRx.test(a.navn)) || ark[0];
  const rel = [...rels.matchAll(/<Relationship\b[^>]*>/g)].map((m) => m[0]).find((r) => attr(r, 'Id') === valgt?.rid);
  const sti = 'xl/' + (attr(rel || '', 'Target') || 'worksheets/sheet1.xml').replace(/^\/?xl\//, '');
  const xml = (await zip.file(sti)?.async('string')) || '';
  const rader: (string | number | null)[][] = [];
  for (const r of xml.matchAll(/<row\b[^>]*>([\s\S]*?)<\/row>/g)) {
    const rad: (string | number | null)[] = [];
    for (const c of r[1].matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
      const t = attr(c[1], 't'), ref = attr(c[1], 'r') || '';
      const v = c[2]?.match(/<v>([\s\S]*?)<\/v>/)?.[1];
      const inl = c[2]?.match(/<is>([\s\S]*?)<\/is>/)?.[1];
      rad[kolonne(ref)] = t === 's' ? delte[Number(v)] ?? null : t === 'inlineStr' ? xmlTekst(inl || '') : t === 'str' ? xmlTekst(v || '') : v != null && v !== '' ? Number(v) : null;
    }
    rader.push(Array.from(rad, (x) => x ?? null));
  }
  return rader;
}

const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
/** Excel-dato (tall) eller fritekst som «10.11.26» / «15,09.26» til YYYY-MM-DD. */
export function lesDato(v: string | number | null | undefined): string | undefined {
  if (v == null || v === '') return undefined;
  if (typeof v === 'number') return v > 20000 && v < 80000 ? iso(new Date(Math.round((v - 25569) * 864e5) + 12 * 36e5)) : undefined;
  const m = v.match(/(\d{1,2})\D+(\d{1,2})\D*(\d{2,4})?/);
  if (!m) return undefined;
  const aar = m[3] ? (m[3].length === 2 ? 2000 + Number(m[3]) : Number(m[3])) : new Date().getFullYear();
  const d = new Date(aar, Number(m[2]) - 1, Number(m[1]));
  return isNaN(d.getTime()) ? undefined : iso(d);
}

/** Finner radene under overskriftsraden (Sektor, Selskap, Kontaktperson …). */
export function newbizRader(tabell: (string | number | null)[][]): NewbizRad[] {
  const h = tabell.findIndex((r) => r.some((c) => /^selskap$/i.test(String(c || '').trim())) && r.some((c) => /ansvarlig/i.test(String(c || ''))));
  if (h < 0) throw new Error('Fant ikke overskriftsraden med «Selskap» og «Ansvarlig i WA».');
  const hode = tabell[h].map((c) => String(c || '').toLowerCase());
  const k = (rx: RegExp) => hode.findIndex((c) => rx.test(c));
  const kol = { sektor: k(/^(sektor|segment)/), selskap: k(/^selskap/), person: k(/kontaktperson/), info: k(/kontaktinfo|telefon|e-?post/), ansvarlig: k(/ansvarlig/), dato: k(/dato/), status: k(/^(kunde)?status/), kommentar: k(/kommentar/),
    rolle: k(/^(stilling|rolle)/), epost: k(/^e-?post/), telefon: k(/^(telefon|mobil)/), neste: k(/^neste steg/) };
  const t = (r: (string | number | null)[], i: number) => (i >= 0 && r[i] != null ? String(r[i]).trim() : '') || undefined;
  return tabell.slice(h + 1).map((r) => ({
    sektor: t(r, kol.sektor) || '', selskap: t(r, kol.selskap) || '', kontaktperson: t(r, kol.person), kontaktinfo: t(r, kol.info),
    ansvarlig: t(r, kol.ansvarlig), dato: kol.dato >= 0 ? lesDato(r[kol.dato]) : undefined, status: t(r, kol.status), kommentar: t(r, kol.kommentar),
    rolle: t(r, kol.rolle), epost: t(r, kol.epost), telefon: t(r, kol.telefon), nesteSteg: t(r, kol.neste),
  })).filter((r) => r.selskap).flatMap(delKontakter);
}

const EPOST = /^[^\s@;,]+@[^\s@;,]+\.[a-z]{2,}$/i;
const TELEFON = /^[+\d\s()-]{8,}$/;
/**
 * Salgslister med flere kontaktpersoner i samme celle («Ola Nordmann; Kari Nordmann») blir én rad per person.
 * E-post og telefon knyttes bare til en person når det er entydig; ellers legges de i kommentaren så ingenting går tapt.
 */
function delKontakter(r: NewbizRad): NewbizRad[] {
  const personer = (r.kontaktperson || '').split(/\s*;\s*/).filter(Boolean);
  const entydig = personer.length <= 1;
  const epost = r.epost && entydig && EPOST.test(r.epost) ? r.epost : undefined;
  const telefon = r.telefon && entydig && TELEFON.test(r.telefon) ? r.telefon : undefined;
  const rest = [r.epost && !epost ? `E-post: ${r.epost}` : '', r.telefon && !telefon ? `Telefon: ${r.telefon}` : ''].filter(Boolean).join(' · ');
  const kommentar = rest && !(r.kommentar || '').includes(rest) ? [r.kommentar, rest].filter(Boolean).join(' · ') : r.kommentar;
  const info = r.kontaktinfo && (r.kontaktinfo === r.epost || r.kontaktinfo === r.telefon) ? undefined : r.kontaktinfo;
  if (personer.length <= 1) return [{ ...r, epost, telefon, kontaktinfo: info, kommentar }];
  return personer.map((p, i) => ({ ...r, kontaktperson: p, epost: undefined, telefon: undefined, kontaktinfo: undefined, rolle: undefined,
    ...(i ? { kommentar: undefined, nesteSteg: undefined } : { kommentar }) }));
}

const norm = (s: string) => s.toLowerCase().replace(/ö/g, 'ø').replace(/ä/g, 'æ').replace(/\(.*?\)/g, ' ').replace(/[^a-z0-9æøåäöü]+/g, ' ')
  .replace(/\b(as|asa|nuf|norge|norway|nordic|nordics|scandinavia|group|gruppen|pharma|pharmaceuticals|healthcare|health|helse|ab|a s)\b/g, ' ').replace(/\s+/g, ' ').trim();
export const egenNokkel = (navn: string) => 'egen-' + navn.toLowerCase().normalize('NFKD').replace(/[^\w]+/g, '-').replace(/^-|-$/g, '').slice(0, 50);

/** Kobler et navn fra arket til et selskap i Marked-listen. */
export function finnSelskap(navn: string, selskaper: Selskap[]): Selskap | undefined {
  const n = norm(navn);
  if (!n) return undefined;
  const lik = selskaper.find((s) => norm(s.navn) === n || (s.offisieltNavn && norm(s.offisieltNavn) === n));
  if (lik) return lik;
  const treff = selskaper.filter((s) => rxAv(s.match)?.test(navn) || rxAv(s.match)?.test(navn.replace(/ø/gi, 'ö')));
  if (treff.length) return treff.sort((a, b) => a.navn.length - b.navn.length)[0];
  return selskaper.find((s) => norm(s.navn).startsWith(n + ' ') || n.startsWith(norm(s.navn) + ' '));
}

export function tilFase(r: NewbizRad): PitchFase {
  const st = (r.status || '').toLowerCase(), k = (r.kommentar || '').toLowerCase();
  if (/er kunde/.test(k) || /^(eksisterende )?kunde$/.test(st)) return 'vunnet';
  if (/takket nei|ikke aktuelt/.test(k) || (/nei/.test(st) && /nei/.test(k))) return 'ikke-na';
  if (/vent/.test(st) || /på vent/.test(k)) return 'vent';
  if (/møte|tilbud/.test(st)) return /tilbud/.test(k) && !/møte/.test(k) ? 'tilbud' : /har hatt møte|møte (gjennomført|avholdt)/.test(k) ? 'avholdt' : 'mote';
  if (/kontakt/.test(st) && !/ikke/.test(st)) return 'kontaktet';
  if (/har hatt møte|møte (gjennomført|avholdt)/.test(k)) return 'avholdt';
  if (/møte (avtalt|\d)|^møte\b/.test(k)) return 'mote';
  if (/i kontakt|har vært i kontakt/.test(k)) return 'kontaktet';
  return 'aktuell';
}

/** Rader som har noe innhold (ansvarlig, dato, kommentar eller en reell status). */
export const harInnhold = (r: NewbizRad) => !!(r.ansvarlig || r.dato || r.kommentar || r.nesteSteg || r.kontaktperson || (r.status && !/ingen info/i.test(r.status)));

/** Gjør en rad om til en endring for kundelagringen. */
export function tilEndring(r: NewbizRad, selskaper: Selskap[], idag: string) {
  const s = finnSelskap(r.selskap, selskaper);
  const nokkel = s?.nokkel || egenNokkel(r.selskap);
  const fase = tilFase(r);
  const info = r.kontaktinfo || '';
  return {
    nokkel, treff: s?.navn,
    felt: {
      status: fase === 'vunnet' ? 'kunde' as const : 'prospekt' as const, fase,
      ansvarlig: r.ansvarlig ? finnTeam(r.ansvarlig)?.navn || r.ansvarlig : undefined,
      sistKontakt: r.dato && r.dato <= idag ? r.dato : undefined,
      avtaltMote: r.dato && r.dato > idag ? r.dato : undefined,
      kommentar: r.kommentar,
      nesteSteg: r.nesteSteg,
      ...(s ? {} : { navn: r.selskap, sektor: r.sektor }),
    },
    kontaktperson: r.kontaktperson ? {
      navn: r.kontaktperson, rolle: r.rolle,
      epost: r.epost && /@/.test(r.epost) ? r.epost : /@/.test(info) ? info : undefined,
      mobil: r.telefon && /^[+\d\s()-]{8,}$/.test(r.telefon) ? r.telefon : /^[+\d\s()-]{8,}$/.test(info) ? info : undefined,
    } : undefined,
  };
}

// ---------- Pitchlistene for WA Maritim og WA Kritisk infrastruktur ----------
/** Status i pitchlistene → fase. «Ikke vurdert» gir ingen fase, så selskapet ikke havner i Pitch før noen tar det. */
export function pitchlisteFase(status?: string): { fase?: PitchFase; kunde?: boolean } {
  const s = (status || '').toLowerCase();
  if (!s || /ikke vurdert/.test(s)) return {};
  if (/eksisterende kunde|^kunde|vunnet/.test(s)) return { fase: 'vunnet', kunde: true };
  if (/tilbud/.test(s)) return { fase: 'tilbud' };
  if (/møte/.test(s)) return { fase: 'mote' };
  if (/^kontaktet/.test(s)) return { fase: 'kontaktet' };
  if (/avsl|ikke aktuell/.test(s)) return { fase: 'ikke-na' };
  if (/konflikt/.test(s)) return { fase: 'vent' };
  return { fase: 'aktuell' };
}

/** Leser Pitchliste-arket og kobler radene til selskapene i markedslisten (samme navn). */
export function pitchlisteEndringer(tabell: (string | number | null)[][], selskaper: Selskap[], idag: string) {
  const h = tabell.findIndex((r) => r.some((c) => /^selskap/i.test(String(c || '').trim())) && r.some((c) => /^status$/i.test(String(c || '').trim())));
  if (h < 0) throw new Error('Fant ikke overskriftsraden med «Selskap» og «Status». Bruk fanen «Pitchliste».');
  const hode = tabell[h].map((c) => String(c || '').toLowerCase().trim());
  const k = (rx: RegExp) => hode.findIndex((c) => rx.test(c));
  const kol = { selskap: k(/^selskap/), vinkel: k(/vinkel/), merknad: k(/^merknad/), ansvarlig: k(/ansvarlig/), status: k(/^status$/), neste: k(/neste steg/), person: k(/kontaktperson/), dato: k(/^sist /), kommentar: k(/^kommentar/) };
  const t = (r: (string | number | null)[], i: number) => (i >= 0 && r[i] != null ? String(r[i]).trim() : '') || undefined;
  const navnAv = new Map(selskaper.map((s) => [s.navn.toLowerCase(), s]));
  return tabell.slice(h + 1).filter((r) => t(r, kol.selskap)).map((r) => {
    const navn = t(r, kol.selskap)!;
    const s = navnAv.get(navn.toLowerCase()) || finnSelskap(navn, selskaper);
    const { fase, kunde } = pitchlisteFase(t(r, kol.status));
    const dato = kol.dato >= 0 ? lesDato(r[kol.dato]) : undefined;
    const kommentar = [t(r, kol.kommentar), t(r, kol.neste) && `Neste steg: ${t(r, kol.neste)}`].filter(Boolean).join(' · ') || undefined;
    const ansvarlig = t(r, kol.ansvarlig);
    return {
      nokkel: s?.nokkel || egenNokkel(navn), treff: s?.navn,
      felt: {
        vinkel: t(r, kol.vinkel), merknad: t(r, kol.merknad),
        ...(fase ? { fase, status: kunde ? 'kunde' as const : 'prospekt' as const } : {}),
        ansvarlig: ansvarlig ? finnTeam(ansvarlig)?.navn || ansvarlig : undefined,
        sistKontakt: dato && dato <= idag ? dato : undefined,
        kommentar,
        ...(s ? {} : { navn }),
      },
      kontaktperson: t(r, kol.person) ? { navn: t(r, kol.person)! } : undefined,
    };
  }).filter((x) => Object.values(x.felt).some((v) => v) || x.kontaktperson);
}
