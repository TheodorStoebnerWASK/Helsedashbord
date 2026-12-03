import { NextResponse } from 'next/server';
import { STI, TILGANGER, cookieFor, lagToken, passord, type Tilgang } from '@/lib/auth';

// Passordet avgjør hvilke dashbord man logges inn på. Har flere dashbord samme passord, logges man inn på alle,
// og sendes til det man kom fra («til»). Tidligere innlogginger beholdes, så man kan bytte mellom dashbordene.
export async function POST(req: Request) {
  if (!TILGANGER.some((s) => passord(s))) return NextResponse.json({ ok: false, mangler: true }, { status: 503 });
  const { pw, til } = await req.json().catch(() => ({ pw: '', til: '' }));
  const treff = typeof pw === 'string' && pw ? TILGANGER.filter((x) => passord(x) && pw === passord(x)) : [];
  if (!treff.length) {
    await new Promise((r) => setTimeout(r, 600)); // bremser gjetting
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  const maal: Tilgang = treff.includes(til) ? til : treff.includes('helse') && !til ? 'helse' : treff[0];
  const res = NextResponse.json({ ok: true, sti: STI[maal] });
  for (const s of treff) {
    res.cookies.set(cookieFor(s), await lagToken(pw, s), {
      httpOnly: true, secure: process.env.NODE_ENV === 'production', sameSite: 'lax', path: '/', maxAge: 60 * 60 * 24 * 30,
    });
  }
  return res;
}
