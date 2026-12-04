// Kjører SSB-hentingen for Velgerne alene og lagrer resultatet (for kontroll i GitHub Actions).
import { writeFile } from 'node:fs/promises';
import { hentVelgerSsb } from '../lib/velgerssb.mjs';
const d = await hentVelgerSsb({});
await writeFile('ut-velgerssb.json', JSON.stringify(d));
for (const [id, k] of Object.entries(d.kuber)) console.log(id, k.tabell, k.dims.map((x) => `${x.kode}:${x.verdier.length}`).join(' '), 'verdier', k.v.length, 'null', k.v.filter((x) => x == null).length);
console.log('valg', Object.keys(d.valg), JSON.stringify(d.valg.st?.aar?.['2025']?.land).slice(0, 600));
// Med argumentet «dump» skrives hele filen gzip+base64 i loggen (artefakter kan ikke lastes ned overalt)
if (process.argv[2] === 'dump') {
  const { gzipSync } = await import('node:zlib');
  const b = gzipSync(JSON.stringify(d)).toString('base64');
  for (let i = 0; i < b.length; i += 4000) console.log('DUMP ' + b.slice(i, i + 4000));
}
