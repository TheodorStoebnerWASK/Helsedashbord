import { NextResponse } from 'next/server';
import { STI, TILGANGER, cookieFor, lagToken, passord } from '@/lib/auth';

// Passordet avgjør hvilket dashbord man logges inn på. Tidligere innlogginger beholdes,
// så den som har flere passord, kan bytte mellom dashbordene.
export async function POST(req: Request) {
  if (!TILGANGER.some((s) => passord(s))) return NextResponse.json({ ok: false, mangler: true }, { status: 503 });
  const { pw } = await req.json().catch(() => ({ pw: '' }));
  const s = typeof pw === 'string' && pw ? TILGANGER.find((x) => passord(x) && pw === passord(x)) : undefined;
  if (!s) {
    await new Promise((r) => setTimeout(r, 600)); // bremser gjetting
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true, sti: STI[s] });
  res.cookies.set(cookieFor(s), await lagToken(pw, s), {
    httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
