// Alt vi kan dokumentere om én fulgt sak, med det som er nytt siden brukeren sist markerte den som lest.
// Brukeren må kunne se saken (egen, delt med brukeren eller felles).
import type { NextRequest } from 'next/server';
import { detalj } from '@/lib/overvaking/saker';
import { brukerFraCookie, COOKIE_BRUKER, kanSe, lesBruker, lesDelt } from '@/lib/overvaking/lager';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  const meg = brukerFraCookie(req.cookies.get(COOKIE_BRUKER)?.value);
  if (!meg) return Response.json({ feil: 'Ikke innlogget' }, { status: 401 });
  const id = req.nextUrl.searchParams.get('id') || '';
  const [fil, delt] = await Promise.all([lesBruker(meg), lesDelt()]);
  const s = fil.saker.find((x) => x.id === id) || delt.saker.find((x) => x.id === id && kanSe(x, meg));
  if (!s) return Response.json({ feil: 'Finner ikke saken' }, { status: 404 });
  try {
    const d = await detalj(s);
    const sist = fil.sakLest[s.id];
    const kjent = new Set(sist?.dok || d.dokumenter.map((x) => x.nokkel));
    return Response.json({ sak: s, detalj: d, nye: d.dokumenter.filter((x) => !kjent.has(x.nokkel)).map((x) => x.nokkel), sistLest: sist?.tid, statusFor: sist?.status }, { headers: { 'Cache-Control': 'private, no-store' } });
  } catch (e) {
    return Response.json({ feil: (e as Error).message }, { status: 502 });
  }
}
