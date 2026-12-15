// Finner RMEs register over omsetningskonsesjonærer (nve.no er bare tilgjengelig fra CI)
const sider = (process.argv[2] || '').split(',').filter(Boolean);
const start = sider.length ? sider : [
  'https://www.nve.no/reguleringsmyndigheten/regulering/nettvirksomhet/omsetningskonsesjon/',
  'https://www.nve.no/reguleringsmyndigheten/regulering/omsetningskonsesjon/',
  'https://www.nve.no/reguleringsmyndigheten/',
  'https://www.nve.no/sok/?q=omsetningskonsesj%C3%A6rer',
  'https://api.nve.no/',
];
for (const u of start) {
  try {
    const r = await fetch(u, { redirect: 'follow' });
    const t = await r.text();
    console.log('==', r.status, r.url, t.length, r.headers.get('content-type'));
    const lenker = [...new Set([...t.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((h) => /konsesj|xlsx|csv|\.xls|register|liste/i.test(h)))];
    for (const l of lenker.slice(0, 60)) console.log('  ', l);
    if (/json/.test(r.headers.get('content-type') || '') || /csv|sheet/.test(r.headers.get('content-type') || '')) console.log(t.slice(0, 1500));
  } catch (e) { console.log('!!', u, e.message); }
}
