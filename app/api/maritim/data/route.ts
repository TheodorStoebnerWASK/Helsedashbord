import data from '@/data/maritim/dashboard.json';
import faste from '@/config/maritim/faste-prosesser.json';
import { utenVoteringer, CACHE } from '@/lib/delData';

// Dataene bygges inn ved deploy (GitHub Actions committer ny data, og Vercel bygger på nytt). Beskyttet av middleware.
// Faste årlige prosesser (kvoteråd, forhandlinger, IMO-møter, rapporteringsfrister) legges inn i kalenderen.
// Voteringene ligger i /api/maritim/data/voteringer.
export const dynamic = 'force-static';

const ut = utenVoteringer({ ...data, kalender: { ...(data as { kalender?: object }).kalender, faste: faste.prosesser } });

export function GET() {
  return Response.json(ut, { headers: CACHE });
}
