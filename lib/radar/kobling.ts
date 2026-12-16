// Kobler signaler til selskaper. Tre nivåer, og hver kobling må begrunnes:
//  - dokumentert (dokumentert eksponering): selskapet nevnes ved navn eller org.nr. i selve signalsetningen
//  - sannsynlig (begrunnet mulig eksponering): en regulatorisk avhengighet selskapet har (lov, ordning, konsesjon eller
//    begrep fra grunnprofilen eller rådgiverens profil, eller lisens hos Finanstilsynet) nevnes i signalet
//  - mulig (generell bransjerelevans): signalets sektor er selskapets sektor. Er aldri nok for salgsmuligheter.
import type { DokInfo, Kobling, KoblingNiva, RadarSelskap, Signal } from './typer';
import { grunnprofil } from './eksponering';
import { sektorerFor, POLITIKKOMRADER, SEKTORNAVN_RADAR } from './sektorer';

const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
/** Begrep med stjerne til slutt treffer også lengre ord («meieri*» treffer «meierisektoren») */
const ordRx = (t: string) => { const pre = t.trim().endsWith('*'); const r = esc(t.trim().replace(/\*$/, '')).replace(/\s+/g, '\\s+'); return new RegExp(`(?<![\\p{L}\\d])${r}${pre ? '' : '(?![\\p{L}\\d])'}`, 'iu'); };
const renNavn = (n: string) => n.replace(/\s*\((.*?)\)\s*/g, ' ').replace(/\b(AS|ASA|SA|NUF|AB|KS|DA|ANS)\b\.?/g, '').replace(/\s+/g, ' ').trim();
/** «strengt»: ettords-navn fra markedsregisteret (kan være et etternavn eller stedsnavn) må stå med selskapsform, f.eks. «Bjelland AS» */
const navnRx = (n: string, strengt = false) => {
  const ren = renNavn(n);
  if (ren.length < 5) return null;
  const form = strengt && !/\s/.test(ren) ? '\\s+(?:AS|ASA|SA)' : '';
  return new RegExp(`(?<![\\p{L}\\d])${esc(ren).replace(/\s+/g, '\\s+')}${form}(?![\\p{L}\\d])`, 'u');
};
const ORD = /[\p{L}\d]+/gu;
const NB = new Intl.Collator('nb').compare;
const RANG: Record<KoblingNiva, number> = { dokumentert: 0, sannsynlig: 1, mulig: 2 };

/** Forhåndskompilerte søkeuttrykk. Navn testes per selskap; regulatoriske begreper testes én gang per signal og slås
 *  opp mot selskapene som har avhengigheten (grunnprofilene deler mange begreper). */
