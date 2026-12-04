// Kartlegger kilder for valghistorikk (SSB-tabeller og valgresultat.no). Kjøres manuelt i GitHub Actions.
const hent = async (u, tekst) => { const r = await fetch(u, { headers: { 'User-Agent': 'WA-dashbord/1.0' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${r.status} ${u}`); return tekst ? r.text() : r.json(); };
for (const q of ['stortingsvalg', 'kommunestyrevalg', 'fylkestingsvalg', 'valgdeltaking', 'valgdeltakelse', 'stemmeberettigede', 'mandater']) {
  try {
    const d = await hent(`https://data.ssb.no/api/pxwebapi/v2/tables?query=${encodeURIComponent(q)}&pageSize=60&lang=no`);
    console.log(`== SSB ${q}`);
    for (const t of d.tables || []) console.log(t.id, t.label.slice(0, 140), t.firstPeriod, t.lastPeriod, t.discontinued ? 'AVSLUTTET' : '');
  } catch (e) { console.log('FEIL', q, e.message); }
}
for (const id of (process.argv[2] || '').split(',').filter(Boolean)) {
  try { const m = await hent(`https://data.ssb.no/api/pxwebapi/v2/tables/${id}/metadata?lang=no&outputFormat=json-px`); console.log(`== META ${id}`, JSON.stringify(m).slice(0, 3000)); } catch (e) { console.log('FEIL meta', id, e.message); }
}
for (const a of ['1997', '2001', '2005', '2009', '2013', '2017', '2021', '2025', '2003', '2007', '2011', '2015', '2019', '2023']) {
  for (const t of ['st', 'ko', 'fy']) {
    try { const j = await hent(`https://valgresultat.no/api/${a}/${t}`); console.log('VR', a, t, 'OK', (j.partier || []).length, 'partier', JSON.stringify(j).slice(0, 400)); } catch (e) { console.log('VR', a, t, e.message.slice(0, 40)); }
  }
}
