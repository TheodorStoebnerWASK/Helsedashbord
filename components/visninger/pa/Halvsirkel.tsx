'use client';
// Stortingssalen som halvsirkel: ett punkt per mandat, partiene i fast rekkefølge fra venstre til høyre.
import { useMemo } from 'react';

export function Halvsirkel({ partier, farge, navn, flertall = 85, uthev }: {
  partier: { id: string; n: number }[]; farge: (id: string) => string; navn: (id: string) => string; flertall?: number; uthev?: Set<string>;
}) {
  const seter = useMemo(() => {
    const total = partier.reduce((a, p) => a + p.n, 0);
    const rader = total > 120 ? 8 : 6, r0 = 0.42;
    const radius = Array.from({ length: rader }, (_, i) => r0 + ((1 - r0) * i) / (rader - 1));
    const sumR = radius.reduce((a, b) => a + b, 0);
    const antall = radius.map((r) => Math.round((total * r) / sumR));
    antall[rader - 1] += total - antall.reduce((a, b) => a + b, 0);
    const pos: { x: number; y: number; v: number }[] = [];
    radius.forEach((r, i) => { const n = antall[i]; for (let j = 0; j < n; j++) { const v = Math.PI - (Math.PI * j) / Math.max(1, n - 1); pos.push({ x: r * Math.cos(v), y: -r * Math.sin(v), v }); } });
    pos.sort((a, b) => b.v - a.v || a.x - b.x);
    const eier: string[] = partier.flatMap((p) => Array(p.n).fill(p.id));
    return { pos: pos.map((p, i) => ({ ...p, id: eier[i] })), dot: ((1 - r0) / (rader - 1)) * 0.38, total };
  }, [partier]);
  return (
    <svg className="halvsirkel" viewBox="-1.06 -1.06 2.12 1.12" role="img" aria-label={partier.map((p) => `${navn(p.id)} ${p.n}`).join(', ')}>
      {seter.pos.map((s, i) => (
        <circle key={i} cx={s.x} cy={s.y} r={seter.dot} fill={farge(s.id)} opacity={uthev && !uthev.has(s.id) ? 0.28 : 1}><title>{navn(s.id)}</title></circle>
      ))}
      <text x="0" y="-0.1" textAnchor="middle" fontSize="0.26" className="halvsirkel-tall">{seter.total}</text>
      <text x="0" y="0.0" textAnchor="middle" fontSize="0.06" className="halvsirkel-tekst">{flertall} gir flertall</text>
    </svg>
  );
}
