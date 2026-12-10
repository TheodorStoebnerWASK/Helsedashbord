// Overvåking i WA Public Affairs: tilstanden for den innloggede rådgiveren (GET) og alle endringer (POST).
// Beskyttet av middleware (passordet til WA Public Affairs) og i tillegg av den personlige innloggingen.
// Personlige søk, saker og lesestatus ligger i brukerens egen fil og sendes bare til brukeren selv.
import type { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { ALLE_PERSONER } from '@/lib/team';
import { korpus } from '@/lib/overvaking/korpus';
import { treff, grunnlinje, malForSok, malForOrd, VINDU, type Mal } from '@/lib/overvaking/motor';
import { kompiler } from '@/lib/overvaking/sok';
import { detalj, finnSak, type SakDetalj } from '@/lib/overvaking/saker';
import { brukerFraCookie, COOKIE_BRUKER, endreBruker, endreDelt, harKode, kanEndre, kanSe, lesBruker, lesDelt, rensMedlemmer } from '@/lib/overvaking/lager';
import {
  kort, MAL, type BrukerFil, type DeltFil, type Filter, type Frist, type FulgtSak, type Kilde, type Mappe, type MalStatus, type SakArt, type SakLest, type SakStatus, type Sok, type Tilgang, type Tilstand, type Treff,
} from '@/lib/overvaking/typer';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

const nå = () => new Date().toISOString();
const iDag = () => nå().slice(0, 10);
const feil = (melding: string, status = 400) => Response.json({ feil: melding }, { status });
const ikkeInnlogget = () => feil('Logg inn med navnet og koden din for å bruke Overvåking.', 401);

// ---------- Hva brukeren ser ----------
function synlig(fil: BrukerFil, delt: DeltFil, meg: string) {
  const aktiv = (x: { id: string; tilgang: Tilgang; eier: string }) =>
    x.eier === meg || (x.tilgang === 'delt' ? !fil.skjult.includes(x.id) : fil.abonnerer.includes(x.id));
  const sok = [...fil.sok.map((s) => ({ ...s, min: true, aktiv: true })), ...delt.sok.filter((s) => kanSe(s, meg)).map((s) => ({ ...s, min: s.eier === meg, aktiv: aktiv(s) }))];
  const saker = [...fil.saker.map((s) => ({ ...s, min: true, aktiv: true })), ...delt.saker.filter((s) => kanSe(s, meg)).map((s) => ({ ...s, min: s.eier === meg, aktiv: aktiv(s) }))];
  const mapper = [...fil.mapper.map((m) => ({ ...m, min: true })), ...delt.mapper.filter((m) => kanSe(m, meg)).map((m) => ({ ...m, min: m.eier === meg }))];
  return { sok, saker, mapper };
}

const snapshot = (d: SakDetalj): SakLest => ({ tid: nå(), status: d.status, dok: d.dokumenter.map((x) => x.nokkel) });
async function trygtDetalj(s: Pick<FulgtSak, 'art' | 'ref'>) { try { return await detalj(s); } catch { return null; } }

async function tilstand(meg: string | null): Promise<Tilstand> {
  const koder = await harKode();
  const brukere = ALLE_PERSONER.map((p) => ({ id: p.id, navn: p.navn, fullt: p.fullt, bilde: p.bilde, harKode: koder.has(p.id) })).sort((a, b) => a.fullt.localeCompare(b.fullt, 'nb'));
  const tom: Tilstand = { meg, brukere, sok: [], saker: [], mapper: [], festet: [], lagret: [], status: {}, sakStatus: {}, strom: [], frister: [], oppdatert: korpus().oppdatert };
  if (!meg) return tom;
  const [fil, delt] = await Promise.all([lesBruker(meg), lesDelt()]);
  const { sok, saker, mapper } = synlig(fil, delt, meg);
  const mal: Mal[] = [...sok.filter((s) => s.aktiv).map(malForSok), ...fil.festet.map(malForOrd)];
  // Mål uten lesestatus (for eksempel et søk som nettopp ble delt med brukeren) får grunnlinje nå
  const mangler = mal.filter((m) => !fil.lest[m.mal]);
  if (mangler.length) {
    const ny = Object.fromEntries(mangler.map((m) => [m.mal, grunnlinje(m)]));
    Object.assign(fil.lest, ny);
    await endreBruker(meg, (f) => { for (const [k, v] of Object.entries(ny)) f.lest[k] ??= v; });
  }
  const grense = new Date(Date.now() - VINDU * 864e5).toISOString();
  const nylig = new Date(Date.now() - 21 * 864e5).toISOString();
  const status: Record<string, MalStatus> = {};
  const strom = new Map<string, Treff>();
  const frister: Frist[] = [];
  for (const m of mal) {
    const { liste } = treff(m.uttrykk, m.filter);
    const sett = new Set(fil.lest[m.mal]?.ider || []);
    let nye = 0;
    for (const r of liste) {
      const ny = r.dok.dato >= grense && !sett.has(r.dok.id);
      if (ny) nye++;
      if (ny || r.dok.dato >= nylig) {
        const t = strom.get(r.dok.id) || { dok: { ...kort(r.dok), ingress: r.dok.ingress?.slice(0, 280), frist: r.dok.frist, typer: r.dok.typer }, ny: false, kilder: [] };
        t.ny ||= ny;
        t.kilder.push({ mal: m.mal, navn: m.navn, ord: r.ord, felt: r.felt });
        strom.set(r.dok.id, t);
      }
      if (r.dok.frist && r.dok.frist.slice(0, 10) >= iDag() && r.dok.frist.slice(0, 10) <= new Date(Date.now() + 90 * 864e5).toISOString().slice(0, 10) && !frister.some((f) => f.url === r.dok.url))
        frister.push({ dato: r.dok.frist.slice(0, 10), tekst: r.dok.tittel, url: r.dok.url, intern: r.dok.intern, fra: m.navn });
    }
    status[m.mal] = { mal: m.mal, antall: liste.length, nye, siste: liste[0]?.dok.dato };
  }
  // Fulgte saker: sammenlign med det brukeren så sist
  const sakStatus: Record<string, SakStatus> = {};
  const aktiveSaker = saker.filter((s) => s.aktiv);
  const detaljer = await Promise.all(aktiveSaker.map((s) => trygtDetalj(s)));
  const nyeSnap: Record<string, SakLest> = {};
  aktiveSaker.forEach((s, i) => {
    const d = detaljer[i];
    if (!d) return;
    const sist = fil.sakLest[s.id];
    if (!sist) nyeSnap[s.id] = snapshot(d);
    const kjent = new Set((sist || nyeSnap[s.id]).dok);
    const statusEndret = sist && sist.status !== d.status ? { fra: sist.status, til: d.status } : undefined;
    const kommende = d.frister.filter((f) => f.dato >= iDag());
    sakStatus[s.id] = { id: s.id, nye: d.dokumenter.filter((x) => !kjent.has(x.nokkel)).length, statusEndret, status: d.status, siste: d.siste, frister: kommende };
    for (const f of kommende) frister.push({ dato: f.dato, tekst: `${f.tekst}: ${d.tittel}`, url: d.url, intern: d.intern, fra: 'Fulgt sak' });
  });
  if (Object.keys(nyeSnap).length) await endreBruker(meg, (f) => { for (const [k, v] of Object.entries(nyeSnap)) f.sakLest[k] ??= v; });
  return {
    ...tom, sok, saker, mapper, festet: fil.festet, lagret: fil.lagret, status, sakStatus,
    strom: [...strom.values()].sort((a, b) => b.dok.dato.localeCompare(a.dok.dato)).slice(0, 400),
    frister: frister.sort((a, b) => a.dato.localeCompare(b.dato)).slice(0, 60), sistBesok: fil.sistBesok,
  };
}

export async function GET(req: NextRequest) {
  const meg = brukerFraCookie(req.cookies.get(COOKIE_BRUKER)?.value);
  return Response.json(await tilstand(meg), { headers: { 'Cache-Control': 'private, no-store' } });
}

// ---------- Endringer ----------
const KILDER: Kilde[] = ['stortinget', 'regjeringen', 'media'];
const tekster = (v: unknown, maks = 40) => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === 'string' && x.length <= 80))].slice(0, maks) : []);
function rensFilter(f: unknown): Filter {
  const x = (f || {}) as Record<string, unknown>;
  const ut: Filter = {
    kilder: tekster(x.kilder).filter((k): k is Kilde => KILDER.includes(k as Kilde)),
    kategorier: tekster(x.kategorier), komiteer: tekster(x.komiteer), typer: tekster(x.typer), fylker: tekster(x.fylker),
    departementer: Array.isArray(x.departementer) ? [...new Set(x.departementer.filter((n): n is number => Number.isInteger(n)))] : [],
  };
  for (const k of Object.keys(ut) as (keyof Filter)[]) if (!ut[k]?.length) delete ut[k];
  return ut;
}
const tilgangAv = (t: unknown): Tilgang => (t === 'delt' || t === 'felles' ? t : 'personlig');
const ren = (s: unknown, maks: number) => (typeof s === 'string' ? s.trim().slice(0, maks) : '');

