// Midlertidig: sjekker hva Wikipedia har om politisk ledelse i departementene. Skriver bare ut struktur.
const get = async (u) => { try { const r = await fetch(u, { headers: { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' }, signal: AbortSignal.timeout(20000) }); return { s: r.status, t: await r.text() }; } catch (e) { return { s: 0, t: '', e: e.message }; } };
for (const side of ['Regjeringen Støre', 'Liste over statssekretærer i Regjeringen Støre']) {
  const r = await get(`https://no.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(side)}&prop=wikitext&format=json&formatversion=2&redirects=1`);
  let w = ''; try { const j = JSON.parse(r.t); w = j.parse?.wikitext || JSON.stringify(j).slice(0, 200); } catch { w = r.t.slice(0, 200); }
  console.log(`\n=== wiki ${side} ${r.s} len=${w.length}`);
  const i = w.search(/statssekret/i);
  // Skriv ut delene om de fire departementene
  for (const dep of ['Nærings- og fiskeri', 'Samferdsel', 'Energi', 'Justis']) {
    let j = -1; let n = 0;
    while ((j = w.indexOf(dep, j + 1)) >= 0 && n < 6) { console.log(`--- ${dep} @${j}: ${w.slice(j, j + 700).replace(/\n/g, ' ⏎ ')}`); n++; j += 700; }
  }
  if (i >= 0) console.log('--- første statssekretær-treff:', w.slice(i - 300, i + 1500).replace(/\n/g, ' ⏎ '));
}
const navn = ['Marianne Sivertsen Næss', 'Astri Aas-Hansen', 'Jakob Vorren', 'Marianne Wilhelmsen', 'Kamzy Gunaratnam', 'Terje Aasland'];
const r = await get(`https://no.wikipedia.org/w/api.php?action=query&titles=${encodeURIComponent(navn.join('|'))}&prop=pageimages&piprop=original|thumbnail&pithumbsize=400&format=json&formatversion=2&redirects=1`);
console.log('\n=== bilder', r.s, r.t.slice(0, 3000));
