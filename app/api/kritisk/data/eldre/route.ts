import { kritiskData } from '@/lib/sektorData';
import { CACHE } from '@/lib/delData';

// Saker fra tidligere stortingsperioder. Hentes av dashbordet etter at siden er vist. Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  return Response.json(kritiskData.eldre, { headers: CACHE });
}
