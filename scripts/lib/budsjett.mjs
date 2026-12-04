// WA Public Affairs: statsbudsjettet per kapittel og post fra DFØ (statsregnskapet.no, åpne data).
// - Bevilgninger 2014-: saldert budsjett og alle senere vedtak (revidert nasjonalbudsjett, nysaldering, andre proposisjoner).
// - Statsregnskapet 2014-: regnskapsførte beløp per post og per virksomhet.
// - Regjeringens forslag (Gul bok) fra config/pa/statsbudsjett.json der vi har datagrunnlaget.
// Beløp lagres i 1000 kroner (heltall). Filene er store, så de pakkes ut med unzip og leses linje for linje.
import { spawn } from 'node:child_process';
import { mkdtempSync, writeFileSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';

const BASE = 'https://statsregnskapet.dfo.no/nedlasting';
const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };

async function lastNed(fil, mappe) {
  const r = await fetch(`${BASE}/${fil}`, { headers: UA, signal: AbortSignal.timeout(600000) });
  if (!r.ok) throw new Error(`${r.status} ${fil}`);
  const sti = join(mappe, fil);
  writeFileSync(sti, Buffer.from(await r.arrayBuffer()));
  return sti;
}
/** Linje for linje fra første fil i zip-arkivet (latin1, semikolon, anførselstegn). */
async function* linjer(zip) {
  const p = spawn('unzip', ['-p', zip], { stdio: ['ignore', 'pipe', 'inherit'] });
  p.stdout.setEncoding('latin1');
  const rl = createInterface({ input: p.stdout, crlfDelay: Infinity });
  for await (const l of rl) yield l;
}
const felt = (l) => l.split(';').map((x) => x.replace(/^"|"$/g, ''));
const tall = (s) => Number((s || '0').replace(',', '.')) || 0;
const tusen = (kr) => Math.round(kr / 1000);

