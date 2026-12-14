// Kildene til den politiske radaren. Hver kilde gir dokumentkandidater med en versjonsnøkkel,
// og en hent()-funksjon som henter fulltekst og deler den i avsnitt. Bare tillatte, offisielle grensesnitt brukes:
//  - KUDOS (DFØ): proposisjoner, meldinger, NOU-er, tildelingsbrev, utredninger m.m. med PDF og SHA256
//  - data.stortinget.no: innstillinger (XML med kapitler, komitémerknader og tilråding)
//  - stortinget.no: skriftlige svar fra statsrådene og representantforslag (Dokument 8)
//  - regjeringen.no RSS (allerede hentet til regjeringen-arkiv.json): høringer. regjeringen.no stenger for
//    automatisk henting av dokumentsidene, så høringsnotatene registreres bare med tittel og ingress.
//  - eInnsyn (api.einnsyn.no): journalposter fra departementene som tidlige signaler (bare tittel)
import { pdfTilTekst, avsnittFraPdf, avsnittFraStortingXml, avsnittFraHtml, sha256 } from './tekst.mjs';

const UA = { 'User-Agent': 'WA-radar/1.0 (politisk overvaking; kontakt via WergelandApenes)', 'Accept-Language': 'nb-NO,nb;q=0.9' };
export async function hent(url, { type = 'text', tid = 60000 } = {}) {
  let r;
  // Stortinget struper ved mange kall (429): vent og prøv igjen noen ganger
  for (let forsok = 0; ; forsok++) {
    r = await fetch(url, { headers: UA, redirect: 'follow', signal: AbortSignal.timeout(tid) });
    if ((r.status !== 429 && r.status !== 503) || forsok >= 3) break;
    await new Promise((ok) => setTimeout(ok, (Number(r.headers.get('retry-after')) || 5 * 2 ** forsok) * 1000));
  }
  if (!r.ok) throw new Error(`${r.status} ${url}`);
  return type === 'json' ? r.json() : type === 'buf' ? Buffer.from(await r.arrayBuffer()) : r.text();
}
export const vent = (ms) => new Promise((r) => setTimeout(r, ms));

// ── KUDOS ────────────────────────────────────────────────────────────────────
export const KUDOS_TYPER = new Set(['Proposisjon til Stortinget', 'Melding til Stortinget', 'NOU', 'Forhåndsutredning', 'Evaluering', 'Strategi/plan', 'Tildelingsbrev', 'Instruks', 'Tilskuddsbrev', 'Veileder', 'Retningslinjer', 'KVU/KS1/KS2', 'Områdegjennomgang', 'Riksrevisjonsrapport', 'Kunnskapsoppsummering', 'Studie', 'Kartlegging']);
// Prioritet i køen: formelle politiske dokumenter først
export const KUDOS_RANG = { 'Proposisjon til Stortinget': 1, 'Melding til Stortinget': 1, NOU: 1, 'Tildelingsbrev': 2, 'Forhåndsutredning': 2, Evaluering: 2, 'Strategi/plan': 2, 'Riksrevisjonsrapport': 2, 'KVU/KS1/KS2': 3, Områdegjennomgang: 2, Instruks: 3, Tilskuddsbrev: 3, Veileder: 3, Retningslinjer: 3, Kunnskapsoppsummering: 3, Studie: 4, Kartlegging: 4 };

