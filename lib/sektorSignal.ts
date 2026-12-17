// Signaler om selskapene i WA Maritim og WA Kritisk infrastruktur: omtale i fagmediene, i Stortinget og fra
// departementet, høringsinnspill de har levert, anbud de har lyst ut, tidlige signaler (WA Maritim) og store endringer i regnskapet.
// Brukes av Aktuelt, Salgsmuligheter og Selskapsprofil, så reglene er like overalt.
import type { Element, InnspillData, Nyhet, Selskap } from './types';
import { esc, sokenavn } from './selskapsanalyse';

export type NyhetMedUrl = Nyhet & { url: string };
export interface AnbudKort { id: string; tittel: string; type: string; oppdragsgiver: string[]; publisert?: string; frist?: string; url: string }
/** Tidlige signaler (WA Maritim): direktorater, EU, IMO og fagmedier. */
export interface TidligSignal { tittel: string; utdrag?: string; url: string; dato: string; forstSett?: string; kildeNavn: string }
export interface SignalKilder { nyheter: NyhetMedUrl[]; elementer: Element[]; innspill?: InnspillData | null; anbud?: AnbudKort[]; tidlige?: TidligSignal[] }

export interface Treff { type: 'nyhet' | 'politikk' | 'innspill' | 'anbud' | 'signal' | 'regnskap'; dato: string; tittel: string; tekst?: string; url?: string; kilde: string; kort?: string }
export interface Signaler { s: Selskap; treff: Treff[]; poeng: number; grunner: string[] }

const dagerFra = (n: number) => new Date(Date.now() + n * 864e5).toISOString().slice(0, 10);
const TYPE_NAVN: Record<string, string> = {
  skriftlig: 'Skriftlig spørsmål', sporretime: 'Spørretime', interpellasjon: 'Interpellasjon', sak: 'Sak i Stortinget', horing: 'Høring i Stortinget', regjering: 'Departementet',
};

/** Navnet selskapet omtales med. For korte eller vanlige ord blir det ikke noe søk (for mange falske treff). */
export function navneRegex(s: Selskap): RegExp | null {
  const navn = sokenavn(s).replace(/\b(Holding|Group|Gruppen|Konsern|IKS|KF|SA)\b/gi, '').replace(/\s+/g, ' ').trim();
  if (navn.length < 4) return null;
  return new RegExp(`(?<![\\p{L}\\d])${esc(navn)}(?![\\p{L}\\d])`, 'iu');
}

