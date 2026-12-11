// Finner selskaper fra de offentlige selskapslistene (Marked i WA Helse, Maritim og Kritisk) som nevnes ved navn
// eller org.nr. i et dokument. Gir «dokumentert kobling» i radaren. Private selskaper (CRM, profiler) kobles i
// dashbordet, ikke her, slik at kundeinformasjon aldri havner i det offentlige repoet.
import { readFileSync } from 'node:fs';

const les = (sti) => JSON.parse(readFileSync(new URL(`../../../${sti}`, import.meta.url), 'utf8'));
// Ord som alene gir for mange tilfeldige treff i offentlige dokumenter
const GENERISK = new Set(['norge', 'norsk', 'norske', 'group', 'gruppen', 'holding', 'energi', 'kraft', 'helse', 'medical', 'pharma', 'nett', 'havn', 'shipping', 'offshore', 'tele', 'data', 'service', 'solutions', 'nordic', 'international', 'invest', 'industri', 'bank', 'sparebank', 'forsikring', 'posten', 'statens', 'staten', 'avinor', 'bane', 'vann', 'miljø', 'transport', 'logistikk', 'teknologi', 'technology', 'systems', 'consulting', 'partner', 'partners', 'eiendom', 'bygg', 'sykehus', 'apotek', 'lab', 'diagnostics', 'care', 'omsorg', 'fiskeri', 'havbruk', 'sjømat', 'seafood', 'fisk', 'laks', 'olje', 'gas', 'gass', 'oil', 'power', 'wind', 'vind', 'sol', 'solar', 'hydro', 'nord', 'sør', 'vest', 'øst', 'midt']);
const renNavn = (n) => n.replace(/\s*\((.*?)\)\s*/g, ' ').replace(/\b(AS|ASA|SA|NUF|AB|A\/S|Ltd|Inc|GmbH|KS|DA|ANS|SF|HF|IKS|KF)\b\.?/g, '').replace(/\s+/g, ' ').trim();
const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

let LISTE = null;
export function selskapsliste() {
  if (LISTE) return LISTE;
  const alle = [];
  try { for (const s of les('data/marked.json').selskaper) if (s.orgnr) alle.push({ orgnr: s.orgnr, navn: s.navn }); } catch {}
  for (const f of ['config/maritim/selskaper.json', 'config/kritisk/selskaper.json']) try { for (const s of les(f).selskaper) if (s.orgnr) alle.push({ orgnr: s.orgnr, navn: s.navn }); } catch {}
  const sett = new Map();
  for (const s of alle) {
    if (sett.has(s.orgnr)) continue;
    const navn = renNavn(s.navn);
    const ord = navn.toLowerCase().split(/\s+/).filter(Boolean);
    // Navnet må være særpreget: minst ett ikke-generisk ord på 4+ tegn, og hele navnet minst 5 tegn
    if ((navn.length < 5 && !/^[A-ZÆØÅ]{4}$/.test(navn)) || !ord.some((o) => o.length >= 4 && !GENERISK.has(o))) { sett.set(s.orgnr, { ...s, rx: null }); continue; }
    // Store bokstaver kreves (egennavn), slik at vanlige ord ikke treffer
    sett.set(s.orgnr, { ...s, rx: new RegExp(`(?<![\\p{L}\\d])${esc(navn).replace(/\s+/g, '\\s+')}(?![\\p{L}\\d])`, 'u') });
  }
  LISTE = [...sett.values()];
  return LISTE;
}

/** Selskaper nevnt i dokumentet: navn (med stor forbokstav) eller org.nr. Returnerer høyst 40, med sted og utdrag. */
export function nevnteSelskaper(avsnitt) {
  const ut = new Map();
  for (const s of selskapsliste()) {
    for (const a of avsnitt) {
      const t = a.tekst;
      const m = (s.rx && s.rx.exec(t)) || (t.includes(s.orgnr) ? { index: t.indexOf(s.orgnr), 0: s.orgnr } : null);
      if (!m) continue;
      const fra = Math.max(0, m.index - 160), til = Math.min(t.length, m.index + m[0].length + 160);
      ut.set(s.orgnr, { orgnr: s.orgnr, navn: s.navn, side: a.side, kapittel: a.kapittel, n: a.n, utdrag: (fra > 0 ? '…' : '') + t.slice(fra, til).trim() + (til < t.length ? '…' : '') });
      break;
    }
    if (ut.size >= 40) break;
  }
  return [...ut.values()];
}

/** Org.nr. for selskaper som nevnes i selve signalteksten (setningen og nabosetningene) */
export function selskaperISignal(signal) {
  const t = `${signal.utdrag} ${signal.kontekst || ''}`;
  return selskapsliste().filter((s) => (s.rx && s.rx.test(t)) || t.includes(s.orgnr)).map((s) => s.orgnr).slice(0, 10);
}
