// Selskaper teamet har lagt til i markedslisten selv. Lagres privat i Vercel Blob (ikke i det offentlige repoet).
import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import type { Selskap } from './types';

const STI = 'marked/ekstra.json';
const TESTFIL = process.env.NODE_ENV !== 'production' || process.env.KUNDER_TESTFIL_TILLAT ? process.env.KUNDER_TESTFIL : undefined;
const testfil = () => TESTFIL!.replace(/\.json$/, '') + '-marked.json';
export const ekstraAktivert = () => !!(TESTFIL || process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

export async function lesEkstra(): Promise<{ data: Record<string, Selskap>; etag?: string }> {
  if (!ekstraAktivert()) return { data: {} };
  if (TESTFIL) { const fs = await import('node:fs'); return { data: fs.existsSync(testfil()) ? JSON.parse(fs.readFileSync(testfil(), 'utf8')) : {} }; }
  const r = await get(STI, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return { data: {} };
  return { data: JSON.parse(await new Response(r.stream).text()), etag: r.blob.etag };
}

/** Endrer listen trygt når flere lagrer samtidig (ifMatch, nye forsøk ved konflikt). */
export async function endreEkstra(f: (d: Record<string, Selskap>) => void) {
  for (let forsok = 0; forsok < 4; forsok++) {
    const { data, etag } = await lesEkstra();
    f(data);
    if (TESTFIL) { (await import('node:fs')).writeFileSync(testfil(), JSON.stringify(data)); return data; }
    try {
      await put(STI, JSON.stringify(data), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json', ...(etag ? { ifMatch: etag } : {}) });
      return data;
    } catch (e) { if (!(e instanceof BlobPreconditionFailedError)) throw e; }
  }
  throw new Error('Noen andre lagret samtidig. Prøv igjen.');
}
