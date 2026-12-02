const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
const ids = process.env.IDER.split(/\s+/).filter(Boolean);
for (const id of ids) {
  try {
    const r = await fetch(`https://www.regjeringen.no/no/rss/Rss/2581966/?documentType=aktuelt/nyheter&owner=${id}`, { headers: UA, signal: AbortSignal.timeout(20000) });
    const t = await r.text();
    const tit = [...t.matchAll(/<title>([^<]{3,140})/g)].slice(0, 3).map((m) => m[1]).join(' | ');
    const lenk = (/<link>([^<]+)<\/link>\s*<description>/.exec(t) || [])[1];
    const items = [...t.matchAll(/<item>[\s\S]*?<link>([^<]+)/g)].slice(0, 2).map((m) => m[1]).join(' ');
    console.log(`DEP ${id} ${r.status} ${tit} :: ${items}`);
  } catch (e) { console.log(`DEP ${id} ERR ${e.message}`); }
}