interface Term { term: string; rx: RegExp; /** Første ord i begrepet (små bokstaver). Står det ikke i signalet, trengs ikke uttrykket testes. */ nokkel: string; /** Antall virksomheter med begrepet fra grunnprofilen */ grunnN: number; hvem: { i: number; kilde: string; grunnprofil: boolean; lisens?: boolean }[] }
export interface Indeks { selskaper: { s: RadarSelskap; navn: RegExp | null; forste: string; /** Første ord i navnet og hvert alias */ ord: string[]; /** Plass i alfabetisk rekkefølge (nb) */ rang: number }[]; termer: Term[]; /** Første ord i navnet → selskapene (navnetreff testes bare når ordet står i signalet) */ perOrd: Map<string, number[]>; perOrgnr: Map<string, number>; perUnder: Map<string, number[]>; /** Første ord → begrepene (indekser i termer) som bare kan treffe når ordet står helt i signalet */ termPerOrd: Map<string, number[]>; /** Begreper som må testes hver gang (prefiks med stjerne eller uten ord) */ termAndre: number[] }
export function lagIndeks(selskaper: RadarSelskap[]): Indeks {
  const termer = new Map<string, Term>();
  const ut = selskaper.map((s, i) => {
    const p = s.profil;
    const utelat = new Set((p?.utelat || []).map((x) => x.toLowerCase()));
    const sett = new Set<string>();
    const legg = (liste: string[] | undefined, kilde: string | ((t: string) => string), grunnprofil = false) => {
      for (const t0 of liste || []) {
        const t = t0?.trim(); if (!t || t.replace(/\*$/, '').length < 4 || utelat.has(t.toLowerCase())) continue;
        const k = t.toLowerCase(); if (sett.has(k)) continue; sett.add(k);
        const x = termer.get(k) || { term: t.replace(/\*$/, ''), rx: ordRx(t), nokkel: (k.replace(/\*$/, '').match(ORD)?.[0] || ''), grunnN: 0, hvem: [] };
        const kd = typeof kilde === 'function' ? kilde(k) : kilde;
        x.hvem.push({ i, kilde: kd, grunnprofil, lisens: grunnprofil && (kd.includes('konsesjon for') || kd.includes('registrert som')) }); if (grunnprofil) x.grunnN++; termer.set(k, x);
      }
    };
    legg(p?.lover, 'lov i profilen'); legg(p?.ordninger, 'ordning i profilen'); legg(p?.konsesjoner, 'konsesjon i profilen'); legg(p?.begreper, 'overvåkingsbegrep i profilen'); legg(p?.prosesser, 'regulatorisk prosess i profilen');
    // Lisenstyper fra Finanstilsynet (uten «agent for …»-delen)
    // Konsesjonsnavn som «Bank» er for generelle som søkeord; de brukes bare via grunnprofilen (konkret regelverk).
    // Rådgiverne kan likevel legge spesifikke konsesjoner inn i profilen.
    const lisenser = [...new Set([...(p?.finanstilsynet?.lisenser || []), ...(s.lisenser || [])].map((l) => l.replace(/\s*\(.*\)$/, '')))];
    // Grunnprofilen: regulatoriske avhengigheter for virksomhetens næringskode og konsesjoner
    const g = grunnprofil(s.nace, lisenser, s.under?.[0]);
    if (g) { const kf = (art: string) => (t: string) => { const k = g.kildeFor[t] || g.kilder[0]; return k.startsWith('konsesjon for') ? `virksomheten har ${k}` : k.startsWith('registrert som') ? `virksomheten er ${k}` : `${art} for ${k}`; }; legg(g.lover, kf('regelverk'), true); legg(g.ordninger, kf('ordning'), true); legg(g.begreper, kf('avhengighet'), true); }
    const strengt = s.registre.length === 1 && s.registre[0] === 'Markedsregisteret' && ['AS', 'ASA'].includes(s.form || '');
    // Merkevarer og tidligere navn (selskapsregisteret) gir samme navnetreff som det juridiske navnet
    const rx = [navnRx(s.navn, strengt), ...(s.alias || []).map((x) => navnRx(x))].filter((x): x is RegExp => !!x);
    const navn = rx.length > 1 ? new RegExp(rx.map((x) => `(?:${x.source})`).join('|'), 'u') : rx[0] || null;
    const ord = [s.navn, ...(s.alias || [])].map((n) => (renNavn(n).match(ORD)?.[0] || '').toLowerCase()).filter(Boolean);
    return { s, navn, forste: ord[0] || '', ord: [...new Set(ord)], rang: 0 };
  });
  // Alfabetisk plass regnes ut én gang, så koblingene per signal kan sorteres på tall i stedet for med Intl
  const alfa = ut.map((_, i) => i).sort((a, b) => NB(ut[a].s.navn, ut[b].s.navn));
  alfa.forEach((i, r) => { ut[i].rang = r > 0 && NB(ut[alfa[r - 1]].s.navn, ut[i].s.navn) === 0 ? ut[alfa[r - 1]].rang : r; });
  const perOrd = new Map<string, number[]>();
  ut.forEach((x, i) => { for (const w of x.ord) (perOrd.get(w) || perOrd.set(w, []).get(w)!).push(i); });
  const perUnder = new Map<string, number[]>();
  ut.forEach((x, i) => { const u = x.s.under?.[0]; if (u) (perUnder.get(u) || perUnder.set(u, []).get(u)!).push(i); });
  const tl = [...termer.values()];
  const termPerOrd = new Map<string, number[]>(); const termAndre: number[] = [];
  tl.forEach((t, i) => {
    // Et begrep med ett ord og stjerne («meieri*») kan treffe starten av et lengre ord; de testes alltid
    const ettOrdPrefiks = !t.rx.source.endsWith('(?![\\p{L}\\d])') && (t.term.match(ORD) || []).length <= 1;
    if (!t.nokkel || ettOrdPrefiks) termAndre.push(i);
    else (termPerOrd.get(t.nokkel) || termPerOrd.set(t.nokkel, []).get(t.nokkel)!).push(i);
  });
  return { selskaper: ut, termer: tl, termPerOrd, termAndre, perOrd, perOrgnr: new Map(ut.map((x, i) => [x.s.orgnr, i])), perUnder };
}