/** Lister KUDOS-dokumenter fra og med et år. Stopper når en hel side bare har kjente, uendrede dokumenter. */
export async function kudosListe({ fraAar, kjent = () => false, maksSider = 120, logg = console.log }) {
  const ut = [];
  for (let side = 1; side <= maksSider; side++) {
    let j;
    try { j = await hent(`https://kudos.dfo.no/api/v0/documents?per_page=50&page=${side}&published_year_from=${fraAar}`, { type: 'json' }); }
    catch (e) { logg(`KUDOS side ${side}: ${e.message}`); if (side === 1) throw e; break; }
    let nye = 0;
    for (const d of j.data || []) {
      const eier = d.owners?.[0] || d.publishers?.[0];
      if (!KUDOS_TYPER.has(d.type) || /kommune|fylkeskommune/i.test(eier?.name || '')) continue;
      const fil = d.files?.find((f) => f.is_primary) || d.files?.find((f) => f.mimetype === 'application/pdf');
      if (!fil) continue;
      const id = `kudos-${d.uuid}`;
      const versjon = fil.sha256 || d.publish_date;
      if (!kjent(id, versjon)) nye++;
      ut.push({
        id, kilde: 'kudos', dokType: d.type, tittel: d.title.replace(/\s+/g, ' ').trim(), dato: d.publish_date, versjon,
        url: d.external_public_url || `https://kudos.dfo.no/dokument/${d.uuid}`, fil: fil.url, sider: fil.pages,
        avsender: (eier?.alternative_names?.find((a) => a.type === 'display')?.name) || eier?.name || '',
        avsenderOrgnr: eier?.org_number ? String(eier.org_number) : undefined,
        avsenderType: /departement|statsministerens/i.test(eier?.name || '') ? 'departement' : 'direktorat',
        ingress: d.abstract || undefined, rang: KUDOS_RANG[d.type] || 5, fulltekst: true,
        hent: async () => {
          const buf = await hent(fil.url, { type: 'buf', tid: 120000 });
          const hash = sha256(buf);
          const tekst = await pdfTilTekst(buf);
          const { avsnitt, sider } = avsnittFraPdf(tekst);
          if (avsnitt.length < 3) throw new Error('PDF-en ga ingen lesbar tekst (skannet bilde eller låst fil)');
          return { avsnitt, sider, hash };
        },
      });
    }
    if (j.meta && side >= j.meta.last_page) break;
    if (!nye && side > 2) break;
    await vent(300);
  }
  return ut;
}

