import data from '@/data/pa/stortinget.json';

// Biografier, verv og historikk fra Stortingets åpne data. Bygges inn ved deploy. Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(data, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
