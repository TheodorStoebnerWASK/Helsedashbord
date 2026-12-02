import cfg from '@/config/maritim/selskaper.json';
import tall from '@/data/maritim/marked.json';
import { tilMarkedData, type SektorMarked, type SektorTall } from '@/lib/sektorMarked';

// Markedslisten for dette dashbordet (offentlige fakta og tall fra Brønnøysund). Vinkler og status ligger i den private kundelagringen.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(tilMarkedData(cfg as SektorMarked, tall as SektorTall), { headers: { 'Cache-Control': 'private, max-age=300' } });
}
