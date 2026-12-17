// Nyhetsstrøm fra helsefaglige medier og etater. Ingen av kildene har en vanlig, åpen RSS-feed vi når,
// så vi finner nye artikkellenker (sitemap eller forsiden/seksjonssidene) og leser metataggene på hver
// artikkel: tittel, ingress og publiseringstidspunkt. Det er det samme som vises når en lenke deles.
// Selve artikkelteksten hentes ikke (mange saker er bak betalingsmur).
import { XMLParser } from 'fast-xml-parser';
import { hentTekst, lesMeta, parallell, isoDato, renTekst } from './nett.mjs';

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' });

export const KILDER = [
  {
    id: 'dagensmedisin', navn: 'Dagens Medisin', type: 'medie',
    // Sitemapet lister de nyeste artiklene først, med tidspunkt for siste endring
    finn: async () => {
      const t = await hentTekst('https://www.dagensmedisin.no/sitemap.xml');
      return [...t.matchAll(/<url><loc>([^<]+)<\/loc><lastmod>([^<]+)<\/lastmod>/g)].map((m) => ({ url: m[1], endret: m[2] }));
    },
  },
  {
    id: 'medwatch', navn: 'Medwatch', type: 'medie',
    finn: async () => {
      const sider = ['/', '/latest', '/nyheter/legemidler_biotek', '/nyheter/ehelse', '/nyheter/medtek_lab', '/nyheter/regulering_politikk', '/nyheter/debatt', '/nyheter/karriere_arbeidsliv'];
      return lenkerFraSider('https://medwatch.no', sider, /href="(\/nyheter\/[a-z_]+\/article\d+\.ece)"/g);
    },
  },
  {
    id: 'healthtalk', navn: 'HealthTalk', type: 'medie',
    // Sitemapet har alle artikler med tidspunkt for siste endring (ingen RSS)
    finn: () => fraSitemap('https://www.healthtalk.no/sitemap.xml', /^https:\/\/www\.healthtalk\.no\/[a-z0-9-]+\/[a-z0-9-]{15,}\/\d+$/),
  },
  {
    id: 'dmp', navn: 'DMP', type: 'etat',
    finn: () => lenkerFraSider('https://www.dmp.no', ['/', '/nyheter', '/offentlig-finansiering'], /href="(\/(?:[a-z0-9-]+\/)*nyheter\/[A-Za-z0-9.-]{8,})"/g),
  },
  {
    id: 'sykehusinnkjop', navn: 'Sykehusinnkjøp', type: 'etat',
    // Nyhetssidene lastes med JavaScript, men sitemapet lister alle saker under /nyheter/
    finn: () => fraSitemap('https://www.sykehusinnkjop.no/sitemap.xml', /^https:\/\/www\.sykehusinnkjop\.no\/nyheter\/(?:[a-z0-9-]+\/)?[a-z0-9-]{12,}\/$/),
  },
  {
    id: 'nyemetoder', navn: 'Nye metoder', type: 'etat',
    // Aktuelt-siden lastes med JavaScript; sitemapet har alle sakene
    finn: () => fraSitemap('https://www.nyemetoder.no/sitemap.xml', /^https:\/\/www\.nyemetoder\.no\/aktuelt\/[a-z0-9-]{8,}\/$/),
  },
  {
    id: 'ema', navn: 'EMA', type: 'etat',
    finn: async () => rssItems(await hentTekst('https://www.ema.europa.eu/en/news.xml')),
  },
];

const rss = (u) => async () => rssItems(await hentTekst(u));

// WA Maritim: fiskeri, havbruk og skipsfart. «filtrer» betyr at bare saker som treffer temaene i dashbordet tas med.
export const KILDER_MARITIM = [
  { id: 'fiskeribladet', navn: 'Fiskeribladet', type: 'medie', finn: () => fraSitemap('https://www.fiskeribladet.no/sitemap/news.xml', /fiskeribladet\.no\/.+\/2-1-\d+/) },
  { id: 'intrafish', navn: 'IntraFish', type: 'medie', finn: () => fraSitemap('https://www.intrafish.no/sitemap/news.xml', /intrafish\.no\/.+\/2-1-\d+/) },
  { id: 'ilaks', navn: 'iLaks', type: 'medie', finn: rss('https://ilaks.no/feed/') },
  { id: 'kyst', navn: 'Kyst.no / Norsk Fiskeoppdrett', type: 'medie', finn: () => fraSitemap('https://www.kyst.no/sitemap.xml', /kyst\.no\/[a-z0-9-]+\/[a-z0-9-]+\/\d{5,}$/) },
  { id: 'kystogfjord', navn: 'Kyst og Fjord', type: 'medie', finn: rss('https://www.kystogfjord.no/rss') },
  { id: 'skipsrevyen', navn: 'Skipsrevyen', type: 'medie', finn: () => fraSitemap('https://www.skipsrevyen.no/sitemap.xml', /skipsrevyen\.no\/[a-z0-9-]+\/[a-z0-9-]+\/\d{5,}$/) },
];

