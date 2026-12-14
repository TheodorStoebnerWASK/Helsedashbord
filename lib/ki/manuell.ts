// Manuelle KI-analyser fra dashbordet (en rådgiver trykker på en knapp). Føres i potten «manuelle analyser og testing»
// i privat lagring, med reservasjon av øvre kostnadsgrense før kallet, slik at to samtidige forespørsler ikke kan gå
// over grensen. Ingen KI-kall skjer når rådgivere åpner sider, søker, filtrerer eller navigerer.
import { lesFil, endreFil } from '@/lib/overvaking/lager';
import { TESTANDEL, bruktIMåned, faktisk, grenser, måned, øvreGrense, type Forbruk, type Kjoring } from './budsjett';
import { lesForbruk } from './lager';

const NAVN = 'ki-forbruk-manuell';

const tom = (): Forbruk => ({ kjoringer: [] });
export const lesManuelt = () => lesFil<Forbruk>(NAVN, tom);

/** Samlet forbruk denne måneden: automatiske kjøringer (repo) og manuelle (privat lagring). */
export async function samletForbruk() {
  const auto = lesForbruk();
  const man = await lesManuelt().catch(tom);
  const a = bruktIMåned(auto).per, m = bruktIMåned(man).per;
  return { auto, man, per: { lopende: a.lopende + m.lopende, viktig: a.viktig + m.viktig, manuell: a.manuell + m.manuell } };
}

export class IkkeBudsjett extends Error {}

/**
 * Gjør ett manuelt kall innenfor budsjettet. `utfør` gjør selve API-kallet og returnerer modell, tokenbruk og svar.
 * Kaster IkkeBudsjett når øvre kostnadsgrense ikke får plass, eller når kostnaden ikke kan beregnes.
 */
export async function manueltKall<T>(opt: { modell: string; maxTokens: number; innTekst: string; dokumenter: string[]; formaal: string; av: string },
  utfør: () => Promise<{ model: string; usage?: Parameters<typeof faktisk>[1]; svar: T }>): Promise<T> {
  const anslag = øvreGrense(opt.modell, opt.innTekst, opt.maxTokens);
  if (anslag === null) throw new IkkeBudsjett(`Kostnaden for ${opt.modell} kan ikke beregnes, så analysen startes ikke.`);
  const g = grenser();
  const repo = bruktIMåned(lesForbruk()).per;
  const auto = repo.lopende + repo.viktig;
  const repoManuell = repo.manuell; // historiske testkjøringer i GitHub Actions bruker samme pott
  const id = `${new Date().toISOString()}-${Math.random().toString(36).slice(2, 8)}`;
  // Reserver øvre grense før kallet
  const ok = await endreFil<Forbruk, boolean>(NAVN, tom, (f) => {
    const m = bruktIMåned(f).per.manuell + repoManuell;
    // Potten deles: høyst TESTANDEL til historiske tester i GitHub Actions (som ikke ser denne lagringen), resten her
    const her = bruktIMåned(f).per.manuell;
    if (m + anslag > g.potter.manuell || her + anslag > g.potter.manuell - TESTANDEL || auto + m + anslag > g.maaned || anslag > g.kjoring) return false;
    const k: Kjoring = { id, tid: new Date().toISOString(), plattform: 'pa', jobb: `manuell: ${opt.formaal}`, pott: 'manuell', kostnad: anslag, kall: [{ tid: new Date().toISOString(), modell: opt.modell, kostnad: anslag, inn: 0, ut: 0, anslag, dokumenter: opt.dokumenter, formaal: `${opt.formaal} (reservert)`, pott: 'manuell' }],
      analyserteDokumenter: opt.dokumenter.length, funn: 0, ingenFunn: 0, gjenbrukt: 0, iKo: 0, hoppetOver: 0, feil: [] };
    f.kjoringer.unshift(k);
    f.kjoringer = f.kjoringer.filter((x) => x.tid.slice(0, 7) >= måned(new Date(Date.now() - 400 * 864e5)));
    return true;
  });
  if (!ok) throw new IkkeBudsjett('Budsjettet for manuelle analyser denne måneden er brukt opp, eller analysen ville gått over grensen per kjøring.');
  let k = anslag, feil: string | undefined, r: Awaited<ReturnType<typeof utfør>> | undefined;
  try { r = await utfør(); k = faktisk(r.model, r.usage) ?? anslag; }
  catch (e) { const st = (e as { status?: number }).status; feil = String((e as Error).message || e).slice(0, 200); if (st && st >= 400 && st < 500) k = 0; }
  await endreFil<Forbruk, void>(NAVN, tom, (f) => {
    const x = f.kjoringer.find((y) => y.id === id); if (!x) return;
    x.kostnad = Math.round(k * 1e6) / 1e6;
    x.kall[0] = { ...x.kall[0], modell: r?.model || opt.modell, kostnad: x.kostnad, inn: r?.usage?.input_tokens || 0, ut: r?.usage?.output_tokens || 0, formaal: opt.formaal, feil };
    x.funn = r ? 1 : 0; if (feil) x.feil = [feil];
  });
  if (!r) throw new Error(feil || 'KI-kallet feilet');
  return r.svar;
}
