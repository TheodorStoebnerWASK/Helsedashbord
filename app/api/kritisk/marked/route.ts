import cfg from '@/config/kritisk/selskaper.json';
import tall from '@/data/kritisk/marked.json';
import { medEkstra } from '@/lib/ekstraRute';
import { tilMarkedData, type SektorMarked, type SektorTall } from '@/lib/sektorMarked';

// Markedslisten for dette dashbordet (offentlige fakta og tall fra Brønnøysund) pluss selskaper teamet har lagt til selv (privat Blob).
// Vinkler og status ligger i den private kundelagringen.
export const dynamic = 'force-dynamic';
const m = tilMarkedData(cfg as SektorMarked, tall as SektorTall);

export async function GET() {
  return Response.json(await medEkstra('kritisk', m), { headers: { 'Cache-Control': 'private, no-store' } });
}
