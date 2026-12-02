// Midlertidig: undersøker kilder som ikke kan nås fra utviklingsmiljøet. Skriver bare ut struktur.
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept-Language': 'nb-NO,nb;q=0.9' };
const get = async (u) => { try { const r = await fetch(u, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(20000) }); return { s: r.status, u: r.url, t: await r.text(), ct: r.headers.get('content-type') }; } catch (e) { return { s: 0, t: '', e: e.message }; } };
const kort = (s, n = 140) => s.replace(/\s+/g, ' ').trim().slice(0, n);
const MEDIER = (process.env.MEDIER || '').split(',').filter(Boolean);
for (const base of MEDIER) {
  console.log(`\n=== ${base}`);
  const f = await get(base);
  console.log(`forside ${f.s} ${f.u || ''} ${f.e || ''} len=${f.t.length}`);
  for (const m of f.t.matchAll(/<link[^>]+(?:rss|atom)\+xml[^>]*>/gi)) console.log('  link:', kort(m[0], 200));
  const lenker = [...new Set([...f.t.matchAll(/href="([^"#]+)"/g)].map((m) => m[1]))].filter((h) => /\d{4,}|\/[a-z0-9-]{25,}/.test(h)).slice(0, 6);
  console.log('  artikkellenker:', lenker.join(' | '));
  for (const p of ['/rss', '/feed/', '/rss.xml', '/feed', '/?service=rss', '/robots.txt', '/sitemap.xml', '/sitemap_index.xml', '/news-sitemap.xml']) {
    const r = await get(new URL(p, base).href);
    const items = (r.t.match(/<item[\s>]|<entry[\s>]|<url>|<sitemap>/g) || []).length;
    const extra = p === '/robots.txt' ? kort((r.t.match(/^sitemap:.*$/gim) || []).join(' '), 300) : kort((/<(?:title)>(?:<!\[CDATA\[)?([^<\]]+)/.exec(r.t.replace(/<title>[^<]*<\/title>/, ''))?.[1] || '') + ' ' + (/<(?:link|loc)>([^<]+)/.exec(r.t)?.[1] || ''), 200);
    if (r.s === 200 && (items || p === '/robots.txt')) console.log(`  ${p} ${r.s} ${r.ct} items=${items} ${extra}`);
    else console.log(`  ${p} ${r.s}`);
  }
}
const DEP = (process.env.DEP || '').split(',').filter(Boolean);
for (const d of DEP) {
  console.log(`\n=== ${d}`);
  const f = await get(d);
  console.log(`dep ${f.s} len=${f.t.length} ${f.e || ''}`);
  const a = [...f.t.matchAll(/<a[^>]+href="([^"]+)"[^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ h: m[1], x: kort(m[2].replace(/<[^>]+>/g, ' '), 80) }));
  const pl = a.filter((x) => /ledelse|statsr|statssekret|minister/i.test(x.h + ' ' + x.x));
  for (const x of pl.slice(0, 25)) console.log(`  a: ${x.h} :: ${x.x}`);
  const side = pl.find((x) => /politisk-ledelse|politisk ledelse/i.test(x.h + x.x));
  if (side) {
    const u = new URL(side.h, d).href;
    const p = await get(u);
    console.log(`politisk ledelse ${u} ${p.s} len=${p.t.length}`);
    const body = p.t.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '');
    const i = body.search(/<main|id="mainContent"|class="article/);
    console.log('  utdrag:', kort(body.slice(Math.max(0, i)).replace(/\s+/g, ' '), 6000));
  }
}
