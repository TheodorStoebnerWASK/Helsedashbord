import data from '@/config/pa/statsbudsjett.json';

// Bygges inn ved deploy (GitHub Actions committer nye data). Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(data, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
