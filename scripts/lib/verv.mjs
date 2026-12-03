// Folkevalgte verv fra kommunenes og fylkeskommunenes egne nettsider: ordførerbilder, og fylkeskommunenes
// politiske organer (fylkesråd, fylkesutvalg, hovedutvalg) med leder, nestleder og medlemmer.
// Sidene er ulikt bygd opp, så alt er heuristikk: vi lagrer bare det vi finner med navn og parti, aldri e-post eller telefon.
const UA = { 'User-Agent': 'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36', 'Accept-Language': 'nb-NO,nb;q=0.9' };
const abs = (u, base) => { try { return new URL(u.replace(/&amp;/g, '&'), base).href.replace(/#.*$/, ''); } catch { return null; } };
const dekod = (s) => s.replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/&#(\d+);/g, (_, d) => String.fromCodePoint(+d)).replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&shy;/g, '');
const tekst = (h) => dekod(h.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>|<noscript[\s\S]*?<\/noscript>/gi, ' ').replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ');
async function side(u) {
  const r = await fetch(u, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(20000) });
  return { url: r.url || u, html: r.ok ? await r.text() : '', status: r.status };
}
const lenker = (html, base) => [...html.matchAll(/<a\b[^>]*href="([^"#][^"]*)"[^>]*>([\s\S]{0,300}?)<\/a>/gi)]
  .map((x) => ({ href: abs(x[1], base), t: dekod(x[2].replace(/<[^>]+>/g, ' ')).replace(/\s+/g, ' ').trim() }))
  .filter((x) => x.href && /^https?:/.test(x.href));
const ascii = (s) => s.toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/å/g, 'a').replace(/[éè]/g, 'e');

/** Første bilde på siden som tydelig er av personen: navnet i alt-teksten, eller etternavn (og fornavn) i filnavnet. */
/** Portrett fra en personside (f.eks. byrådens egen side hos kommunen). */
export async function bildeFraSide(url, navn) {
  const s = await side(url).catch(() => null);
  return s?.html ? bildeFor(s.html, s.url, navn) : undefined;
}

export function bildeFor(html, base, navn) {
  const deler = navn.split(' ');
  const etter = ascii(deler[deler.length - 1]); const forn = ascii(deler[0]);
  for (const img of html.matchAll(/<img\b[^>]*>/gi)) {
    const tag = img[0];
    const src = /\b(?:data-src|src)="([^"]+)"/i.exec(tag)?.[1] || /srcset="([^" ,]+)/i.exec(tag)?.[1];
    if (!src || /logo|ikon|icon|\.svg|data:image/i.test(src)) continue;
    const alt = ascii(dekod(/alt="([^"]*)"/i.exec(tag)?.[1] || ''));
    const fil = ascii(decodeURIComponent(src));
    if ((alt.includes(etter) && (alt.includes(forn) || etter.length > 5)) || (fil.includes(etter) && (fil.includes(forn) || etter.length > 6))) return abs(src, base);
  }
  return null;
}

/** Leter etter ordførerens bilde: forsiden, lenker om ordføreren og politikksidene (inntil sju sider). */
export async function ordforerBilde(nett, navn, { maks = 7 } = {}) {
  const besokt = new Set();
  const ko = [{ href: nett, d: 0 }];
  while (ko.length && besokt.size < maks) {
    const { href, d } = ko.shift();
    if (besokt.has(href)) continue;
    besokt.add(href);
    let s; try { s = await side(href); } catch { continue; }
    const b = bildeFor(s.html, s.url, navn);
    if (b) return { bilde: b, side: s.url };
    if (d >= 2) continue;
    let host; try { host = new URL(s.url).hostname; } catch { continue; }
    const l = lenker(s.html, s.url).filter((x) => { try { return new URL(x.href).hostname === host; } catch { return false; } });
    const ord = l.filter((x) => /ordf(ø|o)r(ar|er)|fylkesordf/i.test(x.t + ' ' + x.href) && !/kalender|nyhet|aktuelt|calendar|valg-?20/i.test(x.href));
    const pol = l.filter((x) => /^(politikk|politikk og (samfunn|administrasjon|demokrati|organisasjon)|lokaldemokrati|politisk(e)? (organisering|ledelse|leiing|styring)|folkevalgte|politikere|politikarar)/i.test(x.t));
    for (const x of [...ord.slice(0, 3), ...pol.slice(0, 2)]) ko.push({ href: x.href, d: d + 1 });
  }
  return null;
}

// Partiene slik de skrives på sidene (fulle navn), og forkortelser i parentes
const PARTINAVN = {
  'Arbeiderpartiet': 'A', 'Høyre': 'H', 'Fremskrittspartiet': 'FrP', 'Senterpartiet': 'Sp', 'Sosialistisk Venstreparti': 'SV', 'SV - Sosialistisk Venstreparti': 'SV', 'Kristelig Folkeparti': 'KrF',
  'Venstre': 'V', 'Miljøpartiet De Grønne': 'MDG', 'Miljøpartiet de Grønne': 'MDG', 'Rødt': 'R', 'Raudt': 'R', 'Industri- og Næringspartiet': 'INP', 'Pensjonistpartiet': 'PP', 'Nordkalottfolket': 'NKF',
  'Partiet Sentrum': 'PS', 'Folkeaksjonen Nei til mer bompenger': 'FNB', 'Liberalistene': 'Liberalistene', 'Konservativt': 'Konservativt', 'Pasientfokus': 'PF', 'Arbeidarpartiet': 'A', 'Framstegspartiet': 'FrP', 
};
const PARTI_RX = Object.keys(PARTINAVN).sort((a, b) => b.length - a.length).map((p) => p.trim()).filter((p, i, a) => a.indexOf(p) === i).join('|');
const NAVN_RX = "[A-ZÆØÅ][\\p{L}'’-]+(?:\\s+(?:[A-ZÆØÅ][\\p{L}.'’-]*|de|van|von|av)){1,4}";
const ROLLE_RX = /^(?:fylkesrådsleder|fylkesrådsleiar|byrådsleder|nestleder i utvalg|nestleiar i utval|leder i utvalg|leiar i utval|utvalgsleder|utvalsleiar|nestleder|nestleiar|leder|leiar|fylkesråd for [\p{L} ,-]+?(?=\s[A-ZÆØÅ])|fylkesråd|medlem|utvalgsmedlem|utvalsmedlem|varamedlem)\b/iu;

/** Personer med parti på en organside, med rolle (leder, nestleder, medlem). Tåler både «Rolle Navn Parti» og «Navn Parti Rolle». */
export function lesPersoner(html) {
  let t = tekst(html)
    .replace(/[\w.+-]+@[\w-]+(\.[\w-]+)+/g, ' ')
    .replace(/(\+47)?\s?\d{2}\s?\d{2}\s?\d{2}\s?\d{2}/g, ' ')
    .replace(/Send e-post|E-post|Telefon|Mobil|Les mer|Vis mer/gi, ' ')
    .replace(/\s+/g, ' ');
  const rx = new RegExp(`(${NAVN_RX})\\s*(?:\\((${PARTI_RX}|[A-Za-zÆØÅæøå]{1,12})\\)|(${PARTI_RX})(?![\\p{L}]))`, 'gu');
  const funn = [];
  const PREFIKS = /^((?:(?:Fylkesrådsleder|Fylkesrådsleiar|Nestleder|Nestleiar|Leder|Leiar|Medlemmer|Medlem|Varamedlemmer|Varamedlem|Varamedlemar|Medlemar|Utvalgsmedlem|Utvalsmedlem|Utvalgsleder|Utvalsleiar|Fylkesordfører|Fylkesordførar)\s+)+)/u;
  for (const m of t.matchAll(rx)) {
    // Tabelloverskrifter som har klistret seg foran navnet («Navn Parti Rolle Kari Nordmann»)
    let navn = m[1].trim().replace(/^(?:(?:Navn|Namn|Parti|Funksjon|Rolle|Verv|Representant)\s+)+/u, '');
    // Rolleord som har klistret seg foran navnet («Leder Kari Nordmann»)
    const pm = PREFIKS.exec(navn + ' ');
    const prefiks = pm ? pm[1].trim().split(/\s+/).pop() : undefined;
    if (pm) navn = navn.slice(pm[1].length).trim();
    if (navn.split(' ').length < 2 || /^(Hovedutvalg|Hovudutval|Fylkes|Utvalg|Utval|Politisk|Leder i|Leiar i)/.test(navn)) continue;
    const parti = PARTINAVN[(m[3] || m[2] || '').trim()] || (m[2] || m[3] || '').trim();
    funn.push({ navn, parti, start: m.index, slutt: m.index + m[0].length, prefiks });
  }
  if (!funn.length) return [];
  const ROLLE_SLUTT = /(fylkesrådsleder|fylkesrådsleiar|nestleder i utvalg|nestleiar i utval|leder i utvalg|leiar i utval|utvalgsleder|utvalsleiar|nestleder|nestleiar|leder|leiar|fylkesråd for [\p{L} ,-]+|medlemmer|medlem|utvalgsmedlem|utvalsmedlem|varamedlemmer|varamedlem|fylkesråd)\s*$/iu;
  const før = funn.map((f, i) => f.prefiks || ROLLE_SLUTT.exec(t.slice(Math.max(i > 0 ? funn[i - 1].slutt : 0, f.start - 60), f.start).trim())?.[1]);
  const etter = funn.map((f, i) => ROLLE_RX.exec(t.slice(f.slutt, i < funn.length - 1 ? funn[i + 1].start : f.slutt + 60).trim())?.[0] || (i < funn.length - 1 ? funn[i + 1].prefiks : undefined));
  // Retningen: står rollen rett foran eller rett etter personene?
  const ekte = (r) => r && !/^(medlemmer|varamedlemmer|medlemar|varamedlemar)$/i.test(r);
  const bak = etter.filter(ekte).length > før.filter(ekte).length;
  const ut = [];
  const sett = new Set();
  let gruppe = '';
  funn.forEach((f, i) => {
    let rolle = (bak ? etter[i] : før[i]) || '';
    // Flertallsoverskrifter («Medlemmer», «Varamedlemmer») gjelder for alle som følger
    if (/^(medlemmer|varamedlemmer|medlemar|varamedlemar)$/i.test(rolle)) { gruppe = rolle; rolle = ''; }
    if (sett.has(f.navn)) return;
    sett.add(f.navn);
    const r = (rolle || gruppe).toLowerCase();
    const type = /nestle/.test(r) ? 'nestleder' : /leder|leiar/.test(r) ? 'leder' : /vara/.test(r) ? 'vara' : /fylkesråd/.test(r) ? 'raad' : 'medlem';
    ut.push({ navn: f.navn, parti: f.parti, rolle: rolle ? rolle.charAt(0).toUpperCase() + rolle.slice(1) : undefined, type });
  });
  return ut.filter((p) => p.type !== 'vara');
}

const ORGAN_RX = /hovud?utval|hovedutvalg|fylkesutval|fylkesråd(et)?$|^fylkesrådet|komit[eé]|^utvalg for|samferdselsutvalg|opplæringsutvalg|kultur- og næringsutvalg/i;
const IKKE_ORGAN = /kalender|calendar|ungdom|eldre|funksjon|kontroll|klagenemnd|valgstyre|administrasjonsutval|partssammensatt|forhandling|reglement|innstilling|trafikksikk|trafikktrygg|flerkulturell|medvirkning|kontor|nemnd|ombud|leders kontor/i;

/** Fylkeskommunens politiske organer med folk: følger «Politikk» og undersider om utvalg fra forsiden. */
export async function fylkesorganer(nett, logg = () => {}, kjente) {
  let host; try { host = new URL(nett).hostname.replace(/^www\./, ''); } catch { return []; }
  if (kjente?.length) return lesOrganer(new Map(kjente.map((o) => [o.url, o.navn])), host, logg, true);
  const h = await side(nett);
  try { host = new URL(h.url).hostname.replace(/^www\./, ''); } catch { return []; }
  const egne = (l) => l.filter((x) => { try { return new URL(x.href).hostname.replace(/^www\./, '') === host; } catch { return false; } });
  const pol = egne(lenker(h.html, h.url)).filter((x) => /^politikk|politisk organisering|politisk ledelse/i.test(x.t)).slice(0, 2);
  const organer = new Map();
  const samle = (ls) => { for (const l of egne(ls)) if (ORGAN_RX.test(l.t) && !IKKE_ORGAN.test(l.t + ' ' + l.href) && l.t.length < 90) organer.set(l.href, l.t); };
  for (const p of pol) {
    const s = await side(p.href).catch(() => null);
    if (!s) continue;
    const ls = lenker(s.html, s.url);
    samle(ls);
    for (const l of egne(ls).filter((x) => /^(politiske utvalg|utvalg|råd og utvalg|politisk ledelse og utvalg|hovedutvalg|hovudutval|politiske organ|komiteer|politisk organisering)/i.test(x.t)).slice(0, 3)) {
      const s2 = await side(l.href).catch(() => null);
      if (s2) samle(lenker(s2.html, s2.url));
    }
  }
  return lesOrganer(organer, host, logg);
}

/** Leser personene på hver organside. Kjente sider (manuelt kartlagt) beholdes også uten personer, som lenke. */
async function lesOrganer(organer, host, logg, beholdTomme = false) {
  const ut = [];
  for (const [url, navn] of [...organer].slice(0, 12)) {
    const s = await side(url).catch(() => null);
    if (!s?.html) { if (beholdTomme) ut.push({ navn, url, personer: [] }); continue; }
    const personer = lesPersoner(s.html).slice(0, 25);
    if (!personer.length) { if (beholdTomme) ut.push({ navn, url, personer: [] }); continue; }
    for (const p of personer.filter((x) => x.type !== 'medlem').slice(0, 12)) { const b = bildeFor(s.html, s.url, p.navn); if (b) p.bilde = b; }
    ut.push({ navn: navn.replace(/\s+/g, ' '), url, personer });
  }
  logg(`Verv: ${host}${beholdTomme ? ' (kjente sider)' : ''}: ${ut.length} organer (${ut.map((o) => `${o.navn}: ${o.personer.find((p) => p.type === 'leder')?.navn || '?'}`).join('; ')})`);
  return ut;
}
