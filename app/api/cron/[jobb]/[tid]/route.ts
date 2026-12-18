import { NextResponse } from 'next/server';
import { JOBBER, REPO, type Jobb } from '@/lib/utlosere';
import { likeTekster } from '@/lib/innloggingsvern';

export const dynamic = 'force-dynamic';

// Kalles av Vercel Cron (se vercel.json). Vercel sender CRON_SECRET som Bearer-token.
// Ruten starter bare den navngitte GitHub-jobben, og bare hvis den ikke allerede kjører eller står i kø.
export async function GET(req: Request, { params }: { params: Promise<{ jobb: string }> }) {
  const hemmelig = process.env.CRON_SECRET;
  const auth = req.headers.get('authorization') ?? '';
  if (!hemmelig || !likeTekster(auth, `Bearer ${hemmelig}`)) return new NextResponse('Ikke tilgang', { status: 401 });

  const { jobb } = await params;
  const j = JOBBER[jobb as Jobb];
  if (!j) return NextResponse.json({ ok: false, feil: 'Ukjent jobb' }, { status: 404 });

  const token = process.env.GITHUB_DISPATCH_TOKEN;
  if (!token) return NextResponse.json({ ok: false, feil: 'GITHUB_DISPATCH_TOKEN mangler' }, { status: 503 });
  const gh = (sti: string, init?: RequestInit) =>
    fetch(`https://api.github.com/repos/${REPO}/actions/workflows/${j.fil}${sti}`, {
      ...init,
      headers: { Authorization: `Bearer ${token}`, Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28', 'User-Agent': 'wa-dashbord-cron' },
      cache: 'no-store',
    });

  for (const status of ['queued', 'in_progress']) {
    const r = await gh(`/runs?status=${status}&per_page=1`);
    if (!r.ok) { console.warn(`cron ${jobb}: GitHub svarte ${r.status} på kjørelisten: ${(await r.text()).slice(0, 300)}`); continue; }
    const antall = (await r.json()).total_count ?? 0;
    if (antall > 0) {
      console.log(`cron ${jobb}: ${j.fil} har ${antall} kjøring(er) med status ${status}, starter ikke ny`);
      return NextResponse.json({ ok: true, startet: false, grunn: `${j.fil} kjører allerede` });
    }
  }
  let r = await gh('/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main' }) });
  if (r.status >= 500) { await new Promise((ok) => setTimeout(ok, 3000)); r = await gh('/dispatches', { method: 'POST', body: JSON.stringify({ ref: 'main' }) }); }
  if (r.status !== 204) {
    const melding = (await r.text()).slice(0, 300);
    console.error(`cron ${jobb}: GitHub avviste start av ${j.fil} (${r.status}): ${melding}`);
    return NextResponse.json({ ok: false, feil: `GitHub svarte ${r.status}`, melding }, { status: 502 });
  }
  console.log(`cron ${jobb}: startet ${j.fil}`);
  return NextResponse.json({ ok: true, startet: true, jobb: j.fil });
}
