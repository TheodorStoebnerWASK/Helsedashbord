// Felles lesing og skriving av kundedataene (privat Blob, eller testfil lokalt).
import { lesJson, endreJson } from './blobJson';
import type { KundeInfo } from './types';

export const KUNDE_STI = 'kunder/kunder.json';
export type KundeSektor = 'helse' | 'maritim' | 'kritisk' | 'pa';
/** Hvert dashbord har sin egen fil: helse i kunder/kunder.json, de andre i kunder/<sektor>.json. */
const sti = (s: KundeSektor) => (s === 'helse' ? KUNDE_STI : `kunder/${s}.json`);
// KUNDER_TESTFIL brukes bare ved lokal testing (ingen Blob-tilgang); i produksjon er den ikke satt.
export const TESTFIL = process.env.NODE_ENV !== 'production' || process.env.KUNDER_TESTFIL_TILLAT ? process.env.KUNDER_TESTFIL : undefined;
export const kunderAktivert = () => !!(TESTFIL || process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);
export const PITCHFELT = ['status', 'fase', 'ansvarlig', 'sistKontakt', 'avtaltMote', 'kommentar', 'nesteSteg', 'nesteDato'] as const;
type Data = Record<string, KundeInfo>;

const testfil = (s: KundeSektor) => (TESTFIL && s !== 'helse' ? TESTFIL.replace(/\.json$/, `-${s}.json`) : TESTFIL);

export async function lesKunder(s: KundeSektor = 'helse'): Promise<Data> {
  const t = testfil(s);
  if (t) { const fs = await import('node:fs'); return fs.existsSync(t) ? JSON.parse(fs.readFileSync(t, 'utf8')) : {}; }
  return (await lesJson<Data>(sti(s))).data || {};
}

export async function endreKunder<R>(f: (d: Data) => R, s: KundeSektor = 'helse'): Promise<R> {
  const t = testfil(s);
  if (t) {
    const fs = await import('node:fs');
    const data = fs.existsSync(t) ? JSON.parse(fs.readFileSync(t, 'utf8')) : {};
    const svar = f(data); fs.writeFileSync(t, JSON.stringify(data)); return svar;
  }
  return endreJson<Data, R>(sti(s), {}, f);
}

/** Flytter pitch, kontakter, møter og notater fra ett selskap til et annet (felt som alt er fylt ut beholdes). */
export function flyttKunde(data: Data, fra: string, til: string, av: string) {
  const f = data[fra];
  if (!f || fra === til) return;
  const t: KundeInfo = data[til] || { notater: [] };
  for (const n of PITCHFELT) if (f[n] && !t[n]) (t as unknown as Record<string, unknown>)[n] = f[n];
  if (f.avtaltMote && t.avtaltMote && f.avtaltMote < t.avtaltMote) t.avtaltMote = f.avtaltMote;
  if (f.sistKontakt && t.sistKontakt && f.sistKontakt > t.sistKontakt) t.sistKontakt = f.sistKontakt;
  t.notater = [...(t.notater || []), ...(f.notater || []).filter((x) => !(t.notater || []).some((y) => y.id === x.id))].sort((a, c) => c.dato.localeCompare(a.dato));
  t.moter = [...(t.moter || []), ...(f.moter || []).filter((x) => !(t.moter || []).some((y) => y.id === x.id))].sort((a, c) => a.dato.localeCompare(c.dato));
  t.kontakter = [...(t.kontakter || []), ...(f.kontakter || []).filter((x) => !(t.kontakter || []).some((y) => y.navn === x.navn))];
  t.endret = new Date().toISOString(); t.endretAv = av;
  data[til] = t;
  delete data[fra];
}

/** Navn som skal regnes som samme selskap: «Abbott», «Abbott Norge» og «ABBOTT NORGE AS» blir like. */
export const sammeNavn = (s?: string) => (s || '').toLowerCase().replace(/[^a-z0-9æøå]+/g, ' ').replace(/\b(as|asa|nuf|sa|norge|norway|norsk)\b/g, ' ').replace(/\s+/g, ' ').trim();