// WA Kritisk infrastruktur: energi, samferdsel, bygg og anlegg, digital infrastruktur og kommunene
export const KILDER_KRITISK = [
  { id: 'europower', navn: 'Europower', type: 'medie', finn: () => fraSitemap('https://www.europower.no/sitemap/news.xml', /europower\.no\/.+\/2-1-\d+/) },
  { id: 'energiteknikk', navn: 'Energiteknikk', type: 'medie', finn: rss('https://energiteknikk.net/feed/') },
  { id: 'energiogklima', navn: 'Energi og Klima', type: 'medie', finn: rss('https://www.energiogklima.no/feed/') },
  { id: 'tu', navn: 'Teknisk Ukeblad', type: 'medie', filtrer: true, finn: rss('https://www.tu.no/rss') },
  { id: 'digi', navn: 'Digi.no', type: 'medie', filtrer: true, finn: rss('https://www.digi.no/rss') },
  { id: 'bygg', navn: 'Byggeindustrien', type: 'medie', filtrer: true, finn: () => fraSitemap('https://www.bygg.no/sitemap.xml', /bygg\.no\/[a-z0-9-]+\/\d{5,}$/) },
  { id: 'kommunalrapport', navn: 'Kommunal Rapport', type: 'medie', filtrer: true, finn: () => fraSitemap('https://www.kommunal-rapport.no/sitemap.xml', /kommunal-rapport\.no\/[a-z0-9-]+\/[a-z0-9-]+\/\d{5,}$/) },
];
// WA Public Affairs: de store avisene, næringslivsavisene, de politiske fagmediene og regionavisene.
// Alle er brede, så bare saker som handler om politikk (sektorordene) tas med.
/** Fjerner sporingsparametere, så samme artikkel fra RSS og sitemap får samme nøkkel. */
export const utenSporing = (u) => u.replace(/[?&](utm_[a-z]+|rss|ref|xtor)=[^&#]*/gi, '').replace(/\?&/, '?').replace(/[?&]$/, '');
/** Flere strømmer for samme kilde (RSS-adresser eller egne finnere), uten dubletter. Én strøm som feiler stopper ikke de andre. */
const flere = (lister) => async () => {
  const ut = new Map(); let feil = 0;
  for (const l of lister) {
    try { for (const x of await (typeof l === 'string' ? rss(l)() : l())) { const u = utenSporing(x.url); if (!ut.has(u)) ut.set(u, { ...x, url: u }); } }
    catch (e) { feil++; if (feil === lister.length) throw e; }
  }
  return [...ut.values()];
};
const pol = (id, navn, url, gruppe) => ({ id, navn, type: 'medie', gruppe, filtrer: true, finn: Array.isArray(url) ? flere(url) : rss(url) });
// RSS gir tittel og ingress, men bare de 20–40 sakene som ligger på forsiden. «Siste 48 timer»-sitemapene (Google News)
// har alle artikler med tittel og publiseringstidspunkt. Vi bruker begge: RSS først (med ingress), så sitemapet.
const UTEN_SEKSJON = /\/(sport|rampelys|reise|mat|motor|tek|forbruker\/test|vektklubb|podkast|podcast|video|tv|spill|kryssord|horoskop|annonse|partnerinnhold)\//i;
const pa48 = (u) => () => fraSitemap(u, /^https:\/\//).then((l) => l.filter((x) => !UTEN_SEKSJON.test(x.url)));
export const KILDER_PA = [
  pol('nrk', 'NRK', ['https://www.nrk.no/toppsaker.rss', 'https://www.nrk.no/norge/toppsaker.rss', 'https://www.nrk.no/nyheter/siste.rss', 'https://www.nrk.no/urix/toppsaker.rss'], 'Riksmedier'),
  pol('vg', 'VG', ['https://www.vg.no/rss/feed/?limit=100', pa48('https://www.vg.no/sitemaps/files/articles-48hrs.xml')], 'Riksmedier'),
  pol('aftenposten', 'Aftenposten', ['https://www.aftenposten.no/rss/?kat=norge/politikk', pa48('https://www.aftenposten.no/sitemaps/files/articles-48hrs.xml')], 'Riksmedier'),
  pol('dagbladet', 'Dagbladet', 'https://www.dagbladet.no/?lab_viewport=rss', 'Riksmedier'),
  pol('nettavisen', 'Nettavisen', 'https://www.nettavisen.no/service/rich-rss', 'Riksmedier'),
  pol('tv2', 'TV 2', ['https://www.tv2.no/rss/nyheter/politikk', 'https://www.tv2.no/rss/nyheter', pa48('https://www.tv2.no/sitemap/news/sitemap.xml')], 'Riksmedier'),
  pol('abc', 'ABC Nyheter', 'https://www.abcnyheter.no/?lab_viewport=rss', 'Riksmedier'),
  pol('dn', 'DN', 'https://services.dn.no/api/feed/rss/', 'Næringsliv'),
  pol('e24', 'E24', ['https://e24.no/rss2/', pa48('https://e24.no/sitemaps/files/articles-48hrs.xml')], 'Næringsliv'),
  pol('finansavisen', 'Finansavisen', 'https://ws.finansavisen.no/api/articles.rss', 'Næringsliv'),
  pol('altinget', 'Altinget', 'https://www.altinget.no/rss', 'Politiske fagmedier'),
  pol('klassekampen', 'Klassekampen', 'https://klassekampen.no/rss', 'Politiske fagmedier'),
  pol('dagsavisen', 'Dagsavisen', 'https://www.dagsavisen.no/rss', 'Politiske fagmedier'),
  pol('vl', 'Vårt Land', 'https://www.vl.no/?lab_viewport=rss', 'Politiske fagmedier'),
  pol('morgenbladet', 'Morgenbladet', 'https://www.morgenbladet.no/rss', 'Politiske fagmedier'),
  { id: 'kommunalrapport', navn: 'Kommunal Rapport', type: 'medie', gruppe: 'Politiske fagmedier', filtrer: true, finn: () => fraSitemap('https://www.kommunal-rapport.no/sitemap.xml', /kommunal-rapport\.no\/[a-z0-9-]+\/[a-z0-9-]+\/\d{5,}$/) },
  pol('bt', 'Bergens Tidende', 'https://www.bt.no/rss', 'Regionaviser'),
  pol('adressa', 'Adresseavisen', 'https://www.adressa.no/rss', 'Regionaviser'),
  pol('aftenbladet', 'Stavanger Aftenblad', 'https://www.aftenbladet.no/rss', 'Regionaviser'),
  pol('fvn', 'Fædrelandsvennen', 'https://www.fvn.no/rss', 'Regionaviser'),
  pol('itromso', 'iTromsø', 'https://www.itromso.no/rss', 'Regionaviser'),
];
export const KILDER_PER_SEKTOR = { maritim: KILDER_MARITIM, kritisk: KILDER_KRITISK, pa: KILDER_PA };

/** Artikler fra et sitemap, nyest endret først. Nyhetssitemaps har også tittel og publiseringsdato. */
async function fraSitemap(url, filter) {
  const t = await hentTekst(url);
  return [...t.matchAll(/<url>([\s\S]*?)<\/url>/g)]
    .map((m) => {
      const x = m[1];
      const tittel = renTekst(/<news:title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/news:title>/.exec(x)?.[1] || '');
      const dato = /<news:publication_date>([^<]+)</.exec(x)?.[1] || '';
      return {
        url: (/<loc>([^<]+)<\/loc>/.exec(x)?.[1] || '').trim(), endret: dato || /<lastmod>([^<]+)<\/lastmod>/.exec(x)?.[1] || '',
        meta: tittel && dato ? { tittel, ingress: '', dato } : undefined,
      };
    })
    .filter((x) => filter.test(x.url))
    .sort((a, b) => b.endret.localeCompare(a.endret));
}

const txt = (v) => (v && typeof v === 'object' ? v['#text'] ?? '' : v ?? '');
function rssItems(tekst) {
  const p = xml.parse(tekst.replace(/^\uFEFF/, ''));
  let items = p.rss?.channel?.item || p.feed?.entry || [];
  if (!Array.isArray(items)) items = [items];
  return items.map((it) => ({
    url: String((Array.isArray(it.link) ? it.link[0]?.href : typeof it.link === 'object' ? it.link?.href || txt(it.link) : it.link) || txt(it.id) || txt(it.guid) || '').trim(),
    meta: { tittel: renTekst(txt(it.title)), ingress: renTekst(txt(it.description || it.summary || '')).slice(0, 400), dato: txt(it.pubDate || it['dc:date'] || it.published || it.updated) },
  })).filter((x) => x.url.startsWith('http'));
}

async function lenkerFraSider(base, sider, rx) {
  const sett = new Map();
  for (const s of sider) {
    try {
      const html = await hentTekst(base + s, { forsøk: 1 });
      for (const m of html.matchAll(rx)) {
        const url = m[1].startsWith('http') ? m[1] : base + m[1];
        sett.set(url.replace(/\/$/, ''), { url: url.replace(/\/$/, '') });
      }
    } catch { /* en side kan mangle – bruk de andre */ }
  }
  return [...sett.values()];
}

/**
 * Oppdaterer cache (url → artikkel) med nye artikler fra alle kilder.
 * maksPerKilde begrenser antall artikkelsider som leses per kjøring, så første kjøring ikke tar for lang tid.
 */
export async function hentNyheter(cache, { logg = console.log, dager = 180, maksPerKilde = 250, klassifiser, kilder = KILDER } = {}) {
  const grense = new Date(Date.now() - dager * 86400000).toISOString();
  const status = {};
  // Eldre nøkler med sporingsparametere (VG: ?utm_medium=rss) får samme nøkkel som sitemapet
  for (const u of Object.keys(cache)) { const r = utenSporing(u); if (r !== u) { if (!cache[r]) cache[r] = cache[u]; delete cache[u]; } }
  for (const k of kilder) {
    let funnet = [];
    try { funnet = await k.finn(); } catch (e) { status[k.id] = { ok: false, feil: e.message.slice(0, 120) }; logg(`Nyheter ${k.navn}: kunne ikke hentes (${e.message.slice(0, 80)})`); continue; }
    const nye = funnet.filter((f) => !cache[f.url] && (!f.endret || f.endret >= grense)).slice(0, maksPerKilde);
    let lagt = 0;
    await parallell(nye, 4, async (f) => {
      try {
        const m = f.meta?.tittel ? f.meta : lesMeta(await hentTekst(f.url, { forsøk: 1 }));
        let tittel = (m.tittel || '').replace(/\s*[|–-]\s*(Dagens Medisin|MedWatch|HealthTalk|DMP|Fiskeribladet|IntraFish|iLaks|Kyst\.no|Europower|TU\.no|Teknisk Ukeblad|Digi\.no|Byggeindustrien|Kommunal Rapport|TradeWinds|Skipsrevyen|Energiteknikk)$/i, '').trim();
        const pluss = /^\(\+\)\s*|\s*\(\+\)$/.test(tittel);
        tittel = tittel.replace(/^\(\+\)\s*|\s*\(\+\)$/g, '');
        const dato = isoDato(m.dato) || isoDato(f.endret);
        if (!tittel || !dato) return;
        cache[f.url] = { k: k.id, t: tittel, i: (m.ingress || '').slice(0, 400), d: dato, s: m.seksjon || undefined, p: pluss || undefined };
        lagt++;
      } catch { /* hopp over enkeltartikler som feiler */ }
    });
    status[k.id] = { ok: true, funnet: funnet.length, nye: lagt };
    logg(`Nyheter ${k.navn}: ${funnet.length} lenker, ${lagt} nye artikler`);
  }
  for (const [url, a] of Object.entries(cache)) if (a.d < grense) delete cache[url];
  if (klassifiser) for (const [url, a] of Object.entries(cache)) Object.assign(a, klassifiser(a, url));
  // Brede medier (TU, Digi, Kommunal Rapport …): behold bare saker som treffer temaene i dashbordet
  const brede = new Set(kilder.filter((k) => k.filtrer).map((k) => k.id));
  if (klassifiser && brede.size) for (const [url, a] of Object.entries(cache)) if (brede.has(a.k) && (!a.tem?.length || a.tem.every((t) => t === 'annet'))) delete cache[url];
  return status;
}
