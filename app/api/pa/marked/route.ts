// Marked i WA Public Affairs: markedsoversikt per hovedsektor, selskapsregister (filtrering og sider på serveren),
// selskapsprofil og sammenligning. Bygger på selskapsuniverset (data/pa/marked.json) og radarens koblinger, med
// kundestatus fra de eksisterende CRM-ene (org.nr. som nøkkel). Beskyttet av middleware (passordet til WA Public Affairs).
import { after, type NextRequest } from 'next/server';
import { univers, type UniversSelskap } from '@/lib/pa/univers';
import { bygg, byggKlar, kortSignal, lesRadar } from '@/lib/radar/visning';
import { kunderAktivert } from '@/lib/kundeLager';
import { tomRadar } from '@/lib/radar/typer';
import { HOVEDSEKTORER, HOVEDNAVN, SEKTORNAVN_RADAR, hovedsektorerFor } from '@/lib/radar/sektorer';
import { SEKTORNAVN, alleSelskaper } from '@/lib/radar/selskaper';
import { finnTeam } from '@/lib/team';
import { grunnprofil } from '@/lib/radar/eksponering';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

type Rel = 'kunde' | 'prospekt' | 'tidligere' | 'ingen';
interface Eksponering { dok: number; sann: number; signaler: { id: string; niva: string }[] }

let GRUNNLAG: { per: unknown; g: { radar: Awaited<ReturnType<typeof lesRadar>>; data: Awaited<ReturnType<typeof bygg>>; kunde: Map<string, { sektor: string; status?: string; ansvarlig?: string }[]>; eks: Map<string, Eksponering> } } | null = null;
/** Kunderelasjoner og eksponering per selskap. Gjenbrukes så lenge radarens koblinger er de samme (se bygg()). */
async function grunnlag() {
  const radar = kunderAktivert() ? await lesRadar() : tomRadar();
  const data = await bygg(radar);
  if (GRUNNLAG && GRUNNLAG.per === data.koblinger) return { ...GRUNNLAG.g, radar, data };
  // Kunderelasjon fra CRM-ene (alle dashbord), per org.nr.
  const kunde = new Map<string, { sektor: string; status?: string; ansvarlig?: string }[]>();
  for (const s of data.selskaper) if (s.kunde.length) kunde.set(s.orgnr, s.kunde);
  // Politisk eksponering: bare dokumenterte og sannsynlige koblinger (bransje alene teller ikke)
  const eks = new Map<string, Eksponering>();
  for (const [sid, { liste }] of data.koblinger) for (const k of liste) {
    if (k.niva === 'mulig') continue;
    const e = eks.get(k.orgnr) || { dok: 0, sann: 0, signaler: [] };
    if (k.niva === 'dokumentert') e.dok++; else e.sann++;
    e.signaler.push({ id: sid, niva: k.niva });
    eks.set(k.orgnr, e);
  }
  GRUNNLAG = { per: data.koblinger, g: { radar, data, kunde, eks } };
  return { radar, data, kunde, eks, utenEks: false };
}
/** Pitchlisten uten sortering eller filter på politiske signaler trenger ikke koblingene. Er de ikke regnet ut ennå
 *  (kald start), vises listen med kunderelasjoner med en gang, og koblingene regnes ut i bakgrunnen til neste visning. */
async function grunnlagRask() {
  const radar = kunderAktivert() ? await lesRadar() : tomRadar();
  if (byggKlar(radar)) return grunnlag();
  // Etter at svaret er sendt, så utregningen ikke holder igjen listen
  after(() => bygg(radar).then(() => undefined, () => undefined));
  const selskaper = await alleSelskaper(radar.profiler);
  const kunde = new Map<string, { sektor: string; status?: string; ansvarlig?: string }[]>();
  for (const s of selskaper) if (s.kunde.length) kunde.set(s.orgnr, s.kunde);
  return { radar, data: { selskaper } as unknown as Awaited<ReturnType<typeof bygg>>, kunde, eks: new Map<string, Eksponering>(), utenEks: true };
}
const relasjon = (k?: { status?: string }[]): Rel => (!k?.length ? 'ingen' : k.some((x) => x.status === 'kunde') ? 'kunde' : k.some((x) => x.status === 'prospekt' || !x.status) ? 'prospekt' : 'tidligere');
const REL_NAVN: Record<Rel, string> = { kunde: 'Kunde', prospekt: 'I salgsoppfølging', tidligere: 'Tidligere kunde', ingen: 'Ingen relasjon' };

