// WA Helse › Politikk: felles regler for perioder, komiteen på en gitt dato, temaer, status og kalender.
// Alt her bygger på dataene som hentes fra Stortinget, regjeringen.no og Nye metoder. Ingenting fylles inn.
import type { AccessData, Data, Element, FastProsess } from './types';
import { SPORSMAL_TYPER } from './types';
import { S } from './sektor';

export const iDag = () => new Date().toISOString().slice(0, 10);
const dag = (iso?: string) => (iso ? String(iso).slice(0, 10) : '');

// ---------- Perioder ----------
export interface Periode { id: string; navn: string; fra: string; til: string; start: string; slutt?: string; historisk?: boolean; pagar: boolean }

/** Stortingsperiodene i dataene, eldste først. «slutt» er starten på neste periode (mangler for inneværende). */
export function perioder(data: Data): Periode[] {
  const l = [...(data.meta.perioder || [])].sort((a, b) => a.start.localeCompare(b.start));
  return l.map((p, i) => ({ ...p, slutt: l[i + 1]?.start, pagar: p.id === data.meta.periode }));
}
export const periodeAv = (data: Data, id: string) => perioder(data).find((p) => p.id === id);
/** Sesjonene i dataene som hører til perioden. */
export const sesjonerI = (data: Data, id: string) => {
  const p = periodeAv(data, id);
  return p ? data.meta.sesjoner.filter((s) => s >= p.fra && s <= p.til) : [];
};
/** Hvor mange hele måneder perioden har dekket (til i dag for inneværende). */
export function maanederI(p: Periode) {
  const slutt = p.slutt && p.slutt < iDag() ? p.slutt : iDag();
  const [a, b] = [new Date(p.start), new Date(slutt)];
  return Math.max(0, (b.getFullYear() - a.getFullYear()) * 12 + b.getMonth() - a.getMonth());
}
/** Datoen N måneder etter periodestart, for å sammenligne like lange tidsrom (for eksempel de første 12 månedene). */
export function plussMnd(start: string, n: number) {
  const d = new Date(start);
  d.setMonth(d.getMonth() + n);
  return d.toISOString().slice(0, 10);
}

// ---------- Komiteen ----------
export interface KomiteVerv { p: string; v: string; f?: string; t?: string }
export const ROLLE_REKKE = ['Leder', 'Første nestleder', 'Andre nestleder', 'Tredje nestleder', 'Medlem'];
const rolleRang = (v: string) => { const i = ROLLE_REKKE.indexOf(v); return i < 0 ? 9 : i; };

/**
 * Alle verv i komiteen i perioden, med datoer (roller kan endre seg i løpet av perioden).
 * kilde = 'historikk' når det kommer fra Stortingets biografier, 'naa' når bare dagens sammensetning finnes.
 */
export function komiteIPeriode(data: Data, periodeId: string): { verv: KomiteVerv[]; kilde: 'historikk' | 'naa' | 'mangler' } {
  const p = periodeAv(data, periodeId);
  const hist = (data.komiteHistorikk || []).filter((x) => x.v !== 'Varamedlem' && (x.per ? x.per === periodeId : p && dag(x.f) < (p.slutt || '9999') && (!x.t || dag(x.t) >= p.start)));
  if (hist.length) return { verv: hist.map(({ p, v, f, t }) => ({ p, v, f, t })), kilde: 'historikk' };
  if (periodeId === data.meta.periode) return { verv: data.komite.medlemmer.map((id) => ({ p: id, v: data.komite.roller[id] || 'Medlem' })), kilde: 'naa' };
  return { verv: [], kilde: 'mangler' };
}

/** Komiteen slik den var på en dato: én rad per person med vervet de hadde da. */
export function komiteVed(verv: KomiteVerv[], dato: string): KomiteVerv[] {
  const d = dato;
  const aktive = verv.filter((x) => (!x.f || dag(x.f) <= d) && (!x.t || dag(x.t) >= d));
  const per = new Map<string, KomiteVerv>();
  for (const x of aktive) { const f = per.get(x.p); if (!f || rolleRang(x.v) < rolleRang(f.v)) per.set(x.p, x); }
  return [...per.values()].sort((a, b) => rolleRang(a.v) - rolleRang(b.v));
}

