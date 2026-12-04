// Prøvekjøring av innhentingen fra Forvaltningsdatabasen for to departementer (kjøres i CI via probe.yml)
import { readFile } from 'node:fs/promises';
import { hentForvaltningsdatabasen } from '../lib/forvaltningsdatabasen.mjs';
const cfg = JSON.parse(await readFile(new URL('../../config/pa/etater.json', import.meta.url)));
const valgt = (process.argv[2] || 'HOD SD').split(' ');
const deper = cfg.etater.filter((d) => valgt.some((v) => d.navn.includes(`(${v})`)));
const t0 = Date.now();
const r = await hentForvaltningsdatabasen({ departementer: deper });
console.log(`### tid ${Math.round((Date.now() - t0) / 1000)} s`);
console.log(JSON.stringify(r).slice(0, 9000));
