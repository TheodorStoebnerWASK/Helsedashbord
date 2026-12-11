// Lagring for Overvåking: én privat fil per rådgiver og én fil for det som er delt eller felles, i privat Vercel Blob.
// Bare serveren leser filene, og den sender aldri en annen brukers personlige innhold videre. Tilgangen sjekkes her,
// ikke i nettleseren. Lokalt (KUNDER_TESTFIL satt) lagres alt i filer ved siden av testfilen.
import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { lesJson, endreJson } from '@/lib/blobJson';
import { TESTFIL } from '@/lib/kundeLager';
import { ALLE_PERSONER } from '@/lib/team';
import { tomBrukerFil, tomDeltFil, type BrukerFil, type DeltFil, type FulgtSak, type Mappe, type Sok } from './typer';

const MAPPE = 'overvaking';
const testSti = (navn: string) => (TESTFIL ? TESTFIL.replace(/[^/]*$/, `overvaking-${navn.replace(/\//g, '-')}.json`) : '');

async function les<T>(navn: string, tom: () => T): Promise<T> {
  if (TESTFIL) {
    const fs = await import('node:fs');
    const f = testSti(navn);
    return fs.existsSync(f) ? { ...tom(), ...JSON.parse(fs.readFileSync(f, 'utf8')) } : tom();
  }
  const d = (await lesJson<T>(`${MAPPE}/${navn}.json`)).data;
  return d ? { ...tom(), ...d } : tom();
}
async function endre<T, R>(navn: string, tom: () => T, f: (d: T) => R): Promise<R> {
  if (TESTFIL) {
    const fs = await import('node:fs');
    const fil = testSti(navn);
    const d = fs.existsSync(fil) ? { ...tom(), ...JSON.parse(fs.readFileSync(fil, 'utf8')) } : tom();
    const svar = f(d);
    fs.writeFileSync(fil, JSON.stringify(d));
    return svar;
  }
  return endreJson<T, R>(`${MAPPE}/${navn}.json`, tom(), (d) => f({ ...tom(), ...d }));
}

/** Generell lesing/skriving av en fil i overvåkingsmappen (brukes av den politiske radaren). */
export const lesFil = les;
export const endreFil = endre;

const gyldigId = (id: string) => ALLE_PERSONER.some((p) => p.id === id);
export const lesBruker = (id: string) => les<BrukerFil>(`bruker-${id}`, tomBrukerFil);
export const endreBruker = <R>(id: string, f: (d: BrukerFil) => R) => {
  if (!gyldigId(id)) throw new Error('Ukjent bruker');
  return endre<BrukerFil, R>(`bruker-${id}`, tomBrukerFil, f);
};
export const lesDelt = () => les<DeltFil>('delt', tomDeltFil);
export const endreDelt = <R>(f: (d: DeltFil) => R) => endre<DeltFil, R>('delt', tomDeltFil, f);

// ---------- Tilgang ----------
type Delbar = Pick<Sok | FulgtSak | Mappe, 'tilgang' | 'eier' | 'medlemmer'>;
/** Om en bruker kan se et delt eller felles element. Personlige elementer ligger i brukerens egen fil. */
export const kanSe = (x: Delbar, meg: string) => x.tilgang === 'felles' || x.eier === meg || (x.tilgang === 'delt' && (x.medlemmer || []).includes(meg));
export const kanEndre = (x: Delbar, meg: string) => x.eier === meg;
export const rensMedlemmer = (m: unknown, eier: string) => (Array.isArray(m) ? [...new Set(m.filter((x): x is string => typeof x === 'string' && gyldigId(x) && x !== eier))] : []);

// ---------- Personlig innlogging ----------
// Hver rådgiver lager sin egen kode første gang. Koden lagres bare som en saltet scrypt-hash. Informasjonskapselen
// er signert med en nøkkel avledet av AUTH_SECRET og passordet til WA Public Affairs, som bare finnes i Vercel.
type Koder = Record<string, { salt: string; hash: string; opprettet: string }>;
const lesKoder = () => les<Koder>('brukere', () => ({}));
export const COOKIE_BRUKER = 'wa_pa_bruker';
const nokkel = () => `${process.env.AUTH_SECRET || ''}:${process.env.DASHBOARD_PASSWORD_PA || ''}:overvaking`;
const signer = (s: string) => createHmac('sha256', nokkel()).update(s).digest('base64url');

export function lagBrukerCookie(id: string) {
  const utloper = Date.now() + 180 * 864e5;
  const v = `${id}.${utloper}`;
  return `${v}.${signer(v)}`;
}
export function brukerFraCookie(c?: string): string | null {
  if (!c || !process.env.DASHBOARD_PASSWORD_PA) return null;
  const [id, ut, sig] = c.split('.');
  if (!id || !ut || !sig || Number(ut) < Date.now() || !gyldigId(id)) return null;
  const riktig = signer(`${id}.${ut}`);
  const a = Buffer.from(sig), b = Buffer.from(riktig);
  return a.length === b.length && timingSafeEqual(a, b) ? id : null;
}

export async function harKode(): Promise<Set<string>> { return new Set(Object.keys(await lesKoder())); }

/** Kan koden opprettes på nytt? Bare første gang, eller hvis id-en står i PA_NULLSTILL_KODE i Vercel. */
const kanNullstille = (id: string) => (process.env.PA_NULLSTILL_KODE || '').split(',').map((s) => s.trim()).includes(id);

export async function opprettKode(id: string, kode: string): Promise<string | null> {
  if (!gyldigId(id)) return 'Ukjent person.';
  if (kode.length < 8) return 'Koden må ha minst åtte tegn.';
  return endre<Koder, string | null>('brukere', () => ({}), (k) => {
    if (k[id] && !kanNullstille(id)) return 'Denne personen har allerede laget en kode. Logg inn med den.';
    const salt = randomBytes(16).toString('base64url');
    k[id] = { salt, hash: scryptSync(kode, salt, 32).toString('base64url'), opprettet: new Date().toISOString() };
    return null;
  });
}
export async function sjekkKode(id: string, kode: string): Promise<boolean> {
  const k = (await lesKoder())[id];
  if (!k) return false;
  const a = scryptSync(kode, k.salt, 32), b = Buffer.from(k.hash, 'base64url');
  return a.length === b.length && timingSafeEqual(a, b);
}
