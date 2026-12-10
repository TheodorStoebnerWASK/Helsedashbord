// Detaljer om én sak fra Stortingets åpne data: saksgang, dokumenter, vedtak og innstilling. Hentes ved behov.
// Beskyttet av middleware. Bare tall slippes gjennom som sak-id.
import type { NextRequest } from 'next/server';
import { hentStortingSak } from '@/lib/stortingSak';

export async function GET(req: NextRequest) {
  const id = req.nextUrl.searchParams.get('id') || '';
  if (!/^\d{1,9}$/.test(id)) return Response.json({ feil: 'Ugyldig sak' }, { status: 400 });
  try {
    return Response.json(await hentStortingSak(id), { headers: { 'Cache-Control': 'private, max-age=3600' } });
  } catch (e) {
    return Response.json({ feil: `Kunne ikke hente saken (${(e as Error).message})` }, { status: 502 });
  }
}
