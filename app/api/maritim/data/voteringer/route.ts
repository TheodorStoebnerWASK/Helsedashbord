import data from '@/data/maritim/dashboard.json';
import { CACHE } from '@/lib/delData';

// Voteringene hentes av dashbordet etter at siden er vist. Beskyttet av middleware.
export const dynamic = 'force-static';

const ut = { voteringer: (data as { voteringer?: unknown[] }).voteringer || [] };

export function GET() {
  return Response.json(ut, { headers: CACHE });
}