const sitat = (t: string, rx: RegExp) => { const m = rx.exec(t); if (!m) return ''; const a = Math.max(0, m.index - 70), b = Math.min(t.length, m.index + m[0].length + 70); return (a ? '…' : '') + t.slice(a, b).trim() + (b < t.length ? '…' : ''); };

// Navn i en oppramsing (typisk høringslisten: «Sivilombudet Fylkeskommunene Kommunene … Bane NOR SF Nye Veier AS»)
// sier ingenting om at saken angår selskapet. Vinduet rundt treffet er da nesten bare ord med stor forbokstav.
const iListe = (t: string, rx: RegExp) => {
  const m = rx.exec(t); if (!m) return false;
  const v = t.slice(Math.max(0, m.index - 90), Math.min(t.length, m.index + m[0].length + 90));
  if (/høringsinstans|høringsliste|adresseliste|mottakere|instansene|referansegruppe|sammensatt av|representanter fra|deltakere/i.test(t)) return true;
  if ((v.match(/[•·▪]|(^|\s)[-–]\s/g) || []).length >= 2) return true;
  const ord = v.match(/[A-Za-zÆØÅæøå][\wÆØÅæøå-]*/g) || [];
  if (ord.length < 8) return false;
  const store = ord.filter((o) => /^[A-ZÆØÅ]/.test(o)).length;
  return store / ord.length >= 0.6;
};

/** Når samme grunnprofil-begrep treffer flere enn dette antallet virksomheter, er det bransjerelevans og ikke en
 *  begrunnet selskapseksponering («183 virksomheter i samme sektor er ingen selskapsanalyse») */
const MAKS_BREDDE = 40;
const KONTROLL = /Riksrevisjonsrapport|Revisjon|Tilsynsrapport/i;