const FORVALTNING = /(?:direktoratet|tilsynet|departementet|helseforetak|sykehuset\b.*\bHF$|\bHF$|\bRHF$)/iu;
const STR = [[5, 49, '5–49'], [50, 249, '50–249'], [250, 999, '250–999'], [1000, Infinity, '1 000 eller flere']] as const;
const OMS = [[0, 1e8, 'Under 100 mill.'], [1e8, 1e9, '100 mill. – 1 mrd.'], [1e9, 1e10, '1–10 mrd.'], [1e10, Infinity, 'Over 10 mrd.']] as const;

function rad(s: UniversSelskap, g: Awaited<ReturnType<typeof grunnlag>>) {
  // Morselskap med konsernregnskap vises med konserntallene, slik at ett selskap representerer hele konsernet
  const kons = !!s.konsernRegnskap?.[0]?.omsetning;
  const egen = s.regnskap?.[0];
  // Regnskap i utenlandsk valuta (f.eks. USD) regnes om med samme kurs som omsetningen
  const kurs = egen?.omsetning && s.omsetningNok != null && egen.valuta !== 'NOK' ? s.omsetningNok / egen.omsetning : 1;
  const r = kons ? s.konsernRegnskap![0] : egen;
  const nok = (x?: number | null) => (x == null ? null : Math.round(x * kurs));
  const k = g.kunde.get(s.orgnr);
  const e = g.eks.get(s.orgnr);
  // Endring i omsetning fra året før, bare når begge årene er i samme valuta og har positiv omsetning
  const r1 = kons ? s.konsernRegnskap?.[1] : s.regnskap?.[1];
  const vekst = r?.omsetning && r1?.omsetning && r.omsetning > 0 && r1.omsetning > 0 && r.valuta === r1.valuta && r.aar - r1.aar === 1 ? r.omsetning / r1.omsetning - 1 : null;
  return {
    vekst, valuta: r?.valuta,
    orgnr: s.orgnr, navn: s.navn, logo: s.logo, hoved: s.hoved, under: s.under, fylke: s.fylke, kommune: s.kommune, ansatte: s.ansatte,
    omsetning: kons ? Math.round(r!.omsetning! * kurs) : s.omsetningNok, aar: r?.aar, konsernTall: kons || undefined, driftsresultat: nok(r?.driftsresultat), resultat: nok(r?.resultat), konsern: !!s.konsern,
    medlemAv: s.medlemAv, medlemAvNavn: s.medlemAv ? univers().per.get(s.medlemAv)?.navn : undefined, medlemmer: s.medlemmer?.length || 0,
    muligDelAvNavn: s.muligDelAv ? univers().per.get(s.muligDelAv)?.navn : undefined,
    salgsinngangNavn: s.salgsinngang ? univers().per.get(s.salgsinngang)?.navn : undefined,
    signaler: g.utenEks ? null : (e?.dok || 0) + (e?.sann || 0), dokumentert: g.utenEks ? null : e?.dok || 0,
    relasjon: relasjon(k), kunde: k?.map((x) => ({ sektor: SEKTORNAVN[x.sektor] || x.sektor, status: x.status, ansvarlig: finnTeam(x.ansvarlig || '')?.navn || x.ansvarlig })),
  };
}

const valutakurs = (s: UniversSelskap) => { const r = s.regnskap?.[0]; return r?.omsetning && s.omsetningNok != null && r.valuta !== 'NOK' ? s.omsetningNok / r.omsetning : 1; };

/** Konsernspiss brukt i statistikk: dokumentert kobling, ellers ubekreftet. Ubekreftede koblinger brukes bare for å
 *  unngå dobbelttelling av omsetning, aldri til å slå sammen salgsarbeid. */
