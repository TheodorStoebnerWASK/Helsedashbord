import data from '@/data/pa/lokalvalgte.json';

// Bygges inn ved deploy (GitHub Actions committer nye data). Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(data, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
