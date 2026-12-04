// Skriver dimensjonene i SSB-tabeller (kode, navn, antall verdier, de første verdiene). Kjøres manuelt i GitHub Actions.
const hent = async (u) => { const r = await fetch(u, { headers: { 'User-Agent': 'WA-dashbord/1.0' }, signal: AbortSignal.timeout(30000) }); if (!r.ok) throw new Error(`${r.status} ${u}`); return r.json(); };
for (const id of (process.argv[2] || '').split(',').filter(Boolean)) {
  try {
    const m = await hent(`https://data.ssb.no/api/pxwebapi/v2/tables/${id}/metadata?lang=no&outputFormat=json-stat2`);
    console.log(`\n== ${id} ${m.label}`);
    let celler = 1;
    for (const d of m.id) {
      const dim = m.dimension[d]; const koder = Object.keys(dim.category.index); celler *= koder.length;
      console.log(`  ${d} «${dim.label}» ${koder.length}: ${koder.slice(0, 40).map((k) => `${k}=${dim.category.label[k]}`).join(' | ').slice(0, 1500)}`);
    }
    console.log(`  celler ${celler}`, m.note ? 'NOTE ' + JSON.stringify(m.note).slice(0, 600) : '');
  } catch (e) { console.log('FEIL', id, e.message); }
}
