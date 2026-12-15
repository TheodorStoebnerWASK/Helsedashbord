// Grunnprofiler for politisk eksponering (config/pa/eksponering.json). Bygges automatisk ut fra næringskode og
// konsesjoner hos Finanstilsynet, og kan suppleres eller rettes av rådgiverne i den enkelte profilen.
// Begrepene er regulatoriske avhengigheter (lover, ordninger, konsesjoner), ikke bransjenavn: et treff gir begrunnet
// mulig eksponering for akkurat de virksomhetene som har avhengigheten.
import cfg from '@/config/pa/eksponering.json';

interface Post { prefiks?: string; lisens?: string; /** Kildetekst for registreringer som ikke er konsesjoner (Nkom) */ tekst?: string; sektor?: string; /** Næringskoder sektorprofilen ikke gjelder for (f.eks. vakttjenester i sektoren forsvar og sikkerhet) */ utenNace?: string[]; navn?: string; forretningsmodell?: string; lover?: string[]; ordninger?: string[]; begreper?: string[]; myndigheter?: string[] }
export interface Grunnprofil {
  kilder: string[]; forretningsmodell?: string;
  lover: string[]; ordninger: string[]; begreper: string[]; myndigheter: string[];
  /** Hvilken næringskode eller konsesjon hvert begrep kommer fra (første kilde) */
  kildeFor: Record<string, string>;
}
const NACE = (cfg.nace as Post[]).slice().sort((a, b) => (b.prefiks!.length - a.prefiks!.length));
const LIS = cfg.lisenser as Post[];
// Grunnprofiler etter sektor i markedsregisteret, for virksomheter der næringskoden ikke viser hva de driver med
// (f.eks. elektronikkprodusenter som leverer til forsvaret). Sektoren settes i config/pa/univers-tillegg.json.
const SEK = ((cfg as { sektorer?: Post[] }).sektorer || []);
const kildeTekst = (p: Post) => (p.prefiks ? `${p.navn} (næringskode ${p.prefiks})` : p.sektor ? `${p.navn} (sektor i markedsregisteret)` : p.tekst || `konsesjon for ${p.lisens!.toLowerCase()}`);

const cache = new Map<string, Grunnprofil | null>();
export function grunnprofil(nace: string[], lisenser: string[] = [], sektor?: string): Grunnprofil | null {
  const nøkkel = `${nace.join(',')}|${lisenser.join(',')}|${sektor || ''}`;
  if (cache.has(nøkkel)) return cache.get(nøkkel)!;
  const poster: Post[] = [];
  // Mest presise næringskode per kode (10.51 meieri, ikke hele næringsmiddelindustrien)
  for (const k of nace.slice(0, 2)) { const p = NACE.find((x) => k.startsWith(x.prefiks!)); if (p && !poster.includes(p)) poster.push(p); }
  if (sektor) { const p = SEK.find((x) => x.sektor === sektor && !(x.utenNace || []).some((k) => nace[0]?.startsWith(k))); if (p && !poster.some((x) => x.navn === p.navn)) poster.push(p); }
  for (const l of lisenser) { const p = LIS.find((x) => l.toLowerCase().startsWith(x.lisens!.toLowerCase())); if (p && !poster.includes(p)) poster.push(p); }
  const g: Grunnprofil | null = poster.length ? {
    kilder: poster.map(kildeTekst),
    forretningsmodell: poster.find((p) => p.forretningsmodell)?.forretningsmodell,
    lover: [...new Set(poster.flatMap((p) => p.lover || []))], ordninger: [...new Set(poster.flatMap((p) => p.ordninger || []))],
    begreper: [...new Set(poster.flatMap((p) => p.begreper || []))], myndigheter: [...new Set(poster.flatMap((p) => p.myndigheter || []))],
    kildeFor: {},
  } : null;
  if (g) for (const p of poster) for (const t of [...(p.lover || []), ...(p.ordninger || []), ...(p.begreper || [])]) g.kildeFor[t.toLowerCase()] ??= kildeTekst(p);
  if (cache.size > 20000) cache.clear();
  cache.set(nøkkel, g);
  return g;
}
