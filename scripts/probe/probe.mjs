// Midlertidig: sjekker hva Wikipedia har om politisk ledelse i departementene. Skriver bare ut struktur.
const get = async (u) => { try { const r = await fetch(u, { headers: { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' }, signal: AbortSignal.timeout(20000) }); return { s: r.status, t: await r.text() }; } catch (e) { return { s: 0, t: '', e: e.message }; } };
for (const side of ['Regjeringen_Støre_II', 'Nærings-_og_fiskeridepartementet', 'Samferdselsdepartementet', 'Energidepartementet', 'Justis-_og_beredskapsdepartementet']) {
  const r = await get(`https://no.wikipedia.org/w/api.php?action=parse&page=${encodeURIComponent(side)}&prop=wikitext&format=json&formatversion=2&redirects=1`);
  let w = ''; try { w = JSON.parse(r.t).parse?.wikitext || ''; } catch { w = r.t.slice(0, 200); }
  console.log(`\n=== wiki ${side} ${r.s} len=${w.length}`);
  const linjer = w.split('\n').filter((l) => /statssekret|politisk rådgiv|statsråd|minister|Nærings- og fiskeri|Samferdsel|Energidep|Justis/i.test(l));
  console.log(linjer.slice(0, 80).map((l) => l.slice(0, 300)).join('\n'));
}