/** Rollebytter i perioden (leder og nestledere), for å vise at vervene har endret seg. */
export function lederskifter(verv: KomiteVerv[]) {
  return verv.filter((x) => x.v !== 'Medlem').sort((a, b) => dag(a.f).localeCompare(dag(b.f)) || rolleRang(a.v) - rolleRang(b.v));
}

/** Partiet personen representerte i perioden (fra biografien), ellers det siste kjente. */
export const partiI = (data: Data, id: string, periodeId?: string) => (periodeId && data.partiPer?.[id]?.[periodeId]) || data.personer[id]?.parti;

/** Statsrådene som svarte på helsespørsmål i perioden, med tittel og tidsrom (fra svarene, ikke en offisiell liste). */
/** Statsrådene i Helse- og omsorgsdepartementet per post, i rekkefølge, ut fra hvem som svarte på helsespørsmålene.
 *  «helseministeren» og «helse- og omsorgsministeren» er samme post (tittelen ble endret 2018 til 2020). */
export type MinisterPost = { post: string; innehavere: { id: string; navn: string; fra: string; til: string; antall: number; titler: { t: string; fra: string; til: string }[] }[] };
const POSTER = [
  { post: 'Helse- og omsorgsminister', rx: /^helse(- og omsorgs)?ministeren$/i },
  { post: 'Eldre- og folkehelseminister', rx: /^eldre- og folkehelseministeren$/i },
];
export function ministerRekke(data: Data, p: Periode): MinisterPost[] {
  return POSTER.map(({ post, rx }) => {
    const m = new Map<string, MinisterPost['innehavere'][number]>();
    for (const s of data.statsrader || []) {
      if (!rx.test(s.tittel) || !s.fra || s.til < p.start || (p.slutt && s.fra >= p.slutt)) continue;
      const x = m.get(s.id) || { id: s.id, navn: s.navn, fra: s.fra, til: s.til, antall: 0, titler: [] };
      if (s.fra < x.fra) x.fra = s.fra; if (s.til > x.til) x.til = s.til;
      x.antall += s.antall; x.titler.push({ t: s.tittel.replace(/en$/, ''), fra: s.fra, til: s.til });
      m.set(s.id, x);
    }
    return { post, innehavere: [...m.values()].sort((a, b) => a.fra.localeCompare(b.fra)) };
  }).filter((x) => x.innehavere.length);
}

export function statsraderI(data: Data, p: Periode) {
  return (data.statsrader || []).filter((s) => s.til >= p.start && (!p.slutt || s.fra < p.slutt)).sort((a, b) => b.antall - a.antall || (a.fra || '').localeCompare(b.fra || ''));
}