export async function hentBudsjett({ logg = console.log, gulbok = null } = {}) {
  const mappe = mkdtempSync(join(tmpdir(), 'dfo-'));
  const poster = {}; // postId -> { k, p, n, kn, d, omr, kat, v: { aar: { s, j, e, o, r, f } } }
  const navn = { dep: {}, omr: {}, kat: {} };
  const vedtak = {}; // aar -> { tekst -> { dato, sum, antall } }
  const post = (c, h) => {
    const id = c[h.Post_id];
    if (!/^\d{6}$/.test(id || '')) return null;
    const x = (poster[id] ||= { k: c[h.Kapittel_id], p: id.slice(-2), v: {} });
    // Navnene fra det nyeste året vinner
    if (!x.sist || c[h['År']] >= x.sist) Object.assign(x, { sist: c[h['År']], n: c[h.Post], kn: c[h.Kapittel], d: c[h.Fagdepartement_id], omr: c[h['Programområde_id']], kat: c[h.Programkategori_id] });
    if (c[h.Fagdepartement_id] && c[h.Fagdepartement]) navn.dep[c[h.Fagdepartement_id]] = c[h.Fagdepartement];
    if (c[h['Programområde_id']] && c[h['Programområde']]) navn.omr[c[h['Programområde_id']]] = c[h['Programområde']];
    if (c[h.Programkategori_id] && c[h.Programkategori]) navn.kat[c[h.Programkategori_id]] = c[h.Programkategori];
    return x;
  };
  try {
    // ---------- Bevilgninger ----------
    const zb = await lastNed('bevilgninger_full_historikk.zip', mappe);
    let h = null; let n = 0;
    for await (const l of linjer(zb)) {
      const c = felt(l);
      if (!h) { h = Object.fromEntries(c.map((k, i) => [k, i])); continue; }
      const aar = c[h['År']]; const tekst = c[h.Bevilgning] || '';
      const x = post(c, h);
      if (!x) continue;
      const v = (x.v[aar] ||= {});
      const b = tall(c[h['Bevilgning_beløp']]);
      if (/^Overf/i.test(tekst)) { v.o = (v.o || 0) + tall(c[h['Bevilgning_overført_beløp']]); continue; }
      const dato = (/^(\d{4})\.(\d\d)\.(\d\d)/.exec(tekst) || []).slice(1).join('-');
      if (/Saldert budsjett/i.test(tekst)) v.s = (v.s || 0) + b;
      // Endringer til og med 30. juni (revidert nasjonalbudsjett og andre vårvedtak)
      else if (dato && dato <= `${aar}-06-30`) v.j = (v.j || 0) + b;
      else v.e = (v.e || 0) + b; // senere i året (blant annet nysalderingen)
      const vk = ((vedtak[aar] ||= {})[tekst.replace(/^\d{4}\.\d\d\.\d\d\s*/, '').trim() || tekst] ||= { dato, sum: 0, antall: 0 });
      vk.sum += b; vk.antall++;
      n++;
    }
    logg(`Budsjett: ${n} bevilgningsvedtak, ${Object.keys(poster).length} poster`);

    // ---------- Statsregnskapet ----------
    const virksomheter = {};
    try {
      const zr = await lastNed('statsregnskapet_full_historikk.zip', mappe);
      h = null; let m = 0;
      for await (const l of linjer(zr)) {
        const c = felt(l);
        if (!h) { h = Object.fromEntries(c.map((k, i) => [k, i])); continue; }
        const aar = c[h['År']]; const b = tall(c[h['Beløp']]);
        const x = post(c, h);
        if (!x) continue;
        const v = (x.v[aar] ||= {});
        v.r = (v.r || 0) + b;
        const vid = c[h.Virksomhet_id];
        // Virksomhetenes utgifter: bare utgiftskapitler (under 3000) og ikke lånetransaksjoner (post 90-99)
        if (vid && !utenfor(c[h.Post_id], x.omr)) {
          const vr = (virksomheter[vid] ||= { n: c[h.Virksomhet], d: c[h.Fagdepartement_Virksomhet_id] || c[h.Fagdepartement_virksomhet_id], aar: {}, poster: {} });
          if (aar >= (vr.sist || '')) { vr.n = c[h.Virksomhet]; vr.sist = aar; }
          vr.aar[aar] = (vr.aar[aar] || 0) + b;
          vr.poster[c[h.Post_id]] = (vr.poster[c[h.Post_id]] || 0) + Math.abs(b);
        }
        m++;
      }
      logg(`Budsjett: ${m} regnskapslinjer, ${Object.keys(virksomheter).length} virksomheter`);
    } catch (e) { logg(`Budsjett: statsregnskapet feilet (${e.message.slice(0, 120)})`); }

    // ---------- Regjeringens forslag (Gul bok) ----------
    let forslagAar = [];
    for (const b of gulbok?.budsjetter || []) {
      forslagAar.push(b.aar);
      for (const dep of b.departementer) for (const k of dep.kapitler) for (const p of k.poster) {
        const id = String(k.nr).padStart(4, '0') + String(p.nr).padStart(2, '0');
        const x = (poster[id] ||= { k: String(k.nr).padStart(4, '0'), p: String(p.nr).padStart(2, '0'), n: p.navn, kn: k.navn, v: {}, sist: String(b.aar) });
        if (!x.n) x.n = p.navn;
        ((x.v[b.aar] ||= {}).f = Math.round(p.b * 1000));
      }
    }

    // ---------- Pakk ----------
    const ut = {};
    for (const [id, x] of Object.entries(poster)) {
      const v = {};
      for (const [aar, y] of Object.entries(x.v)) {
        // [forslag, saldert, per 30. juni, endelig bevilgning, regnskap, overført fra året før], 1000 kr; null = mangler
        const saldert = y.s != null ? y.s : null;
        const juni = saldert != null || y.j != null ? (saldert || 0) + (y.j || 0) : null;
        const endelig = juni != null || y.e != null ? (juni || 0) + (y.e || 0) : null;
        const rad = [y.f ?? null, saldert != null ? tusen(saldert) : null, juni != null ? tusen(juni) : null, endelig != null ? tusen(endelig) : null, y.r != null ? tusen(y.r) : null, y.o ? tusen(y.o) : null];
        if (rad.some((z) => z)) v[aar] = rad;
      }
      if (Object.keys(v).length) ut[id] = { k: x.k, n: x.n, kn: x.kn, d: x.d, omr: x.omr, kat: x.kat, v, ...(utenfor(id, x.omr) ? { x: 1 } : {}) };
    }
    forslagAar = [...new Set([...flettHistorikk(ut, gulbok?.historikk).map(Number), ...forslagAar])].sort((a, b) => a - b);
    const sisteRegnskap = Math.max(...Object.values(ut).flatMap((x) => Object.entries(x.v).filter(([, r]) => r[4] != null).map(([a]) => +a)));
    const props = Object.fromEntries(Object.entries(vedtak).map(([a, o]) => [a, Object.entries(o).map(([t, y]) => ({ ...propTekst(t), dato: y.dato, sum: tusen(y.sum), antall: y.antall })).sort((p, q) => (p.dato || '').localeCompare(q.dato || ''))]));
    // Programområder der det siste navnet er en omorganiseringsrest
    for (const [id, n] of Object.entries(OMR_NAVN)) if (navn.omr[id]) navn.omr[id] = n;
    const virk = Object.fromEntries(Object.entries(virksomheter).map(([id, x]) => [id, { n: x.n, d: x.d, aar: Object.fromEntries(Object.entries(x.aar).map(([a, b]) => [a, tusen(b)])), poster: Object.entries(x.poster).sort((p, q) => q[1] - p[1]).slice(0, 12).map(([p]) => p) }]).filter(([, x]) => Object.values(x.aar).some((b) => Math.abs(b) >= 1000)));
    return {
      oppdatert: new Date().toISOString(),
      kilde: 'Direktoratet for forvaltning og økonomistyring (DFØ), statsregnskapet.no: bevilgninger og statsregnskapet (åpne data, NLOD). Regjeringens forslag: Finansdepartementet, Gul bok (datagrunnlag).',
      enhet: '1000 kroner',
      avgrensning: 'Sammenlignbare utgifter: utgiftskapitler (under 3000) uten lånetransaksjoner (post 90-99), Statens pensjonsfond utland (programområde 34), statsgjeld (programområde 24) og Statens direkte økonomiske engasjement i petroleumsvirksomheten (kap. 2440). Dette er vår tilnærming til Finansdepartementets «utgifter utenom petroleumsvirksomhet, lånetransaksjoner og SPU», ikke departementets egne tall.',
      kolonner: ['Regjeringens forslag (Prop. 1 S)', 'Saldert budsjett', 'Bevilgning per 30. juni', 'Endelig bevilgning', 'Regnskap', 'Overført fra året før'],
      forslagAar, gulbok: gulbokOversikt(gulbok?.historikk), sisteRegnskap, regnskapDelvis: String(new Date().getFullYear()),
      navn, props, poster: ut, virksomheter: virk,
    };
  } finally { rmSync(mappe, { recursive: true, force: true }); }
}

