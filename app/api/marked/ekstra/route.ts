// Legg til et selskap i markedslisten: søk i Brønnøysund, hent tall og lagre privat.
import { NextResponse } from 'next/server';
import { sokBrreg, hentSelskap } from '@/lib/brreg';
import { ekstraAktivert, endreEkstra, lesEkstra } from '@/lib/markedEkstra';
import { sammeNavn } from '@/lib/kundeLager';
import data from '@/data/marked.json';
import type { MarkedData } from '@/lib/types';

export const dynamic = 'force-dynamic';
const m = data as unknown as MarkedData;
const tekst = (v: unknown, maks: number) => (typeof v === 'string' ? v.trim().slice(0, maks) : undefined);

export async function GET(req: Request) {
  const q = tekst(new URL(req.url).searchParams.get('sok'), 80);
  if (!q || q.length < 2) return NextResponse.json({ treff: [] });
  try {
    const treff = await sokBrreg(q);
    const ekstra = await lesEkstra().then((x) => Object.keys(x.data)).catch(() => [] as string[]);
    const finnes = new Set([...m.selskaper.map((s) => s.orgnr), ...ekstra]);
    return NextResponse.json({ treff: treff.map((t) => ({ ...t, iListen: finnes.has(t.orgnr) })) });
  } catch (e) { return NextResponse.json({ feil: (e as Error).message }, { status: 502 }); }
}

export async function POST(req: Request) {
  if (!ekstraAktivert()) return NextResponse.json({ feil: 'Lagring er ikke aktivert' }, { status: 503 });
  const b = await req.json().catch(() => null);
  const orgnr = tekst(b?.orgnr, 9), sektor = tekst(b?.sektor, 30), av = tekst(b?.av, 60) || 'Ukjent';
  if (!orgnr || !/^\d{9}$/.test(orgnr)) return NextResponse.json({ feil: 'Ugyldig org.nr.' }, { status: 400 });
  if (!sektor || !m.sektorer.some((s) => s.id === sektor)) return NextResponse.json({ feil: 'Velg sektor' }, { status: 400 });
  if (m.selskaper.some((s) => s.orgnr === orgnr)) return NextResponse.json({ ok: true, nokkel: orgnr, fantes: true });
  try {
    // Samme navn som et selskap som alt står i listen gir dubletter (som «Abbott Norge» to ganger)
    const ekstra = Object.values((await lesEkstra()).data);
    if (ekstra.some((s) => s.orgnr === orgnr)) return NextResponse.json({ ok: true, nokkel: orgnr, fantes: true });
    const navn = tekst(b?.navn, 80);
    const lik = [...m.selskaper, ...ekstra].find((s) => navn && sammeNavn(s.navn) === sammeNavn(navn));
    if (lik) return NextResponse.json({ feil: `«${lik.navn}» står allerede i listen. Velg det, eller gi dette selskapet et annet navn.`, finnes: lik.nokkel }, { status: 409 });
    const s = await hentSelskap(orgnr, sektor, av, tekst(b?.navn, 80), tekst(b?.gruppe, 60));
    await endreEkstra((d) => { d[orgnr] = s; });
    return NextResponse.json({ ok: true, nokkel: orgnr, selskap: s });
  } catch (e) { return NextResponse.json({ feil: (e as Error).message.slice(0, 200) }, { status: 500 }); }
}

export async function DELETE(req: Request) {
  if (!ekstraAktivert()) return NextResponse.json({ feil: 'Lagring er ikke aktivert' }, { status: 503 });
  const orgnr = tekst(new URL(req.url).searchParams.get('orgnr'), 9);
  if (!orgnr) return NextResponse.json({ feil: 'Mangler org.nr.' }, { status: 400 });
  await endreEkstra((d) => { delete d[orgnr]; });
  return NextResponse.json({ ok: true });
}
