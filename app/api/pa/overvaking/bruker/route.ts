// Personlig innlogging i Overvåking. Krever at man allerede er inne i WA Public Affairs (middleware).
// Første gang lager rådgiveren sin egen kode; den lagres bare som en saltet hash.
import type { NextRequest } from 'next/server';
import { COOKIE_BRUKER, lagBrukerCookie, opprettKode, sjekkKode } from '@/lib/overvaking/lager';

export const dynamic = 'force-dynamic';

const vent = () => new Promise((r) => setTimeout(r, 400 + Math.random() * 300));
function medCookie(verdi: string, maxAge: number) {
  const r = Response.json({ ok: true });
  r.headers.append('Set-Cookie', `${COOKIE_BRUKER}=${verdi}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${process.env.NODE_ENV === 'production' ? '; Secure' : ''}`);
  return r;
}

export async function POST(req: NextRequest) {
  let b: { handling?: string; id?: string; kode?: string };
  try { b = await req.json(); } catch { return Response.json({ feil: 'Ugyldig forespørsel' }, { status: 400 }); }
  if (!process.env.DASHBOARD_PASSWORD_PA) return Response.json({ feil: 'Innloggingen er ikke satt opp.' }, { status: 500 });
  if (b.handling === 'ut') return medCookie('', 0);
  const id = String(b.id || ''), kode = String(b.kode || '');
  if (b.handling === 'ny') {
    const feil = await opprettKode(id, kode);
    if (feil) { await vent(); return Response.json({ feil }, { status: 400 }); }
    return medCookie(lagBrukerCookie(id), 180 * 86400);
  }
  if (b.handling === 'inn') {
    if (!(await sjekkKode(id, kode))) { await vent(); return Response.json({ feil: 'Feil kode.' }, { status: 401 }); }
    return medCookie(lagBrukerCookie(id), 180 * 86400);
  }
  return Response.json({ feil: 'Ukjent handling' }, { status: 400 });
}
