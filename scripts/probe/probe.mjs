const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
const get = async (u) => { const r = await fetch(u, { headers: UA, signal: AbortSignal.timeout(30000) }); return [r.status, await r.text(), r.headers.get('content-type')]; };
const [, h] = await get('https://statsregnskapet.dfo.no/departementer');
const api = [...new Set([...h.matchAll(/"apiUrl":"([^"]+)"/g)].map((m) => m[1].replace(/\\u002F/g, '/')))];
const titler = [...h.matchAll(/"apiUrl":"([^"]+)","entryType":"[^"]+","title":"([^"]+)"/g)].map((m) => `${m[1].replace(/\\u002F/g, '/')}=${m[2]}`);
console.log('APIS', titler.slice(0, 30).join(' || '));
for (const a of api.slice(0, 4)) { const [s, t, ct] = await get('https://statsregnskapet.dfo.no/' + a); console.log('GRAF', a, s, ct, t.slice(0, 1500).replace(/\s+/g, ' ')); }
for (const p of ['api/v1/page/departementer', 'api/v1/page/', 'api/v1/search/scroll/x']) { const [s, t, ct] = await get('https://statsregnskapet.dfo.no/' + p); console.log('PAGE', p, s, ct, t.slice(0, 800).replace(/\s+/g, ' ')); }
const [, t4] = await get('https://data.ssb.no/api/pxwebapi/v2/tables?query=funksjon%20statsforvaltningen&lang=no');
console.log('SSB', JSON.parse(t4).tables?.map((t) => t.label).slice(0, 15).join(' || '));
