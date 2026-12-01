// Kundestatus og notater som hele teamet deler. Lagres som én privat JSON-fil i Vercel Blob,
// så ingenting havner i det offentlige repoet. Ruten ligger bak passordet (middleware).
/* eslint-disable @typescript-eslint/no-explicit-any */
import { NextResponse } from 'next/server';
import { get, put, BlobPreconditionFailedError } from '@vercel/blob';
import type { KundeInfo, KundeData } from '@/lib/types';
import { finnTeam } from '@/lib/team';

export const dynamic = 'force-dynamic';
const STI = 'kunder/kunder.json';
const STATUSER = ['kunde', 'prospekt', 'tidligere', ''];
const FASER = ['aktuell', 'kontaktet', 'mote', 'tilbud', 'vunnet', 'ikke-na', ''];
// KUNDER_TESTFIL brukes bare ved lokal testing (ingen Blob-tilgang); i produksjon er den ikke satt.
const TESTFIL = process.env.NODE_ENV !== 'production' || process.env.KUNDER_TESTFIL_TILLAT ? process.env.KUNDER_TESTFIL : undefined;
const aktivert = () => !!(TESTFIL || process.env.BLOB_READ_WRITE_TOKEN || process.env.BLOB_STORE_ID);

async function les(): Promise<{ data: Record<string, KundeInfo>; etag?: string }> {
  if (TESTFIL) { const fs = await import('node:fs'); return { data: fs.existsSync(TESTFIL) ? JSON.parse(fs.readFileSync(TESTFIL, 'utf8')) : {} }; }
  const r = await get(STI, { access: 'private', useCache: false });
  if (!r || r.statusCode !== 200) return { data: {} };
  return { data: JSON.parse(await new Response(r.stream).text()), etag: r.blob.etag };
}

export async function GET() {
  if (!aktivert()) return NextResponse.json({ aktivert: false, kunder: {} } satisfies KundeData);
  try { return NextResponse.json({ aktivert: true, kunder: (await les()).data } satisfies KundeData); }
  catch (e) { return NextResponse.json({ aktivert: true, kunder: {}, feil: (e as Error).message.slice(0, 200) } satisfies KundeData, { status: 500 }); }
}

const tekst = (v: unknown, maks: number) => (typeof v === 'string' ? v.trim().slice(0, maks) : undefined);

const NOKKEL = /^[\w-]{1,60}$/;
const PITCHFELT = ['status', 'fase', 'ansvarlig', 'sistKontakt', 'avtaltMote', 'kommentar'] as const;