// ── Stortinget: innstillinger ────────────────────────────────────────────────
export async function innstillinger({ sesjoner, logg = console.log }) {
  const ut = [];
  for (const sesjon of sesjoner) {
    let liste;
    try { liste = (await hent(`https://data.stortinget.no/eksport/publikasjoner?publikasjontype=innstilling&sesjonid=${sesjon}&format=json`, { type: 'json' })).publikasjoner_liste || []; }
    catch (e) { logg(`Innstillinger ${sesjon}: ${e.message}`); continue; }
    for (const p of liste) {
      if (!(p.publikasjonformat_liste || []).includes('XML')) continue;
      const ms = /Date\((\d+)/.exec(p.tilgjengelig_dato || '')?.[1];
      const dato = ms ? new Date(+ms).toISOString() : undefined;
      ut.push({
        id: `stortinget-${p.id}`, kilde: 'stortinget', dokType: 'Innstilling', tittel: p.tittel, dato, versjon: dato || p.id, rang: 1, fulltekst: true,
        url: `https://www.stortinget.no/no/Saker-og-publikasjoner/Publikasjoner/Innstillinger/Stortinget/${sesjon}/${p.id}/`, avsender: 'Stortinget',
        hent: async () => {
          const xml = await hent(`https://data.stortinget.no/eksport/publikasjon?publikasjonid=${p.id}`);
          const doktit = /<Doktit>([\s\S]*?)<\/Doktit>/.exec(xml)?.[1]?.replace(/\s+/g, ' ').trim();
          const ingress = /<Ingress>([\s\S]*?)<\/Ingress>/.exec(xml)?.[1]?.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
          const { avsnitt } = avsnittFraStortingXml(xml);
          if (!avsnitt.length) throw new Error('Innstillingen hadde ingen avsnitt i XML-en');
          return { avsnitt, hash: sha256(xml), avsender: doktit?.replace(/^Innstilling til Stortinget\s*/i, '').replace(/^fra\s*/i, '') || undefined, ingress };
        },
      });
    }
  }
  return ut;
}

// ── Stortinget: skriftlige svar og representantforslag ───────────────────────
export function skriftligeSvar(elementer, { dager = 75 } = {}) {
  const grense = Date.now() - dager * 864e5;
  return elementer.filter((e) => e.type === 'skriftlig' && new Date(e.dato) >= grense).map((e) => ({
    id: `svar-${e.id.replace('skriftlig-', '')}`, kilde: 'svar', dokType: 'Skriftlig spørsmål og svar', tittel: e.tittel, dato: e.dato, url: e.url, rang: 3, fulltekst: true,
    avsender: e.til ? `Svar fra ${e.til}` : 'Statsråd', versjon: 'svar', ventPåSvar: true,
    hent: async () => {
      const html = await hent(e.url);
      if (!/>\s*Svar\s*</.test(html) && !/Begrunnelse|Svar\s/.test(html)) throw new Error('VENTER: ikke besvart ennå');
      const { avsnitt } = avsnittFraHtml(html, { fra: />\s*Svar\s*</ });
      const svar = avsnitt.filter((a) => !/^(Svar|Spørsmål|Begrunnelse)$/i.test(a.tekst));
      if (svar.length < 1) throw new Error('VENTER: ikke besvart ennå');
      return { avsnitt: svar.map((a, i) => ({ ...a, n: i + 1, kapittel: 'Statsrådens svar' })), hash: sha256(svar.map((a) => a.tekst).join('\n')) };
    },
  }));
}

export function representantforslag(elementer, { dager = 400 } = {}) {
  const grense = Date.now() - dager * 864e5;
  return elementer.filter((e) => e.type === 'sak' && e.dokType === 'Representantforslag' && new Date(e.dato) >= grense).map((e) => {
    const m = /Dokument 8:(\d+) ([SL]+) \((\d{4})-(\d{4})\)/.exec(e.henvisning || '');
    if (!m) return null;
    const slug = `dok8-${m[3]}${m[4].slice(2)}-${m[1].padStart(3, '0')}${m[2].toLowerCase()}`;
    const url = `https://www.stortinget.no/no/Saker-og-publikasjoner/Publikasjoner/Representantforslag/${m[3]}-${m[4]}/${slug}/`;
    return {
      id: `dok8-${slug}`, kilde: 'dok8', dokType: 'Representantforslag', tittel: e.fullTittel || e.tittel, dato: e.dato, url, rang: 2, fulltekst: true,
      avsender: (e.forslagstillere || []).length ? `Forslagsstillere: ${e.forslagstillere.join(', ')}` : 'Stortingsrepresentanter', sak: e.id, versjon: 'v1',
      hent: async () => {
        const html = await hent(url);
        const { avsnitt } = avsnittFraHtml(html, { fra: /class="bigdoc-content"/, til: /class="hidden-about-header"|<footer|class="[^"]*footer/ });
        const forslag = avsnitt.filter((a) => a.tekst.length > 30);
        if (!forslag.length) throw new Error('Fant ikke teksten i representantforslaget');
        return { avsnitt: forslag.map((a, i) => ({ ...a, n: i + 1, del: /^Forslag/i.test(a.kapittel) ? 'tilråding' : undefined })), hash: sha256(forslag.map((a) => a.tekst).join('\n')) };
      },
    };
  }).filter(Boolean);
}