// ---------- Temaer ----------
const TEMAGRUPPER_HELSE = [
  { id: 'legemidler', navn: 'Legemidler og behandling' },
  { id: 'tjenesten', navn: 'Helsetjenesten' },
  { id: 'teknologi', navn: 'Teknologi og innovasjon' },
  { id: 'folkehelse', navn: 'Folkehelse og samfunn' },
  { id: 'finansiering', navn: 'Finansiering og regulering' },
] as const;
export interface TemaDef {
  id: string; navn: string; grupper: string[];
  /** Tema i klassifiseringen */ tema?: string;
  /** Undertemaer i klassifiseringen (da brukes ikke hele temaet) */ under?: string[];
  /** Ord i tittel og beskrivelse som også gir treff */ ord?: RegExp;
}
const TEMADEF_HELSE: TemaDef[] = [
  { id: 'legemiddeltilgang', navn: 'Legemiddeltilgang og Nye metoder', grupper: ['legemidler'], tema: 'legemiddeltilgang' },
  { id: 'kreft', navn: 'Kreft og onkologi', grupper: ['legemidler'], tema: 'kreft' },
  { id: 'sjeldne', navn: 'Sjeldne sykdommer', grupper: ['legemidler'], tema: 'sjeldne' },
  { id: 'vaksiner', navn: 'Vaksiner og smittevern', grupper: ['legemidler'], tema: 'vaksiner' },
  { id: 'biotek', navn: 'Forskning og helsenæring', grupper: ['legemidler', 'teknologi'], tema: 'biotek' },
  { id: 'sykehus', navn: 'Sykehus og spesialisthelsetjeneste', grupper: ['tjenesten'], tema: 'sykehus' },
  { id: 'fastlege', navn: 'Fastlegeordningen', grupper: ['tjenesten'], under: ['kommunehelse/fastlege'], ord: /fastleg/i },
  { id: 'kommunehelse', navn: 'Kommunehelsetjenesten', grupper: ['tjenesten'], tema: 'kommunehelse' },
  { id: 'omsorg', navn: 'Eldreomsorg', grupper: ['tjenesten'], tema: 'omsorg' },
  { id: 'psykisk-rus', navn: 'Psykisk helse og rus', grupper: ['tjenesten'], tema: 'psykisk-rus' },
  { id: 'personell', navn: 'Helsepersonell og bemanning', grupper: ['tjenesten'], tema: 'personell' },
  { id: 'privat-helse', navn: 'Private og ideelle aktører', grupper: ['tjenesten'], tema: 'privat-helse' },
  { id: 'akutt-beredskap', navn: 'Akuttmedisin og beredskap', grupper: ['tjenesten'], tema: 'akutt-beredskap' },
  { id: 'tannhelse', navn: 'Tannhelse', grupper: ['tjenesten'], tema: 'tannhelse' },
  { id: 'medisinsk-utstyr', navn: 'Medisinsk utstyr og hjelpemidler', grupper: ['teknologi'], tema: 'medisinsk-utstyr' },
  { id: 'diagnostikk', navn: 'Screening og diagnostikk', grupper: ['teknologi'], tema: 'diagnostikk' },
  { id: 'ehelse', navn: 'Digital helse og journalsystemer', grupper: ['teknologi'], tema: 'ehelse' },
  { id: 'helsedata-ki', navn: 'Helsedata og KI', grupper: ['teknologi'], tema: 'helsedata-ki' },
  { id: 'folkehelse', navn: 'Folkehelse og forebygging', grupper: ['folkehelse'], tema: 'folkehelse' },
  { id: 'arbeid', navn: 'Arbeidsinkludering og sykefravær', grupper: ['folkehelse'], ord: /sykefravær|sykmeld|sykemeld|arbeidsinkluder|inkluderingsdugnad|arbeidsevne|uføre/i },
  { id: 'rehabilitering', navn: 'Rehabilitering og habilitering', grupper: ['folkehelse', 'tjenesten'], under: ['sykehus/rehabilitering'], ord: /rehabiliter|habiliter/i },
  { id: 'kosthold', navn: 'Kosthold og overvekt', grupper: ['folkehelse'], under: ['folkehelse/kosthold'], ord: /overvekt|fedme|kosthold|sukkeravgift|slankemedisin/i },
  { id: 'kvinnehelse', navn: 'Kvinnehelse og fødsel', grupper: ['folkehelse'], tema: 'kvinnehelse' },
  { id: 'finansiering', navn: 'Statsbudsjett og finansiering', grupper: ['finansiering'], tema: 'finansiering' },
  { id: 'lov-rettigheter', navn: 'Helselovgivning', grupper: ['finansiering'], tema: 'lov-rettigheter' },
  { id: 'pasientrettigheter', navn: 'Pasientrettigheter', grupper: ['finansiering'], under: ['lov-rettigheter/pasientrettigheter'], ord: /pasientrettighet|pasient- og brukerrettighet|fritt behandlingsvalg|ventetidsgaranti/i },
  { id: 'helsereform', navn: 'Helsereform og styring', grupper: ['finansiering'], tema: 'helsereform' },
];
// WA Helse har egne temagrupper. WA Maritim og WA Kritisk infrastruktur bruker kategoriene og temaene i klassifiseringen sin.
// Verdiene byttes når dashbordet laster dataene sine (settTemaer), og alle som importerer dem ser de nye verdiene.
export let TEMAGRUPPER: readonly { id: string; navn: string }[] = TEMAGRUPPER_HELSE;
export let TEMADEF: TemaDef[] = TEMADEF_HELSE;
export function settTemaer(sektor: string, taks?: { kategorier: { id: string; navn: string }[]; temaer: { id: string; navn: string; kategori?: string }[] }) {
  if (sektor === 'helse' || !taks) { TEMAGRUPPER = TEMAGRUPPER_HELSE; TEMADEF = TEMADEF_HELSE; return; }
  TEMAGRUPPER = taks.kategorier.map(({ id, navn }) => ({ id, navn }));
  TEMADEF = taks.temaer.filter((t) => t.id !== 'annet' && t.kategori).map((t) => ({ id: t.id, navn: t.navn, grupper: [t.kategori!], tema: t.id }));
}
export const temaDef = (id: string) => TEMADEF.find((t) => t.id === id);
/** Temaet er søkebasert (ord i teksten) og ikke en egen kategori i klassifiseringen. */
export const erSokebasert = (t: TemaDef) => !t.tema && !t.under;
export const elementTekst = (e: Element) => [e.tittel, e.fullTittel, e.beskrivelse, ...(e.stikkord || []), ...(e.emner || [])].filter(Boolean).join(' ');
export function treffTema(t: TemaDef, e: Element) {
  if (t.tema && e.temaer.includes(t.tema)) return true;
  if (t.under && e.undertemaer?.some((u) => t.under!.includes(u))) return true;
  return !!t.ord && t.ord.test(elementTekst(e));
}
/** Treff for en tekst i debattdelene: samme regler som for elementene. */
export function treffTemaDebatt(t: TemaDef, d: { tittel: string; temaer?: string[]; undertemaer?: string[] }) {
  if (t.tema && d.temaer?.includes(t.tema)) return true;
  if (t.under && d.undertemaer?.some((u) => t.under!.includes(u))) return true;
  return !!t.ord && t.ord.test(d.tittel);
}

