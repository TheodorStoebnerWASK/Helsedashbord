// Tidlige signaler for en sektor (først WA Maritim): journalposter i eInnsyn, utredninger i KUDOS, direktoratenes
// nyheter og høringer, forskrifter i Lovdata, EU (Have your say, EUR-Lex, DG MARE, EMSA), IMO og internasjonale
// fagmedier. Kildene står i config/<sektor>/tidlige-signaler.json. Én kilde som feiler, stopper ikke de andre.
// Ingen KI: utvalget er regelbasert (sektorordene), og bare offentlig tilgjengelige titler og ingresser lagres.
import { XMLParser } from 'fast-xml-parser';
import { hentTekst, renTekst, lesMeta } from './nett.mjs';
import { einnsyn } from './radar/kilder.mjs';
// Noen strømmer koder tegn dobbelt (&amp;oslash;), så entiteter som står igjen, dekodes en gang til.
const entiteter = (t) => (t && /&[a-z#0-9]+;/i.test(t) ? renTekst(t) : t);

const xml = new XMLParser({ ignoreAttributes: false, attributeNamePrefix: '' });
const txt = (v) => (v && typeof v === 'object' ? v['#text'] ?? '' : v ?? '');
const iso = (s) => { const d = new Date(s); return isNaN(d) ? '' : d.toISOString(); };
const vent = (ms) => new Promise((r) => setTimeout(r, ms));

// Engelske ord for internasjonale kilder (de norske kommer fra sektorordene i taksonomien)
const ENGELSK = /\b(maritime|shipping|ships?|vessels?|seafarers?|ports?|harbours?|ferr(y|ies)|shipbuilding|shipyards?|aquaculture|fisheries|fishing|fishers?|seafood|salmon|cod|mackerel|herring|offshore wind|marine|ocean|sea|IMO|MARPOL|FuelEU|ballast|tonnage)\b/i;

/** Sektorordene fra taksonomien som regex. «*ord» betyr at ordet kan stå inne i et sammensatt ord. */
export function sektorRegex(ord) {
  const deler = ord.map((o) => (o.startsWith('*') ? o.slice(1) : `(?<![\\p{L}])${o}`));
  return new RegExp(`(${deler.join('|')})`, 'iu');
}

function rss(tekst) {
  const p = xml.parse(tekst.replace(/^\uFEFF/, ''));
  let items = p.rss?.channel?.item || p.feed?.entry || p['rdf:RDF']?.item || [];
  if (!Array.isArray(items)) items = [items];
  return items.map((it) => ({
    url: String((Array.isArray(it.link) ? it.link[0]?.href : typeof it.link === 'object' ? it.link?.href || txt(it.link) : it.link) || txt(it.guid) || '').trim(),
    tittel: renTekst(txt(it.title)),
    utdrag: renTekst(txt(it.description || it.summary || '')).replace(/Stikkord: null/g, '').trim().slice(0, 400),
    dato: iso(txt(it.pubDate || it['dc:date'] || it.published || it.updated)),
  })).filter((x) => x.url.startsWith('http') && x.tittel);
}

/** Titler fra lenkene på en oversiktsside. Datoen er første gang vi så lenken (kildene har ikke dato i lista). */
async function lenker(k) {
  const html = await hentTekst(k.url, { forsøk: 1 });
  const rx = new RegExp(`<a[^>]+href="((?:${k.base.replace(/\./g, '\\.')})?${k.lenke})"[^>]*>([\\s\\S]{0,600}?)</a>`, 'g');
  const ut = new Map();
  for (const m of html.matchAll(rx)) {
    const url = (m[1].startsWith('http') ? m[1] : k.base + m[1]).replace(/\/$/, '/');
    const tittel = renTekst(m[2]).replace(/^(Les mer|Read more)\s*/i, '');
    if (tittel.length < 12 || ut.has(url)) continue;
    ut.set(url, { url, tittel: tittel.slice(0, 220), utdrag: '', dato: '' });
  }
  return [...ut.values()];
}

/** Nettstedskart med siste endring. Tittelen lages av adressen (sidene leses ikke). */
async function sitemap(k) {
  const t = await hentTekst(k.url);
  const rx = new RegExp(k.lenke);
  return [...t.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => {
    const x = m[1];
    const url = (/<loc>([^<]+)<\/loc>/.exec(x)?.[1] || '').trim();
    const nyhetTittel = renTekst(/<news:title>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/news:title>/.exec(x)?.[1] || '');
    const dato = /<news:publication_date>([^<]+)</.exec(x)?.[1] || /<lastmod>([^<]+)<\/lastmod>/.exec(x)?.[1] || '';
    const fraAdresse = decodeURIComponent(url.replace(/\/$/, '').replace(/\/\d+$/, '').split('/').pop() || '').replace(/-\d+$/, '').replace(/-/g, ' ');
    return { url, tittel: nyhetTittel || (fraAdresse.charAt(0).toUpperCase() + fraAdresse.slice(1)), utdrag: '', dato: iso(dato) };
  }).filter((x) => rx.test(x.url)).sort((a, b) => b.dato.localeCompare(a.dato)).slice(0, 60);
}

/** EU-kommisjonens «Have your say»: planlagte initiativ og åpne høringer, med frist for innspill. */
async function haveYourSay(cfg) {
  const ut = new Map();
  const API = 'https://ec.europa.eu/info/law/better-regulation/brpapi/searchInitiatives';
  const sok = [...(cfg.euTemaer || []).map((t) => `topic=${t}`), ...(cfg.euSokeord || []).map((o) => `text=${encodeURIComponent(o)}`)];
  for (const q of sok) {
    for (let side = 0; side < 3; side++) {
      let j;
      try { j = JSON.parse(await hentTekst(`${API}?${q}&size=50&page=${side}&language=EN`, { forsøk: 1 })); } catch { break; }
      const p = j.initiativeResultDtoPage || {};
      for (const c of p.content || []) {
        const st = (c.currentStatuses || []).find((s) => s.isCurrent) || c.currentStatuses?.[0] || {};
        if (c.initiativeStatus && c.initiativeStatus !== 'ACTIVE') continue;
        const tittel = (c.initiativeTranslations || []).find((t) => t.language === 'EN' && t.field === 'SHORT_TITLE')?.value || c.shortTitle;
        const tema = (c.topics || []).map((t) => t.code);
        // Søkeordtreff utenfor fiskeri og hav må handle om sjøfart, havner eller havbruk i selve tittelen
        if (!tema.includes('MARE') && !ENGELSK.test(tittel || '')) continue;
        const fase = { INIT_PLANNED: 'Planlagt', CFE_LAUNCHED: 'Innspill til initiativet', OPC_LAUNCHED: 'Offentlig høring', ADOPTION_WORKFLOW: 'Under vedtak', DRAFT_ACT: 'Utkast til rettsakt', ADOPTED: 'Vedtatt' }[st.frontEndStage] || st.frontEndStage;
        const dato = (st.feedbackStartDate || '').replace(/\//g, '-').replace(' ', 'T');
        ut.set(c.id, {
          url: `https://ec.europa.eu/info/law/better-regulation/have-your-say/initiatives/${c.id}_en`, tittel, utdrag: renTekst(c.snippet || '').slice(0, 300),
          dato: iso(dato) || '', frist: st.receivingFeedbackStatus === 'OPEN' && st.feedbackEndDate ? st.feedbackEndDate.slice(0, 10).replace(/\//g, '-') : undefined,
          fase: fase || undefined, signaltype: st.receivingFeedbackStatus === 'OPEN' ? 'Høring' : 'Planlagt initiativ',
        });
      }
      if (p.last !== false) break;
      await vent(300);
    }
  }
  return [...ut.values()];
}

/** KUDOS: utredninger, evalueringer og tildelingsbrev fra de maritime etatene. */
async function kudos(cfg, rx) {
  const ut = [];
  const filtrer = new Set(cfg.kudosFiltrerAktorer || []);
  for (const aktor of cfg.kudosAktorer || []) {
    for (let side = 1; side <= 4; side++) {
      let j;
      try { j = JSON.parse(await hentTekst(`https://kudos.dfo.no/api/v0/documents?per_page=50&page=${side}&published_year_from=${cfg.kudosFraAar}&actor_name=${encodeURIComponent(aktor)}`, { forsøk: 1 })); } catch { break; }
      for (const d of j.data || []) {
        const tittel = (d.title || '').replace(/\s+/g, ' ').trim();
        if (filtrer.has(aktor) && !rx.test(`${tittel} ${d.abstract || ''}`)) continue;
        ut.push({ url: d.external_public_url || `https://kudos.dfo.no/dokument/${d.uuid}`, tittel, utdrag: (d.abstract || '').replace(/\s+/g, ' ').slice(0, 300), dato: iso(d.publish_date), etat: aktor, signaltype: d.type });
      }
      if (!j.meta || j.meta.current_page >= j.meta.last_page) break;
      await vent(300);
    }
  }
  return ut;
}

/**
 * Henter alle kildene og slår dem sammen med forrige kjøring (gammel), så første gang en sak ble sett beholdes.
 * Signaler eldre enn `dager` faller ut.
 */
export async function hentTidligeSignaler({ cfg, sektorord, gammel, logg = console.log, dager = 240 }) {
  const rx = sektorRegex(sektorord);
  const treff = (s) => rx.test(s) || ENGELSK.test(s);
  const nå = new Date().toISOString();
  const forrige = new Map((gammel?.signaler || []).map((s) => [s.id, s]));
  const status = [];
  const nye = [];
  const legg = (k, x, ekstra = {}) => {
    const id = `${k.id}:${x.url}`;
    const før = forrige.get(id);
    nye.push({
      id, kilde: k.id, kildeNavn: k.navn, nivaa: k.nivaa, gruppe: k.gruppe, fase: k.fase, signaltype: x.signaltype || k.signaltype || undefined,
      // Lenker uten dato: første kjøring er utgangspunktet (ingen dato), senere får nye lenker datoen de ble sett
      tittel: entiteter(x.tittel), utdrag: entiteter(x.utdrag) || undefined, url: x.url, dato: x.dato || før?.dato || (gammel ? nå : ''), forstSett: før?.forstSett || (gammel ? nå : ''),
      tittelLest: x.tittelLest || undefined,
      frist: x.frist, euFase: x.fase, etat: x.etat, ...ekstra,
    });
  };
  for (const k of cfg.kilder) {
    try {
      let liste = k.type === 'rss' ? rss(await hentTekst(k.url)) : k.type === 'lenker' ? await lenker(k) : k.type === 'sitemap' ? await sitemap(k) : k.type === 'hys' ? await haveYourSay(cfg) : [];
      if (k.filtrer) liste = liste.filter((x) => treff(`${x.tittel} ${x.utdrag || ''}`));
      if (k.utenom) { const ut = new RegExp(k.utenom, 'i'); liste = liste.filter((x) => !ut.test(x.tittel)); }
      // Nettstedskart gir bare adressen: tittel og ingress leses fra siden første gang vi ser den (høyst 25 per kjøring)
      if (k.lesTittel) {
        let lest = 0;
        for (const x of liste) {
          const før = forrige.get(`${k.id}:${x.url}`);
          if (før?.tittelLest) { x.tittel = før.tittel; x.utdrag = før.utdrag; x.tittelLest = true; continue; }
          if (lest >= 25) continue;
          try { const m = lesMeta(await hentTekst(x.url, { forsøk: 1 })); if (m.tittel) { x.tittel = m.tittel.replace(/\s*[|–-]\s*(Sjøfartsdirektoratet|Kystverket|Kyst\.no|Skipsrevyen(?:\.no)?)\s*$/i, ''); x.utdrag = (m.ingress || '').slice(0, 300); x.tittelLest = true; } } catch { /* beholder tittelen fra adressen */ }
          lest++;
        }
      }
      for (const x of liste) legg(k, x);
      status.push({ id: k.id, navn: k.navn, nivaa: k.nivaa, antall: liste.length });
    } catch (e) { status.push({ id: k.id, navn: k.navn, nivaa: k.nivaa, antall: 0, feil: e.message.slice(0, 120) }); logg(`ADVARSEL: tidlige signaler, ${k.navn}: ${e.message.slice(0, 100)}`); }
  }
  // eInnsyn: journalposter om utredninger, forskriftsendringer og oppdrag (bare den offentlige tittelen)
  try {
    const enheter = new Map(Object.entries(gammel?.einnsynEnheter || {}));
    const poster = await einnsyn({ sokeord: cfg.einnsynSokeord, dager: cfg.einnsynDager || 60, enheter, logg });
    const k = { id: 'einnsyn', navn: 'eInnsyn: postjournaler', nivaa: 'Norge', gruppe: 'Postjournaler', fase: 1 };
    let n = 0;
    for (const p of poster) {
      if (/\bkommune$/i.test(p.avsender) || !treff(p.tittel) || (cfg.einnsynUtenom && new RegExp(cfg.einnsynUtenom, 'i').test(p.tittel))) continue;
      legg(k, { url: p.url, tittel: p.tittel, dato: iso(p.dato), etat: p.avsender, signaltype: 'Journalpost' }, { antall: p.antall });
      n++;
    }
    status.push({ id: k.id, navn: k.navn, nivaa: k.nivaa, antall: n });
    gammel = { ...gammel, einnsynEnheter: Object.fromEntries(enheter) };
  } catch (e) { status.push({ id: 'einnsyn', navn: 'eInnsyn: postjournaler', nivaa: 'Norge', antall: 0, feil: e.message.slice(0, 120) }); }
  // KUDOS
  try {
    const liste = await kudos(cfg, rx);
    const k = { id: 'kudos', navn: 'KUDOS: utredninger og styringsdokumenter', nivaa: 'Norge', gruppe: 'Utredninger', fase: 1 };
    for (const x of liste) legg(k, x);
    status.push({ id: k.id, navn: k.navn, nivaa: k.nivaa, antall: liste.length });
  } catch (e) { status.push({ id: 'kudos', navn: 'KUDOS', nivaa: 'Norge', antall: 0, feil: e.message.slice(0, 120) }); }

  // Sammenslåing: nye og gamle, uten dubletter, nyeste først. Gamle som ikke er hentet på nytt, beholdes til de er for gamle.
  const grense = new Date(Date.now() - dager * 864e5).toISOString();
  const alle = new Map();
  // Udaterte lenker (utgangspunktet) beholdes bare så lenge de står på kildens side
  for (const s of nye) if (!alle.has(s.id) && (!s.dato || (s.frist || s.dato) >= grense)) alle.set(s.id, s);
  for (const s of forrige.values()) if (!alle.has(s.id) && s.dato && (s.frist || s.dato) >= grense) alle.set(s.id, s);
  const signaler = [...alle.values()].sort((a, b) => b.dato.localeCompare(a.dato)).slice(0, 2000);
  // «antall» er sakene som vises (innenfor tidsvinduet), «hentet» det kilden ga ved siste henting
  for (const st of status) if (!st.feil) { st.hentet = st.antall; st.antall = signaler.filter((x) => x.kilde === st.id).length; }
  logg(`Tidlige signaler: ${signaler.length} (${status.map((s) => `${s.navn} ${s.feil ? 'FEIL' : s.antall}`).join(', ')})`);
  return { oppdatert: nå, kilder: status, signaler, einnsynEnheter: gammel?.einnsynEnheter || {} };
}
