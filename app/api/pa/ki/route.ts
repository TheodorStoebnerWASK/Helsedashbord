// Kostnadsoversikt for KI-agenten (felles for WA Helse og WA Public Affairs). Bare lesing; ingen KI-kall.
import { grenser, bruktIMåned, måned, POTTNAVN, type Kjoring, type Pott } from '@/lib/ki/budsjett';
import { lesAnalyser } from '@/lib/ki/lager';
import { samletForbruk } from '@/lib/ki/manuell';
import { lesRadar } from '@/lib/radar/visning';

export const dynamic = 'force-dynamic';

export async function GET() {
  const g = grenser();
  const { auto, man, per } = await samletForbruk();
  const m = måned();
  const kjoringer: Kjoring[] = [...auto.kjoringer, ...man.kjoringer].sort((a, b) => b.tid.localeCompare(a.tid));
  const denne = kjoringer.filter((k) => k.tid.startsWith(m));
  const totalt = per.lopende + per.viktig + per.manuell;
  const { analyser, ko } = lesAnalyser();
  const alle = Object.values(analyser);
  const iMnd = alle.filter((a) => a.dato.startsWith(m));
  // Andel funn rådgiverne vurderer som relevante: vurderinger på signaler som inngår i KI-analyserte saker med funn
  const radar = await lesRadar().catch(() => null);
  let relevant = 0, irrelevant = 0, usikker = 0;
  if (radar) {
    const kiSignaler = new Set(alle.filter((a) => !a.ingenFunn).flatMap((a) => a.signaler));
    for (const [id, v] of Object.entries(radar.vurderinger)) if (kiSignaler.has(id)) { if (v.status === 'relevant') relevant++; else if (v.status === 'irrelevant') irrelevant++; else usikker++; }
  }
  const siste = kjoringer[0];
  return Response.json({
    maaned: m, grenser: g, potter: (Object.keys(g.potter) as Pott[]).map((p) => ({ id: p, navn: POTTNAVN[p], grense: g.potter[p], brukt: Math.round(per[p] * 1e4) / 1e4 })),
    brukt: Math.round(totalt * 1e4) / 1e4, igjen: Math.max(0, Math.round((g.maaned - totalt) * 1e4) / 1e4),
    kjoringer: kjoringer.slice(0, 30).map((k) => ({ tid: k.tid, jobb: k.jobb, pott: k.pott, kostnad: k.kostnad, kall: k.kall.length, dokumenter: k.analyserteDokumenter, funn: k.funn, ingenFunn: k.ingenFunn, gjenbrukt: k.gjenbrukt, hoppetOver: k.hoppetOver, iKo: k.iKo, feil: k.feil, stoppet: k.stoppet })),
    analyserteDokumenter: denne.reduce((n, k) => n + k.analyserteDokumenter, 0),
    funn: iMnd.filter((a) => !a.ingenFunn).length, ingenFunn: iMnd.filter((a) => a.ingenFunn).length,
    perPlattform: { pa: iMnd.filter((a) => a.plattform === 'pa').length, helse: iMnd.filter((a) => a.plattform === 'helse').length },
    totaltAnalysert: alle.length, ko: ko?.antall ?? 0,
    vurderinger: { relevant, irrelevant, usikker, andel: relevant + irrelevant ? Math.round((relevant / (relevant + irrelevant)) * 100) : null },
    siste: siste ? { tid: siste.tid, jobb: siste.jobb, kostnad: siste.kostnad, feil: siste.feil, stoppet: siste.stoppet } : null,
    nokkel: !!process.env.ANTHROPIC_API_KEY,
    forrigeMaaned: Math.round(bruktIMåned(auto, måned(new Date(Date.now() - 31 * 864e5))).totalt * 1e4) / 1e4,
  });
}
