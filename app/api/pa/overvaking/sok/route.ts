// Forhåndsvisning av et søk før det lagres, og treffene for et nøkkelord. Leser bare det felles datagrunnlaget,
// ingen brukerdata. Beskyttet av middleware.
import type { NextRequest } from 'next/server';
import { treff } from '@/lib/overvaking/motor';
import { ordUttrykk } from '@/lib/overvaking/sok';
import { kort, type Filter, type Kilde, type Treff } from '@/lib/overvaking/typer';

export const dynamic = 'force-dynamic';

const KILDER: Kilde[] = ['stortinget', 'regjeringen', 'media'];
function svar(uttrykk: string, filter: Filter, navn: string, maks: number) {
  const { feil, liste } = treff(uttrykk, filter);
  if (feil) return Response.json({ feil }, { status: 400 });
  const perKilde = Object.fromEntries(KILDER.map((k) => [k, liste.filter((r) => r.dok.kilde === k).length]));
  const siste90 = liste.filter((r) => r.dok.dato >= new Date(Date.now() - 90 * 864e5).toISOString()).length;
  const ut: Treff[] = liste.slice(0, maks).map((r) => ({ dok: { ...kort(r.dok), ingress: r.dok.ingress?.slice(0, 280), frist: r.dok.frist, typer: r.dok.typer }, ny: false, kilder: [{ mal: '', navn, ord: r.ord, felt: r.felt }] }));
  return Response.json({ antall: liste.length, siste90, perKilde, treff: ut });
}

export async function POST(req: NextRequest) {
  let b: { uttrykk?: string; filter?: Filter };
  try { b = await req.json(); } catch { return Response.json({ feil: 'Ugyldig forespørsel' }, { status: 400 }); }
  const f = b.filter || {};
  const filter: Filter = {};
  for (const k of ['kilder', 'kategorier', 'komiteer', 'typer', 'fylker', 'departementer'] as const) if (Array.isArray(f[k]) && f[k]!.length) (filter as Record<string, unknown>)[k] = (f[k] as unknown[]).slice(0, 40);
  return svar(String(b.uttrykk || '').slice(0, 2000), filter, 'Forhåndsvisning', 60);
}

export async function GET(req: NextRequest) {
  const ord = (req.nextUrl.searchParams.get('ord') || '').trim().slice(0, 80);
  if (ord.length < 2) return Response.json({ feil: 'Skriv inn et nøkkelord.' }, { status: 400 });
  const kilder = (req.nextUrl.searchParams.get('kilder') || '').split(',').filter((k): k is Kilde => KILDER.includes(k as Kilde));
  return svar(ordUttrykk(ord), kilder.length ? { kilder } : {}, ord, 150);
}
