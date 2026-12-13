// Gjør dokumenter om til strukturerte tekstavsnitt med kapittel, side og avsnittsnummer.
// Støtter PDF (via pdftotext, sideskift = \f), Stortingets publikasjons-XML og vanlige HTML-sider.
import { execFile } from 'node:child_process';
import { writeFile, rm, mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { avkod } from '../nett.mjs';

export const sha256 = (b) => createHash('sha256').update(b).digest('hex');
export const kortHash = (s) => createHash('sha1').update(String(s)).digest('hex').slice(0, 12);

/** PDF → tekst med sideskift. Kaster feil med forklaring hvis pdftotext mangler eller filen ikke kan leses. */
export async function pdfTilTekst(buf, { maksSider = 600 } = {}) {
  const dir = await mkdtemp(join(tmpdir(), 'radar-'));
  const fil = join(dir, 'd.pdf');
  try {
    await writeFile(fil, buf);
    const tekst = await new Promise((ok, feil) => execFile('pdftotext', ['-enc', 'UTF-8', '-l', String(maksSider), fil, '-'], { maxBuffer: 256 * 1024 * 1024, timeout: 120000 }, (e, ut) => (e ? feil(new Error(`pdftotext: ${String(e.message).slice(0, 160)}`)) : ok(ut))));
    return tekst;
  } finally { await rm(dir, { recursive: true, force: true }); }
}

const OVERSKRIFT = /^(\d{1,2}(?:\.\d{1,2}){0,4})\.?\s+([A-ZÆØÅ«][^.]{2,110})$/;
const INNHOLD = /\.{5,}\s*\d+\s*$|…{2,}/;

/** Deler pdftotext-utdata i avsnitt. Hver avsnitt får side, kapittel (nærmeste nummererte overskrift) og løpenummer. */
export function avsnittFraPdf(tekst) {
  const sider = tekst.split('\f');
  const ut = [];
  let kapittel = '';
  sider.forEach((side, i) => {
    const linjer = side.split('\n');
    let buf = [];
    const tøm = () => {
      if (!buf.length) return;
      let t = buf.join('\n')
        .replace(/(\p{Ll})-\n(\p{Ll})/gu, '$1$2') // orddeling over linjeskift
        .replace(/\s*\n\s*/g, ' ').replace(/\s+/g, ' ').trim();
      buf = [];
      if (t.length < 25 || INNHOLD.test(t)) return;
      if (/^(side|page)?\s*\d+\s*(av \d+)?$/i.test(t)) return;
      ut.push({ n: ut.length + 1, side: i + 1, kapittel, tekst: t });
    };
    for (const rå of linjer) {
      const l = rå.trim();
      if (!l) { tøm(); continue; }
      const m = OVERSKRIFT.exec(l);
      if (m && l.length < 120 && !INNHOLD.test(l)) { tøm(); kapittel = `${m[1]} ${m[2].trim()}`; continue; }
      buf.push(l);
    }
    tøm();
  });
  return { avsnitt: slåSammen(ut), sider: sider.length };
}

/** Slår sammen avsnitt som er brutt midt i en setning over sideskift. */
function slåSammen(liste) {
  const ut = [];
  for (const a of liste) {
    const f = ut[ut.length - 1];
    if (f && f.kapittel === a.kapittel && !/[.:;!?»)]$/.test(f.tekst) && /^\p{Ll}/u.test(a.tekst) && f.tekst.length < 4000) { f.tekst += ' ' + a.tekst; continue; }
    ut.push({ ...a, n: ut.length + 1 });
  }
  return ut;
}

