// Leser og skriver én privat JSON-fil i Vercel Blob, trygt når flere lagrer samtidig.
import { get, head, put, BlobPreconditionFailedError } from '@vercel/blob';

/** Etag uten «W/»-prefiks (svake etagger fra nedlastingen matcher aldri ved lagring). */
const ren = (e?: string | null) => (e || '').replace(/^W\//, '') || undefined;

export async function lesJson<T>(sti: string): Promise<{ data: T | null; etag?: string }> {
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
