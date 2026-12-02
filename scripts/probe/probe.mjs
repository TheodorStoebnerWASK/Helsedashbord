const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
const tekst = async (u, o = {}) => { const r = await fetch(u, { headers: { ...UA, ...(o.headers || {}) }, method: o.method, body: o.body, signal: AbortSignal.timeout(30000) }); return [r.status, await r.text(), r.headers.get('content-type')]; };
const [, h] = await tekst('https://statsregnskapet.dfo.no/');
const src = [...h.matchAll(/src="(\/static[^"]+\.js)"/g)].map((m) => m[1])[0];
const [, js] = await tekst('https://statsregnskapet.dfo.no' + src);
console.log('ENDP', [...js.matchAll(/endpoint[^,;]{0,120}/g)].slice(0, 10).map((m) => m[0]).join(' || '));
console.log('HTMLCFG', h.slice(0, 3000).replace(/\s+/g, ' ').match(/window\.[^<]{0,600}/g)?.join(' || '));
for (const u of ['https://statsregnskapet.dfo.no/api/page/', 'https://statsregnskapet.dfo.no/api/page/departementer', 'https://statsregnskapet.dfo.no/api/notifications', 'https://statsregnskapet.dfo.no/departementer']) {
  const [s, t, ct] = await tekst(u); console.log('TRY', s, u, ct, t.slice(0, 700).replace(/\s+/g, ' '));
}
const [s3, t3] = await tekst('https://www.pollofpolls.no/lastned.csv?tabell=liste_galluper&type=riks&start=2026-10-01&slutt=2026-12-31&kommuneid=0');
console.log('CSV', s3, t3.slice(0, 900).replace(/\n/g, ' ¶ '));
const [s4, t4] = await tekst('https://data.ssb.no/api/pxwebapi/v2/tables?query=departement&lang=no');
console.log('SSB', s4, JSON.parse(t4).tables?.map((t) => t.label).slice(0, 20).join(' || '));
const [s5, t5] = await tekst('https://www.pollofpolls.no/?cmd=Kommunestyre');
console.log('KST', s5, t5.slice(t5.indexOf('<table'), t5.indexOf('<table') + 800).replace(/\s+/g, ' '));
