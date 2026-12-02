import cfg from '@/config/maritim/selskaper.json';
import { tilMarkedData, type SektorMarked } from '@/lib/sektorMarked';

// Markedslisten for dette dashbordet (offentlige fakta). Vinkler og status ligger i den private kundelagringen.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(tilMarkedData(cfg as SektorMarked), { headers: { 'Cache-Control': 'private, max-age=300' } });
}
