import data from '@/data/marked.json';
import { lesEkstra } from '@/lib/markedEkstra';
import { ryddDubletter } from '@/lib/rydd';
import type { MarkedData } from '@/lib/types';

// Markedslisten fra repoet pluss selskaper teamet har lagt til selv (privat Blob). Beskyttet av middleware som resten.
export const dynamic = 'force-dynamic';

export async function GET() {
  const m = data as unknown as MarkedData;
  await ryddDubletter().catch((e) => console.error('Opprydding feilet:', e));
  const ekstra = await lesEkstra().then((x) => Object.values(x.data)).catch(() => []);
  const har = new Set(m.selskaper.map((s) => s.nokkel));
  const selskaper = [...m.selskaper, ...ekstra.filter((s) => !har.has(s.nokkel))];
  return Response.json({ ...m, selskaper }, { headers: { 'Cache-Control': 'private, no-store' } });
}
