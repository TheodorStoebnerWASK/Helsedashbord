// Kobler signaler til selskaper. Tre nivåer, og hver kobling må begrunnes:
//  - dokumentert: selskapet nevnes ved navn eller org.nr. i signalteksten
//  - sannsynlig: selskapets dokumenterte eksponering (lov, ordning, konsesjon, begrep i profilen, eller lisens hos
//    Finanstilsynet) nevnes i signalet
//  - mulig: bare bransjetilhørighet (NACE) treffer signalets bransje. Skal vurderes av en rådgiver.
import type { DokInfo, Kobling, KoblingNiva, RadarSelskap, Signal } from './typer';
import { BRANSJENAVN } from './typer';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const ordRx = (t: string) => new RegExp(`(?<![\\p{L}\\d])${esc(t.trim()).replace(/\s+/g, '\\s+')}(?![\\p{L}\\d])`, 'iu');
const renNavn = (n: string) => n.replace(/\s*\((.*?)\)\s*/g, ' ').replace(/\b(AS|ASA|SA|NUF|AB|KS|DA|ANS)\b\.?/g, '').replace(/\s+/g, ' ').trim();
/** «strengt»: ettords-navn fra markedsregisteret (kan være et etternavn eller stedsnavn) må stå med selskapsform, f.eks. «Bjelland AS» */
const navnRx = (n: string, strengt = false) => {
  const ren = renNavn(n);
  if (ren.length < 5) return null;
  const form = strengt && !/\s/.test(ren) ? '\\s+(?:AS|ASA|SA)' : '';
  return new RegExp(`(?<![\\p{L}\\d])${esc(ren).replace(/\s+/g, '\\s+')}${form}(?![\\p{L}\\d])`, 'u');
};
const ORD = /[\p{L}\d]+/gu;
const RANG: Record<KoblingNiva, number> = { dokumentert: 0, sannsynlig: 1, mulig: 2 };

/** Forhåndskompilerte søkeuttrykk per selskap (gjenbrukes for alle signaler) */
export interface Indeks { s: RadarSelskap; navn: RegExp | null; forste: string; termer: { term: string; kilde: string; rx: RegExp }[] }
export function lagIndeks(selskaper: RadarSelskap[]): Indeks[] {
  return selskaper.map((s) => {
    const p = s.profil;
    const termer: Indeks['termer'] = [];
    const legg = (liste: string[] | undefined, kilde: string) => { for (const t of liste || []) if (t && t.trim().length >= 4) termer.push({ term: t.trim(), kilde, rx: ordRx(t) }); };
    legg(p?.lover, 'lov i profilen'); legg(p?.ordninger, 'ordning i profilen'); legg(p?.konsesjoner, 'konsesjon i profilen'); legg(p?.begreper, 'overvåkingsbegrep i profilen'); legg(p?.myndigheter, 'myndighet i profilen');
    // Lisenstyper fra Finanstilsynet (uten «agent for …»-delen)
    legg([...new Set((p?.finanstilsynet?.lisenser || []).map((l) => l.replace(/\s*\(.*\)$/, '')))], 'lisens hos Finanstilsynet');
    const strengt = s.registre.length === 1 && s.registre[0] === 'Markedsregisteret' && ['AS', 'ASA'].includes(s.form || '');
    return { s, navn: navnRx(s.navn, strengt), forste: (renNavn(s.navn).match(ORD)?.[0] || '').toLowerCase(), termer };
  });
}

const sitat = (t: string, rx: RegExp) => { const m = rx.exec(t); if (!m) return ''; const a = Math.max(0, m.index - 70), b = Math.min(t.length, m.index + m[0].length + 70); return (a ? '…' : '') + t.slice(a, b).trim() + (b < t.length ? '…' : ''); };

// Navn i en oppramsing (typisk høringslisten: «Sivilombudet Fylkeskommunene Kommunene … Bane NOR SF Nye Veier AS»)
// sier ingenting om at saken angår selskapet. Vinduet rundt treffet er da nesten bare ord med stor forbokstav.
const iListe = (t: string, rx: RegExp) => {
  const m = rx.exec(t); if (!m) return false;
  const v = t.slice(Math.max(0, m.index - 90), Math.min(t.length, m.index + m[0].length + 90));
  if (/høringsinstans|høringsliste|adresseliste|mottakere|instansene/i.test(t)) return true;
  const ord = v.match(/[A-Za-zÆØÅæøå][\wÆØÅæøå-]*/g) || [];
  if (ord.length < 8) return false;
  const store = ord.filter((o) => /^[A-ZÆØÅ]/.test(o)).length;
  return store / ord.length >= 0.6;
};

export function koblinger(sig: Signal, dok: DokInfo | undefined, indeks: Indeks[], { maksMulig = 25 } = {}): { liste: Kobling[]; muligTotalt: number } {
  const bransjer = [...new Set([...(sig.bransjer || []), ...(sig.ki?.bransjer || [])])];
  const dokNevnt = new Map((dok?.nevnte || []).map((n) => [n.orgnr, n]));
  const ut: Kobling[] = [];
  let muligTotalt = 0;
  // Navnetesten er det dyre: bare selskaper der første ord i navnet finnes i setningen testes
  const ord = new Set((sig.utdrag.toLowerCase().match(ORD) || []));
  for (const { s, navn, forste, termer } of indeks) {
    const grunn: string[] = [];
    let niva: KoblingNiva | null = null;
    // Dokumentert: selskapet er nevnt i selve signalsetningen. Navn i setningene rundt (typisk «X skriver i sitt
    // innspill …») gir ingen kobling: koblingen skal bygge på det myndighetene selv skriver.
    if (sig.utdrag.includes(s.orgnr) || (navn && ord.has(forste) && navn.test(sig.utdrag) && !iListe(sig.utdrag, navn))) {
      niva = 'dokumentert'; grunn.push(`Nevnt i kildeteksten: «${sitat(sig.utdrag, navn || new RegExp(s.orgnr)) || s.navn}»`);
    }
    for (const t of termer) if (t.rx.test(sig.utdrag)) { niva ??= 'sannsynlig'; grunn.push(`Signalet nevner «${t.term}» (${t.kilde})`); }
    // At et selskap nevnes andre steder i dokumentet (typisk som høringsinstans) gir ingen kobling alene:
    // koblingen skal bygge på det myndighetene selv skriver, ikke på synspunktene til mulige kunder.
    const n = dokNevnt.get(s.orgnr);
    if (n && niva) grunn.push(`Nevnt også et annet sted i dokumentet${n.side ? ` (s. ${n.side})` : ''}`);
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
