import data from '@/data/kritisk/anbud.json';

// Anbud fra TED, hentet av GitHub Actions. Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(data, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
