// Rydder dubletter: et selskap som er lagt til på nytt (via Brønnøysund eller uten org.nr.) selv om det
// allerede står i markedslisten. Alt som er lagt inn (møter, pitch, notater) flyttes til selskapet i listen.
import data from '@/data/marked.json';
import type { MarkedData, Selskap } from './types';
import { endreEkstra, lesEkstra } from './markedEkstra';
import { endreKunder, flyttKunde, kunderAktivert, lesKunder, sammeNavn } from './kundeLager';

const m = data as unknown as MarkedData;
let sist = 0;

/** Finner selskapet i den faste listen med samme navn (bare når det er entydig). */
export function finnFast(navn?: string, offisielt?: string, utenom?: string): Selskap | undefined {
  const n = [sammeNavn(navn), sammeNavn(offisielt)].filter(Boolean);
  const treff = m.selskaper.filter((s) => s.nokkel !== utenom && n.some((x) => x === sammeNavn(s.navn) || x === sammeNavn(s.offisieltNavn)));
  return treff.length === 1 ? treff[0] : undefined;
}

/** Kjøres høyst hvert femte minutt per server. Returnerer antall dubletter som ble slått sammen. */
export async function ryddDubletter(tving = false): Promise<number> {
  if (!kunderAktivert() || (!tving && Date.now() - sist < 5 * 60e3)) return 0;
  sist = Date.now();
  const ekstra = (await lesEkstra()).data;
  const kunder = await lesKunder();
  const par: [string, string][] = [];
  for (const s of Object.values(ekstra)) { const f = finnFast(s.navn, s.offisieltNavn, s.nokkel); if (f) par.push([s.nokkel, f.nokkel]); }
  const ekstraNavn = Object.values(ekstra).filter((s) => !par.some(([fra]) => fra === s.nokkel));
  for (const [n, k] of Object.entries(kunder)) {
    if (!n.startsWith('egen-')) continue;
    const navn = k.navn || n.slice(5).replace(/-/g, ' ');
    const f = finnFast(navn) || ekstraNavn.find((s) => sammeNavn(s.navn) === sammeNavn(navn));
    if (f) par.push([n, f.nokkel]);
  }
  if (!par.length) return 0;
  const harData = par.filter(([fra]) => kunder[fra]);
  if (harData.length) await endreKunder((d) => { for (const [fra, til] of harData) flyttKunde(d, fra, til, 'Opprydding'); });
  const ekstraBort = par.filter(([fra]) => ekstra[fra]).map(([fra]) => fra);
  if (ekstraBort.length) await endreEkstra((d) => { for (const n of ekstraBort) delete d[n]; });
  console.log('Slo sammen dubletter:', par.map((p) => p.join(' -> ')).join(', '));
  return par.length;
}
