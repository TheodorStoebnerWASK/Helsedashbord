/* eslint-disable @typescript-eslint/no-explicit-any */
// Oppslag i Brønnøysundregistrene for selskaper teamet legger til selv (kjøres på serveren).
import type { Selskap } from './types';

const BRREG = 'https://data.brreg.no';
const KURS: Record<string, number> = { NOK: 1, EUR: 11.6, USD: 10.6, SEK: 1.0, DKK: 1.55, GBP: 13.6, CHF: 12.4 };

async function json(url: string) {
  const r = await fetch(url, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(15000), cache: 'no-store' });
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Brønnøysund svarte ${r.status}`);
  return r.json();
}

export interface BrregTreff { orgnr: string; navn: string; ansatte?: number; bransje?: string; kommune?: string }

/** Søker etter enheter. Et org.nr. slås opp direkte; ellers søk på navn, største først. */
export async function sokBrreg(q: string): Promise<BrregTreff[]> {
  const nr = q.replace(/\s/g, '');
  const tilTreff = (e: any): BrregTreff => ({ orgnr: e.organisasjonsnummer, navn: e.navn, ansatte: e.antallAnsatte ?? undefined, bransje: e.naeringskode1?.beskrivelse, kommune: e.forretningsadresse?.kommune });
  if (/^\d{9}$/.test(nr)) { const e = await json(`${BRREG}/enhetsregisteret/api/enheter/${nr}`); return e ? [tilTreff(e)] : []; }
  const d = await json(`${BRREG}/enhetsregisteret/api/enheter?navn=${encodeURIComponent(q)}&size=50`);
  const ord = q.toLowerCase().split(/\s+/).filter(Boolean);
  const liste = ((d?._embedded?.enheter || []) as any[]).filter((e) => !e.slettedato && !e.konkurs);
  // Navn som inneholder alle ordene først, deretter etter antall ansatte
  const poeng = (e: any) => (ord.every((o) => e.navn.toLowerCase().includes(o)) ? 1e6 : 0) + (e.antallAnsatte || 0);
  return liste.sort((a, b) => poeng(b) - poeng(a)).slice(0, 10).map(tilTreff);
}

const personNavn = (p: any) => p && [p.fornavn, p.mellomnavn, p.etternavn].filter(Boolean).join(' ');

/** Bygger et Marked-selskap med tall fra Enhetsregisteret, roller og Regnskapsregisteret. */
export async function hentSelskap(orgnr: string, sektor: string, av: string, navn?: string, gruppe?: string): Promise<Selskap> {
  const e = await json(`${BRREG}/enhetsregisteret/api/enheter/${orgnr}`);
  if (!e) throw new Error('Fant ikke org.nr. i Brønnøysund');
  const [roller, regnskap] = await Promise.all([
    json(`${BRREG}/enhetsregisteret/api/enheter/${orgnr}/roller`).catch(() => null),
    json(`${BRREG}/regnskapsregisteret/regnskap/${orgnr}`).catch(() => null),
  ]);
  const aktive = ((roller?.rollegrupper || []) as any[]).flatMap((g) => g.roller || []).filter((x: any) => !x.fratraadt && !x.avregistrert);
  const finn = (kode: string) => { const x = aktive.find((y: any) => y.type?.kode === kode); return personNavn(x?.person?.navn) || x?.enhet?.navn?.join?.(' ') || undefined; };
  const rs = ((regnskap || []) as any[]).map((r) => {
    const res = r.resultatregnskapResultat || {}; const drift = res.driftsresultat || {};
    return { aar: Number(r.regnskapsperiode?.tilDato?.slice(0, 4)), valuta: r.valuta || 'NOK', omsetning: drift.driftsinntekter?.sumDriftsinntekter ?? null, driftsresultat: drift.driftsresultat ?? null, resultat: res.aarsresultat ?? null, lonn: drift.driftskostnad?.loennskostnad ?? null };
  }).filter((y) => y.aar).sort((a, b) => b.aar - a.aar).slice(0, 5);
  const pent = (t: string) => t.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase()).replace(/\b(As|Asa|Nuf|Sa)\b/g, (m) => m.toUpperCase());
  const hjemmeside = e.hjemmeside as string | undefined;
  const s: Selskap = {
    nokkel: orgnr, orgnr, sektor, navn: navn?.trim() || pent(e.navn), gruppe: gruppe || undefined,
    domene: hjemmeside?.replace(/^https?:\/\//, '').replace(/^www\./, '').replace(/\/.*$/, ''),
    offisieltNavn: e.navn, ansatte: e.antallAnsatte ?? null, form: e.organisasjonsform?.kode,
    bransje: e.naeringskode1 ? `${e.naeringskode1.kode} ${e.naeringskode1.beskrivelse}` : undefined,
    kommune: e.forretningsadresse?.kommune || e.beliggenhetsadresse?.kommune, stiftet: e.stiftelsesdato, hjemmeside,
    formaal: ((e.vedtektsfestetFormaal || e.aktivitet || []) as string[]).join(' ').replace(/\s+/g, ' ').trim() || undefined,
    ledelse: finn('DAGL') || finn('LEDE') ? { dagligLeder: finn('DAGL'), styreleder: finn('LEDE') } : undefined,
    regnskap: rs, lagtTil: { av, dato: new Date().toISOString() },
  };
  const siste = rs[0];
  s.omsetningNok = siste?.omsetning != null ? Math.round(siste.omsetning * (KURS[siste.valuta] || 1)) : null;
  s.match = s.navn.toLowerCase().replace(/\b(as|asa|norge|norway|nordic)\b/g, '').trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return s;
}
