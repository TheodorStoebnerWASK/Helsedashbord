import { NextResponse } from 'next/server';
import { TILGANGER, cookieFor } from '@/lib/auth';

export async function POST() {
  const res = NextResponse.json({ ok: true });
  for (const s of TILGANGER) res.cookies.delete(cookieFor(s));
  return res;
}
