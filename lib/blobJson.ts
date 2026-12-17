// Leser og skriver én privat JSON-fil, trygt når flere lagrer samtidig.
// Lagres i Vercel Blob, eller i Supabase (tabellen dokumenter) når LAGRING=supabase er satt. Filer som ennå ikke
// finnes i Supabase, leses fra Blob og kopieres over første gang. Blob slettes aldri.
import { get, head, put, BlobPreconditionFailedError } from '@vercel/blob';
import { supabaseAktiv, sbLes, sbNy, sbOppdater } from './supabase';

/** Etag uten «W/»-prefiks (svake etagger fra nedlastingen matcher aldri ved lagring). */
const ren = (e?: string | null) => (e || '').replace(/^W\//, '') || undefined;

export async function lesJson<T>(sti: string): Promise<{ data: T | null; etag?: string }> {
  if (supabaseAktiv()) {
    const rad = await lesSupabase<T>(sti);
    return { data: rad?.data ?? null, etag: rad ? `v${rad.versjon}` : undefined };
  }
  return lesBlob<T>(sti);
}

/** Leser fra Supabase. Mangler filen der, hentes den fra Blob og kopieres over. */
async function lesSupabase<T>(sti: string) {
  const rad = await sbLes<T>(sti);
  if (rad) return rad;
  const { data } = await lesBlob<T>(sti).catch(() => ({ data: null }));
  if (data == null) return null;
  await sbNy(sti, data);
  return sbLes<T>(sti);
}

async function lesBlob<T>(sti: string): Promise<{ data: T | null; etag?: string }> {
  const r = await get(sti, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return { data: null };
  const data = JSON.parse(await new Response(r.stream).text()) as T;
  // Etaggen hentes fra metadata (head), som er den samme lagringen sammenligner med
  const etag = await head(sti).then((h) => ren(h.etag)).catch(() => ren(r.blob.etag));
  return { data, etag };
}

/**
 * Leser filen, lar «endre» gjøre endringen, og skriver tilbake bare hvis ingen andre har lagret i mellomtiden.
 * Etter flere forsøk skrives det likevel (med ferskeste data lest rett før), så ingen får feilmelding.
 */
export async function endreJson<T, R>(sti: string, tom: T, endre: (data: T) => R): Promise<R> {
  if (supabaseAktiv()) {
    for (let forsok = 0; forsok < 8; forsok++) {
      const rad = await lesSupabase<T>(sti);
      const d = rad?.data ?? structuredClone(tom);
      const svar = endre(d);
      if (rad ? await sbOppdater(sti, d, rad.versjon) : await sbNy(sti, d)) return svar;
      await new Promise((r) => setTimeout(r, 120 * (forsok + 1) + Math.random() * 150));
    }
    throw new Error('Kunne ikke lagre: for mange samtidige endringer');
  }
  for (let forsok = 0; forsok < 6; forsok++) {
    const siste = forsok === 5;
    const { data, etag } = await lesJson<T>(sti);
    const d = data ?? structuredClone(tom);
    const svar = endre(d);
    try {
      await put(sti, JSON.stringify(d), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json', ...(etag && !siste ? { ifMatch: etag } : {}) });
      return svar;
    } catch (e) {
      if (!(e instanceof BlobPreconditionFailedError) || siste) throw e;
      await new Promise((r) => setTimeout(r, 120 * (forsok + 1) + Math.random() * 150));
    }
  }
  throw new Error('Kunne ikke lagre');
}
