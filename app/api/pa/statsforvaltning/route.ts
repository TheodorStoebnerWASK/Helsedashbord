import data from '@/data/pa/statsforvaltning.json';
import logoer from '@/data/pa/etatslogoer.json';

// Statsforvaltningen fra Enhetsregisteret (hentes ukentlig), med logoene fra virksomhetenes nettsteder (lg).
// Bygges inn ved deploy. Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  const logo = (logoer as { logo: Record<string, string> }).logo;
  const enheter = Object.fromEntries(Object.entries(data.enheter as Record<string, object>).map(([o, e]) => [o, logo[o] ? { ...e, lg: logo[o] } : e]));
  return Response.json({ ...data, enheter }, { headers: { 'Cache-Control': 'private, max-age=600' } });
}
