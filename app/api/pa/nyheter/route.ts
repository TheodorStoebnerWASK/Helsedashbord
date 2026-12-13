import data from '@/data/pa/nyheter.json';
import taksonomi from '@/config/pa/taksonomi.json';
import { rettKategori, omfang } from '@/lib/pa/nyhetKlasse.mjs';

// Bygges inn ved deploy (GitHub Actions committer nye data). Beskyttet av middleware.
// Kategorien rettes ved utlevering, slik at også eldre artikler får riktig politikkområde og omfang.
export const dynamic = 'force-static';

const TEMA_KAT: Record<string, string> = Object.fromEntries(taksonomi.temaer.map((t: { id: string; kategori: string }) => [t.id, t.kategori]));
type Rad = { t: string; i?: string; kat?: string | null; tem?: string[]; om?: string };
const rettet = Object.fromEntries(Object.entries(data as Record<string, Rad>).map(([url, n]) => {
  const kat = rettKategori(n, TEMA_KAT);
  return [url, { ...n, kat: kat || undefined, om: omfang(n, kat) }];
}));

export function GET() {
  return Response.json(rettet, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
