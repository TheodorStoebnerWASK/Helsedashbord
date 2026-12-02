const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
const tekst = async (u, o = {}) => { const r = await fetch(u, { headers: { ...UA, ...(o.headers || {}) }, method: o.method, body: o.body, signal: AbortSignal.timeout(30000) }); return [r.status, await r.text(), r.headers.get('content-type')]; };
const [, h] = await tekst('https://statsregnskapet.dfo.no/');
console.log('HTMLSCRIPTS', [...h.matchAll(/<script[^>]*>([\s\S]{0,400}?)<\/script>/g)].map((m) => m[1].replace(/\s+/g, ' ')).filter(Boolean).join(' ||| ').slice(0, 2500));
const src = [...h.matchAll(/src="(\/static[^"]+\.js)"/g)].map((m) => m[1])[0];
const [, js] = await tekst('https://statsregnskapet.dfo.no' + src);
for (const rx of [/api:\{[^}]{0,300}/g, /prefix:[^,}]{0,100}/g, /["'`]\/[a-z-]+\/api[^"'`]{0,80}/g, /["'`](\/api[^"'`]{0,80})/g, /baseURL[^,;]{0,100}/g, /process\.env[^,;]{0,100}/g])
  console.log('RX', rx.source, [...new Set([...js.matchAll(rx)].map((m) => m[0]))].slice(0, 12).join(' || '));
