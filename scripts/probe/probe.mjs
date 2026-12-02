const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
const r = await fetch('https://statsregnskapet.dfo.no/departementer', { headers: UA });
const h = await r.text();
for (const k of ['endpoint', 'api', '__', 'window']) {
  const idx = [...h.matchAll(new RegExp(k, 'g'))].slice(0, 5).map((m) => m.index);
  for (const i of idx) console.log('CTX', k, h.slice(Math.max(0, i - 150), i + 250).replace(/\s+/g, ' '));
}
console.log('LEN', h.length, 'TAIL', h.slice(-1500).replace(/\s+/g, ' '));