/** Finner et søk/en sak/en mappe brukeren eier, uansett hvilken fil det ligger i. */
type Art = 'sok' | 'saker' | 'mapper';

/** Lagrer et element i riktig fil ut fra tilgangsnivå, og flytter det hvis nivået er endret. */
async function lagre<T extends Sok | FulgtSak | Mappe>(meg: string, art: Art, x: T) {
  const personlig = x.tilgang === 'personlig';
  await endreBruker(meg, (f) => {
    const liste = f[art] as T[];
    const i = liste.findIndex((y) => y.id === x.id);
    if (personlig) { if (i >= 0) liste[i] = x; else liste.push(x); } else if (i >= 0) liste.splice(i, 1);
  });
  await endreDelt((d) => {
    const liste = d[art] as T[];
    const i = liste.findIndex((y) => y.id === x.id);
    if (i >= 0 && !kanEndre(liste[i], meg)) return;
    if (!personlig) { if (i >= 0) liste[i] = x; else liste.push(x); } else if (i >= 0) liste.splice(i, 1);
  });
}
async function finnEget<T extends Sok | FulgtSak | Mappe>(meg: string, art: Art, id: string): Promise<T | null> {
  const [fil, delt] = await Promise.all([lesBruker(meg), lesDelt()]);
  return ((fil[art] as T[]).find((x) => x.id === id) || (delt[art] as T[]).find((x) => x.id === id && kanEndre(x, meg))) ?? null;
}
async function slett(meg: string, art: Art, id: string) {
  await endreBruker(meg, (f) => { (f[art] as { id: string }[]).splice(0, Infinity, ...(f[art] as { id: string }[]).filter((x) => x.id !== id)); });
  await endreDelt((d) => { (d[art] as (Sok | FulgtSak | Mappe)[]).splice(0, Infinity, ...(d[art] as (Sok | FulgtSak | Mappe)[]).filter((x) => x.id !== id || !kanEndre(x, meg))); });
}
async function gyldigMappe(meg: string, id: unknown): Promise<string | undefined> {
  if (typeof id !== 'string' || !id) return undefined;
  const [fil, delt] = await Promise.all([lesBruker(meg), lesDelt()]);
  return fil.mapper.some((m) => m.id === id) || delt.mapper.some((m) => m.id === id && kanSe(m, meg)) ? id : undefined;
}

