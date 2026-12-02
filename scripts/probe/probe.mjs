// Midlertidig: ser på strukturen i Poll of polls og statsregnskapet.dfo.no.
const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
const tekst = async (u) => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(20000) }); return [r.status, await r.text()]; };
let [s, t] = await tekst('https://www.pollofpolls.no/?cmd=Stortinget&do=visallesnitt');
console.log('POP', s, t.length);
const i = t.indexOf('<table');
console.log('POPTABLE', t.slice(i, i + 3000).replace(/\s+/g, ' '));
console.log('POPLINKS', [...new Set([...t.matchAll(/href="(\?cmd=[^"]+)"/g)].map((m) => m[1]))].slice(0, 60).join(' '));
[s, t] = await tekst('https://www.pollofpolls.no/?cmd=Stortinget&do=snitt');
const j = t.indexOf('<table');
console.log('SNITT', t.slice(j, j + 2500).replace(/\s+/g, ' '));
[s, t] = await tekst('https://statsregnskapet.dfo.no/');
console.log('DFO scripts', [...t.matchAll(/src="([^"]+\.js)"/g)].map((m) => m[1]).join(' '));
console.log('DFO api', [...new Set([...t.matchAll(/https?:\/\/[^"'\s<>]*api[^"'\s<>]*/g)].map((m) => m[0]))].slice(0, 20).join(' '));
for (const src of [...t.matchAll(/src="([^"]+\.js)"/g)].map((m) => m[1]).slice(0, 6)) {
  const u = new URL(src, 'https://statsregnskapet.dfo.no/').href;
  const [, js] = await tekst(u);
  console.log('JS', u, js.length, [...new Set([...js.matchAll(/["'`](\/?(?:api|data)[^"'`]{2,80})["'`]/g)].map((m) => m[1]))].slice(0, 40).join(' '));
  console.log('JSURL', [...new Set([...js.matchAll(/https?:\/\/[a-z0-9.-]+\/[^"'`\s]{0,60}/g)].map((m) => m[0]))].slice(0, 25).join(' '));
}