export function koblinger(sig: Signal, dok: DokInfo | undefined, indeks: Indeks, { maksMulig = 25 } = {}): { liste: Kobling[]; muligTotalt: number } {
  const sektorer = new Set(sektorerFor(sig).filter((x) => !POLITIKKOMRADER.has(x)));
  const dokNevnt = new Map((dok?.nevnte || []).map((n) => [n.orgnr, n]));
  const per = new Map<number, { niva: KoblingNiva; grunn: string[] }>();
  const presis = new Set<number>();
  const bredde = new Map<number, { n: number; lisens: boolean }>();
  const sett = (i: number, niva: KoblingNiva, grunn: string) => { const x = per.get(i); if (!x) per.set(i, { niva, grunn: [grunn] }); else { if (RANG[niva] < RANG[x.niva]) x.niva = niva; if (!x.grunn.includes(grunn)) x.grunn.push(grunn); } };
  // 1. Navnet i selve signalsetningen. Navn i setningene rundt (typisk «X skriver i sitt innspill …») eller i en
  //    oppramsing gir ingen kobling: koblingen skal bygge på det myndighetene selv skriver.
  const liten = sig.utdrag.toLowerCase();
  const ord = new Set((liten.match(ORD) || []));
  const kandidater = new Set<number>();
  for (const w of ord) for (const i of indeks.perOrd.get(w) || []) kandidater.add(i);
  for (const m of sig.utdrag.match(/\b\d{9}\b/g) || []) { const i = indeks.perOrgnr.get(m); if (i !== undefined) kandidater.add(i); }
  for (const i of kandidater) {
    const { s, navn } = indeks.selskaper[i];
    if (sig.utdrag.includes(s.orgnr) || (navn && navn.test(sig.utdrag) && !iListe(sig.utdrag, navn))) {
      // Omtale i en revisjons- eller kontrollrapport er ikke eksponering for en politisk endring
      if (KONTROLL.test(dok?.dokType || '') || /revisjon/i.test(dok?.tittel || '')) { sett(i, 'mulig', `Omtalt i ${dok?.dokType?.toLowerCase() || 'revisjonsrapport'}, ikke berørt av en foreslått endring`); continue; }
      presis.add(i); sett(i, 'dokumentert', `Nevnt i kildeteksten: «${sitat(sig.utdrag, navn || new RegExp(s.orgnr)) || s.navn}»`);
    }
  }
  // 2. Regulatoriske avhengigheter nevnt i signalet
  const aktuelleTermer = [...indeks.termAndre];
  for (const w of ord) for (const i of indeks.termPerOrd.get(w) || []) aktuelleTermer.push(i);
  aktuelleTermer.sort((a, b) => a - b); // samme rekkefølge som før, så begrunnelsene kommer likt ut
  for (const ti of aktuelleTermer) {
    const t = indeks.termer[ti];
    if ((t.nokkel && !liten.includes(t.nokkel)) || !t.rx.test(sig.utdrag)) continue;
    const n = t.grunnN, bred = n > MAKS_BREDDE;
    for (const h of t.hvem) {
      // Bredden nedgraderer bare koblinger utledet fra næringskode eller sektor. En konsesjon eller registrering i et
      // offentlig register er dokumentert eksponering, også når mange virksomheter har den.
      if (h.grunnprofil && bred && !h.lisens) { sett(h.i, 'mulig', `Signalet nevner «${t.term}», som gjelder mange virksomheter (${h.kilde})`); continue; }
      if (!h.grunnprofil) presis.add(h.i);
      else { const b = bredde.get(h.i); if (!b || n < b.n || (n === b.n && h.lisens)) bredde.set(h.i, { n, lisens: !!h.lisens }); }
      sett(h.i, 'sannsynlig', `Signalet nevner «${t.term}» (${h.kilde})`);
    }
  }
  // 3. Generell bransjerelevans: signalets sektor er virksomhetens primære undersektor
  //    Virksomheter som bare har bransjerelevans, kan være flere hundre per signal. Bare de som kan komme med i
  //    utvalget (de maksMulig første etter kunde, ansvarlig og rang) får begrunnelse og eget objekt.
  let muligTotalt = 0;
  const bare = new Map<number, string[]>();
  for (const u of sektorer) for (const i of indeks.perUnder.get(u) || []) { // stigende rekkefølge (bygd slik i lagIndeks)
    if (per.has(i)) { const { s } = indeks.selskaper[i]; sett(i, 'mulig', `Bransjerelevans: ${SEKTORNAVN_RADAR[u] || u}${s.naceTekst[0] ? ` (${s.naceTekst[0]})` : ''}`); continue; }
    const b = bare.get(i); if (b) b.push(u); else { bare.set(i, [u]); muligTotalt++; }
  }
  if (bare.size) {
    const nokkel = (i: number) => { const { s, rang } = indeks.selskaper[i]; return [Number(s.kunde.some((k) => k.status === 'kunde')), Number(!!s.kunde.find((k) => k.ansvarlig)?.ansvarlig), rang]; };
    const valgt = [...bare.keys()].map((i) => ({ i, k: nokkel(i) })).sort((a, b) => b.k[0] - a.k[0] || b.k[1] - a.k[1] || a.k[2] - b.k[2] || a.i - b.i).slice(0, maksMulig);
    for (const { i } of valgt) { const { s } = indeks.selskaper[i]; for (const u of bare.get(i)!) sett(i, 'mulig', `Bransjerelevans: ${SEKTORNAVN_RADAR[u] || u}${s.naceTekst[0] ? ` (${s.naceTekst[0]})` : ''}`); }
  }
  const ut: (Kobling & { r: number })[] = [];
  for (const [i, { niva, grunn }] of per) {
    const { s } = indeks.selskaper[i];
    const n = dokNevnt.get(s.orgnr);
    if (n && niva !== 'mulig') grunn.push(`Nevnt også et annet sted i dokumentet${n.side ? ` (s. ${n.side})` : ''}`);
    ut.push({ r: indeks.selskaper[i].rang, orgnr: s.orgnr, navn: s.navn, niva, grunn, kunde: s.kunde.some((k) => k.status === 'kunde'), ansvarlig: s.kunde.find((k) => k.ansvarlig)?.ansvarlig, sektorer: s.kunde.map((k) => k.sektor), offentlig: s.offentlig || undefined, ikkeSalg: (s.ikkeSalg && !s.kunde.some((k) => k.status === 'kunde')) || undefined, grunnprofil: niva === 'sannsynlig' && !presis.has(i) ? true : undefined, bredde: bredde.get(i)?.n, lisens: bredde.get(i)?.lisens || undefined });
  }
  ut.sort((a, b) => RANG[a.niva] - RANG[b.niva] || Number(b.kunde) - Number(a.kunde) || Number(!!b.ansvarlig) - Number(!!a.ansvarlig) || a.r - b.r);
  // Bransjerelevans vises bare som et begrenset utvalg (kunder og selskaper med ansvarlig rådgiver først)
  let m = 0;
  return { liste: ut.filter((k) => k.niva !== 'mulig' || m++ < maksMulig).map(({ r: _r, ...k }) => k), muligTotalt };
}
