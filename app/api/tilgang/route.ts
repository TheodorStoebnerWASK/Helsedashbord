import { cookies } from 'next/headers';
import { NAVN, STI, tilganger } from '@/lib/auth';

// Dashbordene den innloggede har tilgang til (brukes av velgeren øverst)
export const dynamic = 'force-dynamic';

export async function GET() {
  const c = await cookies();
  const har = await tilganger((n) => c.get(n)?.value);
  return Response.json(har.map((id) => ({ id, navn: NAVN[id], sti: STI[id] })), { headers: { 'Cache-Control': 'private, no-store' } });
}
