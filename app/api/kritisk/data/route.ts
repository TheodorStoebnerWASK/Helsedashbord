import data from '@/data/kritisk/dashboard.json';
import { utenVoteringer, CACHE } from '@/lib/delData';

// Dataene bygges inn ved deploy (GitHub Actions committer ny data, og Vercel bygger på nytt). Beskyttet av middleware.
// Voteringene ligger i /api/kritisk/data/voteringer.
export const dynamic = 'force-static';

const ut = utenVoteringer(data);

export function GET() {
  return Response.json(ut, { headers: CACHE });
}