// ── Regjeringen: høringer (bare metadata) ────────────────────────────────────
export function horinger(arkiv, depNavn, { dager = 120 } = {}) {
  const grense = Date.now() - dager * 864e5;
  return Object.entries(arkiv).filter(([, x]) => x.type === 'Høring' && new Date(x.dato) >= grense).map(([id, x]) => ({
    id: `horing-${id}`, kilde: 'horing', dokType: 'Høringsnotat', tittel: x.tittel.replace(/&#xD;|\s+/g, ' ').trim(), dato: x.dato, url: x.lenke, rang: 1,
    avsender: depNavn[x.dep] || 'Departement', avsenderType: 'departement', versjon: 'meta', fulltekst: false, ingress: x.beskrivelse,
    grunn: 'regjeringen.no stenger for automatisk henting av høringsnotatet. Bare tittel og ingress er analysert.',
    hent: async () => ({ avsnitt: [{ n: 1, kapittel: 'Tittel og ingress (RSS)', tekst: `${x.tittel}. ${x.beskrivelse || ''}`.replace(/\s+/g, ' ') }], hash: sha256(x.tittel + (x.beskrivelse || '')) }),
  }));
}

// ── eInnsyn: tidlige signaler fra departementenes journaler ──────────────────
const PROSESSORD = /utkast til|høringsnotat|høringsbrev|departementsforeleggelse|lovforslag|forslag til (?:endring|ny)|endringer i|utredning|evaluering|oppdrag|mandat|utvalg|ekspertgruppe|arbeidsgruppe|gjennomgang|regelverksendring|forskriftsendring/i;
export const EKSTERNT = /høringssvar|høringsinnspill|høringsuttalelse|høyringssvar|høyringsfråsegn|^(?:innspill|innspel|henvendelse|brev fra|søknad|klage|bekymringsmelding)\b|innspill (?:fra|til)/i;
export async function einnsyn({ sokeord, dager = 45, enheter = new Map(), logg = console.log }) {
  const grense = new Date(Date.now() - dager * 864e5).toISOString().slice(0, 10);
  const ut = new Map();
  for (const q of sokeord) {
    let j;
    try { j = await hent(`https://api.einnsyn.no/search?query=${encodeURIComponent(q)}&limit=50`, { type: 'json', tid: 30000 }); }
    catch (e) { logg(`eInnsyn «${q}»: ${e.message}`); continue; }
    for (const x of j.items || []) {
      if (x.entity !== 'Journalpost' || !x.offentligTittel || /\*{3}/.test(x.offentligTittel)) continue;
      const dato = x.journaldato || x.publisertDato?.slice(0, 10);
      if (!dato || dato < grense || !PROSESSORD.test(x.offentligTittel)) continue;
      // Bare myndighetenes egne saksdokumenter: høringssvar og innspill fra eksterne parter er ikke signaler
      if (EKSTERNT.test(x.offentligTittel)) continue;
      // Samme sak i mange journalposter (foreleggelser, svar) samles til ett signal per tittel og enhet
      const n = x.offentligTittel.toLowerCase().replace(/^(svar på|spørsmål til|kommentarer til)\s+/, '').replace(/\s+/g, ' ').slice(0, 90);
      const nøkkel = `${n}`;
      const før = ut.get(nøkkel);
      if (før) { før.antall++; if (dato < før.dato) før.dato = dato; før.enheter.add(x.journalenhet); continue; }
      ut.set(nøkkel, { tittel: x.offentligTittel, dato, enhet: x.journalenhet, enheter: new Set([x.journalenhet]), antall: 1, id: x.id, sok: q });
    }
    await vent(400);
  }
  // Navn på journalenhetene (departement/direktorat)
  for (const v of ut.values()) for (const e of v.enheter) {
    if (enheter.has(e)) continue;
    try { const d = await hent(`https://api.einnsyn.no/enhet/${e}`, { type: 'json', tid: 20000 }); enheter.set(e, d.navn || ''); } catch { enheter.set(e, ''); }
  }
  return [...ut.values()].map((v) => {
    const navn = [...v.enheter].map((e) => enheter.get(e)).filter(Boolean);
    return {
      id: `einnsyn-${v.id}`, kilde: 'einnsyn', dokType: 'Journalpost', tittel: v.tittel, dato: v.dato, rang: 2, fulltekst: false, versjon: String(v.antall),
      url: `https://einnsyn.no/sok?q=${encodeURIComponent(v.tittel.slice(0, 80))}`, avsender: navn.join(', ') || 'Offentlig virksomhet',
      avsenderType: navn.some((n) => /departement/i.test(n)) ? 'departement' : 'direktorat', antall: v.antall, sok: v.sok,
      grunn: 'Journalpost i eInnsyn: bare den offentlige tittelen er tilgjengelig, ikke selve dokumentet.',
      hent: async () => ({ avsnitt: [{ n: 1, kapittel: 'Journalpost (eInnsyn)', tekst: v.tittel }], hash: sha256(v.tittel + v.antall) }),
    };
  });
}