/** Alt som nevner selskapet siste år, nyest først, og en poengsum for hvor mye som skjer. */
export function signalerFor(s: Selskap, k: SignalKilder): Signaler {
  const rx = navneRegex(s);
  const aar = dagerFra(-365);
  const treff: Treff[] = [];
  if (rx) {
    for (const n of k.nyheter) if (n.d >= aar && rx.test(`${n.t} ${n.i || ''}`)) treff.push({ type: 'nyhet', dato: n.d.slice(0, 10), tittel: n.t, tekst: n.i, url: n.url, kilde: n.k });
    for (const e of k.elementer) {
      if (!e.dato || e.dato < aar) continue;
      if (rx.test(`${e.tittel} ${e.fullTittel || ''} ${(e as { beskrivelse?: string }).beskrivelse || ''}`)) {
        treff.push({ type: 'politikk', dato: e.dato.slice(0, 10), tittel: e.tittel, url: e.url, kilde: e.type === 'regjering' ? (e.dokType || 'Departementet') : TYPE_NAVN[e.type] || e.type });
      }
    }
    for (const [sak, x] of Object.entries(k.innspill || {})) {
      for (const i of x.innspill || []) if (i.dato >= aar && rx.test(i.org)) {
        const e = k.elementer.find((y) => y.id === sak);
        treff.push({ type: 'innspill', dato: i.dato.slice(0, 10), tittel: e?.tittel || i.tittel, tekst: i.tekst?.slice(0, 200), url: e?.url, kilde: 'Høringsinnspill' });
      }
    }
    for (const t of k.tidlige || []) {
      const d = (t.dato || t.forstSett || '').slice(0, 10);
      if (d && d >= aar && rx.test(`${t.tittel} ${t.utdrag || ''}`)) treff.push({ type: 'signal', dato: d, tittel: t.tittel, tekst: t.utdrag, url: t.url, kilde: t.kildeNavn });
    }
    for (const a of k.anbud || []) if ((a.publisert || '') >= aar && a.oppdragsgiver.some((o) => rx.test(o))) treff.push({ type: 'anbud', dato: a.publisert || '', tittel: a.tittel, url: a.url, kilde: a.type });
  }
  const [r, f] = s.regnskap || [];
  if (r?.omsetning && f?.omsetning) {
    const v = (r.omsetning / f.omsetning - 1) * 100;
    const mill = (n: number) => `${Math.round(n / 1e6).toLocaleString('nb-NO')} mill. kr`;
    // Et fall på fire femtedeler eller mer skyldes som regel at driften er flyttet til et annet selskap i konsernet
    if (v <= -80) treff.push({ type: 'regnskap', dato: `${r.aar}-12-31`, tittel: `Omsetningen gikk fra ${mill(f.omsetning)} til ${mill(r.omsetning)} i ${r.aar}. Sjekk om driften er flyttet til et annet konsernselskap.`, kort: `omsetningen gikk fra ${mill(f.omsetning)} til ${mill(r.omsetning)} i ${r.aar}, trolig flyttet drift i konsernet`, kilde: 'Regnskap' });
    else if (Math.abs(v) >= 25) treff.push({ type: 'regnskap', dato: `${r.aar}-12-31`, tittel: `Omsetningen ${v > 0 ? 'økte' : 'falt'} ${Math.abs(v).toFixed(0)} % i ${r.aar}`, kilde: 'Regnskap' });
  }
  if (r?.resultat != null && f?.resultat != null && r.resultat < 0 && f.resultat >= 0) treff.push({ type: 'regnskap', dato: `${r.aar}-12-31`, tittel: `Gikk med underskudd i ${r.aar} etter overskudd året før`, kilde: 'Regnskap' });
  treff.sort((a, b) => b.dato.localeCompare(a.dato));

  const n = (t: Treff['type'], dager = 365) => treff.filter((x) => x.type === t && x.dato >= dagerFra(-dager)).length;
  const poeng = n('nyhet', 90) * 1 + n('politikk', 180) * 2 + n('innspill') * 3 + n('anbud', 180) * 2 + n('signal', 180) * 2 + n('regnskap') * 1.5;
  const grunner = [
    n('innspill') && `${n('innspill')} høringsinnspill`,
    n('politikk', 180) && `nevnt ${n('politikk', 180)} ${n('politikk', 180) === 1 ? 'gang' : 'ganger'} i politikken siste halvår`,
    n('nyhet', 90) && `${n('nyhet', 90)} ${n('nyhet', 90) === 1 ? 'sak' : 'saker'} i fagmediene siste 90 dager`,
    n('anbud', 180) && `${n('anbud', 180)} anbud siste halvår`,
    n('signal', 180) && `nevnt i ${n('signal', 180)} ${n('signal', 180) === 1 ? 'tidlig signal' : 'tidlige signaler'} siste halvår`,
    ...treff.filter((x) => x.type === 'regnskap').map((x) => x.kort ?? x.tittel.toLowerCase()),
  ].filter((x): x is string => !!x);
  return { s, treff, poeng, grunner };
}

export const TREFF_FARGE: Record<Treff['type'], string> = { nyhet: '#2F86B8', politikk: '#E5402A', innspill: '#8A5AB0', anbud: '#DDA21A', signal: '#5B4B8A', regnskap: '#2E9E6E' };
export const TREFF_NAVN: Record<Treff['type'], string> = { nyhet: 'I mediene', politikk: 'Politikk', innspill: 'Høringsinnspill', anbud: 'Anbud', signal: 'Tidlige signaler', regnskap: 'Regnskap' };
