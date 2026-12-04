import data from '@/data/pa/forvaltningsdatabasen.json';

// Organisasjonskart, tilknytningsform og tildelingsbrev fra Forvaltningsdatabasen (hentes ukentlig). Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(data, { headers: { 'Cache-Control': 'private, max-age=600' } });
}
