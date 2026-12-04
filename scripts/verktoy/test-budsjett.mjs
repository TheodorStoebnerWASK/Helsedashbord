// Kjører DFØ-hentingen alene og skriver en kontroll (kjøres i GitHub Actions)
import { hentBudsjett, lesGulbok } from '../lib/budsjett.mjs';
const t0 = Date.now();
const d = await hentBudsjett({ gulbok: lesGulbok() });
const s = JSON.stringify(d);
console.log('tid', Math.round((Date.now() - t0) / 1000), 's, størrelse', s.length, 'poster', Object.keys(d.poster).length, 'virksomheter', Object.keys(d.virksomheter).length, 'sisteRegnskap', d.sisteRegnskap);
console.log('dep', JSON.stringify(d.navn.dep)); console.log('omr', JSON.stringify(d.navn.omr));
console.log('732.70', JSON.stringify(d.poster['073270'])); console.log('571.60', JSON.stringify(d.poster['057160']));
const sum = {};
for (const x of Object.values(d.poster)) { if (x.x) continue; for (const [a, r] of Object.entries(x.v)) { const z = (sum[a] ||= [0, 0, 0, 0, 0, 0]); r.forEach((v, i) => { z[i] += v || 0; }); } }
for (const [a, z] of Object.entries(sum)) console.log('utgifter', a, z.map((v) => Math.round(v / 1e6) + ' mrd').join(' | '));
console.log('vedtak 2022', JSON.stringify(d.props['2022']?.slice(0, 12)));
console.log('ekskl. omr', JSON.stringify(Object.fromEntries(Object.entries(d.navn.omr).map(([k,n])=>[k,n]))), 'antall x', Object.values(d.poster).filter(x=>x.x).length);
console.log('nye 2026', Object.entries(d.poster).filter(([,x])=>x.v['2026']?.[1] && !x.v['2025']).length, 'borte 2026', Object.entries(d.poster).filter(([,x])=>!x.v['2026'] && x.v['2025']?.[1]).length);
console.log('virksomheter', JSON.stringify(Object.entries(d.virksomheter).sort((a, b) => (b[1].aar['2025'] || 0) - (a[1].aar['2025'] || 0)).slice(0, 8)));
