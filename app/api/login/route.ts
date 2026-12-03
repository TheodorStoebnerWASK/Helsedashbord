import { NextResponse } from 'next/server';
import { STI, TILGANGER, cookieFor, lagToken, passord, type Tilgang } from '@/lib/auth';

// Passordet avgjør hvilke dashbord man logges inn på. Har flere dashbord samme passord, logges man inn på alle,
// og sendes til det man kom fra («til»). Tidligere innlogginger beholdes, så man kan bytte mellom dashbordene.
export async function POST(req: Request) {
  if (!TILGANGER.some((s) => passord(s))) return NextResponse.json({ ok: false, mangler: true }, { status: 503 });
  const body = await req.json().catch(() => ({ pw: '', til: '' }));
  const til = body.til;
  // Passordet kan også komme i en Authorization-header (brukes av Claude-økter, der passordet ligger som en sikker hemmelighet
  // i miljøet og aldri i koden eller chatten). Samme kontroll og samme forsinkelse ved feil som skjemaet.
  const header = req.headers.get('authorization')?.replace(/^Bearer\s+/i, '') || '';
  const pw = typeof body.pw === 'string' && body.pw ? body.pw : header;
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