/** Bruker én endring på ett selskap. «tomme» betyr at bare tomme felt fylles (brukes ved import). */
function endre(k: KundeInfo, b: Record<string, any>, av: string, nokkel: string, tomme = false): string | null {
  const settes = (n: keyof KundeInfo) => !tomme || k[n] === undefined || k[n] === '';
  if (b.felt) {
    const f = b.felt;
    if (f.status !== undefined && STATUSER.includes(f.status) && settes('status')) k.status = f.status || undefined;
    for (const n of ['kontakt', 'ansvarlig'] as const) if (f[n] !== undefined && settes(n)) k[n] = tekst(f[n], 200) || undefined;
    if (f.kommentar !== undefined && settes('kommentar')) k.kommentar = tekst(f.kommentar, 1000) || undefined;
    if (f.fase !== undefined && FASER.includes(f.fase) && settes('fase')) k.fase = f.fase || undefined;
    for (const n of ['sistKontakt', 'avtaltMote'] as const) if (f[n] !== undefined && settes(n)) { const d = tekst(f[n], 10); k[n] = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : undefined; }
    // Egne selskaper (ikke i Marked-listen) har navn og sektor lagret her
    if (nokkel.startsWith('egen-')) for (const n of ['navn', 'sektor'] as const) if (f[n] !== undefined && settes(n)) k[n] = tekst(f[n], 120) || undefined;
  }
  if (b.kontaktperson) {
    const p = b.kontaktperson;
    const navn = tekst(p.navn, 120);
    if (!navn) return 'Kontaktpersonen mangler navn';
    const liste = k.kontakter || [];
    const finnes = liste.find((x) => x.id === p.id || (tomme && x.navn.toLowerCase() === navn.toLowerCase()));
    if (tomme && finnes) return null;
    const ny = { id: finnes?.id || tekst(p.id, 12) || crypto.randomUUID().slice(0, 8), navn, rolle: tekst(p.rolle, 120) || undefined, epost: tekst(p.epost, 160) || undefined, mobil: tekst(p.mobil, 40) || undefined, av, endret: new Date().toISOString() };
    k.kontakter = finnes ? liste.map((x) => (x.id === ny.id ? ny : x)) : [...liste, ny].slice(-50);
  }
  if (b.slettKontakt) k.kontakter = (k.kontakter || []).filter((x) => x.id !== b.slettKontakt);
  if (b.fjernPitch) for (const n of PITCHFELT) delete k[n];
  if (b.notat) {
    const t = tekst(b.notat, 4000);
    if (t) k.notater = [{ id: crypto.randomUUID().slice(0, 8), tekst: t, av, dato: new Date().toISOString() }, ...(k.notater || [])].slice(0, 200);
  }
  if (b.slettNotat) k.notater = (k.notater || []).filter((n) => n.id !== b.slettNotat);
  if (b.mote) {
    const m = b.mote;
    const dato = tekst(m.dato, 10), tid = tekst(m.tid, 5), tema = tekst(m.tema, 300) || 'Møte';
    if (!dato || !/^\d{4}-\d{2}-\d{2}$/.test(dato)) return 'Velg en dato for møtet';
    const ansvarlig = tekst(m.ansvarlig, 60);
    const nytt = !m.id;
    const ny = { id: tekst(m.id, 12) || crypto.randomUUID().slice(0, 8), dato, tid: tid && /^\d{2}:\d{2}$/.test(tid) ? tid : undefined, tema, deltakere: tekst(m.deltakere, 200) || undefined, ansvarlig: ansvarlig || undefined, sted: tekst(m.sted, 200) || undefined, av, opprettet: new Date().toISOString() };
    k.moter = [...(k.moter || []).filter((x) => x.id !== ny.id), ny].sort((a, c) => (a.dato + (a.tid || '')).localeCompare(c.dato + (c.tid || ''))).slice(-300);
    // Et nytt møte oppdaterer Pitch: prospekt, fase «Møte avtalt», dato og ansvarlig
    if (nytt) {
      const idag = new Date(Date.now() + 36e5).toISOString().slice(0, 10);
      if (!k.status) k.status = 'prospekt';
      if (!k.fase || k.fase === 'aktuell' || k.fase === 'kontaktet') k.fase = 'mote';
      if (dato >= idag) { if (!k.avtaltMote || k.avtaltMote < idag || dato < k.avtaltMote) k.avtaltMote = dato; }
      else if (!k.sistKontakt || dato > k.sistKontakt) k.sistKontakt = dato;
      if (ansvarlig) k.ansvarlig = finnTeam(ansvarlig)?.navn || ansvarlig;
      const kommentar = tekst(m.kommentar, 1000);
      if (kommentar) k.kommentar = kommentar;
    }
  }
  if (b.slettMote) k.moter = (k.moter || []).filter((x) => x.id !== b.slettMote);
  k.endret = new Date().toISOString();
  k.endretAv = av;
  return null;
}

/** Et eget selskap uten innhold igjen fjernes helt. */
const tom = (nokkel: string, k: KundeInfo) => nokkel.startsWith('egen-') && !PITCHFELT.some((n) => k[n]) && !k.notater?.length && !k.moter?.length && !k.kontakter?.length;

export async function POST(req: Request) {
  if (!aktivert()) return NextResponse.json({ feil: 'Lagring er ikke aktivert' }, { status: 503 });
  const b = await req.json().catch(() => null);
  const av = tekst(b?.av, 60) || 'Ukjent';
  // Import: mange selskaper i én lagring. Fyller bare tomme felt, så ingenting teamet har skrevet overskrives.
  const importer = Array.isArray(b?.import) ? (b.import as Record<string, any>[]).slice(0, 500) : null;
  const nokkel = tekst(b?.nokkel, 60);
  if (!importer && (!nokkel || !NOKKEL.test(nokkel))) return NextResponse.json({ feil: 'Ugyldig selskap' }, { status: 400 });
  // Les, endre og skriv tilbake. ifMatch hindrer at to samtidige lagringer overskriver hverandre.
  try { return await skriv(b, av, nokkel, importer); }
  catch (e) { return NextResponse.json({ feil: forklar(e) }, { status: 500 }); }
}

