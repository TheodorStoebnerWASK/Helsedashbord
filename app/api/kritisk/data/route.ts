import data from '@/data/kritisk/dashboard.json';

// Dataene bygges inn ved deploy (GitHub Actions committer ny data, og Vercel bygger på nytt). Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(data, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