/** Fritt søk: alle ordene må finnes (tittel, beskrivelse, stikkord, emner, hvem som spør). */
export function sokTekst(q: string) {
  const ord = q.toLowerCase().split(/\s+/).filter((o) => o.length > 1);
  return (tekst: string) => { const t = tekst.toLowerCase(); return ord.length > 0 && ord.every((o) => t.includes(o)); };
}

// ---------- Status ----------
export type SakStatus = 'til' | 'behandlet' | 'trukket';
export function sakStatus(e: Element): SakStatus | undefined {
  if (e.type !== 'sak') return undefined;
  if (/trukket|bortfalt/i.test(e.status || '')) return 'trukket';
  if (/behandlet/i.test(e.status || '')) return 'behandlet';
  return 'til';
}
export const SAK_STATUS_NAVN: Record<SakStatus, string> = { til: 'Til behandling', behandlet: 'Ferdigbehandlet', trukket: 'Trukket eller bortfalt' };

/** Partienes standpunkt i saken ut fra voteringene (bare personlige voteringer finnes i dataene). */
export function voteringerFor(data: Data, sakId: number) {
  return (data.voteringer || []).filter((v) => v.s === sakId);
}

/** Hva som skjer videre med saken, ut fra fristene og kalenderen. «sikker» = dato hentet fra Stortinget. */
export function nesteSteg(data: Data, e: Element): { tekst: string; dato?: string; sikker: boolean } | null {
  const na = iDag();
  if (e.type === 'horing') {
    const tid = (e.tider || []).map((t) => t.tid).filter((t) => dag(t) >= na).sort()[0];
    if (e.frist && dag(e.frist) >= na) return { tekst: e.skriftlig ? 'Frist for skriftlige innspill' : 'Frist for å melde seg på høringen', dato: e.frist, sikker: true };
    if (tid) return { tekst: 'Muntlig høring i komiteen', dato: tid, sikker: true };
    return { tekst: 'Høringen er gjennomført', sikker: true };
  }
  if (SPORSMAL_TYPER.includes(e.type)) return e.besvartDato ? { tekst: `Besvart${e.besvartAv ? ` av ${e.besvartAv}` : ''}`, dato: e.besvartDato, sikker: true } : { tekst: 'Venter på svar fra statsråden', sikker: true };
  if (e.type === 'sak') {
    const st = sakStatus(e);
    if (st === 'behandlet') return { tekst: 'Ferdigbehandlet i Stortinget', sikker: true };
    if (st === 'trukket') return { tekst: 'Saken er trukket eller bortfalt', sikker: true };
    const id = Number(e.id.replace('sak-', ''));
    const salen = (data.kalender?.salen || []).filter((s) => s.sakId === id && dag(s.dato) >= na).sort((a, b) => a.dato.localeCompare(b.dato))[0];
    if (salen) return { tekst: 'Behandles i Stortinget', dato: salen.dato, sikker: true };
    const h = data.elementer.find((x) => x.type === 'horing' && x.saker?.includes(id) && ((x.frist && dag(x.frist) >= na) || x.tider?.some((t) => dag(t.tid) >= na)));
    if (h) { const n = nesteSteg(data, h); if (n?.dato) return { ...n, tekst: `${n.tekst} (høring om saken)` }; }
    if (e.frister?.avgivelsesfrist && dag(e.frister.avgivelsesfrist) >= na) return { tekst: 'Frist for komiteens innstilling', dato: e.frister.avgivelsesfrist, sikker: true };
    return { tekst: 'Neste steg: komiteens innstilling', sikker: false };
  }
  return null;
}

