import data from '@/data/maritim/anbud.json';

// Anbud fra TED (og Doffin når nøkkelen finnes), hentet av GitHub Actions. Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(data, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