const spissFor = (s: UniversSelskap) => s.medlemAv || s.muligDelAv;
/** Omsetning som telles i summer: konserntall for morselskap med konsernregnskap, og ingenting for datterselskaper
 *  i et slikt konsern (de inngår i konserntallet). Ellers selskapets eget regnskap. */
function telles(s: UniversSelskap): number {
  const U = univers();
  const m = spissFor(s);
  if (m && U.per.get(m)?.konsernRegnskap?.length) return 0;
  if (!aktuelt(s)) return 0;
  const k = s.konsernRegnskap?.[0];
  if (k?.omsetning != null) return Math.round(k.omsetning * valutakurs(s));
  return s.omsetningNok || 0;
}
/** Referanseåret er det regnskapsåret flest virksomheter har som siste innleverte regnskap. Regnskap som er mer enn
 *  ett år eldre (f.eks. 2017 eller 2022 når de fleste har 2025) er ikke sammenlignbare og holdes utenfor summene. */
let REF: { tid: number; aar: number } | null = null;
function referanseaar(): number {
  if (REF && Date.now() - REF.tid < 10 * 60_000) return REF.aar;
  const n = new Map<number, number>();
  for (const s of univers().liste) { const y = s.regnskap?.[0]?.aar; if (y) n.set(y, (n.get(y) || 0) + 1); }
  REF = { tid: Date.now(), aar: [...n.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || new Date().getFullYear() - 1 };
  return REF.aar;
}
const sisteAar = (s: UniversSelskap) => (s.konsernRegnskap?.[0] || s.regnskap?.[0])?.aar;
const aktuelt = (s: UniversSelskap) => { const y = sisteAar(s); return !!y && y >= referanseaar() - 1; };
function sektorSum(liste: UniversSelskap[]) {
  const n = liste.length;
  const oms = liste.reduce((a, s) => a + telles(s), 0);
  const ans = liste.reduce((a, s) => a + (s.ansatte || 0), 0);
  const medRegnskap = liste.filter((s) => s.omsetningNok != null && aktuelt(s)).length;
  // Datakontroll: hvor mange som er utenfor summene eller regnet om, slik at tallene kan leses riktig
  const kontroll = {
    referanseaar: referanseaar(),
    eldreRegnskap: liste.filter((s) => s.omsetningNok != null && !aktuelt(s)).length,
    utenRegnskap: liste.filter((s) => s.omsetningNok == null).length,
    utenlandskValuta: liste.filter((s) => aktuelt(s) && (s.konsernRegnskap?.[0] || s.regnskap?.[0])?.valuta && (s.konsernRegnskap?.[0] || s.regnskap?.[0])!.valuta !== 'NOK').length,
    konserntall: liste.filter((s) => aktuelt(s) && !spissFor(s) && s.konsernRegnskap?.[0]?.omsetning != null).length,
    iKonsernMedSpiss: liste.filter((s) => spissFor(s) && univers().per.get(spissFor(s)!)?.konsernRegnskap?.length).length,
    annetRegnskapsaar: liste.filter((s) => aktuelt(s) && sisteAar(s) !== referanseaar()).length,
  };
  // Utvikling: sum per år for selskaper som har regnskap for begge de to siste årene (samme utvalg begge år)
  // Sammenligningsåret er det året flest selskaper har levert som siste regnskap (avvikende regnskapsår gir ellers
  // et lite og skjevt utvalg for det nyeste året)
  const siste = new Map<number, number>();
  for (const s of liste) { const y = s.regnskap?.[0]?.aar; if (y) siste.set(y, (siste.get(y) || 0) + 1); }
  const a1 = [...siste.entries()].sort((a, b) => b[1] - a[1] || b[0] - a[0])[0]?.[0];
  const a0 = a1 ? a1 - 1 : undefined;
  let vekst: number | null = null;
  if (a1 && a0) {
    let x1 = 0, x0 = 0;
    for (const s of liste) { const k = valutakurs(s); const y1 = s.regnskap?.find((y) => y.aar === a1)?.omsetning, y0 = s.regnskap?.find((y) => y.aar === a0)?.omsetning; if (y1 != null && y0 != null && y0 > 0) { x1 += y1 * k; x0 += y0 * k; } }
    vekst = x0 > 0 ? (x1 - x0) / x0 : null;
  }
  return { antall: n, omsetning: oms, ansatte: ans, medRegnskap, vekst, vekstAar: a1 && a0 ? [a0, a1] : undefined, kontroll };
}

export async function GET(req: NextRequest) {
  const q = req.nextUrl.searchParams;
  const del = q.get('del') || 'oversikt';
  const U = univers();

  if (del === 'oversikt') {
    // Hvert selskap telles bare i sin primære hovedsektor (første), slik at summene ikke overlapper
    const sektorer = HOVEDSEKTORER.map((h) => ({ id: h.id, navn: h.navn, ...sektorSum(U.liste.filter((s) => s.hoved[0] === h.id)) }));
    return Response.json({ oppdatert: U.oppdatert, totalt: sektorSum(U.liste), sektorer });
  }

  const g = del === 'selskaper' && q.get('sorter') !== 'signaler' && !q.get('eksponering') ? await grunnlagRask() : await grunnlag();

  if (del === 'sektor') {
    const h = HOVEDSEKTORER.find((x) => x.id === q.get('id'));
    if (!h) return Response.json({ feil: 'Ukjent sektor' }, { status: 404 });
    const liste = U.liste.filter((s) => s.hoved[0] === h.id);
    const under = h.under.map((u) => ({ id: u, navn: SEKTORNAVN_RADAR[u] || u, ...sektorSum(liste.filter((s) => s.under[0] === u)) })).filter((u) => u.antall > 0);
    // Ett morselskap per konsern: datterselskaper vises ikke når morselskapet er i registeret
    const morsListe = liste.filter((s) => !(spissFor(s) && U.per.has(spissFor(s)!)));
    const storste = morsListe.map((s) => rad(s, g)).filter((r) => r.omsetning != null).sort((a, b) => b.omsetning! - a.omsetning!).slice(0, 15);
    const flestAnsatte = [...morsListe].sort((a, b) => (b.ansatte || 0) - (a.ansatte || 0)).slice(0, 10).map((s) => rad(s, g));
    const fylker = Object.entries(liste.reduce<Record<string, number>>((a, s) => { if (s.fylke) a[s.fylke] = (a[s.fylke] || 0) + 1; return a; }, {})).sort((a, b) => b[1] - a[1]).slice(0, 8);
    // Politiske rammevilkår: de viktigste signalene som treffer sektoren (ikke historiske referanser eller budsjettlinjer)
    const signaler = g.data.aktuelle.filter((s) => hovedsektorerFor(s).includes(h.id)).map((s) => kortSignal(s, g.data.dokumenter[s.dok]))
      .filter((s) => s.niva === 'kommersiell' && !s.metadata && g.radar.vurderinger[s.id]?.status !== 'irrelevant')
      .sort((a, b) => b.vekt - a.vekt);
    // Én rad per prosess: samme sak gjentatt i flere dokumenter vises én gang
    const settP = new Set<string>();
    const unike = signaler.filter((s) => { const k = s.prosess || s.id; if (settP.has(k)) return false; settP.add(k); return true; }).slice(0, 12)
      .map(({ id, tittel, dato, type, avsender, kategori, tidskritisk, prosess, dokTittel, dokUrl, sted, milepael }) => ({ id, tittel, dato, type, avsender, kategori, tidskritisk, prosess, dokTittel, dokUrl, side: sted.side, milepael }));
    const idag = new Date().toISOString().slice(0, 10);
    const prosesser = unike.filter((s) => s.milepael?.dato && s.milepael.dato >= idag).slice(0, 6);
    const antallSignaler = settP.size;
    return Response.json({ id: h.id, navn: h.navn, sum: sektorSum(liste), under, storste, flestAnsatte, fylker, signaler: unike, prosesser, antallSignaler, oppdatert: U.oppdatert });
  }

  if (del === 'selskaper') {
    const sok = (q.get('q') || '').toLowerCase().trim();
    const hoved = q.get('sektor') || '', under = q.get('under') || '', fylke = q.get('fylke') || '';
    const str = q.get('storrelse') || '', oms = q.get('omsetning') || '', rel = q.get('relasjon') || '', eks = q.get('eksponering') || '', okonomi = q.get('okonomi') || '';
    const sorter = q.get('sorter') || 'omsetning', ansvarlig = q.get('ansvarlig') || '', alleKonsern = q.get('konsern') === 'alle';
    const side = Math.max(1, Number(q.get('side')) || 1), per = Math.min(100, Math.max(10, Number(q.get('per')) || 50));
    // Pitchlisten: kommersielle virksomheter, universiteter, forskningsinstitutter og organisasjoner. Helseforetak,
    // departementer, direktorater og tilsyn hører hjemme som politiske aktører andre steder i dashbordet.
    let rader = U.liste.filter((s) => !FORVALTNING.test(s.navn) && !['HF', 'RHF', 'STAT', 'FYLK', 'KOMM'].includes(s.form || '')).map((s) => rad(s, g));
    // Selskaper rådgiverne har lagt til manuelt (eller som finnes i CRM-ene), men som ikke er i markedsregisteret
    for (const x of g.data.selskaper) {
      if (U.per.has(x.orgnr) || !(x.profil?.lagtTil || x.kunde.length)) continue;
      const k = g.kunde.get(x.orgnr), e = g.eks.get(x.orgnr);
      rader.push({ vekst: null, valuta: undefined, orgnr: x.orgnr, navn: x.navn, logo: undefined, hoved: [], under: x.under || [], fylke: undefined, kommune: undefined, ansatte: x.profil?.brreg?.ansatte ?? null,
        omsetning: null, aar: undefined, konsernTall: undefined, driftsresultat: null, resultat: null, konsern: false, medlemAv: undefined, medlemAvNavn: undefined, medlemmer: 0, muligDelAvNavn: undefined, salgsinngangNavn: undefined,
        signaler: (e?.dok || 0) + (e?.sann || 0), dokumentert: e?.dok || 0, relasjon: relasjon(k), kunde: k?.map((y) => ({ sektor: SEKTORNAVN[y.sektor] || y.sektor, status: y.status, ansvarlig: finnTeam(y.ansvarlig || '')?.navn || y.ansvarlig })), manuell: true } as ReturnType<typeof rad> & { manuell: boolean });
    }
    if (sok) rader = rader.filter((r) => r.navn.toLowerCase().includes(sok) || r.orgnr.includes(sok) || !!U.per.get(r.orgnr)?.alias?.some((x) => x.toLowerCase().includes(sok)));
    // Virksomheter som er tatt ut av salgsarbeidet (selskapsregisteret), vises bare ved søk eller når de allerede er
    // kunde eller prospekt. De er fortsatt med i politisk analyse, interessentkart og høringer.
    let utenforSalg = 0;
    if (!sok) { const for0 = rader.length; rader = rader.filter((r) => U.per.get(r.orgnr)?.salg !== false || r.relasjon !== 'ingen'); utenforSalg = for0 - rader.length; }
    const ansvarlige = [...new Set(rader.flatMap((r) => (r.kunde || []).map((k) => k.ansvarlig).filter(Boolean)))].sort() as string[];
    if (hoved) rader = rader.filter((r) => r.hoved[0] === hoved);
    if (under) rader = rader.filter((r) => r.under[0] === under);
    if (ansvarlig) rader = rader.filter((r) => r.kunde?.some((k) => k.ansvarlig === ansvarlig));
    // Konsern: datterselskaper skjules når morselskapet er med i utvalget (med mindre man ber om alle eller søker)
    let skjulteDatter = 0;
    // Ett morselskap per konsern: datterselskaper skjules når morselskapet finnes i registeret
    if (!alleKonsern && !sok) { const for0 = rader.length; rader = rader.filter((r) => !r.medlemAv || !U.per.has(r.medlemAv)); skjulteDatter = for0 - rader.length; }
    if (fylke) rader = rader.filter((r) => r.fylke === fylke);
    if (str) { const b = STR.find((x) => x[2] === str); if (b) rader = rader.filter((r) => r.ansatte != null && r.ansatte >= b[0] && r.ansatte <= b[1]); }
    if (oms) { const b = OMS.find((x) => x[2] === oms); if (b) rader = rader.filter((r) => r.omsetning != null && r.omsetning >= b[0] && r.omsetning < b[1]); }
    if (okonomi === 'overskudd') rader = rader.filter((r) => (r.driftsresultat ?? 0) > 0);
    if (okonomi === 'underskudd') rader = rader.filter((r) => r.driftsresultat != null && r.driftsresultat < 0);
    if (okonomi === 'uten') rader = rader.filter((r) => r.omsetning == null);
    if (rel) rader = rader.filter((r) => (rel === 'relasjon' ? r.relasjon !== 'ingen' : r.relasjon === rel));
    if (eks === 'signaler') rader = rader.filter((r) => (r.signaler ?? 0) > 0);
    if (eks === 'dokumentert') rader = rader.filter((r) => (r.dokumentert ?? 0) > 0);
    const vv = (r: { vekst?: number | null; omsetning: number | null }) => (r.omsetning != null && r.omsetning >= 2e7 ? r.vekst ?? null : null);
    const cmp: Record<string, (a: typeof rader[number], b: typeof rader[number]) => number> = {
      omsetning: (a, b) => (b.omsetning ?? -1) - (a.omsetning ?? -1),
      ansatte: (a, b) => (b.ansatte ?? -1) - (a.ansatte ?? -1),
      resultat: (a, b) => (b.driftsresultat ?? -Infinity) - (a.driftsresultat ?? -Infinity),
      signaler: (a, b) => (b.signaler ?? 0) - (a.signaler ?? 0) || (b.omsetning ?? -1) - (a.omsetning ?? -1),
      // Vekst fra et svært lavt nivå (f.eks. nye selskaper) sier lite; under 20 mill. kr i omsetning sorteres etter de andre
      vekst: (a, b) => (vv(b) ?? -Infinity) - (vv(a) ?? -Infinity) || (b.omsetning ?? -1) - (a.omsetning ?? -1),
      navn: (a, b) => a.navn.localeCompare(b.navn, 'nb'),
    };
    rader.sort(cmp[sorter] || cmp.omsetning);
    const fylker = [...new Set(U.liste.map((s) => s.fylke).filter(Boolean))].sort() as string[];
    return Response.json({
      totalt: rader.length, skjulteDatter, utenforSalg, side, per, rader: rader.slice((side - 1) * per, side * per),
      // Kunder og prospekter per rådgiver (teamkortene øverst i Pitchlisten), på tvers av alle kunderegistrene
      perAnsvarlig: (() => { const m: Record<string, { kunde: number; prospekt: number }> = {}; for (const l of g.kunde.values()) { const sett = new Set<string>(); for (const k of l) { const id = finnTeam(k.ansvarlig || '')?.id; if (!id || sett.has(id + k.status)) continue; sett.add(id + k.status); m[id] ||= { kunde: 0, prospekt: 0 }; if (k.status === 'kunde') m[id].kunde++; else if (k.status === 'prospekt') m[id].prospekt++; } } return m; })(),
      valg: { sektorer: HOVEDSEKTORER.map((h) => ({ id: h.id, navn: h.navn, antall: U.liste.filter((x) => x.hoved[0] === h.id).length, under: h.under.map((u) => ({ id: u, navn: SEKTORNAVN_RADAR[u] || u, antall: U.liste.filter((x) => x.under[0] === u).length })) })), fylker, ansvarlige, storrelser: STR.map((x) => x[2]), omsetning: OMS.map((x) => x[2]), relasjoner: REL_NAVN },
    });
  }

  if (del === 'profil') {
    const orgnr = q.get('orgnr') || '';
    const s = U.per.get(orgnr);
    if (!s) {
      // Selskaper lagt inn manuelt eller bare registrert i Kunder og salg (ikke i markedsregisteret)
      const x = g.data.selskaper.find((y) => y.orgnr === orgnr);
      const k = g.kunde.get(orgnr);
      if (!x && !k) return Response.json({ feil: 'Fant ikke selskapet' }, { status: 404 });
      const navn = x?.profil?.navn || x?.navn || x?.profil?.brreg?.navn || orgnr;
      const r0 = { orgnr, navn, logo: undefined, hoved: [], under: x?.under || [], ansatte: x?.profil?.brreg?.ansatte ?? null, omsetning: null, driftsresultat: null, resultat: null, vekst: null, konsern: false, medlemmer: 0,
        signaler: 0, dokumentert: 0, relasjon: relasjon(k), kunde: k?.map((y) => ({ sektor: SEKTORNAVN[y.sektor] || y.sektor, status: y.status, ansvarlig: finnTeam(y.ansvarlig || '')?.navn || y.ansvarlig })) };
      const muligheter = Object.entries(g.radar.muligheter).filter(([id]) => id.endsWith(`~${orgnr}`)).map(([id, m]) => ({ id, status: m.status, ansvarlig: finnTeam(m.ansvarlig || '')?.navn, dato: m.dato, ki: m.ki }));
      return Response.json({ selskap: { ...r0, hovedNavn: [], underNavn: [], naceTekst: x?.profil?.brreg?.naceTekst?.[0], formaal: x?.profil?.brreg?.formaal, hjemmeside: x?.profil?.brreg?.hjemmeside, omsetningNok: null }, rad: r0, signaler: [], muligheter, profil: x?.profil || null, grunnprofil: null, lisenser: [], registre: x?.registre || ['Lagt til manuelt'] });
    }
    const e = g.eks.get(s.orgnr);
    const perId = new Map(g.data.aktuelle.map((x) => [x.id, x]));
    const signaler = (e?.signaler || []).map(({ id, niva }) => {
      const x = perId.get(id); if (!x) return null;
      const k = kortSignal(x, g.data.dokumenter[x.dok]);
      const kob = g.data.koblinger.get(id)?.liste.find((y) => y.orgnr === s.orgnr);
      return { id, niva, grunn: kob?.grunn || [], tittel: k.tittel, dato: k.dato, type: k.type, avsender: k.avsender, kategori: k.kategori, prosess: k.prosess, dokTittel: k.dokTittel, dokUrl: k.dokUrl, side: k.sted.side, hist: !!k.hist, prioritet: k.vekt };
    }).filter(Boolean).sort((a, b) => String(b!.dato).localeCompare(String(a!.dato)));
    const radarSel = g.data.selskaper.find((x) => x.orgnr === s.orgnr);
    const muligheter = Object.entries(g.radar.muligheter).filter(([id]) => id.endsWith(`~${s.orgnr}`)).map(([id, m]) => ({ id, status: m.status, ansvarlig: finnTeam(m.ansvarlig || '')?.navn, dato: m.dato, ki: m.ki }));
    return Response.json({
      selskap: { ...s, ...rad(s, g), juridiskMorNavn: s.juridiskMor ? U.per.get(s.juridiskMor)?.navn : undefined, hovedNavn: s.hoved.map((h) => HOVEDNAVN[h] || h), underNavn: s.under.map((u) => SEKTORNAVN_RADAR[u] || u) },
      rad: rad(s, g), signaler, muligheter, profil: radarSel?.profil || null,
      grunnprofil: grunnprofil([s.nace, s.nace2].filter(Boolean) as string[], [...(s.lisenser || []), ...(s.sektorregistre || [])].map((l) => l.replace(/\s*\(.*\)$/, '')), s.under?.[0]), lisenser: s.lisenser || [], registre: radarSel?.registre || s.registre,
    });
  }

  if (del === 'sammenlign') {
    const ider = (q.get('orgnr') || '').split(',').filter((x) => /^\d{9}$/.test(x)).slice(0, 6);
    return Response.json({ selskaper: ider.map((o) => U.per.get(o)).filter(Boolean).map((s) => ({ ...rad(s!, g), regnskap: s!.regnskap || [], konsernRegnskap: s!.konsernRegnskap || [] })) });
  }

  return Response.json({ feil: 'Ukjent del' }, { status: 400 });
}