// ---------- Kalender ----------
export type KalType = 'horing' | 'horingsfrist' | 'regfrist' | 'innstilling' | 'salen' | 'budsjett' | 'beslutningsforum' | 'bestillerforum' | 'fast';
export interface KalHendelse {
  id: string; dato: string; type: KalType; tittel: string; url?: string; detalj?: string; komite?: string;
  /** Anslått dato (budsjettåret), ikke hentet fra en kilde */ omtrentlig?: boolean;
  /** Har klokkeslett fra kilden */ harTid?: boolean;
  element?: string; omrade: 'storting' | 'regjering' | 'budsjett' | 'legemiddel' | 'faste';
  /** Hva fristen gjelder, i klartekst */ gjelder?: string;
}
export const KAL_NAVN: Record<KalType, string> = {
  horing: 'Høring i Stortinget', horingsfrist: 'Innspillsfrist, Stortinget', regfrist: 'Høringsfrist, departementet', innstilling: 'Frist for innstilling', salen: 'Behandling i salen',
  budsjett: 'Budsjettåret', beslutningsforum: 'Beslutningsforum', bestillerforum: 'Bestillerforum', fast: 'Fast prosess',
};
const tidFra = (iso: string) => { const k = new Date(iso).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' }); return k !== '00:00' && k !== '23:59'; };

function budsjettaret(aar: number): KalHendelse[] {
  const h = (mnd: number, d: number, tittel: string, gjelder: string): KalHendelse =>
    ({ id: `budsjett-${aar}-${mnd}-${d}`, dato: `${aar}-${String(mnd).padStart(2, '0')}-${String(d).padStart(2, '0')}`, type: 'budsjett', tittel, gjelder, omtrentlig: true, omrade: 'budsjett' });
  return [
    h(1, 15, `Satsingsforslag: ${S().id === 'pa' ? 'departementene' : S().id === 'kritisk' ? 'fagdepartementene' : S().depKort} melder inn behov til Finansdepartementet`, 'Innspill til regjeringen pågår fra november til mars.'),
    h(3, 20, 'Regjeringens budsjettkonferanse: rammene for neste år settes', 'Siste sjanse til å påvirke rammene i regjeringen.'),
    h(5, 12, 'Revidert nasjonalbudsjett (RNB) legges fram', 'Ment for uforutsette behov.'),
    h(6, 19, 'RNB vedtas i Stortinget', ''),
    h(8, 25, 'Augustkonferansen: budsjettet lukkes', ''),
    h(10, 7, 'Prop. 1 S: statsbudsjettet legges fram', 'Arbeidet med neste års budsjett starter allerede på senhøsten.'),
    h(10, 20, 'Budsjetthøringer i komiteene', 'Skriftlige innspill og komitéhøringer om budsjettet.'),
    h(11, 20, 'Budsjettforhandlinger og budsjettforlik', ''),
    h(12, 10, 'Finansdebatt og vedtak av statsbudsjettet', ''),
  ];
}

const MND = ['januar', 'februar', 'mars', 'april', 'mai', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'desember'];
/** Faste prosesser som går igjen hvert år (eller annethvert). Uten fast dag plasseres de midt i måneden og merkes som anslått. */
function fasteProsesser(liste: FastProsess[], aar: number): KalHendelse[] {
  const na = new Date(), iAar = na.getFullYear() === aar, mndNa = na.getMonth() + 1;
  return liste.filter((p) => p.hyppighet === 'årlig' || (p.hyppighet === 'partall') === (aar % 2 === 0)).map((p) => ({
    // En prosess som pågår over flere måneder (eller resten av måneden), vises på dagens dato så lenge den varer
    id: `fast-${p.id}-${aar}`, dato: !p.dag && iAar && mndNa >= p.mnd && mndNa <= (p.tilMnd || p.mnd) ? iDag() : `${aar}-${String(p.mnd).padStart(2, '0')}-${String(p.dag || 15).padStart(2, '0')}`, type: 'fast' as const, tittel: p.tittel, url: p.url,
    omtrentlig: !p.dag, omrade: 'faste' as const, gjelder: p.hvorfor,
    detalj: [p.type, p.nivaa, p.hvem, !p.dag ? (p.tilMnd ? `${MND[p.mnd - 1]} til ${MND[p.tilMnd - 1]}` : `i løpet av ${MND[p.mnd - 1]}`) : ''].filter(Boolean).join(' · '),
  }));
}

/** Alle hendelser i kalenderen. Samme hendelse fra flere kilder tas bare med én gang. */
export function kalenderHendelser(data: Data, acc?: AccessData | null, horingsfrist?: (p: { beskrivelse?: string; dato: string }) => string | null): KalHendelse[] {
  const ut: KalHendelse[] = [];
  const komite = data.komite.id;
  for (const e of data.elementer) {
    if (e.type === 'horing' && e.komite === komite) {
      for (const t of e.tider || []) {
        if (/skriftlig/i.test(t.sted || '')) continue; // skriftlige høringer har bare en innspillsfrist
        ut.push({ id: `${e.id}-${t.tid}`, dato: t.tid, type: 'horing', tittel: e.tittel, url: e.url, detalj: t.sted, komite: e.komite, harTid: tidFra(t.tid), element: e.id, omrade: 'storting', gjelder: 'Muntlig høring der organisasjoner legger fram synspunktene sine for komiteen.' });
      }
      if (e.frist) ut.push({ id: `${e.id}-frist`, dato: e.frist, type: 'horingsfrist', tittel: e.tittel, url: e.url, komite: e.komite, harTid: tidFra(e.frist), element: e.id, omrade: 'storting',
        gjelder: e.skriftlig ? 'Siste frist for å sende skriftlig innspill til komiteen.' : 'Siste frist for å melde seg på den muntlige høringen.' });
    }
    if (e.type === 'sak' && e.komite === komite && e.frister?.avgivelsesfrist) {
      ut.push({ id: `${e.id}-innst`, dato: e.frister.avgivelsesfrist, type: 'innstilling', tittel: e.tittel, url: e.url, detalj: e.henvisning, komite: e.komite, element: e.id, omrade: 'storting',
        gjelder: 'Komiteen skal avgi innstillingen. Etter dette er det sent å påvirke saken i komiteen.' });
    }
    if (horingsfrist && e.type === 'regjering' && e.dokType === 'Høring' && e.dato) {
      const f = horingsfrist({ beskrivelse: e.beskrivelse, dato: e.dato });
      if (f) ut.push({ id: `${e.id}-frist`, dato: f, type: 'regfrist', tittel: e.tittel, url: e.url, element: e.id, omrade: 'regjering', gjelder: 'Frist for å svare på departementets høring. Datoen er lest ut av omtalen på regjeringen.no.' });
    }
  }
  for (const s of data.kalender?.salen || []) {
    if (s.komite && s.komite !== komite) continue;
    ut.push({ id: `salen-${s.dato}-${s.sakId || s.tekst.slice(0, 20)}`, dato: s.dato, type: 'salen', tittel: s.tekst, url: s.sakId ? `https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${s.sakId}` : undefined, detalj: s.henvisning, komite: s.komite, harTid: tidFra(s.dato),
      element: s.sakId ? `sak-${s.sakId}` : undefined, omrade: 'storting', gjelder: 'Saken står på dagsordenen i Stortinget: debatt og votering.' });
  }
  for (const d of acc?.moteplan?.beslutningsforum || []) {
    const mote = acc?.beslutningsforum?.find((m) => m.dato === d);
    ut.push({ id: `bf-${d}`, dato: d, type: 'beslutningsforum', tittel: 'Møte i Beslutningsforum for nye metoder', url: mote?.dokumenter.saksliste || acc?.moteplan?.kilde, omrade: 'legemiddel',
      detalj: mote?.sakslisteSaker?.length ? `${mote.sakslisteSaker.length} saker på sakslisten` : undefined, gjelder: 'De regionale helseforetakene avgjør om nye legemidler og metoder skal tas i bruk i sykehusene.' });
  }
  for (const m of acc?.bestillerforum || []) {
    if (m.dato < iDag()) continue;
    ut.push({ id: `bsf-${m.dato}`, dato: m.dato, type: 'bestillerforum', tittel: 'Møte i Bestillerforum for nye metoder', url: m.dokumenter.saksliste, omrade: 'legemiddel',
      detalj: m.sakslisteSaker?.length ? `${m.sakslisteSaker.length} saker på sakslisten` : undefined, gjelder: 'Bestillerforum bestemmer hvilke metoder som skal vurderes, og hvilken type vurdering de får.' });
  }
  const aar = new Date().getFullYear();
  ut.push(...budsjettaret(aar), ...budsjettaret(aar + 1));
  for (const y of [aar, aar + 1]) ut.push(...fasteProsesser(data.kalender?.faste || [], y));
  const sett = new Set<string>();
  return ut.filter((h) => {
    const n = `${dag(h.dato)}|${h.type}|${h.tittel.toLowerCase().replace(/\s+/g, ' ').trim()}`;
    if (sett.has(n)) return false;
    sett.add(n);
    return true;
  }).sort((a, b) => a.dato.localeCompare(b.dato));
}

// ---------- Navigasjon med utgangspunkt ----------
// Lenker fra Oversikt kan åpne en side med et bestemt utvalg (for eksempel saker til behandling).
const start: Record<string, Record<string, string>> = {};
export function gaTil(side: string, valg: Record<string, string> = {}, sti = '') {
  start[side] = valg;
  const ny = `#politikk/${side}${sti ? '/' + sti : ''}`;
  if (location.hash === ny) window.dispatchEvent(new CustomEvent('pol-start', { detail: side }));
  else location.hash = ny;
}
export function taStart(side: string) { const v = start[side]; delete start[side]; return v; }

// ---------- Delt i teamet (app/api/politikk) ----------
export interface PolTeam {
  merket: Record<string, { av: string; tid: string; notat?: string }>;
  koblinger: Record<string, { legg?: string[]; fjern?: string[]; av?: string; tid?: string }>;
}
