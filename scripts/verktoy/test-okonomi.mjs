// Kontroll av datainnhentingen for Økonomi-fanen (kjøres i GitHub Actions): node test-okonomi.mjs "budsjett,nokkel,skatt"
const valg = (process.argv[2] || 'nokkel,skatt').split(',');
if (valg.includes('nokkel')) {
  const { hentNokkeltall } = await import('../lib/nokkeltall.mjs');
  const d = await hentNokkeltall();
  console.log('nokkeltall størrelse', JSON.stringify(d).length);
  for (const [id, s] of Object.entries(d.serier)) console.log(id, JSON.stringify(s.tekster || {}).slice(0, 600), JSON.stringify(s.valgt || {}));
}
if (valg.includes('skatt')) {
  process.env.SKATT_DEBUG = '1';
  const { hentSkatt } = await import('../lib/skatt.mjs');
  const d = await hentSkatt();
  console.log('skatt størrelse', JSON.stringify(d).length);
  console.log('vedtak 2026', JSON.stringify(d.aar['2026']?.vedtak.map((v) => v.tittel)));
}
if (valg.includes('budsjett')) await import('./test-budsjett.mjs');
