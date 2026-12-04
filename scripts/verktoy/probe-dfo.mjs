// Kjører probe-dfo.sh og deretter en oppsummering av kolonnene (verdier per kolonne) i bevilgningsfilen
import { execSync } from 'node:child_process';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
console.log(execSync('bash scripts/verktoy/probe-dfo.sh', { encoding: 'utf8', maxBuffer: 1e8 }));
const filer = (d) => readdirSync(d).flatMap((f) => (statSync(join(d, f)).isDirectory() ? filer(join(d, f)) : [join(d, f)]));
for (const d of ['/tmp/dfo/bevilgninger_full_historikk', '/tmp/dfo/statsregnskapet_full_historikk']) {
  for (const f of filer(d).filter((x) => /\.(csv|txt)$/i.test(x)).slice(0, 2)) {
    let t = readFileSync(f); let s = t.toString('utf8'); if (s.includes('�')) s = t.toString('latin1');
    const linjer = s.split(/\r?\n/).filter(Boolean);
    const sep = (linjer[0].match(/;/g) || []).length > (linjer[0].match(/,/g) || []).length ? ';' : ',';
    const h = linjer[0].split(sep).map((x) => x.replace(/^"|"$/g, ''));
    console.log(`\n### ${f}: ${linjer.length} linjer, skille «${sep}», kolonner: ${h.join(' | ')}`);
    const verdier = h.map(() => new Map());
    for (const l of linjer.slice(1)) l.split(sep).forEach((v, i) => { const m = verdier[i]; if (!m) return; v = v.replace(/^"|"$/g, ''); if (m.size < 400) m.set(v, (m.get(v) || 0) + 1); });
    h.forEach((k, i) => { const m = verdier[i]; console.log(`  ${k}: ${m.size}${m.size >= 400 ? '+' : ''} ulike, f.eks. ${[...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14).map(([v, n]) => `${v.slice(0, 40)}(${n})`).join(' · ')}`); });
    // Eksempel: kapittel 732 post 70 alle år
    const ik = h.findIndex((x) => /kap.*nr|kapittel(?!.*navn)/i.test(x));
    const ip = h.findIndex((x) => /post.*nr|^post$/i.test(x));
    console.log('  eksempel kap 732 post 70:'); linjer.filter((l) => { const c = l.split(sep).map((x) => x.replace(/^"|"$/g, '')); return c[ik] === '732' && /^0?70$/.test(c[ip]); }).slice(0, 40).forEach((l) => console.log('   ', l.slice(0, 300)));
  }
}