/** Gjør tekniske feil fra lagringen forståelige. */
function forklar(e: unknown) {
  const m = (e as Error)?.message || String(e);
  console.error('Kundelagring feilet:', m);
  if (/public/i.test(m) && /private/i.test(m)) return 'Lagringen i Vercel er satt opp som offentlig, men må være privat. Opprett Blob-lageret på nytt med «Private».';
  if (/token|unauthori|forbidden|403|401/i.test(m)) return 'Dashbordet har ikke tilgang til lagringen i Vercel. Sjekk at Blob-lageret er koblet til prosjektet, og send en ny deploy.';
  return `Kunne ikke lagre akkurat nå. Prøv igjen om litt. (${m.slice(0, 160)})`;
}

async function skriv(b: Record<string, any>, av: string, nokkel: string | undefined, importer: Record<string, any>[] | null) {
  for (let forsok = 0; forsok < 6; forsok++) {
    const { data, etag } = await les();
    let svar: Record<string, unknown>;
    if (importer) {
      let antall = 0;
      for (const rad of importer) {
        const n = tekst(rad?.nokkel, 60);
        if (!n || !NOKKEL.test(n)) continue;
        const k: KundeInfo = data[n] || { notater: [] };
        if (endre(k, rad, av, n, true) === null) { data[n] = k; antall++; }
      }
      svar = { ok: true, antall, kunder: data };
    } else if (b.flyttTil) {
      // Et eget selskap er lagt inn i markedslisten: flytt pitch, kontakter, møter og notater over til org.nr.
      const til = tekst(b.flyttTil, 60);
      if (!til || !NOKKEL.test(til) || !nokkel!.startsWith('egen-')) return NextResponse.json({ feil: 'Ugyldig flytting' }, { status: 400 });
      const fra = data[nokkel!];
      if (fra) {
        const t: KundeInfo = data[til] || { notater: [] };
        for (const n of PITCHFELT) if (fra[n] && !t[n]) (t as any)[n] = fra[n];
        t.notater = [...(t.notater || []), ...(fra.notater || [])].sort((a, c) => c.dato.localeCompare(a.dato));
        t.moter = [...(t.moter || []), ...(fra.moter || [])].sort((a, c) => a.dato.localeCompare(c.dato));
        t.kontakter = [...(t.kontakter || []), ...(fra.kontakter || []).filter((x) => !(t.kontakter || []).some((y) => y.navn === x.navn))];
        t.endret = new Date().toISOString(); t.endretAv = av;
        data[til] = t;
        delete data[nokkel!];
      }
      svar = { ok: true, kunde: null, flyttet: data[til] ?? null };
    } else {
      const k: KundeInfo = data[nokkel!] || { notater: [] };
      const feil = endre(k, b, av, nokkel!);
      if (feil) return NextResponse.json({ feil }, { status: 400 });
      if (tom(nokkel!, k)) delete data[nokkel!]; else data[nokkel!] = k;
      svar = { ok: true, kunde: data[nokkel!] ?? null };
    }
    try {
      if (TESTFIL) { (await import('node:fs')).writeFileSync(TESTFIL, JSON.stringify(data)); return NextResponse.json(svar); }
      await put(STI, JSON.stringify(data), { access: 'private', allowOverwrite: true, addRandomSuffix: false, contentType: 'application/json', ...(etag ? { ifMatch: etag } : {}) });
      return NextResponse.json(svar);
    } catch (e) {
      if (e instanceof BlobPreconditionFailedError) { await new Promise((r) => setTimeout(r, 150 * (forsok + 1))); continue; }
      throw e;
    }
  }
  return NextResponse.json({ feil: 'Noen andre lagret samtidig. Prøv igjen.' }, { status: 409 });
}
