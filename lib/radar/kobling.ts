// Kobler signaler til selskaper. Tre nivåer, og hver kobling må begrunnes:
//  - dokumentert: selskapet nevnes ved navn eller org.nr. i signalteksten
//  - sannsynlig: selskapets dokumenterte eksponering (lov, ordning, konsesjon, begrep i profilen, eller lisens hos
//    Finanstilsynet) nevnes i signalet, eller selskapet nevnes et annet sted i samme dokument
//  - mulig: bare bransjetilhørighet (NACE) treffer signalets bransje. Skal vurderes av en rådgiver.
import type { DokInfo, Kobling, KoblingNiva, RadarSelskap, Signal } from './typer';
import { BRANSJENAVN } from './typer';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ordRx = (t: string) => new RegExp(`(?<![\\p{L}\\d])${esc(t.trim()).replace(/\s+/g, '\\s+')}(?![\\p{L}\\d])`, 'iu');
const navnRx = (n: string) => {
  const ren = n.replace(/\s*\((.*?)\)\s*/g, ' ').replace(/\b(AS|ASA|SA|NUF|AB|KS|DA|ANS)\b\.?/g, '').replace(/\s+/g, ' ').trim();
  return ren.length >= 5 ? new RegExp(`(?<![\\p{L}\\d])${esc(ren).replace(/\s+/g, '\\s+')}(?![\\p{L}\\d])`, 'u') : null;
};
const RANG: Record<KoblingNiva, number> = { dokumentert: 0, sannsynlig: 1, mulig: 2 };

/** Forhåndskompilerte søkeuttrykk per selskap (gjenbrukes for alle signaler) */
export interface Indeks { s: RadarSelskap; navn: RegExp | null; termer: { term: string; kilde: string; rx: RegExp }[] }
export function lagIndeks(selskaper: RadarSelskap[]): Indeks[] {
  return selskaper.map((s) => {
    const p = s.profil;
    const termer: Indeks['termer'] = [];
    const legg = (liste: string[] | undefined, kilde: string) => { for (const t of liste || []) if (t && t.trim().length >= 4) termer.push({ term: t.trim(), kilde, rx: ordRx(t) }); };
    legg(p?.lover, 'lov i profilen'); legg(p?.ordninger, 'ordning i profilen'); legg(p?.konsesjoner, 'konsesjon i profilen'); legg(p?.begreper, 'overvåkingsbegrep i profilen'); legg(p?.myndigheter, 'myndighet i profilen');
    // Lisenstyper fra Finanstilsynet (uten «agent for …»-delen)
    legg([...new Set((p?.finanstilsynet?.lisenser || []).map((l) => l.replace(/\s*\(.*\)$/, '')))], 'lisens hos Finanstilsynet');
    return { s, navn: navnRx(s.navn), termer };
  });
}

const sitat = (t: string, rx: RegExp) => { const m = rx.exec(t); if (!m) return ''; const a = Math.max(0, m.index - 70), b = Math.min(t.length, m.index + m[0].length + 70); return (a ? '…' : '') + t.slice(a, b).trim() + (b < t.length ? '…' : ''); };

export function koblinger(sig: Signal, dok: DokInfo | undefined, indeks: Indeks[], { maksMulig = 25 } = {}): { liste: Kobling[]; muligTotalt: number } {
  const tekst = `${sig.utdrag} ${sig.kontekst || ''}`;
  const bransjer = [...new Set([...(sig.bransjer || []), ...(sig.ki?.bransjer || [])])];
  const dokNevnt = new Map((dok?.nevnte || []).map((n) => [n.orgnr, n]));
  const ut: Kobling[] = [];
  let muligTotalt = 0;
  for (const { s, navn, termer } of indeks) {
    const grunn: string[] = [];
    let niva: KoblingNiva | null = null;
    if (sig.selskaper?.includes(s.orgnr) || tekst.includes(s.orgnr) || (navn && navn.test(tekst))) {
      niva = 'dokumentert'; grunn.push(`Nevnt i kildeteksten: «${sitat(tekst, navn || new RegExp(s.orgnr)) || s.navn}»`);
    }
    for (const t of termer) if (t.rx.test(tekst)) { niva ??= 'sannsynlig'; grunn.push(`Signalet nevner «${t.term}» (${t.kilde})`); }
    // Nevnt i samme kapittel eller på nabosiden gir sannsynlig kobling; ellers i dokumentet er for svakt alene
    const n = dokNevnt.get(s.orgnr);
    if (n && niva !== 'dokumentert') {
      const nær = n.n != null && sig.sted.avsnitt != null ? Math.abs(n.n - sig.sted.avsnitt) <= 2 : !!(n.side && sig.sted.side && n.side === sig.sted.side);
      if (nær) { niva ??= 'sannsynlig'; grunn.push(`Nevnt i nærheten av signalet${n.side ? ` (s. ${n.side})` : ''}: «${n.utdrag.slice(0, 200)}»`); }
      else if (niva) grunn.push(`Nevnt også et annet sted i dokumentet${n.side ? ` (s. ${n.side})` : ''}`);
    }
    const felles = bransjer.filter((b) => s.bransjer.includes(b));
    if (felles.length) {
      const nace = s.naceTekst[0] ? ` (${s.naceTekst[0]})` : s.profil?.bransjer?.length ? ' (satt manuelt i profilen)' : '';
      grunn.push(`Bransje: ${felles.map((b) => BRANSJENAVN[b] || b).join(', ')}${nace}`);
      if (!niva) { niva = 'mulig'; muligTotalt++; }
    }
    if (!niva) continue;
    ut.push({ orgnr: s.orgnr, navn: s.navn, niva, grunn, kunde: s.kunde.some((k) => k.status === 'kunde'), ansvarlig: s.kunde.find((k) => k.ansvarlig)?.ansvarlig, sektorer: s.kunde.map((k) => k.sektor) });
  }
  ut.sort((a, b) => RANG[a.niva] - RANG[b.niva] || Number(b.kunde) - Number(a.kunde) || Number(!!b.ansvarlig) - Number(!!a.ansvarlig) || a.navn.localeCompare(b.navn, 'nb'));
  // Mulige (bare bransje) begrenses; kunder og selskaper med ansvarlig rådgiver vises først
  let m = 0;
  return { liste: ut.filter((k) => k.niva !== 'mulig' || m++ < maksMulig), muligTotalt };
}