// Poster som holdes utenfor sammenlignbare utgifter (se «avgrensning»)
function utenfor(id, omr) {
  const k = +id.slice(0, 4); const p = +id.slice(4);
  return k >= 3000 || p >= 90 || k === 2440 || omr === '34' || omr === '24';
}
const OMR_NAVN = { '07': 'Kunnskapsformål' };
/** «Prp: p115/21-22 i450/21-22» → Prop. 115 S (2021-2022), Innst. 450 S (2021-2022) med lenke til innstillingen. */
export function propTekst(t) {
  const m = /(?:p(\d+)\/(\d\d)-(\d\d))?(?:\s*i(\d+)\/(\d\d)-(\d\d))?/i.exec((t || '').replace(/^Prp:\s*/i, ''));
  if (!/^Prp/i.test(t || '') || !m || (!m[1] && !m[4])) return { t };
  const sesj = (a, b) => `20${a}-20${b}`;
  const prop = m[1] ? `Prop. ${m[1]} S (${sesj(m[2], m[3])})` : '';
  if (!m[4]) return { t: prop, raa: t };
  const innst = `Innst. ${m[4]} S (${sesj(m[5], m[6])})`;
  const lenke = `https://www.stortinget.no/no/Saker-og-publikasjoner/Publikasjoner/Innstillinger/Stortinget/20${m[5]}-20${m[6]}/inns-20${m[5]}${m[6]}-${m[4].padStart(3, '0')}s/`;
  return { t: prop ? `${prop}, ${innst}` : innst, raa: t, lenke };
}

export function lesGulbok(sti = 'config/pa/statsbudsjett.json', historikk = 'config/pa/gulbok-historikk.json') {
  let g = null; let h = null;
  try { g = JSON.parse(readFileSync(sti, 'utf8')); } catch { /* mangler */ }
  try { h = JSON.parse(readFileSync(historikk, 'utf8')); } catch { /* mangler */ }
  return g || h ? { ...(g || {}), historikk: h } : null;
}

/**
 * Fyller kolonnen «Regjeringens forslag» for årene i Gul bok-historikken (se scripts/verktoy/gulbok-historikk.mjs).
 * Poster som ikke finnes hos DFØ (typisk 2013 og poster som er lagt ned) legges til med departement og
 * programområde fra andre poster i samme kapittel. Returnerer årene som ble fylt.
 */
export function flettHistorikk(ut, h) {
  if (!h?.aar) return [];
  const perKap = {};
  for (const x of Object.values(ut)) if (x.omr && !perKap[x.k]) perKap[x.k] = { d: x.d, omr: x.omr, kat: x.kat };
  for (const [aar, y] of Object.entries(h.aar)) {
    for (const [id, [b]] of Object.entries(y.p)) {
      let x = ut[id];
      if (!x) {
        const [kn, n] = h.navn[id] || [];
        x = ut[id] = { k: id.slice(0, 4), n, kn, ...(perKap[id.slice(0, 4)] || {}), v: {} };
        if (utenfor(id, x.omr)) x.x = 1;
      }
      (x.v[aar] ||= [null, null, null, null, null, null])[0] = b;
    }
  }
  return Object.keys(h.aar);
}

/** Dokument, totaler og departementsstruktur per år slik Gul bok viste dem (millioner kroner). */
export function gulbokOversikt(h) {
  if (!h?.aar) return undefined;
  return Object.fromEntries(Object.entries(h.aar).map(([aar, y]) => {
    const dep = {};
    // Samme avgrensning som sammenlignbare utgifter: uten lånetransaksjoner (post 90-99), statsgjeld (kap. 1650-1651) og SDØE (kap. 2440)
    for (const [id, [b, di]] of Object.entries(y.p)) { const k = +id.slice(0, 4); if (k < 3000 && +id.slice(4) < 90 && k !== 1650 && k !== 1651 && k !== 2440 && di >= 0) dep[y.dep[di]] = (dep[y.dep[di]] || 0) + b; }
    return [aar, { dok: y.dok, merknad: y.merknad, utgifter: y.utgifter, inntekter: y.inntekter, dep: Object.fromEntries(Object.entries(dep).map(([n, b]) => [n, Math.round(b / 1000)]).sort((a, b) => b[1] - a[1])) }];
  }));
}
