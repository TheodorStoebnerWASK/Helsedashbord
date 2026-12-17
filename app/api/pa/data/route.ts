import { paData } from '@/lib/pa/data';

// Bygges inn ved deploy (GitHub Actions committer nye data). Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(paData, { headers: { 'Cache-Control': 'private, max-age=300, stale-while-revalidate=86400' } });
}
