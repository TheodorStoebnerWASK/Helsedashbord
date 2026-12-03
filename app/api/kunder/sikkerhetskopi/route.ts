// Sikkerhetskopiene av kundedataene: GET viser oversikten (antall, ikke innhold), POST tar en ny kopi nå.
// Ligger bak passordet (middleware) som resten av /api.
import { NextResponse } from 'next/server';
import { kunderAktivert, lesKunder } from '@/lib/kundeLager';
import { kopier, taKopi, tell } from '@/lib/sikkerhetskopi';

export const dynamic = 'force-dynamic';

export async function GET() {
  if (!kunderAktivert()) return NextResponse.json({ aktivert: false, kopier: [] });
  try {
    const [alle, na] = await Promise.all([kopier(), lesKunder('helse')]);
    return NextResponse.json({ aktivert: true, na: tell(na), kopier: alle.slice(0, 30), antall: alle.length });
  } catch (e) { return NextResponse.json({ aktivert: true, feil: (e as Error).message.slice(0, 200), kopier: [] }, { status: 500 }); }
}

export async function POST() {
  if (!kunderAktivert()) return NextResponse.json({ feil: 'Lagring er ikke aktivert' }, { status: 503 });
  try { return NextResponse.json({ ok: true, kopi: await taKopi('manuell') }); }
  catch (e) { return NextResponse.json({ feil: (e as Error).message.slice(0, 200) }, { status: 500 }); }
}
