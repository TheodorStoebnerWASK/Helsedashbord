import data from '@/data/maritim/dashboard.json';
import faste from '@/config/maritim/faste-prosesser.json';

// Dataene bygges inn ved deploy (GitHub Actions committer ny data, og Vercel bygger på nytt). Beskyttet av middleware.
// Faste årlige prosesser (kvoteråd, forhandlinger, IMO-møter, rapporteringsfrister) legges inn i kalenderen.
export const dynamic = 'force-static';

const ut = { ...data, kalender: { ...(data as { kalender?: object }).kalender, faste: faste.prosesser } };

export function GET() {
  return Response.json(ut, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
