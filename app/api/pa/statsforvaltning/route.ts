import data from '@/data/pa/statsforvaltning.json';

// Statsforvaltningen fra Enhetsregisteret (hentes ukentlig). Bygges inn ved deploy. Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(data, { headers: { 'Cache-Control': 'private, max-age=600' } });
}