export async function POST(req: NextRequest) {
  const meg = brukerFraCookie(req.cookies.get(COOKIE_BRUKER)?.value);
  if (!meg) return ikkeInnlogget();
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return feil('Ugyldig forespørsel'); }
  const h = b.handling;

  if (h === 'lagreSok') {
    const s = (b.sok || {}) as Partial<Sok>;
    const navn = ren(s.navn, 120), uttrykk = ren(s.uttrykk, 2000), filter = rensFilter(s.filter);
    if (!navn) return feil('Gi søket et navn.');
    const c = kompiler(uttrykk, filter);
    if (c.feil) return feil(c.feil);
    const gammel = s.id ? await finnEget<Sok>(meg, 'sok', String(s.id)) : null;
    if (s.id && !gammel) return feil('Bare den som opprettet søket, kan endre det.', 403);
    const tilgang = tilgangAv(s.tilgang);
    const e = s.enkel as Sok['enkel'] | undefined;
    const ny: Sok = {
      id: gammel?.id || randomUUID(), navn, uttrykk, filter, tilgang, eier: meg, opprettet: gammel?.opprettet || nå(), endret: gammel ? nå() : undefined,
      medlemmer: tilgang === 'delt' ? rensMedlemmer(s.medlemmer, meg) : undefined, mappe: await gyldigMappe(meg, s.mappe),
      enkel: e && typeof e === 'object' ? { alle: ren(e.alle, 500), noen: ren(e.noen, 500), frase: ren(e.frase, 500), ikke: ren(e.ikke, 500) } : undefined,
    };
    await lagre(meg, 'sok', ny);
    // Nytt søk, eller endrede kriterier: det som treffer nå, er utgangspunktet
    if (!gammel || gammel.uttrykk !== ny.uttrykk || JSON.stringify(gammel.filter) !== JSON.stringify(ny.filter)) {
      const g = grunnlinje(malForSok(ny));
      await endreBruker(meg, (f) => { f.lest[MAL.sok(ny.id)] = g; });
    }
    return Response.json({ ok: true, id: ny.id });
  }
  if (h === 'slettSok' || h === 'slettSak' || h === 'slettMappe') {
    const art: Art = h === 'slettSok' ? 'sok' : h === 'slettSak' ? 'saker' : 'mapper';
    const id = ren(b.id, 80);
    if (!(await finnEget(meg, art, id))) return feil('Bare den som opprettet dette, kan slette det.', 403);
    await slett(meg, art, id);
    if (art === 'mapper') {
      // Innholdet i mappen beholdes, bare uten mappe
      const fjern = <T extends { mappe?: string }>(l: T[]) => l.forEach((x) => { if (x.mappe === id) delete x.mappe; });
      await endreBruker(meg, (f) => { fjern(f.sok); fjern(f.saker); fjern(f.festet); fjern(f.lagret); });
      await endreDelt((d) => { fjern(d.sok.filter((x) => x.eier === meg)); fjern(d.saker.filter((x) => x.eier === meg)); });
    } else await endreBruker(meg, (f) => { delete f.lest[MAL.sok(id)]; delete f.sakLest[id]; });
    return Response.json({ ok: true });
  }
  if (h === 'abonner') {
    // Felles: abonner/avslutt. Delt med meg: vis/skjul i egen oversikt.
    const id = ren(b.id, 80), pa = b.pa !== false;
    const delt = await lesDelt();
    const x = [...delt.sok, ...delt.saker].find((y) => y.id === id);
    if (!x || !kanSe(x, meg)) return feil('Finner ikke søket eller saken.', 404);
    await endreBruker(meg, (f) => {
      const liste = x.tilgang === 'felles' ? f.abonnerer : f.skjult;
      const skalMed = x.tilgang === 'felles' ? pa : !pa;
      const i = liste.indexOf(id);
      if (skalMed && i < 0) liste.push(id);
      if (!skalMed && i >= 0) liste.splice(i, 1);
      if (pa && 'uttrykk' in x) f.lest[MAL.sok(id)] ??= grunnlinje(malForSok(x as Sok));
    });
    return Response.json({ ok: true });
  }
  if (h === 'folgSak') {
    const art = (['sak', 'horing', 'regjering'] as SakArt[]).find((a) => a === b.art);
    const ref = ren(String(b.ref ?? ''), 20);
    if (!art) return feil('Ukjent sakstype.');
    const funnet = finnSak(art, ref);
    if (!funnet) return feil('Finner ikke saken.', 404);
    const fil = await lesBruker(meg);
    const fins = fil.saker.find((s) => s.art === art && s.ref === ref);
    if (fins) return Response.json({ ok: true, id: fins.id });
    const ny: FulgtSak = { id: randomUUID(), art, ref, tittel: funnet.tittel.slice(0, 300), url: funnet.url, tilgang: 'personlig', eier: meg, opprettet: nå(), mappe: await gyldigMappe(meg, b.mappe) };
    const d = await trygtDetalj(ny);
    await endreBruker(meg, (f) => { f.saker.push(ny); if (d) f.sakLest[ny.id] = snapshot(d); });
    return Response.json({ ok: true, id: ny.id });
  }
  if (h === 'endreSak' || h === 'endreMappe') {
    const art: Art = h === 'endreSak' ? 'saker' : 'mapper';
    const x = await finnEget<FulgtSak | Mappe>(meg, art, ren(b.id, 80));
    if (!x) return feil('Bare den som opprettet dette, kan endre det.', 403);
    const tilgang = b.tilgang !== undefined ? tilgangAv(b.tilgang) : x.tilgang;
    const ny = { ...x, tilgang, medlemmer: tilgang === 'delt' ? rensMedlemmer(b.medlemmer ?? x.medlemmer, meg) : undefined } as FulgtSak | Mappe;
    if (art === 'saker' && 'mappe' in b) (ny as FulgtSak).mappe = await gyldigMappe(meg, b.mappe);
    if (art === 'mapper') {
      const m = ny as Mappe;
      if (typeof b.navn === 'string' && b.navn.trim()) m.navn = ren(b.navn, 80);
      if (typeof b.notat === 'string') m.notat = ren(b.notat, 4000) || undefined;
      if (b.art === 'kunde' || b.art === 'prosjekt' || b.art === 'omrade') m.art = b.art;
    }
    await lagre(meg, art, ny);
    return Response.json({ ok: true });
  }
  if (h === 'nyMappe') {
    const navn = ren(b.navn, 80);
    if (!navn) return feil('Gi mappen et navn.');
    const tilgang = tilgangAv(b.tilgang);
    const m: Mappe = { id: randomUUID(), navn, art: b.art === 'kunde' || b.art === 'prosjekt' ? b.art : 'omrade', tilgang, eier: meg, opprettet: nå(), medlemmer: tilgang === 'delt' ? rensMedlemmer(b.medlemmer, meg) : undefined };
    await lagre(meg, 'mapper', m);
    return Response.json({ ok: true, id: m.id });
  }
  if (h === 'festOrd') {
    const ord = ren(b.ord, 80).replace(/^["«]|["»]$/g, '');
    if (ord.length < 2) return feil('Skriv inn et nøkkelord.');
    const kilder = tekster(b.kilder).filter((k): k is Kilde => KILDER.includes(k as Kilde));
    const c = kompiler(malForOrd({ ord, opprettet: '' }).uttrykk);
    if (c.feil) return feil(c.feil);
    const mappe = await gyldigMappe(meg, b.mappe);
    await endreBruker(meg, (f) => {
      if (f.festet.some((x) => x.ord.toLowerCase() === ord.toLowerCase())) return;
      const x = { ord, kilder: kilder.length ? kilder : undefined, mappe, opprettet: nå() };
      f.festet.push(x);
      f.lest[MAL.ord(ord)] = grunnlinje(malForOrd(x));
    });
    return Response.json({ ok: true });
  }
  if (h === 'fjernOrd') {
    const ord = ren(b.ord, 80).toLowerCase();
    await endreBruker(meg, (f) => { f.festet = f.festet.filter((x) => x.ord.toLowerCase() !== ord); delete f.lest[MAL.ord(ord)]; });
    return Response.json({ ok: true });
  }
  if (h === 'lest') {
    // Markerer som lest: ett søk/nøkkelord, én fulgt sak, ett dokument (i alle søk det treffer) eller alt
    const fil = await lesBruker(meg), delt = await lesDelt();
    const { sok, saker } = synlig(fil, delt, meg);
    const alleMal: Mal[] = [...sok.filter((s) => s.aktiv).map(malForSok), ...fil.festet.map(malForOrd)];
    const mal = typeof b.mal === 'string' ? alleMal.filter((m) => m.mal === b.mal) : b.alle || b.dok ? alleMal : [];
    const dokId = typeof b.dok === 'string' ? b.dok : null;
    const nyeLest: Record<string, ReturnType<typeof grunnlinje>> = {};
    for (const m of mal) {
      if (dokId) { if (treff(m.uttrykk, m.filter).liste.some((r) => r.dok.id === dokId)) nyeLest[m.mal] = { fra: fil.lest[m.mal]?.fra || nå(), ider: [...new Set([...(fil.lest[m.mal]?.ider || []), dokId])] }; } else nyeLest[m.mal] = grunnlinje(m);
    }
    const sakIder = typeof b.sak === 'string' ? [b.sak] : b.alle ? saker.filter((s) => s.aktiv).map((s) => s.id) : [];
    const snaps: Record<string, SakLest> = {};
    for (const id of sakIder) { const s = saker.find((x) => x.id === id && x.aktiv); const d = s && (await trygtDetalj(s)); if (d) snaps[id] = snapshot(d); }
    await endreBruker(meg, (f) => { Object.assign(f.lest, nyeLest); Object.assign(f.sakLest, snaps); if (b.alle) f.sistBesok = nå(); });
    return Response.json({ ok: true });
  }
  if (h === 'lagreTreff') {
    const d = korpus().perId.get(ren(b.dok, 120));
    if (!d) return feil('Finner ikke dokumentet.', 404);
    const mappe = await gyldigMappe(meg, b.mappe);
    await endreBruker(meg, (f) => { if (!f.lagret.some((x) => x.dok.id === d.id)) f.lagret.unshift({ dok: kort(d), tid: nå(), mappe }); });
    return Response.json({ ok: true });
  }
  if (h === 'fjernTreff') {
    const id = ren(b.dok, 120);
    await endreBruker(meg, (f) => { f.lagret = f.lagret.filter((x) => x.dok.id !== id); });
    return Response.json({ ok: true });
  }
  if (h === 'flyttTilMappe') {
    // Personlige nøkkelord og lagrede treff kan legges i en mappe
    const mappe = await gyldigMappe(meg, b.mappe);
    await endreBruker(meg, (f) => {
      if (typeof b.ord === 'string') { const x = f.festet.find((y) => y.ord.toLowerCase() === String(b.ord).toLowerCase()); if (x) x.mappe = mappe; }
      if (typeof b.dok === 'string') { const x = f.lagret.find((y) => y.dok.id === b.dok); if (x) x.mappe = mappe; }
    });
    return Response.json({ ok: true });
  }
  if (h === 'besok') {
    await endreBruker(meg, (f) => { f.sistBesok = nå(); });
    return Response.json({ ok: true });
  }
  return feil('Ukjent handling');
}
