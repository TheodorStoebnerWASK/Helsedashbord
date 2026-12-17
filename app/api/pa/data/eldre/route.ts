import { paEldre } from '@/lib/pa/data';

// Elementer fra tidligere stortingsperioder. Hentes av dashbordet etter at siden er vist. Beskyttet av middleware.
export const dynamic = 'force-static';

export function GET() {
  return Response.json({ elementer: paEldre }, { headers: { 'Cache-Control': 'private, max-age=3600, stale-while-revalidate=86400' } });
}
