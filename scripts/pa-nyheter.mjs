// WA Public Affairs: hyppig nyhetsoppdatering (hver time på dagtid). Henter bare nyhetene, ikke Stortinget og
// regjeringen, så den går raskt. Forsidestrømmene har bare 20–40 saker, så uten hyppige kjøringer forsvinner
// artikler før de blir fanget opp. Representanter og statsråder til politikkfilteret leses fra forrige fulle kjøring.
// Bruk: node scripts/pa-nyheter.mjs
import { readFile, writeFile } from 'node:fs/promises';
import { lagRegler } from './lib/klassifiser.mjs';
import { hentNyheter, KILDER_PA } from './lib/nyheter.mjs';
import { lagPaNyhetKlassifiser } from './lib/paNyhetKlassifiser.mjs';

const ROT = new URL('..', import.meta.url).pathname;
const les = async (f, std) => { try { return JSON.parse(await readFile(ROT + f, 'utf8')); } catch { return std; } };
const taks = await les('config/pa/taksonomi.json');
const regler = lagRegler(taks);
const kategoriAv = Object.fromEntries(taks.temaer.map((t) => [t.id, t.kategori]));
const dash = await les('data/pa/dashboard.json', {});
const representanter = Object.values(dash.personer || {}).filter((p) => p.aktiv).map((p) => p.navn);
const regjering = (dash.hod?.personer || []).map((p) => p.navn);
if (!representanter.length) { console.log('Mangler representanter fra forrige kjøring; avbryter.'); process.exit(0); }

const nyheter = await les('data/pa/nyheter.json', {});
const før = Object.keys(nyheter).length;
const status = await hentNyheter(nyheter, { kilder: KILDER_PA, dager: 45, maksPerKilde: 150, klassifiser: lagPaNyhetKlassifiser({ regler, kategoriAv, representanter, regjering }) });
await writeFile(ROT + 'data/pa/nyheter.json', JSON.stringify(nyheter));
const feil = Object.entries(status).filter(([, s]) => !s.ok).map(([k]) => k);
console.log(`Nyheter: ${før} før, ${Object.keys(nyheter).length} etter.${feil.length ? ` Feilet: ${feil.join(', ')}` : ''}`);
