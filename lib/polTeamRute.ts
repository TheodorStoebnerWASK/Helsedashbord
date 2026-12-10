// Politikk: det teamet deler om politiske saker (ett lager per dashbord). Lagres privat i Vercel Blob, aldri i repoet.
//  - merket: saker en rådgiver har markert som særlig relevante for teamet
//  - koblinger: rettelser av de automatiske koblingene mellom saker og selskaper (lagt til eller fjernet)
import { NextResponse } from 'next/server';
import { lesJson, endreJson } from '@/lib/blobJson';
import { TESTFIL, kunderAktivert } from '@/lib/kundeLager';
import type { PolTeam } from '@/lib/politikk';

type PolSektor = 'helse' | 'maritim' | 'kritisk';

export function lagPolTeamRute(sektor: PolSektor) {
  // WA Helse har politikk/team.json fra før. De andre dashbordene får hver sin fil.
  const STI = sektor === 'helse' ? 'politikk/team.json' : `politikk/team-${sektor}.json`;
  const TOM: PolTeam = { merket: {}, koblinger: {} };
  const testfil = TESTFIL ? TESTFIL.replace(/\.json$/, sektor === 'helse' ? '-politikk.json' : `-politikk-${sektor}.json`) : undefined;

  async function les(): Promise<PolTeam> {
    if (testfil) { const fs = await import('node:fs'); return fs.existsSync(testfil) ? JSON.parse(fs.readFileSync(testfil, 'utf8')) : structuredClone(TOM); }
    return { ...TOM, ...((await lesJson<PolTeam>(STI)).data || {}) };
  }
  async function endre(f: (d: PolTeam) => void) {
    if (testfil) { const fs = await import('node:fs'); const d = await les(); f(d); fs.writeFileSync(testfil, JSON.stringify(d)); return d; }
    return endreJson<PolTeam, PolTeam>(STI, structuredClone(TOM), (d) => { d.merket ??= {}; d.koblinger ??= {}; f(d); return d; });
  }
  const tekst = (v: unknown, maks: number) => (typeof v === 'string' ? v.trim().slice(0, maks) : undefined);
  const gyldigId = (v?: string) => !!v && /^[a-z]+-[\w.-]{1,80}$/i.test(v);

  async function GET() {
    if (!kunderAktivert()) return NextResponse.json({ ...TOM, aktivert: false });
    try { return NextResponse.json({ ...(await les()), aktivert: true }); }
    catch (e) { return NextResponse.json({ feil: (e as Error).message }, { status: 502 }); }
  }

  async function POST(req: Request) {
    if (!kunderAktivert()) return NextResponse.json({ feil: 'Lagring er ikke aktivert' }, { status: 503 });
    const b = await req.json().catch(() => null);
    const id = tekst(b?.id, 100), av = tekst(b?.av, 60) || 'Ukjent', handling = tekst(b?.handling, 20);
    if (!gyldigId(id)) return NextResponse.json({ feil: 'Ugyldig sak' }, { status: 400 });
    const tid = new Date().toISOString();
    try {
      const d = await endre((d) => {
        if (handling === 'merk') d.merket[id!] = { av, tid, notat: tekst(b?.notat, 300) || undefined };
        else if (handling === 'avmerk') delete d.merket[id!];
        else if (handling === 'kobling') {
          const nokkel = tekst(b?.nokkel, 60);
          if (!nokkel) return;
          const k = d.koblinger[id!] ??= {};
          const fjern = new Set(k.fjern || []), legg = new Set(k.legg || []);
          if (b?.fjern) { fjern.add(nokkel); legg.delete(nokkel); } else { legg.add(nokkel); fjern.delete(nokkel); }
          d.koblinger[id!] = { legg: [...legg], fjern: [...fjern], av, tid };
        }
      });
      return NextResponse.json({ ...d, aktivert: true });
    } catch (e) { return NextResponse.json({ feil: (e as Error).message.slice(0, 200) }, { status: 500 }); }
  }
  return { GET, POST };
}
