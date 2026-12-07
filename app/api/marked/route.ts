import data from '@/data/marked.json';
import { lesEkstra } from '@/lib/markedEkstra';
import { ryddDubletter } from '@/lib/rydd';
import type { MarkedData } from '@/lib/types';
import manuelle from '@/config/logo-manuell.json';

const LOGO: Record<string, string> = manuelle.logoer;

// Markedslisten fra repoet pluss selskaper teamet har lagt til selv (privat Blob). Beskyttet av middleware som resten.
export const dynamic = 'force-dynamic';

export async function GET() {
  const m = data as unknown as MarkedData;
  await ryddDubletter().catch((e) => console.error('Opprydding feilet:', e));
  const ekstra = await lesEkstra().then((x) => Object.values(x.data)).catch(() => []);
  const har = new Set(m.selskaper.map((s) => s.nokkel));
  // Logo lagt inn for hånd går foran logoen som ble funnet da selskapet ble lagt til
  const selskaper = [...m.selskaper, ...ekstra.filter((s) => !har.has(s.nokkel)).map((s) => (LOGO[s.nokkel] ? { ...s, logo: `/logo/manuell/${s.nokkel}.${LOGO[s.nokkel]}` } : s))];
  return Response.json({ ...m, selskaper }, { headers: { 'Cache-Control': 'private, no-store' } });
}
