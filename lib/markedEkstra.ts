// Selskaper teamet har lagt til i markedslisten selv. Lagres privat i Vercel Blob (ikke i det offentlige repoet).
import { lesJson, endreJson } from './blobJson';
import type { Selskap } from './types';

const STI = 'marked/ekstra.json';
const TESTFIL = process.env.NODE_ENV !== 'production' || process.env.KUNDER_TESTFIL_TILLAT ? process.env.KUNDER_TESTFIL : undefined;
const testfil = () => TESTFIL!.replace(/\.json$/, '') + '-marked.json';
export const ekstraAktivert = () => !!(TESTFIL || process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

export async function lesEkstra(): Promise<{ data: Record<string, Selskap>; etag?: string }> {
  if (!ekstraAktivert()) return { data: {} };
  if (TESTFIL) { const fs = await import('node:fs'); return { data: fs.existsSync(testfil()) ? JSON.parse(fs.readFileSync(testfil(), 'utf8')) : {} }; }
  const r = await lesJson<Record<string, Selskap>>(STI);
  return { data: r.data || {}, etag: r.etag };
}

/** Endrer listen trygt når flere lagrer samtidig (ifMatch, nye forsøk ved konflikt). */
export async function endreEkstra(f: (d: Record<string, Selskap>) => void) {
  if (TESTFIL) {
    const fs = await import('node:fs');
    const data = fs.existsSync(testfil()) ? JSON.parse(fs.readFileSync(testfil(), 'utf8')) : {};
    f(data); fs.writeFileSync(testfil(), JSON.stringify(data)); return data;
  }
  return endreJson<Record<string, Selskap>, Record<string, Selskap>>(STI, {}, (d) => { f(d); return d; });
}
