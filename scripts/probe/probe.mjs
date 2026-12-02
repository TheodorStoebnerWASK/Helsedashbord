// Midlertidig: sjekker hvilke kilder som svarer fra GitHub Actions.
const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
const urls = process.env.URLER.split(/\s+/).filter(Boolean);
for (const u of urls) {
  try {
    const r = await fetch(u, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(20000) });
    const t = await r.text();
    const tit = [...t.matchAll(/<title>(?:<!\[CDATA\[)?([^<\]]{5,120})/g)].slice(1, 4).map((m) => m[1].trim()).join(' | ');
    const lok = [...t.matchAll(/<loc>([^<]+)/g)].slice(0, 2).map((m) => m[1]).join(' ');
    console.log(`${r.status} ${u} -> ${r.url !== u ? r.url + ' ' : ''}[${r.headers.get('content-type')}] ${t.length}b :: ${tit || lok || t.slice(0, 200).replace(/\s+/g, ' ')}`);
  } catch (e) { console.log(`ERR ${u} ${e.message}`); }
}
