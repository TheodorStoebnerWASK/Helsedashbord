import data from '@/data/dashboard.json';
import { utenVoteringer, CACHE } from '@/lib/delData';

// Dataene bygges inn ved deploy (GitHub Actions committer ny data, og Vercel bygger på nytt).
// Ruten er beskyttet av middleware, så data er kun tilgjengelig for innloggede. Voteringene ligger i /api/data/voteringer.
export const dynamic = 'force-static';

const ut = utenVoteringer(data);

export function GET() {
  return Response.json(ut, { headers: CACHE });
}
