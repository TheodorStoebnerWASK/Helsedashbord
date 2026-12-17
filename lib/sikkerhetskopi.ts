// Sikkerhetskopi av alt teamet har registrert (kunder, møter, kontakter, notater, pitch og egne selskaper).
// Kopiene lagres privat i det samme Vercel Blob-lageret under sikkerhetskopi/<tidspunkt>/, aldri i repoet.
// Det tas en kopi automatisk første gang dataene leses eller endres hver dag, før noe skrives, og de siste
// 60 kopiene beholdes. Oversikten viser bare antall (selskaper, møter, kontakter, notater), ikke innholdet.
import { list, put, del } from '@vercel/blob';
import { TESTFIL } from './kundeLager';
import { lesJson } from './blobJson';
import type { KundeInfo } from './types';

export const FILER = ['kunder/kunder.json', 'kunder/maritim.json', 'kunder/kritisk.json', 'marked/ekstra.json'];
const PREFIKS = 'sikkerhetskopi/';
const BEHOLD = 60;

export interface Telling { selskaper: number; medStatus: number; medAnsvarlig: number; moter: number; kontakter: number; notater: number; egne: number }
export interface Kopi { id: string; tidspunkt: string; grunn?: string; filer: Record<string, Telling | { selskaper: number }> }

/** Antall registreringer i én kundefil. */
export function tell(data: Record<string, KundeInfo> | null): Telling {
  const v = Object.entries(data || {});
  return {
    selskaper: v.length,
    medStatus: v.filter(([, k]) => k.status).length,
    medAnsvarlig: v.filter(([, k]) => k.ansvarlig).length,
    moter: v.reduce((a, [, k]) => a + (k.moter?.length || 0), 0),
    kontakter: v.reduce((a, [, k]) => a + (k.kontakter?.length || 0), 0),
    notater: v.reduce((a, [, k]) => a + (k.notater?.length || 0), 0),
    egne: v.filter(([n]) => n.startsWith('egen-')).length,
  };
}

/** Leser fra lageret som er i bruk (Blob eller Supabase). Kopiene lagres alltid i Blob, adskilt fra Supabase. */
async function lesRaa(sti: string): Promise<string | null> {
  const { data } = await lesJson<unknown>(sti).catch(() => ({ data: null }));
  return data == null ? null : JSON.stringify(data);
}

/** Tar en full kopi nå. Returnerer oversikten over hva som ble kopiert. */
export async function taKopi(grunn: string): Promise<Kopi> {
  const tidspunkt = new Date().toISOString();
  const id = tidspunkt.replace(/[:.]/g, '-');
  const kopi: Kopi = { id, tidspunkt, grunn, filer: {} };
  if (TESTFIL) {
    const fs = await import('node:fs');
    if (fs.existsSync(TESTFIL)) {
      fs.copyFileSync(TESTFIL, `${TESTFIL}.kopi-${id}`);
      kopi.filer['kunder/kunder.json'] = tell(JSON.parse(fs.readFileSync(TESTFIL, 'utf8')));
    }
    return kopi;
  }
  for (const f of FILER) {
    const tekst = await lesRaa(f);
    if (tekst == null) continue;
    await put(`${PREFIKS}${id}/${f}`, tekst, { access: 'private', addRandomSuffix: false, allowOverwrite: false, contentType: 'application/json' });
    const data = JSON.parse(tekst);
    kopi.filer[f] = f.startsWith('kunder/') ? tell(data) : { selskaper: Object.keys(data || {}).length };
  }
  await put(`${PREFIKS}${id}/oversikt.json`, JSON.stringify(kopi), { access: 'private', addRandomSuffix: false, allowOverwrite: true, contentType: 'application/json' });
  return kopi;
}

/** Alle kopiene, nyeste først (bare oversikten, ikke innholdet). */
export async function kopier(): Promise<Kopi[]> {
  if (TESTFIL) return [];
  const ut: Kopi[] = [];
  let cursor: string | undefined;
  do {
    const r = await list({ prefix: PREFIKS, cursor, limit: 1000 });
    for (const b of r.blobs.filter((x) => x.pathname.endsWith('/oversikt.json'))) {
      const t = await lesRaa(b.pathname);
      if (t) ut.push(JSON.parse(t));
    }
    cursor = r.hasMore ? r.cursor : undefined;
  } while (cursor);
  return ut.sort((a, b) => b.tidspunkt.localeCompare(a.tidspunkt));
}

let sjekketDag = '';
/** Tar dagens kopi hvis den ikke finnes ennå. Kalles før lesing og lagring, så det alltid finnes en kopi fra før en endring. */
export async function dagligKopi() {
  const dag = new Date().toISOString().slice(0, 10);
  if (sjekketDag === dag) return;
  if (TESTFIL) { sjekketDag = dag; return; }
  const dagens = await list({ prefix: `${PREFIKS}${dag}`, limit: 1 });
  if (!dagens.blobs.length) {
    await taKopi('daglig');
    // Rydd: behold de siste kopiene
    const alle = await kopier();
    for (const gammel of alle.slice(BEHOLD)) {
      const r = await list({ prefix: `${PREFIKS}${gammel.id}/` });
      if (r.blobs.length) await del(r.blobs.map((b) => b.url));
    }
  }
  sjekketDag = dag;
}
