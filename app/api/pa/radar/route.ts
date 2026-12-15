// Politisk radar (WA Public Affairs › Sektorer). GET gir signaler, salgsmuligheter, kundeoppfølging, rapporter og
// kilderegister. POST lagrer rådgivernes vurderinger, muligheter, profiler og rapportlogg. Radaren er felles og åpen for
// alle som er logget inn i WA Public Affairs; personlig kode brukes bare til å vise hvem som gjorde hva, når den finnes.
// Beskyttet av middleware (passordet til WA Public Affairs). Kunde- og profildata ligger i privat Blob.
import type { NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { ALLE_PERSONER, finnTeam, TEAMS } from '@/lib/team';
import { brukerFraCookie, COOKIE_BRUKER } from '@/lib/overvaking/lager';
import { endreKunder, kunderAktivert, type KundeSektor } from '@/lib/kundeLager';
import { analyseFor, bygg, endreRadar, kortSignal, kundeoppfolging, lesRadar, muligheter } from '@/lib/radar/visning';
import { hentBrreg, hentFinanstilsynet, SEKTORNAVN } from '@/lib/radar/selskaper';
import { lagRapport, periode, type RapportArt } from '@/lib/radar/rapport';
import { byggSaker, type Sak } from '@/lib/radar/sak';
import { radarData } from '@/lib/radar/data';
import { SEKTORER, HOVEDSEKTORER, POLITIKKOMRADER } from '@/lib/radar/sektorer';
import { univers } from '@/lib/pa/univers';
import { bransjerForNace, type RadarFil, type MulighetStatus, type Profil, type Varsling, type Vurdering, type VurderingArt } from '@/lib/radar/typer';
import maritimCfg from '@/config/maritim/selskaper.json';
import kritiskCfg from '@/config/kritisk/selskaper.json';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const feil = (melding: string, status = 400) => Response.json({ feil: melding }, { status });
const nå = () => new Date().toISOString();
const tekst = (v: unknown, n = 400) => (typeof v === 'string' ? v.replace(/\s+/g, ' ').trim().slice(0, n) : '');
const liste = (v: unknown, n = 30) => (Array.isArray(v) ? v : typeof v === 'string' ? v.split(/[\n;,]+/) : []).map((x) => tekst(x, 160)).filter(Boolean).slice(0, n);
const ORGNR = /^\d{9}$/;
const FELLES = 'felles';
const hvem = (id: string) => finnTeam(id)?.navn || 'WA Public Affairs';

// Sakene regnes ut én gang per datagrunnlag (koblinger, vurderinger og muligheter), med og uten kundedata
let sakCache: { nøkkel: unknown; tall: string; saker: Map<boolean, Sak[]> } | null = null;
function alleSaker(data: Awaited<ReturnType<typeof bygg>>, radar: RadarFil, medKunder: boolean, ml?: ReturnType<typeof muligheter>, kl?: ReturnType<typeof kundeoppfolging>): Sak[] {
  const tall = `${Object.keys(radar.muligheter).length}|${Object.keys(radar.vurderinger).length}|${JSON.stringify(radar.muligheter).length}|${JSON.stringify(radar.korreksjoner || {}).length}`;
  if (!sakCache || sakCache.nøkkel !== data.koblinger || sakCache.tall !== tall) sakCache = { nøkkel: data.koblinger, tall, saker: new Map() };
  let s = sakCache.saker.get(medKunder);
  if (!s) {
    s = byggSaker(data.aktuelle, data.koblinger, data.dokumenter, radar, ml || muligheter(data.aktuelle, data.koblinger, radar), medKunder ? kl || kundeoppfolging(data.aktuelle, data.koblinger, radar) : [], { medKunder });
    sakCache.saker.set(medKunder, s);
  }
  return s;
}

export async function GET(req: NextRequest) {
  const meg = brukerFraCookie(req.cookies.get(COOKIE_BRUKER)?.value) || FELLES;
  const q = req.nextUrl.searchParams;
  const del = q.get('del') || 'alt';
  const radar = kunderAktivert() ? await lesRadar() : (await import('@/lib/radar/typer')).tomRadar();
  const data = await bygg(radar);
  const { aktuelle, dokumenter, kilder, logg, koblinger, selskaper } = data;
  const perId = new Map(aktuelle.map((s) => [s.id, s]));

  if (del === 'signal') {
    const s = perId.get(q.get('id') || '') || radarData().perId.get(q.get('id') || '');
    if (!s) return feil('Fant ikke signalet', 404);
    const d = dokumenter[s.dok];
    const k = koblinger.get(s.id) || { liste: [], muligTotalt: 0 };
    const opprinnelig = s.gjentakelse ? radarData().perId.get(s.gjentakelse.av) : undefined;
    const fraSammeDok = aktuelle.filter((x) => x.dok === s.dok && x.id !== s.id).sort((a, b) => analyseFor(b).vekt - analyseFor(a).vekt).slice(0, 15).map((x) => kortSignal(x, d));
    return Response.json({
      signal: { ...kortSignal(s, d), kontekst: s.kontekst, utdrag: s.utdrag, ki: s.ki }, dok: d ? { ...d, nevnte: d.nevnte?.slice(0, 15) } : null,
      koblinger: meg ? k.liste : k.liste.filter((x) => !x.kunde).map((x) => ({ ...x, ansvarlig: undefined, sektorer: [] })), muligTotalt: k.muligTotalt,
      opprinnelig: opprinnelig ? kortSignal(opprinnelig, dokumenter[opprinnelig.dok]) : null, fraSammeDok, vurdering: radar.vurderinger[s.id] || null,
      muligheter: Object.fromEntries(Object.entries(radar.muligheter).filter(([id]) => id.startsWith(`${s.id}~`))),
    });
  }

  if (del === 'sak') {
    // Hele saken (alle hendelser og selskaper), til saksprofilen
    const id = q.get('id') || '';
    const sak = alleSaker(data, radar, !!meg).find((x) => x.id === id);
    if (!sak) return feil('Fant ikke saken', 404);
    const { ider: _i, ...ren } = sak;
    // Rådgivernes korrigering og en eventuell referansecase følger saken (bare for innloggede)
    return Response.json({ sak: ren, folger: (radar.folger?.[meg] || []).includes(id), vurdering: radar.vurderinger[sak.signal] || null,
      korreksjon: meg ? radar.korreksjoner?.[id] || null : null, referansecase: meg ? radar.referansecaser?.[id] || null : null });
  }

  if (del === 'selskapSaker') {
    // Alle sakene ett selskap er koblet til (direkte, mulig eller bransjetreff), til den felles selskapsprofilen
    const orgnr = q.get('orgnr') || '';
    const saker = alleSaker(data, radar, !!meg).filter((x) => x.selskaper.some((y) => y.orgnr === orgnr)).map(({ ider: _i, ...x }) => {
      const egen = x.selskaper.find((y) => y.orgnr === orgnr)!;
      return { ...x, hendelser: x.hendelser.slice(-3).map((h) => ({ ...h, utdrag: [] })), selskaper: [egen, ...x.selskaper.filter((y) => y !== egen).slice(0, 11)], egen };
    }).sort((a, b) => ({ bekreftet: 0, sannsynlig: 1, uavklart: 2 }[a.egen.status] - { bekreftet: 0, sannsynlig: 1, uavklart: 2 }[b.egen.status]) || b.vekt - a.vekt);
    return Response.json({ saker });
  }

  if (del === 'selskap') {
    const orgnr = q.get('orgnr') || '';
    const x = selskaper.find((s) => s.orgnr === orgnr);
    const signaler = aktuelle.filter((s) => koblinger.get(s.id)?.liste.some((k) => k.orgnr === orgnr && k.niva !== 'mulig')).sort((a, b) => analyseFor(b).vekt - analyseFor(a).vekt).slice(0, 40)
      .map((s) => ({ ...kortSignal(s, dokumenter[s.dok]), kobling: koblinger.get(s.id)!.liste.find((k) => k.orgnr === orgnr) }));
    const bransjeSignaler = aktuelle.filter((s) => koblinger.get(s.id)?.liste.some((k) => k.orgnr === orgnr && k.niva === 'mulig')).length;
    return Response.json({ selskap: x ? { ...x, kunde: meg ? x.kunde : [] } : null, profil: radar.profiler[orgnr] || null, signaler, bransjeSignaler });
  }

  if (del === 'selskaper') {
    const sok = (q.get('q') || '').toLowerCase();
    const treff = selskaper.filter((s) => !sok || s.navn.toLowerCase().includes(sok) || s.orgnr.includes(sok)).slice(0, 60)
      .map((s) => ({ orgnr: s.orgnr, navn: s.navn, registre: s.registre, bransjer: s.bransjer, naceTekst: s.naceTekst.slice(0, 2), kunde: meg ? s.kunde : [], harProfil: !!s.profil }));
    return Response.json({ treff, antall: selskaper.length, profiler: Object.keys(radar.profiler).length });
  }

  if (del === 'rapport') {
    const art = (['umiddelbar', 'daglig', 'ukentlig'].includes(q.get('art') || '') ? q.get('art') : 'ukentlig') as RapportArt;
    const r = lagRapport(art, { sektor: q.get('sektor') || undefined, dimensjon: q.get('dimensjon') || undefined, bransje: q.get('bransje') || undefined, radgiver: q.get('radgiver') || undefined, team: q.get('team') || undefined }, data, radar, { medKunder: !!meg });
    return Response.json({ rapport: r, logg: radar.rapporter.slice(0, 60) });
  }

  // Hovedvisningen
  const muligeListe = muligheter(aktuelle, koblinger, radar);
  const kundeListe = meg ? kundeoppfolging(aktuelle, koblinger, radar) : [];
  const brukt = new Set([...muligeListe.map((m) => m.signal), ...kundeListe.map((k) => k.signal), ...Object.keys(radar.vurderinger)]);
  // Listen begrenses til signaler med en viss prioritet (eller som er brukt/vurdert); resten finnes via søk i dokumentene
  // Råtreff lagres, men sendes bare med når de er vurdert eller brukt (eller filteret «vis råtreff» er på i grensesnittet)
  const utvalg = aktuelle.filter((s) => analyseFor(s).niva !== 'ratreff' || brukt.has(s.id)).sort((a, b) => analyseFor(b).vekt - analyseFor(a).vekt).slice(0, 2500);
  // Hovedvisningen sender bare signalene salgsmulighetene og kundene viser til; hele listen hentes med del=signaler
  const iBruk = new Set([...muligeListe.map((m) => m.signal), ...kundeListe.map((k) => k.signal)]);
  const signaler = utvalg.filter((s) => del === 'signaler' || iBruk.has(s.id)).map((s) => {
    const k = koblinger.get(s.id);
    const { dagens: _d, nytt: _n, regel: _r, retning: _re, kiVurdering: _k, ...lett } = kortSignal(s, dokumenter[s.dok]); // detaljene hentes ved åpning
    return { ...lett, utdrag: lett.utdrag.length > 420 ? `${lett.utdrag.slice(0, 420)}…` : lett.utdrag, vurdering: radar.vurderinger[s.id]?.status, koblinger: k ? { dokumentert: k.liste.filter((x) => x.niva === 'dokumentert').length, sannsynlig: k.liste.filter((x) => x.niva === 'sannsynlig').length, mulig: k.muligTotalt, kunder: meg ? k.liste.filter((x) => x.kunde && x.niva !== 'mulig').map((x) => x.navn).slice(0, 5) : [] } : undefined };
  });
  if (del === 'signaler') return Response.json({ signaler });
  const dokStat = { analysert: 0, feilet: 0, venter: 0, iKo: 0 };
  for (const d of Object.values(dokumenter)) { if (d.status === 'analysert') dokStat.analysert++; else if (d.status === 'feilet') dokStat.feilet++; else if (d.status === 'venter') dokStat.venter++; else dokStat.iKo++; }
  const ikkeAnalysert = Object.entries(dokumenter).filter(([, d]) => d.status !== 'analysert').sort((a, b) => String(b[1].dato || '').localeCompare(String(a[1].dato || ''))).slice(0, 300)
    .map(([id, d]) => ({ id, tittel: d.tittel, kilde: d.kilde, dokType: d.dokType, dato: d.dato, url: d.url, status: d.status, grunn: d.grunn, forsok: d.forsok }));
  // Analysestatus (Kilder og kjøringer): nivåer, KI-dekning, fulltekst og KI-kostnad denne måneden
  const analyseStat = { ratreff: 0, politisk: 0, kommersiell: 0, kiAnalysert: 0, venterPaKi: 0, fulltekst: 0, bareMetadata: 0, kiKostnadMnd: 0, kiGrunn: logg[0]?.ki?.grunn as string | undefined };
  for (const s of aktuelle) { const a = analyseFor(s); analyseStat[a.niva]++; if (s.ki) analyseStat.kiAnalysert++; else if (a.niva === 'kommersiell') analyseStat.venterPaKi++; }
  for (const d of Object.values(dokumenter)) if (d.status === 'analysert') { if (d.fulltekst) analyseStat.fulltekst++; else analyseStat.bareMetadata++; }
  const mnd = new Date().toISOString().slice(0, 7);
  analyseStat.kiKostnadMnd = Math.round(logg.filter((l) => l.tid.startsWith(mnd)).reduce((a, l) => a + (l.ki?.kostnad || 0), 0) * 100) / 100;
  const pa = TEAMS.pa.map((p) => p.id);
  // Den felles saksmodellen: samme overskrift, analyse, koblinger og status i alle visningene
  // Listene trenger ikke kildeutdragene; de hentes når saken åpnes. Prioriterte saker og saker fra de siste 90 dagene
  // sendes alltid; eldre saker bare når de har en kommende frist eller er blant de viktigste.
  const grense90 = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
  const saker = alleSaker(data, radar, !!meg, muligeListe, kundeListe)
    .filter((x, i) => x.prioritert || (x.dato || '') >= grense90 || (x.frist?.dager ?? -1) >= 0 || i < 400).slice(0, 1500)
    .map(({ ider: _i, ...x }) => ({ ...x, ki: x.ki ? { status: x.ki.status, prioritetGrunn: x.ki.prioritetGrunn, betydning: x.ki.betydning, hast: x.ki.hast, sikkerhet: x.ki.sikkerhet, varsle: x.ki.varsle, ingenFunn: x.ki.ingenFunn, grunnlag: x.ki.grunnlag, utdatert: x.ki.utdatert, dato: x.ki.dato, tidspunkt: x.ki.tidspunkt, hvorforNaa: x.ki.hvorforNaa, salgsmulighet: x.ki.salgsmulighet, tjenester: x.ki.tjenester, vindu: x.ki.vindu } : undefined, // Hele saksgangen hentes når saken åpnes (del=sak); listene viser bare siste utvikling
      hendelser: x.hendelser.slice(-2).map((h) => ({ ...h, utdrag: [] })), antallHendelser: x.hendelser.length, saksgang: undefined, selskaper: x.selskaper.filter((y) => y.status !== 'uavklart').slice(0, 12), bransjetreff: x.selskaper.filter((y) => y.status === 'uavklart').length }));
  // Alle eksisterende kunder (status «kunde» i Kunder og salg), med fulgte temaer fra eksponeringsprofilen
  const U = univers();
  const kundeliste = meg ? selskaper.filter((x) => x.kunde.some((k) => k.status === 'kunde')).map((x) => {
    const p = radar.profiler[x.orgnr];
    return { orgnr: x.orgnr, navn: U.per.get(x.orgnr)?.navn || x.navn, logo: U.per.get(x.orgnr)?.logo, ansvarlig: x.kunde.find((k) => k.ansvarlig)?.ansvarlig, sektorer: [...new Set(x.kunde.map((k) => k.sektor))],
      temaer: { prosesser: p?.prosesser || [], begreper: p?.begreper || [], lover: p?.lover || [], ordninger: p?.ordninger || [], myndigheter: p?.myndigheter || [] }, harProfil: !!p, profilAnsvarlig: p?.ansvarlig };
  }) : [];
  // Logo og sektor for selskapene i salgsmuligheter og kundeoppfølging (fra markedsregisteret)
  const selskapInfo: Record<string, { logo?: string; hoved: string[] }> = {};
  for (const o of new Set([...muligeListe.map((m) => m.orgnr), ...kundeListe.map((k) => k.orgnr)])) { const x = U.per.get(o); selskapInfo[o] = { logo: x?.logo, hoved: x?.hoved || [] }; }
  return Response.json({
    saker, kundeliste, folger: radar.folger?.[meg] || [],
    selskapInfo,
    analyseStat,
    meg, oppdatert: logg[0]?.tid, kilder: Object.fromEntries(Object.entries(kilder).filter(([id]) => !id.startsWith('_'))), logg: logg.slice(0, 20), dokStat, ikkeAnalysert, totalt: aktuelle.length,
    signaler, muligheter: muligeListe.map((m) => ({ ...m, tilstand: radar.muligheter[m.id] || null, ansvarligKunde: meg ? m.ansvarligKunde : undefined })),
    kunder: kundeListe, varsling: meg ? radar.varsling[meg] || null : null, rapportLogg: meg ? radar.rapporter.slice(0, 30) : [],
    radgivere: ALLE_PERSONER.map((p) => ({ id: p.id, navn: p.navn, fullt: p.fullt, pa: pa.includes(p.id) })).sort((a, b) => Number(b.pa) - Number(a.pa) || a.fullt.localeCompare(b.fullt, 'nb')),
    lagring: kunderAktivert(), sektorer: SEKTORER.filter((x) => !POLITIKKOMRADER.has(x.id)), hovedsektorer: HOVEDSEKTORER.map(({ id, navn }) => ({ id, navn })),
  });
}

type CfgSelskap = { id: string; orgnr?: string };
const cfgId = (liste: { selskaper: CfgSelskap[] }, orgnr: string) => liste.selskaper.find((s) => s.orgnr === orgnr)?.id;

export async function POST(req: NextRequest) {
  const meg = brukerFraCookie(req.cookies.get(COOKIE_BRUKER)?.value) || FELLES;
  if (!kunderAktivert()) return feil('Lagring er ikke satt opp (mangler Vercel Blob).', 503);
  let b: Record<string, unknown>;
  try { b = await req.json(); } catch { return feil('Ugyldig forespørsel'); }
  const h = b.handling;
  const id = tekst(b.id, 200);

  if (h === 'vurder') {
    const status = b.status as Vurdering | null;
    if (status !== null && !['relevant', 'irrelevant', 'usikker'].includes(status as string)) return feil('Ugyldig vurdering');
    const art = ['feilkobling', 'feilvurdering', 'kjent', 'godt'].includes(b.art as string) ? b.art as VurderingArt : undefined;
    if (!radarData().perId.has(id)) return feil('Fant ikke signalet', 404);
    await endreRadar((r) => {
      const før = r.vurderinger[id];
      if (!status) { delete r.vurderinger[id]; return; }
      r.vurderinger[id] = { status, art, av: meg, dato: nå(), notat: tekst(b.notat, 600) || før?.notat, historikk: [...(før?.historikk || []), ...(før ? [{ status: før.status, av: før.av, dato: før.dato }] : [])].slice(-10) };
    });
    return Response.json({ ok: true });
  }

  if (h === 'mulighet') {
    const [sid, orgnr] = id.split('~');
    if (!radarData().perId.has(sid) || !ORGNR.test(orgnr || '')) return feil('Ugyldig mulighet');
    const status = (b.status as MulighetStatus) || undefined;
    if (status && !['ny', 'lagret', 'vurdert', 'avvist'].includes(status)) return feil('Ugyldig status');
    const ansvarlig = b.ansvarlig === '' ? '' : b.ansvarlig ? finnTeam(String(b.ansvarlig))?.id : undefined;
    if (b.ansvarlig && !ansvarlig) return feil('Ukjent rådgiver');
    await endreRadar((r) => {
      const før = r.muligheter[id];
      const ny = { ...(før || { status: 'ny' as MulighetStatus }), av: meg, dato: nå() };
      if (status && status !== før?.status) { ny.historikk = [...(før?.historikk || []), ...(før ? [{ status: før.status, av: før.av, dato: før.dato }] : [])].slice(-10); ny.status = status; }
      if (ansvarlig !== undefined) ny.ansvarlig = ansvarlig || undefined;
      if (b.notat !== undefined) ny.notat = tekst(b.notat, 800) || undefined;
      if (b.behov !== undefined) ny.behov = tekst(b.behov, 600) || undefined;
      if (b.navn) ny.navn = tekst(b.navn, 160);
      r.muligheter[id] = ny;
    });
    return Response.json({ ok: true });
  }

  if (h === 'kianalyse') {
    // Kontekstuell vurdering på forespørsel. Endrer ikke status; rådgiveren avgjør selv.
    const [sid, orgnr] = id.split('~');
    const s = radarData().perId.get(sid);
    if (!s || !ORGNR.test(orgnr || '')) return feil('Ugyldig mulighet');
    const { kiTilgjengelig, vurderMulighet } = await import('@/lib/radar/kiMulighet');
    if (!kiTilgjengelig()) return feil('KI-analyse er ikke slått på. Den krever at ANTHROPIC_API_KEY er lagt inn som miljøvariabel i Vercel.', 503);
    const data = await bygg(await lesRadar());
    const sel = data.selskaper.find((x) => x.orgnr === orgnr);
    const k = data.koblinger.get(sid)?.liste.find((x) => x.orgnr === orgnr);
    let ki;
    try { ki = await vurderMulighet(s, data.dokumenter[s.dok], sel, k, meg); } catch (e) { return feil(`${(e as Error).name === 'IkkeBudsjett' || /budsjett|beregnes/i.test((e as Error).message) ? '' : 'KI-analysen feilet: '}${(e as Error).message.slice(0, 200)}`, /budsjett|beregnes/i.test((e as Error).message) ? 429 : 502); }
    await endreRadar((r) => { const før = r.muligheter[id]; r.muligheter[id] = { ...(før || { status: 'ny' as MulighetStatus, av: meg, dato: nå() }), ki }; });
    return Response.json({ ok: true, ki });
  }

  if (h === 'overfor') {
    // Overfører en salgsmulighet til eksisterende pipeline (Kunder og salg). Kontakter ingen.
    const [sid, orgnr] = id.split('~');
    const s = radarData().perId.get(sid);
    if (!s || !ORGNR.test(orgnr || '')) return feil('Ugyldig mulighet');
    const radar = await lesRadar();
    const data = await bygg(radar);
    const sel = data.selskaper.find((x) => x.orgnr === orgnr);
    const navn = sel?.navn || tekst(b.navn, 160) || orgnr;
    const valgt = tekst(b.sektor, 20) as KundeSektor;
    const sektor: KundeSektor = (['helse', 'maritim', 'kritisk', 'pa'] as KundeSektor[]).includes(valgt) ? valgt
      : sel?.registre.some((r) => r.startsWith('WA Helse')) ? 'helse' : sel?.registre.some((r) => r.startsWith('WA Maritim')) ? 'maritim' : sel?.registre.some((r) => r.startsWith('WA Kritisk')) ? 'kritisk' : 'pa';
    const nøkkel = sektor === 'helse' || sektor === 'pa' ? orgnr : cfgId((sektor === 'maritim' ? maritimCfg : kritiskCfg) as unknown as { selskaper: CfgSelskap[] }, orgnr) || `egen-${orgnr}`;
    const tilstand = radar.muligheter[id];
    const person = finnTeam(tilstand?.ansvarlig || meg); // felles: ingen ansvarlig settes automatisk
    const d = data.dokumenter[s.dok];
    const k = data.koblinger.get(sid)?.liste.find((x) => x.orgnr === orgnr);
    const notat = [`Fra politisk radar: ${s.ki?.tittel || s.tittel}.`, `Kilde: ${d?.tittel || s.dok}${s.sted.side ? `, s. ${s.sted.side}` : ''}${d?.url ? ` (${d.url})` : ''}.`, `Utdrag: «${s.utdrag.slice(0, 400)}»`,
      k ? `Hvorfor selskapet: ${k.grunn.join('; ').slice(0, 500)}.` : '', tilstand?.behov ? `Mulig rådgivningsbehov: ${tilstand.behov}` : '', tilstand?.notat ? `Notat: ${tilstand.notat}` : ''].filter(Boolean).join('\n');
    await endreKunder((kunder) => {
      const x = kunder[nøkkel] || { notater: [] };
      if (nøkkel.startsWith('egen-') || sektor === 'pa') { x.navn ??= navn; x.iRegisteret = true; }
      x.status ??= 'prospekt';
      if (!x.ansvarlig && person) x.ansvarlig = person.navn;
      x.fase ??= 'aktuell';
      x.nesteSteg ||= `Vurder kontakt om: ${(s.ki?.tittel || s.tittel).slice(0, 140)}`;
      x.notater = [...(x.notater || []), { id: randomUUID(), tekst: notat, av: hvem(meg), dato: nå() }];
      x.endret = nå(); x.endretAv = hvem(meg);
      kunder[nøkkel] = x;
    }, sektor);
    await endreRadar((r) => {
      const før = r.muligheter[id];
      r.muligheter[id] = { ...(før || {}), status: 'overfort', av: meg, dato: nå(), overfortTil: SEKTORNAVN[sektor], navn, historikk: [...(før?.historikk || []), ...(før ? [{ status: før.status, av: før.av, dato: før.dato }] : [])].slice(-10) };
    });
    return Response.json({ ok: true, sektor: SEKTORNAVN[sektor] });
  }

  if (h === 'profil' || h === 'berik') {
    const orgnr = tekst(b.orgnr, 9);
    if (!ORGNR.test(orgnr)) return feil('Ugyldig organisasjonsnummer');
    let brreg: Profil['brreg'] | undefined, ft: Profil['finanstilsynet'] | undefined;
    const advarsler: string[] = [];
    if (h === 'berik' || b.nytt) {
      try { brreg = await hentBrreg(orgnr); } catch (e) { advarsler.push(`Brønnøysund: ${(e as Error).message}`); }
      try { ft = await hentFinanstilsynet(orgnr); } catch (e) { advarsler.push(`Finanstilsynet: ${(e as Error).message}`); }
      if (b.nytt && !brreg) return feil(advarsler.join(' ') || 'Fant ikke selskapet');
    }
    const f = (b.felt || {}) as Record<string, unknown>;
    let nekt = '';
    const profil = await endreRadar((r) => {
      const p: Profil = r.profiler[orgnr] || { orgnr };
      if (h === 'profil' && p.ansvarlig && p.ansvarlig !== meg) { nekt = 'Bare ansvarlig rådgiver kan endre denne profilen.'; return p; }
      if (brreg) { p.brreg = brreg; p.navn ??= brreg.navn; }
      if (ft) p.finanstilsynet = ft;
      if (b.nytt && !p.lagtTil) p.lagtTil = { av: meg, dato: nå() };
      for (const n of ['produkter', 'forretningsmodell', 'markeder', 'regulatorisk'] as const) if (f[n] !== undefined) p[n] = tekst(f[n], 1200) || undefined;
      for (const n of ['lover', 'ordninger', 'konsesjoner', 'myndigheter', 'begreper', 'prosesser', 'nace', 'utelat'] as const) if (f[n] !== undefined) p[n] = liste(f[n]);
      for (const n of ['ansvarlig', 'kundeteam'] as const) if (f[n] !== undefined) p[n] = tekst(f[n], 40) || undefined;
      if (f.bransjer !== undefined) p.bransjer = liste(f.bransjer, 10);
      if (f.navn !== undefined) p.navn = tekst(f.navn, 160) || p.navn;
      if (!p.bransjer?.length && p.nace?.length) p.bransjer = bransjerForNace(p.nace);
      p.endret = nå(); p.endretAv = meg;
      r.profiler[orgnr] = p;
      return p;
    });
    if (nekt) return feil(nekt);
    return Response.json({ ok: true, profil, advarsler });
  }

  if (h === 'folgSak') {
    // Følg en politisk sak (radarens saks-id). Lagres per rådgiver.
    const sak = tekst(b.id, 300);
    if (!sak) return feil('Mangler sak');
    const pa = b.pa !== false;
    await endreRadar((r) => { const l = new Set((r.folger ||= {})[meg] || []); if (pa) l.add(sak); else l.delete(sak); r.folger[meg] = [...l].slice(-400); });
    return Response.json({ ok: true });
  }

  if (h === 'korriger') {
    // Korrigering av en sak: feil selskapskobling, sektor, politisk status, prioritet, konsekvens, historisk referanse.
    // Ingen KI-kall. Brukes i saksmodellen foran regler og KI-analyse.
    const sak = tekst(b.id, 300);
    if (!sak) return feil('Mangler sak');
    const fase = ['tidlig', 'forslag', 'vedtatt'].includes(String(b.fase)) ? b.fase as 'tidlig' : undefined;
    const prioritet = ['høy', 'middels', 'lav'].includes(String(b.prioritet)) ? b.prioritet as 'høy' : undefined;
    const feilKobling = liste(b.feilKobling, 40).filter((o) => ORGNR.test(o));
    const sektorer = liste(b.sektorer, 6).filter((x) => SEKTORER.some((y) => y.id === x));
    await endreRadar((r) => {
      const før = (r.korreksjoner ||= {})[sak];
      const felt = [feilKobling.length && 'selskapskobling', sektorer.length && 'sektor', fase && 'status', prioritet && 'prioritet', b.konsekvens && 'konsekvens', b.historisk !== undefined && 'historisk'].filter(Boolean) as string[];
      r.korreksjoner[sak] = { ...(før || {}), ...(feilKobling.length ? { feilKobling: [...new Set([...(før?.feilKobling || []), ...feilKobling])] } : {}), ...(sektorer.length ? { sektorer } : {}),
        ...(fase ? { fase } : {}), ...(prioritet ? { prioritet } : {}), ...(b.konsekvens ? { konsekvens: tekst(b.konsekvens, 600) } : {}), ...(b.historisk !== undefined ? { historisk: !!b.historisk } : {}),
        notat: tekst(b.notat, 600) || før?.notat, av: meg, dato: nå(), historikk: [...(før?.historikk || []), { av: meg, dato: nå(), felt }].slice(-20) };
      if (b.nullstill) delete r.korreksjoner[sak];
    });
    return Response.json({ ok: true });
  }

  if (h === 'referansecase') {
    // Rådgiverne markerer særlig gode (eller feilaktige) funn. Lagres internt; kan inneholde kundedialog og oppdrag.
    const sak = tekst(b.id, 300);
    const art = ['godt funn', 'feilaktig funn', 'feil selskapskobling', 'referanse'].includes(String(b.art)) ? b.art as 'godt funn' : 'godt funn';
    const utfall = ['ingen', 'kundedialog', 'oppdrag'].includes(String(b.utfall)) ? b.utfall as 'ingen' : undefined;
    if (!sak) return feil('Mangler sak');
    await endreRadar((r) => {
      if (b.fjern) { delete (r.referansecaser ||= {})[sak]; return; }
      (r.referansecaser ||= {})[sak] = { sak, tittel: tekst(b.tittel, 200), art, hvorfor: tekst(b.hvorfor, 800) || undefined, selskaper: liste(b.selskaper, 20),
        burdeTidligere: tekst(b.burdeTidligere, 600) || undefined, behov: tekst(b.behov, 600) || undefined, utfall, av: meg, dato: nå(),
        dokument: tekst(b.dokument, 300) || undefined, url: /^https?:\/\//.test(String(b.url || '')) ? tekst(b.url, 500) : undefined, formulering: tekst(b.formulering, 800) || undefined,
        betydning: tekst(b.betydning, 800) || undefined, tidligst: /^\d{4}-\d{2}-\d{2}$/.test(String(b.tidligst || '')) ? String(b.tidligst) : undefined };
    });
    return Response.json({ ok: true });
  }

  if (h === 'varsling') {
    const v = (b.varsling || {}) as Partial<Varsling>;
    const ny: Varsling = { umiddelbar: !!v.umiddelbar, daglig: !!v.daglig, ukentlig: v.ukentlig !== false, omrader: liste(v.omrader, 20), bransjer: liste(v.bransjer, 20), kunderTeam: tekst(v.kunderTeam, 20) || undefined };
    await endreRadar((r) => { r.varsling[meg] = ny; });
    return Response.json({ ok: true, varsling: ny });
  }

  if (h === 'rapportLogg') {
    // Registrerer at en rapport er laget og levert i dashbordet. Samme rapport (art og periode) logges bare én gang per mottaker.
    const art = (['umiddelbar', 'daglig', 'ukentlig'].includes(String(b.art)) ? b.art : 'ukentlig') as RapportArt;
    const p = periode(art);
    const mottakere = liste(b.mottakere, 20).map((m) => finnTeam(m)?.id).filter((x): x is string => !!x);
    const res = await endreRadar((r) => {
      const allerede = new Set(r.rapporter.filter((x) => x.id === p.id).flatMap((x) => x.mottakere));
      const nye = (mottakere.length ? mottakere : [meg]).filter((m) => !allerede.has(m));
      if (!nye.length) return { nye: [], dobbel: true };
      r.rapporter = [{ id: p.id, art, periode: `${p.fra}–${p.til}`, laget: nå(), av: meg, mottakere: nye, antall: Number(b.antall) || 0 }, ...r.rapporter].slice(0, 300);
      return { nye, dobbel: false };
    });
    return Response.json({ ok: true, ...res });
  }

  return feil('Ukjent handling');
}
