import data from '@/config/pa/budsjettprioriteringer.json';

// Bygges inn ved deploy. Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(data, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
