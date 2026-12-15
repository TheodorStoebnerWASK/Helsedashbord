import data from '@/data/access.json';
import { lesAnalyserForVisning as lesAnalyser } from '@/lib/ki/lager';

// Store data lastes bare når fanen åpnes. Beskyttet av middleware som resten.
export const dynamic = 'force-static';

export function GET() {
  // KI-vurderinger av beslutninger i Beslutningsforum (WA Helse), i kort form. Lages i radarkjøringen, aldri når siden åpnes.
  const ki = Object.fromEntries(Object.values(lesAnalyser().analyser).filter((a) => a.plattform === 'helse').map((a) => [a.sak, {
    ingenFunn: a.ingenFunn, grunn: a.ingenFunnGrunn, overskrift: a.overskrift, konsekvenser: a.konsekvenser, behov: a.behov, tidspunkt: a.tidspunkt,
    prioritet: a.prioritet, prioritetGrunn: a.prioritetGrunn, sikkerhet: a.sikkerhet, usikkerhet: a.usikkerhet, dato: a.dato, varsle: a.varsle,
  }]));
  return Response.json({ ...data, ki }, { headers: { 'Cache-Control': 'private, max-age=300' } });
}
