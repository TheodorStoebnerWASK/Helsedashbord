// Midlertidig: sjekker hvordan Wikipedia lister statssekretærene. Skriver bare ut struktur.
const get = async (u) => { try { const r = await fetch(u, { headers: { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' }, signal: AbortSignal.timeout(20000) }); return { s: r.status, t: await r.text() }; } catch (e) { return { s: 0, t: '', e: e.message }; } };
const r = await get(`https://no.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent('Regjeringen Støre')}&prop=wikitext&format=json&formatversion=2&redirects=1`);
const w = JSON.parse(r.t).parse?.wikitext || '';
console.log('OVERSKRIFTER:', [...w.matchAll(/^(=+)\s*(.+?)\s*\1\s*$/gm)].map((m) => m[1].length + ':' + m[2]).join(' | '));
const i = w.search(/^=+\s*Statssekretærer/m);
console.log('STATSSEKRETÆRER @', i);
if (i >= 0) {
  const del = w.slice(i, i + 40000);
  for (const dep of ['Nærings- og fiskeri', 'Samferdsel', 'Energi', 'Justis']) {
    const j = del.indexOf(dep);
    console.log(`--- ${dep} @${j}: ${del.slice(Math.max(0, j - 200), j + 2500).replace(/\n/g, ' ⏎ ')}`);
  }
}
