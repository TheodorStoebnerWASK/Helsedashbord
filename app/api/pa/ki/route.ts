// Kostnadsoversikt for KI-agenten (felles for WA Helse og WA Public Affairs). Bare lesing; ingen KI-kall.
import { grenser, bruktIMåned, måned, POTTNAVN, type Kjoring, type Pott } from '@/lib/ki/budsjett';
import { lesAnalyserForVisning as lesAnalyser } from '@/lib/ki/lager';
import { samletForbruk } from '@/lib/ki/manuell';
import { lesRadar } from '@/lib/radar/visning';
import { brukerFraCookie, COOKIE_BRUKER } from '@/lib/overvaking/lager';
import casebank from '@/config/ki/casebank.json';
import kilder from '@/data/pa/radar/kilder.json';
import type { NextRequest } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET(req: NextRequest) {
  // Rådgivernes egne caser og begrunnelser kan inneholde kundedialog: bare for innloggede
  const meg = brukerFraCookie(req.cookies.get(COOKIE_BRUKER)?.value);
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
  const arter: Record<string, number> = { relevant: 0, irrelevant: 0, feilkobling: 0, feilvurdering: 0, kjent: 0, godt: 0, usikker: 0 };
  const sisteTilbake: { tid: string; art: string; notat?: string }[] = [];
  if (radar) {
    const kiSignaler = new Set(alle.filter((a) => !a.ingenFunn).flatMap((a) => a.signaler));
    for (const [id, v] of Object.entries(radar.vurderinger)) {
      if (kiSignaler.has(id)) { if (v.status === 'relevant') relevant++; else if (v.status === 'irrelevant') irrelevant++; else usikker++; }
      arter[v.art || v.status] = (arter[v.art || v.status] || 0) + 1;
      if (v.notat) sisteTilbake.push({ tid: v.dato, art: v.art || v.status, notat: v.notat });
    }
  }
  // Kildedekning: hvilke dokumenttyper som hentes i fulltekst, og hvor det er hull
  const kildedekning = Object.values(kilder as Record<string, { id?: string; navn?: string; fulltekst?: string; dokumenter?: number; feilet?: number; sistOk?: string; merknad?: string }>)
    .filter((k) => k && k.navn).map((k) => ({ navn: k.navn!, fulltekst: k.fulltekst || '', dokumenter: k.dokumenter ?? null, feilet: k.feilet ?? 0, sistOk: k.sistOk || null, merknad: k.merknad }));
  const egne = meg ? Object.values(radar?.referansecaser || {}) : [];
  const siste = kjoringer[0];
  return Response.json({
    maaned: m, grenser: g, potter: (Object.keys(g.potter) as Pott[]).map((p) => ({ id: p, navn: POTTNAVN[p], grense: g.potter[p], brukt: Math.round(per[p] * 1e4) / 1e4 })),
    brukt: Math.round(totalt * 1e4) / 1e4, igjen: Math.max(0, Math.round((g.maaned - totalt) * 1e4) / 1e4),
    kjoringer: kjoringer.slice(0, 30).map((k) => ({ tid: k.tid, jobb: k.jobb, pott: k.pott, kostnad: k.kostnad, kall: k.kall.length, dokumenter: k.analyserteDokumenter, funn: k.funn, ingenFunn: k.ingenFunn, gjenbrukt: k.gjenbrukt, hoppetOver: k.hoppetOver, iKo: k.iKo, feil: k.feil, stoppet: k.stoppet })),
    analyserteDokumenter: denne.reduce((n, k) => n + k.analyserteDokumenter, 0),
    funn: iMnd.filter((a) => !a.ingenFunn).length, ingenFunn: iMnd.filter((a) => a.ingenFunn).length,
    perPlattform: { pa: iMnd.filter((a) => a.plattform === 'pa').length, helse: iMnd.filter((a) => a.plattform === 'helse').length },
    // Kostnad per dashbord: hver analyse bærer sin andel av kallet den ble gjort i
    kostnadPerPlattform: { pa: Math.round(iMnd.filter((a) => a.plattform === 'pa').reduce((n, a) => n + (a.kostnad || 0), 0) * 1e4) / 1e4, helse: Math.round(iMnd.filter((a) => a.plattform === 'helse').reduce((n, a) => n + (a.kostnad || 0), 0) * 1e4) / 1e4 },
    totaltAnalysert: alle.length, ko: ko?.antall ?? 0,
    vurderinger: { relevant, irrelevant, usikker, andel: relevant + irrelevant ? Math.round((relevant / (relevant + irrelevant)) * 100) : null },
    siste: siste ? { tid: siste.tid, jobb: siste.jobb, kostnad: siste.kostnad, feil: siste.feil, stoppet: siste.stoppet } : null,
    nokkel: !!process.env.ANTHROPIC_API_KEY,
    feilede: kjoringer.filter((k) => k.feil.length).slice(0, 10).map((k) => ({ tid: k.tid, feil: k.feil[0].slice(0, 200) })),
    automatisk: kjoringer.find((k) => k.jobb === 'automatisk')?.tid || null,
    tilbakemeldinger: { arter, siste: meg ? sisteTilbake.sort((a, b) => b.tid.localeCompare(a.tid)).slice(0, 10) : [] },
    kildedekning,
    casebank: [...casebank.caser.map((c) => ({ ...c, fast: true })), ...egne.map((c) => ({ id: c.sak, tittel: c.tittel, dokument: c.dokument, url: c.url, formulering: c.formulering, selskaper: c.selskaper || [], betydning: c.betydning, tidligst: c.tidligst, behov: c.behov, hvorfor: c.hvorfor || c.burdeTidligere, art: c.art, utfall: c.utfall, fast: false }))],
    forrigeMaaned: Math.round(bruktIMåned(auto, måned(new Date(Date.now() - 31 * 864e5))).totalt * 1e4) / 1e4,
  });
}
