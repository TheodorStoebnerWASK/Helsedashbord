// Selskaper teamet har lagt til i markedslisten selv. Lagres privat i Vercel Blob (ikke i det offentlige repoet).
import { lesJson, endreJson } from './blobJson';
import type { Selskap } from './types';

export type EkstraSektor = 'helse' | 'maritim' | 'kritisk';
/** WA Helse har marked/ekstra.json fra før. De andre dashbordene får hver sin fil. */
const sti = (s: EkstraSektor) => (s === 'helse' ? 'marked/ekstra.json' : `marked/ekstra-${s}.json`);
const TESTFIL = process.env.NODE_ENV !== 'production' || process.env.KUNDER_TESTFIL_TILLAT ? process.env.KUNDER_TESTFIL : undefined;
const testfil = (s: EkstraSektor = 'helse') => TESTFIL!.replace(/\.json$/, '') + (s === 'helse' ? '-marked.json' : `-marked-${s}.json`);
export const ekstraAktivert = () => !!(TESTFIL || process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

export async function lesEkstra(sektor: EkstraSektor = 'helse'): Promise<{ data: Record<string, Selskap>; etag?: string }> {
  if (!ekstraAktivert()) return { data: {} };
  if (TESTFIL) { const fs = await import('node:fs'); const t = testfil(sektor); return { data: fs.existsSync(t) ? JSON.parse(fs.readFileSync(t, 'utf8')) : {} }; }
  const r = await lesJson<Record<string, Selskap>>(sti(sektor));
  return { data: r.data || {}, etag: r.etag };
}

/** Endrer listen trygt når flere lagrer samtidig (ifMatch, nye forsøk ved konflikt). */
export async function endreEkstra(f: (d: Record<string, Selskap>) => void, sektor: EkstraSektor = 'helse') {
  if (TESTFIL) {
    const fs = await import('node:fs');
    const t = testfil(sektor);
    const data = fs.existsSync(t) ? JSON.parse(fs.readFileSync(t, 'utf8')) : {};
    f(data); fs.writeFileSync(t, JSON.stringify(data)); return data;
  }
  return endreJson<Record<string, Selskap>, Record<string, Selskap>>(sti(sektor), {}, (d) => { f(d); return d; });
}
