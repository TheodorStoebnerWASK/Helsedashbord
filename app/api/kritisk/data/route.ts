import { kritiskData } from '@/lib/sektorData';
import { CACHE } from '@/lib/delData';

// Bygges inn ved deploy (GitHub Actions committer nye data, og Vercel bygger på nytt). Beskyttet av middleware.
// Voteringer og saker fra tidligere perioder ligger i ./voteringer og ./eldre.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(kritiskData.start, { headers: CACHE });
}
