import { paVoteringer } from '@/lib/pa/data';
import { CACHE } from '@/lib/delData';

// Voteringene hentes av dashbordet etter at siden er vist. Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  return Response.json({ voteringer: paVoteringer }, { headers: CACHE });
}
