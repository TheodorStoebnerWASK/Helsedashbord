// Sperre mot gjentatte passordforsøk. Etter MAKS mislykkede forsøk fra samme adresse innen VINDU blir
// innloggingen sperret for den adressen til vinduet er ute. Tellingen ligger i lagringen (Blob eller Supabase),
// så den gjelder på tvers av serverinstanser, og i minnet som reserve hvis lagringen ikke svarer.
// IP-adressen lagres ikke: nøkkelen er en hash av adressen og AUTH_SECRET.
import { endreJson, lesJson } from './blobJson';

const STI = 'sikkerhet/innlogging.json';
export const MAKS = 10;
export const VINDU = 15 * 60 * 1000;

type Teller = { n: number; fra: number };
type Register = Record<string, Teller>;
const minne = new Map<string, Teller>();

export function klientAdresse(req: Request): string {
  return req.headers.get('x-forwarded-for')?.split(',')[0].trim() || req.headers.get('x-real-ip') || 'ukjent';
}

async function nokkel(ip: string): Promise<string> {
  const data = new TextEncoder().encode(`${process.env.AUTH_SECRET || 'wa'}:innlogging:${ip}`);
  const h = new Uint8Array(await crypto.subtle.digest('SHA-256', data));
  return Array.from(h.slice(0, 12), (b) => b.toString(16).padStart(2, '0')).join('');
}

const gyldig = (t: Teller | undefined, na: number) => (t && na - t.fra < VINDU ? t : undefined);

/** Sekunder til sperren oppheves, eller 0 hvis adressen kan prøve. */
export async function sperretI(ip: string, na = Date.now()): Promise<number> {
  const k = await nokkel(ip);
  let t = gyldig(minne.get(k), na);
  if (!t || t.n < MAKS) {
    try { const lagret = gyldig((await lesJson<Register>(STI)).data?.[k], na); if (lagret && (!t || lagret.n > t.n)) t = lagret; } catch { /* lagringen svarer ikke: bruk minnet */ }
  }
  return t && t.n >= MAKS ? Math.ceil((t.fra + VINDU - na) / 1000) : 0;
}

export async function registrerFeil(ip: string, na = Date.now()): Promise<void> {
  const k = await nokkel(ip);
  const t = gyldig(minne.get(k), na);
  minne.set(k, t ? { ...t, n: t.n + 1 } : { n: 1, fra: na });
  try {
    await endreJson<Register, void>(STI, {}, (r) => {
      for (const [x, v] of Object.entries(r)) if (!gyldig(v, na)) delete r[x];
      const g = r[k];
      r[k] = g ? { ...g, n: g.n + 1 } : { n: 1, fra: na };
    });
  } catch { /* lagringen svarer ikke: minnet teller fortsatt */ }
}

export async function nullstill(ip: string): Promise<void> {
  const k = await nokkel(ip);
  if (!minne.delete(k)) return;
  try { await endreJson<Register, void>(STI, {}, (r) => { delete r[k]; }); } catch { /* ikke kritisk */ }
}

/** Sammenligner to tekster uten at tiden avslører hvor mange tegn som stemmer. */
export function likeTekster(a: string, b: string): boolean {
  const x = new TextEncoder().encode(a), y = new TextEncoder().encode(b);
  let ulik = x.length ^ y.length;
  for (let i = 0; i < Math.max(x.length, y.length); i++) ulik |= (x[i] ?? 0) ^ (y[i] ?? 0);
  return ulik === 0;
}