/** Stortingets publikasjons-XML (innstillinger, lovvedtak). Kapittelsti fra <Tittel>, avsnitt fra <A>. */
export function avsnittFraStortingXml(xml) {
  const ut = [];
  const sti = [];
  // Gå gjennom start/slutt-tagger i rekkefølge og hold oversikt over kapittelnivå
  // Nyere publikasjoner bruker <Kapittel>/<Tittel>/<A>, eldre (før ca. 2017) <kapittel>/<tit>/<a>
  const rx = /<(\/?)(Hovedseksjon|Kapittel|Del|Seksjon|Tittel|tit|A|Forslagsdel|Vedtak|Romertall|Tilraading|Tilråding)\b[^>]*>/gi;
  const NORM = { a: 'A', tit: 'Tittel', tittel: 'Tittel', kapittel: 'Kapittel', del: 'Del', seksjon: 'Seksjon', hovedseksjon: 'Hovedseksjon', vedtak: 'Vedtak', forslagsdel: 'Forslagsdel', romertall: 'Romertall', tilraading: 'Tilraading', 'tilråding': 'Tilråding' };
  let m, inA = null, inTittel = null, nivå = 0, forslag = false;
  const titler = [];
  while ((m = rx.exec(xml))) {
    const [hel, slutt, råTag] = m;
    const tag = NORM[råTag.toLowerCase()] || råTag;
    if (!slutt) {
      if (tag === 'A' && inA === null) inA = m.index + hel.length;
      else if (tag === 'Tittel') inTittel = m.index + hel.length;
      else if (tag === 'Kapittel' || tag === 'Seksjon' || tag === 'Del') { nivå++; titler.length = Math.min(titler.length, nivå - 1); }
      else if (/Forslag|Vedtak|Tilr/.test(tag)) forslag = true;
    } else {
      if (tag === 'A' && inA !== null) {
        const t = renXml(xml.slice(inA, m.index));
        if (t.length >= 25) ut.push({ n: ut.length + 1, kapittel: titler.filter(Boolean).slice(-2).join(' › '), tekst: t, del: forslag ? 'tilråding' : undefined });
        inA = null;
      } else if (tag === 'Tittel' && inTittel !== null) { titler[nivå - 1] = renXml(xml.slice(inTittel, m.index)).slice(0, 120); inTittel = null; }
      else if (tag === 'Kapittel' || tag === 'Seksjon' || tag === 'Del') { nivå = Math.max(0, nivå - 1); }
      else if (/Forslag|Vedtak|Tilr/.test(tag)) forslag = false;
    }
  }
  sti.length = 0;
  return { avsnitt: ut };
}

// Innebygde tagger (senket/hevet skrift, utheving) fjernes uten mellomrom, ellers blir «CO<Sub>2</Sub>» til «CO 2»
const renXml = (s) => avkod(String(s).replace(/<\/?(?:sub|sup|uth|em|i|b|strong|span)\b[^>]*>/gi, '').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim();

/** HTML-side → avsnitt (<p>, <li>), med nærmeste overskrift som kapittel. Brukes for Stortingets svar og representantforslag. */
export function avsnittFraHtml(html, { fra, til } = {}) {
  let h = html.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<nav[\s\S]*?<\/nav>|<footer[\s\S]*?<\/footer>|<header[\s\S]*?<\/header>/gi, '');
  if (fra) { const i = h.search(fra); if (i > 0) h = h.slice(i); }
  if (til) { const i = h.search(til); if (i > 0) h = h.slice(0, i); }
  const ut = [];
  let kapittel = '';
  const rx = /<(h[1-4]|p|li)\b[^>]*>([\s\S]*?)<\/\1>/gi;
  let m;
  while ((m = rx.exec(h))) {
    const t = renXml(m[2]);
    if (!t) continue;
    if (/^h/i.test(m[1])) { kapittel = t.slice(0, 120); continue; }
    if (t.length >= 25) ut.push({ n: ut.length + 1, kapittel, tekst: t });
  }
  return { avsnitt: ut };
}

// Setningsdeling som tåler vanlige norske forkortelser
const FORKORT = ['jf', 'f.eks', 'bl.a', 'nr', 'pkt', 'kap', 'mv', 'mill', 'mrd', 'kr', 'ca', 'dvs', 'osv', 'evt', 'inkl', 'ekskl', 'iht', 'jfr', 'pr', 'm.m', 'm.fl', 'o.l', 'mht', 'vedr', 'avd', 'tlf', 'dir', 'st', 'prop', 'meld', 'innst', 'dok', 'lov', 'forskr', 'nou', 'ref', 'res', 'ifm', 'post', 'kat'];
const FORKORT_RX = new RegExp(`\\b(${FORKORT.map((f) => f.replace(/\./g, '\\.')).join('|')})\\.\\s`, 'gi');
export function setninger(tekst) {
  const beskyttet = tekst.replace(FORKORT_RX, (x, f) => `${f}§§ `).replace(/(\d)\.\s(?=\d)/g, '$1§§ ');
  return beskyttet.split(/(?<=[.!?])\s+(?=[«"(A-ZÆØÅ0-9–-])/).map((s) => s.replace(/§§/g, '.').trim()).filter((s) => s.length > 15);
}
