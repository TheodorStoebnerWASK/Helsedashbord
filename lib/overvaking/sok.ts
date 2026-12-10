// Søkemotoren i Overvåking: tolker søkeuttrykk (ord, «fraser», AND/OR/NOT, parenteser) og sjekker dokumenter mot dem.
// Ord treffer fra starten av et ord, så «refusjon» også treffer «refusjonsordningen». Med * foran («*skatt») treffer
// ordet hvor som helst, også inne i sammensatte ord som «formuesskatt». Fraser i anførselstegn må stå nøyaktig slik.
import type { Dok, Enkel, Felt, Filter } from './typer';

type Node =
  | { t: 'ord'; v: string; overalt: boolean; re: RegExp }
  | { t: 'frase'; v: string; re: RegExp }
  | { t: 'og' | 'eller'; a: Node[] }
  | { t: 'ikke'; a: Node };

type Tegn = { t: 'ord' | 'frase'; v: string } | { t: 'og' | 'eller' | 'ikke' | '(' | ')' };

const BOKSTAV = '\\p{L}\\p{N}';
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const normaliser = (s: string) => s.toLowerCase().replace(/[«»“”„]/g, '"').replace(/[‐‑–—]/g, '-').replace(/\s+/g, ' ');

function tegn(uttrykk: string): Tegn[] {
  const ut: Tegn[] = [];
  const s = uttrykk.replace(/[«»“”„]/g, '"');
  let i = 0;
  while (i < s.length) {
    const c = s[i];
    if (/\s|,|;/.test(c)) { i++; continue; }
    if (c === '(' || c === ')') { ut.push({ t: c }); i++; continue; }
    if (c === '"') {
      const slutt = s.indexOf('"', i + 1);
      const v = s.slice(i + 1, slutt < 0 ? s.length : slutt).trim();
      if (v) ut.push({ t: 'frase', v });
      i = slutt < 0 ? s.length : slutt + 1;
      continue;
    }
    if (c === '-' && i + 1 < s.length && !/\s/.test(s[i + 1]) && (i === 0 || /[\s(]/.test(s[i - 1]))) { ut.push({ t: 'ikke' }); i++; continue; }
    let j = i;
    while (j < s.length && !/[\s(),;"]/.test(s[j])) j++;
    const w = s.slice(i, j);
    i = j;
    if (w === 'AND' || w === 'OG' || w === '&&') ut.push({ t: 'og' });
    else if (w === 'OR' || w === 'ELLER' || w === '||') ut.push({ t: 'eller' });
    else if (w === 'NOT' || w === 'IKKE') ut.push({ t: 'ikke' });
    else if (w.replace(/^\+/, '')) ut.push({ t: 'ord', v: w.replace(/^\+/, '') });
  }
  return ut;
}

function blad(x: { t: 'ord' | 'frase'; v: string }): Node {
  if (x.t === 'frase') {
    const v = normaliser(x.v);
    return { t: 'frase', v: x.v, re: new RegExp(`(?<![${BOKSTAV}])${v.split(' ').map(esc).join('\\s+')}(?![${BOKSTAV}])`, 'u') };
  }
  const overalt = x.v.startsWith('*');
  const v = normaliser(x.v.replace(/^\*+|\*+$/g, ''));
  // Korte ord (under fire tegn) må stå som hele ord, ellers gir «sol» treff i «solidaritet»
  const hel = v.length < 4 && !x.v.endsWith('*');
  return { t: 'ord', v: x.v, overalt, re: new RegExp(`${overalt ? '' : `(?<![${BOKSTAV}])`}${esc(v)}${hel ? `(?![${BOKSTAV}])` : ''}`, 'u') };
}

/** Tolker et søkeuttrykk. Gir en forklarende feilmelding hvis det ikke henger sammen. */
export function tolk(uttrykk: string): { node: Node | null; feil?: string } {
  const t = tegn(uttrykk);
  if (!t.length) return { node: null };
  let i = 0;
  const se = () => t[i];
  function eller(): Node {
    const a = [og()];
    while (se()?.t === 'eller') { i++; a.push(og()); }
    return a.length === 1 ? a[0] : { t: 'eller', a };
  }
  function og(): Node {
    const a = [ikke()];
    for (;;) {
      const x = se();
      if (!x || x.t === 'eller' || x.t === ')') break;
      if (x.t === 'og') i++;
      a.push(ikke());
    }
    return a.length === 1 ? a[0] : { t: 'og', a };
  }
  function ikke(): Node {
    if (se()?.t === 'ikke') { i++; return { t: 'ikke', a: ikke() }; }
    return atom();
  }
  function atom(): Node {
    const x = se();
    if (!x) throw new Error('Uttrykket slutter med en operator. Legg til et ord etter AND, OR eller NOT.');
    if (x.t === '(') {
      i++;
      const n = eller();
      if (se()?.t !== ')') throw new Error('En parentes er ikke lukket.');
      i++;
      return n;
    }
    if (x.t === 'ord' || x.t === 'frase') { i++; return blad(x); }
    if (x.t === ')') throw new Error('En sluttparentes mangler en startparentes.');
    throw new Error(`«${x.t === 'og' ? 'AND' : x.t === 'eller' ? 'OR' : 'NOT'}» mangler et ord foran seg.`);
  }
  try {
    const node = eller();
    if (i < t.length) throw new Error('En sluttparentes mangler en startparentes.');
    if (bareIkke(node)) throw new Error('Søket kan ikke bare bestå av ord som skal utelates. Legg til minst ett ord som skal være med.');
    return { node };
  } catch (e) {
    return { node: null, feil: (e as Error).message };
  }
}
const bareIkke = (n: Node): boolean => n.t === 'ikke' || ((n.t === 'og') && n.a.every(bareIkke));

/** Bygger et uttrykk fra det enkle skjemaet. */
export function fraEnkel(e: Enkel): string {
  const ledd = (s: string) => tegn(s).filter((x): x is { t: 'ord' | 'frase'; v: string } => x.t === 'ord' || x.t === 'frase').map((x) => (x.t === 'frase' || /\s/.test(x.v) ? `"${x.v}"` : x.v));
  const fraser = e.frase.split(/[,;\n]/).map((s) => s.replace(/["«»]/g, '').trim()).filter(Boolean).map((s) => `"${s}"`);
  const deler = [...ledd(e.alle), ...fraser];
  const noen = ledd(e.noen);
  if (noen.length) deler.push(noen.length === 1 ? noen[0] : `(${noen.join(' OR ')})`);
  for (const x of ledd(e.ikke)) deler.push(`NOT ${x}`);
  return deler.join(' ');
}

export interface Tekster { tittel: string; ingress: string; emneord: string }
export const teksterFor = (d: Dok): Tekster => ({ tittel: normaliser(d.tittel), ingress: normaliser(d.ingress || ''), emneord: normaliser((d.emneord || []).join(' · ')) });

/** Kjører et tolket uttrykk mot ett dokument. Gir ordene som traff og hvor, eller null. */
function kjor(n: Node, tx: Tekster, ord: Map<string, Set<Felt>>, positiv: boolean): boolean {
  switch (n.t) {
    case 'ord': case 'frase': {
      let funnet = false;
      for (const f of ['tittel', 'ingress', 'emneord'] as Felt[]) {
        if (tx[f] && n.re.test(tx[f])) {
          funnet = true;
          if (positiv) { const k = n.t === 'frase' ? `«${n.v}»` : n.v; ord.set(k, (ord.get(k) || new Set()).add(f)); }
        }
      }
      return funnet;
    }
    case 'og': { let ok = true; for (const a of n.a) if (!kjor(a, tx, ord, positiv)) { ok = false; if (!positiv) break; } return ok; }
    case 'eller': { let ok = false; for (const a of n.a) if (kjor(a, tx, ord, positiv)) ok = true; return ok; }
    case 'ikke': return !kjor(n.a, tx, ord, !positiv);
  }
}

export function filterTreff(d: Dok, f: Filter): boolean {
  if (f.kilder?.length && !f.kilder.includes(d.kilde)) return false;
  if (f.kategorier?.length && !(d.kat && f.kategorier.includes(d.kat))) return false;
  if (f.departementer?.length && !(d.dep != null && f.departementer.includes(d.dep))) return false;
  if (f.komiteer?.length && !(d.komite && f.komiteer.includes(d.komite))) return false;
  if (f.typer?.length && !d.typer.some((t) => f.typer!.includes(t))) return false;
  if (f.fylker?.length && !(d.fylker || []).some((x) => f.fylker!.includes(x))) return false;
  return true;
}
export const harFilter = (f: Filter) => Object.values(f).some((v) => Array.isArray(v) && v.length > 0);

export interface Kompilert { feil?: string; test: (d: Dok, tx: Tekster) => { ord: string[]; felt: Felt[] } | null }

/** Lager en testfunksjon for et søk. Uten ord kreves minst ett filter, ellers ville alt vært treff. */
export function kompiler(uttrykk: string, filter: Filter = {}): Kompilert {
  const { node, feil } = tolk(uttrykk);
  if (feil) return { feil, test: () => null };
  if (!node && !harFilter(filter)) return { feil: 'Skriv inn minst ett søkeord eller velg et filter.', test: () => null };
  return {
    test: (d, tx) => {
      if (!filterTreff(d, filter)) return null;
      if (!node) return { ord: [], felt: [] };
      const ord = new Map<string, Set<Felt>>();
      if (!kjor(node, tx, ord, true)) return null;
      const felt = new Set<Felt>();
      for (const s of ord.values()) for (const f of s) felt.add(f);
      return { ord: [...ord.keys()], felt: [...felt] };
    },
  };
}

/** Et festet nøkkelord som uttrykk: flere ord blir en eksakt frase. */
export const ordUttrykk = (o: string) => (/\s/.test(o.trim()) && !/["«]/.test(o) ? `"${o.trim()}"` : o.trim());
