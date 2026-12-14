// Tester at kostnadsgrensene håndheves i koden (ingen API-kall; utfør() er en simulering).
import { KiKjoring, BudsjettStopp, øvreGrense, grenser } from '@/lib/ki/budsjett';
let feil = 0;
const sjekk = (navn: string, ok: boolean) => { console.log(`${ok ? 'OK ' : 'FEIL'} ${navn}`); if (!ok) feil++; };
const svar = (inn: number, ut: number, model = 'claude-haiku-5-5') => async () => ({ model, usage: { input_tokens: inn, output_tokens: ut }, svar: 'x' });
(async () => {
  process.env.KI_MAANED_USD = '50'; process.env.KI_KJORING_USD = '3';
  sjekk('variabler kan ikke heve grensene over 20 / 0,50', grenser().maaned === 20 && grenser().kjoring === 0.5);
  delete process.env.KI_MAANED_USD; delete process.env.KI_KJORING_USD;
  sjekk('ukjent modell gir ingen kostnadsberegning', øvreGrense('claude-ukjent', 'x', 100) === null);

  // 1) Ukjent pris: kallet gjøres ikke, kjøringen stoppes
  let kalt = false;
  const k1 = new KiKjoring({ lopende: 0, viktig: 0, manuell: 0 }, 'felles', 'test', 'lopende');
  const r1 = await k1.kall({ modell: 'claude-ukjent', maxTokens: 100, innTekst: 'x', dokumenter: [], formaal: 't' }, async () => { kalt = true; return { model: 'x', svar: 1 }; });
  sjekk('ukjent pris: ingen kall', r1 === null && !kalt && k1.erStoppet);

  // 2) Per kjøring: Opus med stor max_tokens får ikke plass når 0,45 er brukt
  const k2 = new KiKjoring({ lopende: 0, viktig: 0, manuell: 0 }, 'felles', 'test', 'lopende');
  (k2.logg as { kostnad: number }).kostnad = 0.45;
  kalt = false;
  const r2 = await k2.kall({ modell: 'claude-opus-5-5', maxTokens: 5000, innTekst: 'x'.repeat(4000), dokumenter: [], formaal: 't' }, async () => { kalt = true; return { model: 'claude-opus-5-5', svar: 1 }; });
  sjekk('grense per kjøring: kallet hoppes over før det gjøres', r2 === null && !kalt && k2.logg.hoppetOver === 1);

  // 3) Månedsgrense og pott
  const k3 = new KiKjoring({ lopende: 10.999, viktig: 0, manuell: 0 }, 'felles', 'test', 'lopende');
  kalt = false;
  const r3 = await k3.kall({ modell: 'claude-haiku-5-5', maxTokens: 9000, innTekst: 'x'.repeat(20000), dokumenter: [], formaal: 't' }, async () => { kalt = true; return { model: 'claude-haiku-5-5', svar: 1 }; });
  sjekk('potten for løpende analyse er brukt opp: ingen kall', r3 === null && !kalt);
  const r3b = await k3.kall({ modell: 'claude-haiku-5-5', maxTokens: 9000, innTekst: 'x'.repeat(20000), dokumenter: [], formaal: 't', pott: 'viktig' }, svar(8000, 2000));
  sjekk('pott for viktige saker kan fortsatt brukes', r3b === 'x' && k3.logg.kall.length === 1 && k3.logg.kall[0].pott === 'viktig');
  const k3c = new KiKjoring({ lopende: 11, viktig: 6, manuell: 2.99 }, 'felles', 'test', 'manuell');
  sjekk('månedsgrensen: ingenting ledig når 9,99 er brukt', k3c.ledig('manuell') <= 0.01);

  // 4) Faktisk kostnad føres fra tokenbruk
  const k4 = new KiKjoring({ lopende: 0, viktig: 0, manuell: 0 }, 'felles', 'test', 'lopende');
  await k4.kall({ modell: 'claude-haiku-5-5', maxTokens: 9000, innTekst: 'x'.repeat(1000), dokumenter: ['d1'], formaal: 't' }, svar(1_000_000, 0));
  sjekk('kostnad fra tokenbruk (1 M inn på Haiku = $0,10)', Math.abs(k4.logg.kostnad - 0.1) < 1e-9 && k4.logg.kall[0].dokumenter[0] === 'd1');

  // 5) API-feil: ingen nye forsøk, kjøringen stopper; 5xx føres med øvre grense
  const k5 = new KiKjoring({ lopende: 0, viktig: 0, manuell: 0 }, 'felles', 'test', 'lopende');
  let n = 0;
  try { await k5.kall({ modell: 'claude-haiku-5-5', maxTokens: 9000, innTekst: 'x', dokumenter: [], formaal: 't' }, async () => { n++; throw Object.assign(new Error('overbelastet'), { status: 529 }); }); } catch (e) { sjekk('feil kastes som BudsjettStopp', e instanceof BudsjettStopp); }
  const etter = await k5.kall({ modell: 'claude-haiku-5-5', maxTokens: 9000, innTekst: 'x', dokumenter: [], formaal: 't' }, async () => { n++; return { model: 'claude-haiku-5-5', svar: 1 }; });
  sjekk('ingen nye forsøk og ingen flere kall etter feil', n === 1 && etter === null && k5.erStoppet);
  sjekk('5xx føres med øvre grense (kan ha kostet)', k5.logg.kostnad > 0);
  const k6 = new KiKjoring({ lopende: 0, viktig: 0, manuell: 0 }, 'felles', 'test', 'lopende');
  try { await k6.kall({ modell: 'claude-haiku-5-5', maxTokens: 9000, innTekst: 'x', dokumenter: [], formaal: 't' }, async () => { throw Object.assign(new Error('workspace'), { status: 400 }); }); } catch { /* forventet */ }
  sjekk('4xx føres uten kostnad', k6.logg.kostnad === 0 && k6.logg.feil.length === 1);

  console.log(feil ? `\n${feil} feil` : '\nAlle budsjettsjekker bestått.');
  process.exit(feil ? 1 : 0);
})();
