// Forhåndsutvalg av kandidatselskaper til KI-agenten, med vanlig kode. Hele selskapsregisteret sendes aldri.
//  1. Fagspesifikk avhengighetsliste (config/ki/avhengigheter.json): nevner saken et regulert objekt (gjeldsopplysninger,
//     prisutjevning for melk, blåresept …), rangeres virksomheter med tilsvarende lisens, næringskode eller formål først.
//  2. Radarens egne koblinger (navn i teksten, profiler, konsesjoner, næringskode) kommer deretter.
//  3. Ved likhet: større virksomheter (omsetning) først, ikke alfabetisk.
import cfg from '@/config/ki/avhengigheter.json';
import type { RadarSelskap } from '@/lib/radar/typer';
import type { KandidatSelskap } from './agent';

type Treff = { lisens?: string; utenLisens?: string; nace?: string; formaal?: string; vekt: number };
const AVH = (cfg.avhengigheter as { id: string; tekst: string; treff: Treff[] }[]).map((a) => ({ ...a, rx: new RegExp(`(?<![\p{L}])(?:${a.tekst})`, 'iu'), treff: a.treff.map((t) => ({ ...t, lisensRx: t.lisens ? new RegExp(t.lisens, 'iu') : null, utenRx: t.utenLisens ? new RegExp(t.utenLisens, 'iu') : null, formaalRx: t.formaal ? new RegExp(t.formaal, 'iu') : null, nacer: t.nace ? t.nace.split('|') : [] })) }));

export function velgKandidater(tekst: string, radarens: { orgnr: string; grunn?: string; rang: number }[], selskaper: RadarSelskap[], omsetning: (orgnr: string) => number, maks = 10): KandidatSelskap[] {
  const poeng = new Map<string, { p: number; grunn: string }>();
  const legg = (orgnr: string, p: number, grunn: string) => { const f = poeng.get(orgnr); if (!f) poeng.set(orgnr, { p, grunn }); else { f.p += p; if (p >= 20 && !f.grunn.startsWith('Avhengighet')) f.grunn = grunn; } };
  for (const a of AVH) {
    if (!a.rx.test(tekst)) continue;
    for (const s of selskaper) {
      let v = 0, hva = '';
      for (const t of a.treff) {
        if (t.utenRx && s.lisenser?.some((l) => t.utenRx!.test(l))) continue;
        const ok = (t.lisensRx && s.lisenser?.some((l) => t.lisensRx!.test(l))) || (t.formaalRx && t.formaalRx.test(s.formaal || '')) || (t.nacer.length && s.nace.some((n) => t.nacer.some((p) => n.startsWith(p))));
        if (ok && t.vekt > v) { v = t.vekt; hva = t.lisens ? `lisens ${s.lisenser?.find((l) => t.lisensRx!.test(l))}` : t.formaal ? 'formål' : `næringskode ${s.naceTekst?.[0] || s.nace[0]}`; }
      }
      if (v) legg(s.orgnr, v * 10, `Avhengighet (${a.id}): ${hva}`);
    }
  }
  for (const k of radarens) legg(k.orgnr, [8, 4, 1][k.rang] ?? 0, k.grunn || '');
  const per = new Map(selskaper.map((s) => [s.orgnr, s]));
  // Offentlige myndigheter og virksomheter tatt ut av salgsarbeidet er aktører, ikke salgsmuligheter
  return [...poeng].filter(([o]) => per.has(o) && !per.get(o)!.offentlig && !(per.get(o)!.ikkeSalg && !per.get(o)!.kunde.some((k) => k.status === 'kunde'))).sort((a, b) => b[1].p - a[1].p || omsetning(b[0]) - omsetning(a[0])).slice(0, maks).map(([o, x]) => {
    const r = per.get(o)!;
    return { orgnr: o, navn: r.navn, naering: r.naceTekst?.slice(0, 2).join('; '), formaal: r.formaal?.slice(0, 220), lisenser: r.lisenser?.slice(0, 4), radarensGrunn: x.grunn.slice(0, 160) };
  });
}
