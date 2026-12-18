#!/usr/bin/env node
// Henter data fra Stortinget (data.stortinget.no) og regjeringen.no (RSS), klassifiserer og skriver data/dashboard.json.
// Bruk:  node scripts/update-data.mjs        (regelbasert klassifisering)
//        node scripts/update-data.mjs --ki   (KI via Claude; krever ANTHROPIC_API_KEY)
import './lib/ssbKo.mjs'; // må komme først: køen for SSB-kall
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { lagPaNyhetKlassifiser } from './lib/paNyhetKlassifiser.mjs';
import { rettProsessKategori } from './lib/paProsessKategori.mjs';
import { existsSync } from 'node:fs';
import { XMLParser } from 'fast-xml-parser';
import { lagRegler, regelKlassifiser, kiKlassifiser, hashTekst, finnUndertemaer } from './lib/klassifiser.mjs';
import { hentVoteringer } from './lib/voteringer.mjs';
import { hentInnspill } from './lib/innspill.mjs';
import { hentDebatter } from './lib/debatter.mjs';
import { hentKomiteHistorikk, komiteVerv } from './lib/komitehistorikk.mjs';
import { hentStortinget } from './lib/stortinget.mjs';
import { hentNyheter, KILDER as NYHETSKILDER, KILDER_PER_SEKTOR } from './lib/nyheter.mjs';
import { hentEma, hentNyeMetoder, byggMetoder, hentMoteplan, hentBlaresept } from './lib/access.mjs';
import { hentSelskaper, hentLogo, domeneFra } from './lib/selskaper.mjs';
import { hentLedelseBilder } from './lib/ledelseBilder.mjs';
import { hentEtater } from './lib/etater.mjs';
import { hentStatsforvaltning } from './lib/statsforvaltning.mjs';
import { hentForvaltningsdatabasen } from './lib/forvaltningsdatabasen.mjs';
import { SEKTORER } from './lib/sektorer.mjs';
import { hentAnbud, hentDoffin } from './lib/anbud.mjs';
import { hentTidligeSignaler } from './lib/tidlige-signaler.mjs';
import { hentMalinger, hentLokal, hentStatsregnskap, hentRegjeringen, hentStatssekretarer } from './lib/pa.mjs';
import { hentOkonomi } from './lib/okonomi.mjs';
import { hentBudsjett, lesGulbok } from './lib/budsjett.mjs';
import { hentNokkeltall } from './lib/nokkeltall.mjs';
import { hentSkatt } from './lib/skatt.mjs';
import { hentVelgerSsb } from './lib/velgerssb.mjs';

const ROT = new URL('..', import.meta.url).pathname;
// --sektor=maritim eller --sektor=kritisk henter for de andre dashbordene (standard: helse)
const SEKTOR = (process.argv.find((a) => a.startsWith('--sektor=')) || '--sektor=helse').slice(9);
const S = SEKTORER[SEKTOR];
if (!S) throw new Error(`Ukjent sektor «${SEKTOR}»`);
const ER_HELSE = SEKTOR === 'helse';
const DATA = ROT + S.data;
const API = 'https://data.stortinget.no/eksport';
const PERIODE = '2025-2029';
// To stortingsperioder gir sammenligningsgrunnlag: forrige (2021–2025) og inneværende (2025–2029).
// WA Helse har i tillegg 2017–2021 for historiske sammenligninger (uten KI-klassifisering, bare nøkkelord).
const PERIODER = [
  ...(ER_HELSE ? [{ id: '2017-2021', navn: '2017–2021', fra: '2017-2018', til: '2020-2021', start: '2017-10-01', historisk: true }] : []),
  { id: '2021-2025', navn: '2021–2025', fra: '2021-2022', til: '2024-2025', start: '2021-10-01' },
  { id: '2025-2029', navn: '2025–2029', fra: '2025-2026', til: '2028-2029', start: '2025-10-01' },
];
// WA Public Affairs (alt) tar med alt fra Stortinget og regjeringen, og derfor bare inneværende periode
const ALT = !!S.alt;
// Datafilene som vises i statusoversikten. Navn og forventet oppdatering står i lib/pa/datastatus.ts.
const DATAKILDER = ['dashboard.json', 'stortinget.json', 'malinger.json', 'lokal.json', 'okonomi.json', 'nokkeltall.json', 'statsregnskap.json',
  'budsjettposter.json', 'skatt.json', 'statsforvaltning.json', 'forvaltningsdatabasen.json', 'marked.json'].map((fil) => ({ fil }));
const FORSTE_SESJON = ALT ? PERIODER.at(-1).fra : PERIODER[0].fra;
// Sesjoner før denne klassifiseres bare med nøkkelord (ingen KI-kostnad for historikken)
const KI_FRA = '2021-2022';
const KOMITE = S.komite;
const MINISTRE = new Set(S.ministre); // spørsmål til disse statsrådene tas alltid med
// Komiteer og statsråder med bredere ansvar enn dashbordet (næringskomiteen, næringsministeren): sakene derfra
// tas bare med når de faktisk gjelder sektoren (nøkkelord eller KI), ikke automatisk.
const KOMITE_FILTRER = !!S.komiteFiltrer;
const MINISTRE_FILTRER = new Set(S.ministreFiltrer || []);
// Departementene på regjeringen.no. «filtrer» = bare saker som treffer dashbordets nøkkelord.
const DEP_EIERE = ALT
  ? JSON.parse(await readFile(ROT + 'config/pa/etater.json', 'utf8')).etater.filter((e) => e.rss).map((e) => ({ id: e.rss }))
  : [S.depEier].flat().map((d) => (typeof d === 'number' ? { id: d } : d));
const HELSE_EMNER = new Set(S.emner); // Stortingets emner som alltid regnes som relevante
const BRUK_KI = process.argv.includes('--ki');
// Advarsler samles i data/<sektor>/datastatus.json, så dashbordet kan vise dem uten at noen må lese loggen
const ADVARSLER = [];
const logg = (...a) => {
  if (typeof a[0] === 'string' && a[0].startsWith('ADVARSEL')) ADVARSLER.push(a[0].replace(/^ADVARSEL:\s*/, '').slice(0, 240));
  console.log(new Date().toISOString().slice(11, 19), `[${SEKTOR}]`, ...a);
};

const taks = JSON.parse(await readFile(ROT + S.taksonomi, 'utf8'));
const regler = lagRegler(taks);
const kategoriAv = Object.fromEntries(taks.temaer.map((t) => [t.id, t.kategori]));

async function hent(url, { json = true, forsøk = 4 } = {}) {
  for (let i = 0; i < forsøk; i++) {
    try {
      const res = await fetch(url, { headers: { Accept: json ? 'application/json' : 'application/rss+xml, application/xml' } });
      if (!res.ok) throw new Error(`${res.status} ${url}`);
      return json ? await res.json() : await res.text();
    } catch (e) {
      if (i === forsøk - 1) throw e;
      await new Promise((r) => setTimeout(r, 2000 * 2 ** i));
    }
  }
}
const sth = (sti) => hent(`${API}/${sti}${sti.includes('?') ? '&' : '?'}format=json`);
const sthRask = (sti) => hent(`${API}/${sti}${sti.includes('?') ? '&' : '?'}format=json`, { forsøk: 1 });
const dato = (s) => {
  const m = /\/Date\((-?\d+)/.exec(s || '');
  if (!m || Number(m[1]) < 0) return null;
  return new Date(Number(m[1])).toISOString();
};
const lesJson = async (f, standard) => (existsSync(f) ? JSON.parse(await readFile(f, 'utf8')) : standard);
const rens = (o) => Object.fromEntries(Object.entries(o).filter(([, v]) => v !== null && v !== undefined && v !== '' && !(Array.isArray(v) && !v.length)));
const sesjonFor = (iso) => { const d = new Date(iso); const y = d.getUTCFullYear(); return d.getUTCMonth() >= 9 ? `${y}-${y + 1}` : `${y - 1}-${y}`; };

// ---------- Sesjoner ----------
const sesjonData = await sth('sesjoner');
const innevaerende = sesjonData.innevaerende_sesjon.id;
const sesjoner = sesjonData.sesjoner_liste.map((s) => s.id).filter((id) => id >= FORSTE_SESJON && id <= innevaerende).sort();
logg('Sesjoner:', sesjoner.join(', '));

// ---------- Personer ----------
const personer = {};
const leggTilPerson = (p, ekstra = {}) => {
  if (!p?.id) return;
  const fra = personer[p.id] || {};
  personer[p.id] = rens({
    ...fra,
    navn: `${p.fornavn} ${p.etternavn}`.trim(),
    parti: p.parti?.id ?? fra.parti,
    fylke: p.fylke?.navn ?? fra.fylke,
    kjonn: p.kjoenn === 1 ? 'K' : p.kjoenn === 2 ? 'M' : fra.kjonn,
    vara: p.vara_representant ?? fra.vara,
    ...ekstra,
  });
};
const representanter = new Set(); // faste representanter i periodene, for komitéhistorikken
for (const per of ALT ? PERIODER.slice(-1) : PERIODER) for (const p of (await sth(`representanter?stortingsperiodeid=${per.id}`)).representanter_liste || []) { leggTilPerson(p); representanter.add(p.id); }
const dagens = (await sth('dagensrepresentanter')).dagensrepresentanter_liste;
for (const p of dagens) leggTilPerson(p, { komiteer: (p.komiteer_liste || []).map((k) => k.id), aktiv: true, epost: p.epost });
const komiteMedlemmer = dagens.filter((p) => (p.komiteer_liste || []).some((k) => k.id === KOMITE)).map((p) => p.id);
const komiteNavn = Object.fromEntries((await sth(`komiteer?sesjonid=${innevaerende}`)).komiteer_liste.map((k) => [k.id, k.navn]));
logg(`Personer: ${Object.keys(personer).length}, komitémedlemmer: ${komiteMedlemmer.length}`);

// ---------- Rådata → kandidater ----------
const kandidater = [];
const statsrader = {}; // «id|tittel» → statsråden som svarte på spørsmål, med første og siste svardato
const alleSaker = new Map(); // alle saker i perioden (også ikke-helse), for voteringsmatrisen // {id, type, typeNavn, tittel, direkte, kontekst, ekstra, data}
const SP_TYPER = [
  { sti: 'skriftligesporsmal', type: 'skriftlig', navn: 'Skriftlig spørsmål', url: (q) => `https://www.stortinget.no/no/Saker-og-publikasjoner/Sporsmal/Skriftlige-sporsmal-og-svar/Skriftlig-sporsmal/?qnid=${q.id}` },
  { sti: 'sporretimesporsmal', type: 'muntlig', navn: 'Spørretimespørsmål', url: (q) => `https://www.stortinget.no/no/Saker-og-publikasjoner/Sporsmal/Sporretimesporsmal/?qnid=${q.id}` },
  { sti: 'interpellasjoner', type: 'interpellasjon', navn: 'Interpellasjon', url: (q) => `https://www.stortinget.no/no/Saker-og-publikasjoner/Sporsmal/Interpellasjoner/Interpellasjon/?qnid=${q.id}` },
];

for (const sesjon of sesjoner) {
  for (const t of SP_TYPER) {
    // status=alle gir også ubesvarte spørsmål (standard er kun besvarte)
    const liste = (await sth(`${t.sti}?sesjonid=${sesjon}&status=alle`)).sporsmal_liste || [];
    for (const q of liste) {
      leggTilPerson(q.sporsmal_fra);
      const ids = [q.sporsmal_til_minister_id, q.besvart_av_minister_id, q.rette_vedkommende_minister_id];
      const tilHod = ALT || ids.some((id) => MINISTRE.has(id) && !MINISTRE_FILTRER.has(id));
      const tilFiltrert = !tilHod && ids.some((id) => MINISTRE_FILTRER.has(id));
      // Noen interpellasjoner har ikke fått tittel ennå i Stortingets data – lag en forklarende reservetittel
      const tekst = (q.tittel || '').trim() || `${t.navn} nr. ${q.sporsmal_nummer} til ${q.sporsmal_til_minister_tittel} (tittel ikke publisert ennå)`;
      // Med i feeden: alle spørsmål til helse- og omsorgsministeren. Til andre statsråder: fra helsekomiteens
      // medlemmer når de handler om helse, fra andre representanter bare når selve spørsmålet (starten av teksten) gjelder helse.
      const fraKomite = komiteMedlemmer.includes(q.sporsmal_fra?.id);
      if (!tilHod && !((fraKomite || tilFiltrert) ? regler.helse.test(tekst) : regler.helse.test(tekst.slice(0, 220)))) continue;
      // Statsråden som svarte, med tittel og datoer: gir hvem som var statsråd når, også for tidligere regjeringer
      const svarDato = dato(q.besvart_dato)?.slice(0, 10);
      if (tilHod && q.besvart_av?.id && q.besvart_av_minister_tittel && svarDato) {
        const b = q.besvart_av, d = svarDato;
        const n = statsrader[`${b.id}|${q.besvart_av_minister_tittel}`] ??= { id: b.id, navn: `${b.fornavn} ${b.etternavn}`.trim(), tittel: q.besvart_av_minister_tittel, fra: d, til: d, antall: 0 };
        if (d < n.fra) n.fra = d; if (d > n.til) n.til = d; n.antall++;
      }
      kandidater.push({
        id: `${t.type}-${q.id}`, type: t.type, typeNavn: t.navn, tittel: tekst.trim(), direkte: tilHod,
        kontekst: tilHod ? undefined : `Stilt til ${q.sporsmal_til_minister_tittel}`,
        data: rens({
          sesjon, dato: dato(q.datert_dato) || dato(q.sendt_dato), url: t.url(q), fra: q.sporsmal_fra?.id,
          til: q.sporsmal_til_minister_tittel, tilId: q.sporsmal_til_minister_id,
          besvartDato: dato(q.besvart_dato), besvartAv: q.besvart_av_minister_tittel, besvartAvId: q.besvart_av?.id, nr: q.sporsmal_nummer,
        }),
      });
    }
    logg(`${sesjon} ${t.navn}: ${liste.length} totalt`);
  }

  // Saker
  const saker = (await sth(`saker?sesjonid=${sesjon}`)).saker_liste || [];
  for (const s of saker) alleSaker.set(String(s.id), { id: s.id, sesjon, tittel: (s.korttittel || s.tittel || '').trim(), behandlet: s.status === 1, komite: s.komite?.id });
  const SAK_STATUS = { 1: 'Behandlet', 2: 'Til behandling', 3: 'Varslet', 5: 'Trukket/bortfalt' };
  const SAK_TYPE = { 1: 'Budsjettsak', 2: 'Alminnelig sak', 3: 'Lovsak' };
  const DOKGRUPPE = { 1: 'Proposisjon', 2: 'Melding', 4: 'Representantforslag', 5: 'Grunnlovsforslag', 6: 'Riksrevisjon/kontroll', 7: 'Innstilling', 8: 'Innberetning' };
  for (const s of saker) {
    for (const p of [...(s.forslagstiller_liste || []), ...(s.saksordfoerer_liste || [])]) leggTilPerson(p);
    const emner = (s.emne_liste || []).flatMap((e) => [e, ...(e.underemne_liste || [])]);
    const iKomite = s.komite?.id === KOMITE;
    const direkte = ALT || (iKomite && !KOMITE_FILTRER);
    const helseEmne = emner.some((e) => HELSE_EMNER.has(e.id) || HELSE_EMNER.has(e.hovedemne_id));
    const tittel = (s.korttittel || s.tittel || '').trim();
    if (!ALT && !iKomite && !helseEmne && !regler.helse.test(`${tittel} ${s.tittel}`)) continue;
    kandidater.push({
      id: `sak-${s.id}`, type: 'sak', typeNavn: 'Sak i Stortinget', tittel, direkte: direkte || helseEmne,
      ekstra: `${s.tittel} ${emner.map((e) => e.navn).join(' ')}`,
      kontekst: `${DOKGRUPPE[s.dokumentgruppe] || ''} ${s.henvisning || ''} – komité: ${komiteNavn[s.komite?.id] || 'ikke fordelt'}. Full tittel: ${(s.tittel || '').slice(0, 300)}`,
      data: rens({
        sesjon, dato: dato(s.sist_oppdatert_dato), url: `https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${s.id}`,
        fullTittel: s.tittel !== s.korttittel ? s.tittel?.trim() : undefined, henvisning: s.henvisning, komite: s.komite?.id,
        status: SAK_STATUS[s.status] || String(s.status), sakType: SAK_TYPE[s.type], dokType: DOKGRUPPE[s.dokumentgruppe],
        forslagstillere: (s.forslagstiller_liste || []).map((p) => p.id), saksordforere: (s.saksordfoerer_liste || []).map((p) => p.id),
        emner: emner.map((e) => e.navn),
      }),
    });
  }
  logg(`${sesjon} saker: ${saker.length} totalt`);

  // Høringer
  const horinger = (await sth(`horinger?sesjonid=${sesjon}`)).horinger_liste || [];
  const helseSaker = new Set(kandidater.filter((k) => k.type === 'sak').map((k) => k.id));
  for (const h of horinger) {
    const sakerH = (h.horing_sak_info_liste || []).map((x) => ({ id: x.sak_id, tittel: (x.sak_korttittel || x.sak_tittel || '').trim(), henvisning: x.sak_henvisning }));
    const tittel = sakerH.map((x) => x.tittel).join(' / ') || 'Høring';
    const iKomite = h.komite?.id === KOMITE;
    const direkte = ALT || (iKomite && !KOMITE_FILTRER) || sakerH.some((x) => helseSaker.has(`sak-${x.id}`) && kandidater.find((k) => k.id === `sak-${x.id}`)?.direkte);
    if (!direkte && !(iKomite && KOMITE_FILTRER) && !regler.helse.test(tittel)) continue;
    const tider = (h.horingstidspunkt_liste || []).map((t) => rens({ tid: dato(t.tidspunkt), sted: t.sted })).filter((t) => t.tid);
    kandidater.push({
      id: `horing-${h.id}`, type: 'horing', typeNavn: 'Høring i Stortinget', tittel, direkte,
      kontekst: `Høring i ${komiteNavn[h.komite?.id] || 'komité'}`,
      data: rens({
        sesjon, dato: tider[0]?.tid || dato(h.start_dato) || dato(h.innspillsfrist), url: `https://www.stortinget.no/no/Hva-skjer-pa-Stortinget/Horing/?h=${h.id}`,
        komite: h.komite?.id, horingStatus: h.horing_status, skriftlig: h.skriftlig || undefined, frist: dato(h.innspillsfrist),
        tider, saker: sakerH.map((x) => x.id),
      }),
    });
  }
  logg(`${sesjon} høringer: ${horinger.length} totalt`);
}

// ---------- Regjeringen (HOD) – RSS akkumuleres i arkiv fordi feeden bare viser de siste ~100 ---------
const arkivFil = DATA + 'regjeringen-arkiv.json';
const arkiv = await lesJson(arkivFil, {});
const xml = new XMLParser({ ignoreAttributes: true });
const DOKTYPER = [
  [/^høring|^høyring/i, 'Høring'], [/^nou\b/i, 'NOU'], [/^prop\./i, 'Proposisjon'], [/^meld\. st/i, 'Stortingsmelding'],
  // «strategisk», «planlegger» og lignende er ikke strategier eller planer
  [/\bstrategi(en|er|ar|ane|ene)?\b|handlingsplan|opptrappingsplan|tiltaksplan|\bplan(en)?\b/i, 'Strategi/plan'], [/forskrift/i, 'Forskrift'], [/rapport|evaluering|utredning/i, 'Rapport'],
  [/^presseinvitasjon/i, 'Presseinvitasjon'],
];
// WA Public Affairs henter i tillegg én strøm per dokumenttype og departement. Hver strøm viser de siste ~100,
// så dette gir historikk langt tilbake for NOU-er, meldinger, proposisjoner, høringer, rapporter og planer.
const TYPESTROMMER = ALT ? [['dokumenter/nouer', 'NOU'], ['dokumenter/h%C3%B8ringer', 'Høring'], ['dokumenter/meldinger', 'Stortingsmelding'], ['dokumenter/proposisjoner', 'Proposisjon'], ['dokumenter/rapporter', 'Rapport'], ['dokumenter/planer', 'Strategi/plan']] : [];
for (const dep of DEP_EIERE) for (const [feed, standardType] of [['aktuelt/nyheter', 'Nyhet'], ['dokumenter', 'Dokument'], ...TYPESTROMMER]) {
  try {
    const tekst = await hent(`https://www.regjeringen.no/no/rss/Rss/2581966/?documentType=${feed}&owner=${dep.id}`, { json: false });
    let items = xml.parse(tekst.replace(/^﻿/, '')).rss?.channel?.item || [];
    if (!Array.isArray(items)) items = [items];
    for (const it of items) {
      const tittel = String(it.title || '').trim();
      // Typestrømmene vet hva dokumentet er; ellers avgjør tittelen
      const fraType = TYPESTROMMER.some(([f]) => f === feed); const tidligere = arkiv[String(it.guid)];
      // Nyheter og pressemeldinger forblir nyheter selv om de handler om en høring, en strategi eller en rapport.
      // Selve dokumentet kommer i dokumentstrømmen og kobles til nyheten i dashbordet, så det telles ikke to ganger.
      const nyhetsstrom = feed === 'aktuelt/nyheter';
      const type = fraType ? standardType : tidligere?.fast ? tidligere.type
        : nyhetsstrom ? (/^presseinvitasjon/i.test(tittel) ? 'Presseinvitasjon' : 'Nyhet')
        : DOKTYPER.find(([rx]) => rx.test(tittel))?.[1] || standardType;
      if (dep.filtrer && !regler.helse.test(`${tittel} ${it.description || ''}`)) continue;
      arkiv[String(it.guid)] = rens({ dep: dep.id,
        tittel, beskrivelse: String(it.description || '').trim().slice(0, type === 'Høring' ? 900 : 400), lenke: String(it.link || '').replace(/\?utm_.*$/, ''),
        dato: new Date(it.pubDate).toISOString(), type, feed: fraType ? 'Dokument' : tidligere?.feed || standardType, fast: fraType || tidligere?.fast || undefined,
      });
    }
    logg(`Regjeringen ${dep.id} ${feed}: ${items.length} elementer`);
  } catch (e) {
    logg(`ADVARSEL: kunne ikke hente regjeringen ${feed}: ${e.message}`);
  }
}
await mkdir(DATA, { recursive: true });
await writeFile(arkivFil, JSON.stringify(arkiv, null, 1));
const periodeStart = PERIODER.find((p) => !p.historisk).start;
for (const [guid, r] of Object.entries(arkiv)) {
  if (r.dato < periodeStart) continue;
  kandidater.push({
    id: `regjering-${guid}`, type: 'regjering', typeNavn: `Regjeringen: ${r.type}`, tittel: r.tittel, direkte: true,
    ekstra: r.beskrivelse, kontekst: r.beskrivelse,
    data: rens({ sesjon: sesjonFor(r.dato), dato: r.dato, url: r.lenke, dokType: r.type, beskrivelse: r.beskrivelse, dep: DEP_EIERE.length > 1 ? r.dep : undefined }),
  });
}

// Saker/høringer kan dukke opp i flere sesjoner – behold siste versjon
{
  const unike = new Map();
  for (const k of kandidater) unike.set(k.id, k);
  kandidater.length = 0;
  kandidater.push(...unike.values());
}

// ---------- Klassifisering ----------
const cacheFil = DATA + 'klassifisering.json';
const cache = await lesJson(cacheFil, {});
const trengerKi = [];
for (const k of kandidater) {
  const h = hashTekst(k.tittel + (k.kontekst || ''));
  const c = cache[k.id];
  // Regelbaserte resultater regnes ut på nytt hver gang, så endrede nøkkelord slår inn med en gang
  // Før komitéfilteret ble KI-svaret lagret som relevant for alt fra komiteen; de klassifiseres på nytt
  const utdatert = KOMITE_FILTRER && c?.kilde === 'ki' && !c.v2;
  if (!c || c.h !== h || c.kilde !== 'ki' || utdatert) cache[k.id] = { ...regelKlassifiser(k, regler, kategoriAv), h };
  if (BRUK_KI && cache[k.id].kilde !== 'ki' && !(ER_HELSE && k.data.sesjon < KI_FRA)) trengerKi.push(k);
}
let kiStatus = BRUK_KI ? 'ikke kjørt' : 'av';
if (BRUK_KI && trengerKi.length) {
  const token = process.env.ANTHROPIC_API_KEY;
  if (!token) logg('KI: mangler ANTHROPIC_API_KEY – bruker regelbasert klassifisering');
  else {
    trengerKi.sort((a, b) => (b.direkte - a.direkte) || String(b.data.dato).localeCompare(String(a.data.dato)));
    // Første gang et nytt dashbord kjøres, er alt uklassifisert. Ta de viktigste først og resten ved neste kjøringer.
    const maks = Number((process.argv.find((x) => x.startsWith('--ki-maks=')) || '').slice(10)) || Infinity;
    if (trengerKi.length > maks) { logg(`KI: tar ${maks} av ${trengerKi.length} nå, resten ved neste kjøringer`); trengerKi.length = maks; }
    logg(`KI: ${trengerKi.length} saker skal klassifiseres`);
    // KI-feil skal aldri stoppe datahentingen – da brukes nøkkelordreglene til neste kjøring
    const res = await kiKlassifiser(trengerKi, taks, { logg })
      .catch((e) => { logg(`KI: feilet (${e.message}) – bruker nøkkelord`); return new Map(); });
    for (const [id, r] of res) {
      const k = kandidater.find((x) => x.id === id);
      if (k) cache[id] = { ...r, relevant: r.relevant, h: cache[id].h, v2: true };
    }
    kiStatus = `${res.size} klassifisert med KI denne kjøringen`;
  }
}
// Rydd cache for elementer som ikke finnes lenger
for (const id of Object.keys(cache)) if (!kandidater.some((k) => k.id === id)) delete cache[id];
await writeFile(cacheFil, JSON.stringify(cache, null, 0));

// ---------- WA Public Affairs: kategori etter komiteen, statsråden eller departementet ----------
// Kategorien følger komiteen (saker og høringer), statsråden (spørsmål) eller departementet (regjeringen.no).
// Innenfor kategorien velges temaet med flest nøkkelordtreff, ellers kategoriens hovedtema.
const KOMITE_KAT = Object.fromEntries(taks.kategorier.filter((k) => k.komite).map((k) => [k.komite, k.id]));
const HOVEDTEMA = Object.fromEntries(taks.temaer.filter((t) => t.komite).map((t) => [t.kategori, t.id]));
const MINISTER_KAT = [
  [/finansminister/i, 'okonomi'], [/fiskeri|hav/i, 'naering'], [/nærings|landbruk/i, 'naering'], [/arbeids/i, 'arbeid'], [/helse/i, 'helse'],
  [/kunnskap|forskning|utdanning/i, 'utdanning'], [/barne|kultur|likestilling/i, 'familie'], [/kommunal|digitalisering|forvaltning/i, 'kommunal'],
  [/energi|klima|miljø/i, 'energi'], [/samferdsel/i, 'samferdsel'], [/justis/i, 'justis'], [/utenriks|forsvar|utvikling/i, 'utenriks'],
];
const UTENRIKS_RX = /\b(toppmøte\w*|g20|g7|nato|eu\b|ukraina\w*|zelenskyj|russland|president\w*|nordisk\w*|statsbesøk\w*|fredspris\w*|utenriks\w*|sverige|danmark|finland|tyskland|usa|kina)\b/i;
const DEP_KAT = { 165: 'arbeid', 298: 'familie', 750: 'energi', 216: 'okonomi', 380: 'utenriks', 421: 'helse', 463: 'justis', 668: 'energi', 504: 'kommunal', 545: 'familie', 586: 'utdanning', 627: 'naering', 709: 'naering', 791: 'samferdsel', 833: 'utenriks' };
function paKategori(k) {
  const d = k.data || {};
  if (d.komite && KOMITE_KAT[d.komite]) return KOMITE_KAT[d.komite];
  if (d.til) return MINISTER_KAT.find(([rx]) => rx.test(d.til))?.[1];
  if (d.dep) return DEP_KAT[d.dep];
  return undefined;
}
if (ALT) for (const k of kandidater) {
  const kat = paKategori(k);
  const c = cache[k.id];
  if (!c) continue;
  c.relevant = true;
  // Uten komité, statsråd eller departement og uten treff på nøkkelordene: utenriks når det handler om toppmøter og
  // andre land, ellers Kontroll, konstitusjon og valg (Stortinget, valg, partier og regjeringens organisering)
  if (!kat) { if (!taks.kategorier.some((x) => x.id === c.kategori) || c.temaer?.[0] === 'annet') { const ut = UTENRIKS_RX.test(`${k.tittel} ${k.data?.til || ''}`); c.kategori = ut ? 'utenriks' : 'kontroll'; c.temaer = [ut ? HOVEDTEMA.utenriks : 'partier']; } continue; }
  const egne = (c.temaer || []).filter((t) => kategoriAv[t] === kat);
  const forst = egne[0] || HOVEDTEMA[kat];
  // «Partier, valg og regjeringen» slår til på ord som «regjeringen» og «statsråden» i nesten alle spørsmål og saker,
  // så det brukes ikke som ekstra tema når elementet allerede har et eget politikkområde
  c.temaer = [forst, ...(c.temaer || []).filter((x) => x !== forst && x !== 'annet' && x !== 'partier')].slice(0, 3);
  c.kategori = kat;
}

// ---------- Bygg dashboard.json ----------
const elementer = kandidater
  .filter((k) => k.direkte || cache[k.id].relevant)
  .map((k) => {
    const c = cache[k.id];
    return rens({
      id: k.id, type: k.type, tittel: k.tittel, ...k.data, direkte: k.direkte || undefined,
      kategori: c.kategori, temaer: c.temaer, undertemaer: finnUndertemaer(k, c.temaer, regler), stikkord: c.stikkord, storEndring: c.storEndring || undefined,
      begrunnelse: c.begrunnelse, kilde: c.kilde,
    });
  })
  .sort((a, b) => String(b.dato).localeCompare(String(a.dato)));

// ---------- Komitéhistorikk (WA Helse, WA Maritim, WA Kritisk infrastruktur): verv med datoer og parti per periode ----------
// Gir komiteens sammensetning på en gitt dato, også i tidligere perioder. Bare komitéverv og parti lagres.
// Hver sektor har sin egen hurtiglagring (data/<sektor>/komitehistorikk.json), så bare nye personer hentes.
const MED_HISTORIKK = ['helse', 'maritim', 'kritisk'].includes(SEKTOR);
let komiteHistorikk = [], verv = {}, partiPer = {};
if (MED_HISTORIKK) {
  const histFil = DATA + 'komitehistorikk.json';
  const hist = await lesJson(histFil, {});
  try {
    const navn = await hentKomiteHistorikk([...representanter], hist, { sth, logg, aktive: new Set(dagens.map((p) => p.id)) });
    for (const [k, n] of Object.entries(navn)) komiteNavn[k] ??= n;
  } catch (e) { logg(`ADVARSEL: komitéhistorikk feilet (${e.message})`); }
  await writeFile(histFil, JSON.stringify(hist));
  komiteHistorikk = komiteVerv(hist, KOMITE);
  for (const [id, c] of Object.entries(hist)) {
    if (c.v?.length) verv[id] = c.v.map(({ k, v, f, t }) => rens({ k, v, f, t }));
    if (Object.keys(c.p || {}).length) partiPer[id] = c.p;
    if (c.r?.length) (verv[id] ??= []).push(...c.r.map(({ f, t }) => rens({ k: 'REGJ', v: 'Medlem av regjeringen', f, t })));
  }
}

// Ta kun med personer som er relevante (komité, aktive eller nevnt i data)
const nevnt = new Set([...komiteMedlemmer, ...komiteHistorikk.map((x) => x.p)]);
for (const e of elementer) for (const id of [e.fra, ...(e.forslagstillere || []), ...(e.saksordforere || [])]) if (id) nevnt.add(id);
const personerUt = Object.fromEntries(Object.entries(personer).filter(([id, p]) => nevnt.has(id) || p.aktiv));

// ---------- Voteringer (alle ferdigbehandlede saker i perioden) ----------
// Voteringene gjelder alle saker og hentes bare av helsekjøringen; de andre dashbordene leser samme cache.
const voteringFil = ROT + 'data/voteringer.json';
const voteringCache = await lesJson(voteringFil, {});
const helseSakId = new Map(elementer.filter((e) => e.type === 'sak').map((e) => [e.id.replace('sak-', ''), e]));
if (ER_HELSE) {
  try {
    // Alle saker i de to siste periodene (for enighetsmatrisen), men bare helsesakene i 2017–2021, og høyst 250 av dem per kjøring
    const ferdige = [...alleSaker.values()].filter((s) => s.behandlet);
    await hentVoteringer(ferdige.filter((s) => s.sesjon >= KI_FRA), voteringCache, { sth, logg });
    await hentVoteringer(ferdige.filter((s) => s.sesjon < KI_FRA && helseSakId.has(String(s.id))), voteringCache, { sth, logg, maksNye: 250 });
  } catch (e) {
    logg(`ADVARSEL: voteringer feilet (${e.message})`);
  }
  await writeFile(voteringFil, JSON.stringify(voteringCache));
}
const voteringSaker = {};
const voteringer = [];
for (const [sakId, { v }] of Object.entries(voteringCache)) {
  const sak = alleSaker.get(sakId);
  if (!sak || !v?.length) continue;
  const h = helseSakId.get(sakId);
  voteringSaker[sakId] = rens({ tittel: sak.tittel, sesjon: sak.sesjon, komite: sak.komite, helse: h ? true : undefined, kategori: h?.kategori || (ALT ? paKategori({ data: { komite: sak.komite } }) : undefined), temaer: h?.temaer });
  for (const x of v) voteringer.push(rens({ s: Number(sakId), id: x.id, t: x.tid, ty: x.type, tema: x.tema, p: x.p, v: x.vedtatt ? 1 : 0 }));
}
logg(`Voteringer: ${voteringer.length} personlige voteringer i ${Object.keys(voteringSaker).length} saker (${Object.values(voteringSaker).filter((s) => s.helse).length} helsesaker)`);

// ---------- Høringsinnspill og muntlige deltakere ----------
const innspillFil = DATA + 'innspill.json';
const innspill = await lesJson(innspillFil, {});
// WA Public Affairs tar med alle høringer, men bare et kort utdrag av hvert innspill (filen blir ellers for stor)
try {
  const n = await hentInnspill(elementer.filter((e) => e.type === 'horing'), innspill, { sth: sthRask, logg, utdrag: ALT ? 240 : 900 });
  logg(`Innspill: ${n} høringer oppdatert, ${Object.values(innspill).reduce((a, h) => a + h.innspill.length, 0)} skriftlige innspill totalt`);
} catch (e) {
  logg(`ADVARSEL: innspill feilet (${e.message})`);
}
await writeFile(innspillFil, JSON.stringify(innspill));

// ---------- Debatter i salen (referater) ----------
const debattFil = DATA + 'debatter.json';
const debatter = await lesJson(debattFil, {});
// WA Public Affairs: alle debatter, men uten tekst (bare hvem, når, type og lengde), for aktiviteten per representant
try {
  const n = await hentDebatter([...sesjoner].reverse(), debatter, ALT ? {
    sth, hent, logg, erHelse: () => true, erHelseSak: () => true, ministerRx: /./, maks: 0,
  } : {
    sth, hent, logg,
    erHelse: (tekst) => regler.helse.test(tekst || ''),
    erHelseSak: (id) => !!id && helseSakId.has(String(id)),
    ministerRx: S.ministerRx,
    // Nyeste sesjoner først; historikken fylles på over flere kjøringer så jobben ikke går ut på tid
    maksNye: 250,
  });
  // Tema per debattdel: fra saken hvis den finnes i dataene, ellers nøkkelord på tittel og første innlegg
  for (const ref of Object.values(debatter)) for (const d of ref.deler) {
    const sak = d.sakId ? helseSakId.get(String(d.sakId)) : null;
    if (sak) d.tittel = sak.tittel; // korttittelen er mer lesbar enn innstillingens fulle tittel
    else if (d.sakId && alleSaker.get(String(d.sakId))?.tittel) d.tittel = alleSaker.get(String(d.sakId)).tittel;
    const k = sak ? cache[sak.id] : regelKlassifiser({ tittel: d.tittel, ekstra: d.innlegg[0]?.tekst, type: 'sak' }, regler, kategoriAv);
    d.kategori = k?.kategori; d.temaer = k?.temaer;
    d.undertemaer = d.temaer ? finnUndertemaer({ tittel: d.tittel, ekstra: d.innlegg.slice(0, 3).map((i) => i.tekst).join(' ') }, d.temaer, regler) : undefined;
  }
  logg(`Debatter: ${n} nye referater, ${Object.values(debatter).reduce((a, r) => a + r.deler.length, 0)} relevante debatter/spørsmål totalt`);
} catch (e) {
  logg(`ADVARSEL: debatter feilet (${e.message})`);
}
await writeFile(debattFil, JSON.stringify(debatter));


// ---------- Etatene: leder, ansatte og logo fra Brønnøysund og nettstedene ----------
{
  const etatCfg = await lesJson(`${ROT}config/${ER_HELSE ? '' : SEKTOR + '/'}etater.json`, { etater: [] });
  const etatFil = DATA + 'etater.json';
  try { await writeFile(etatFil, JSON.stringify(await hentEtater(etatCfg.etater, { rot: ROT, logg, gammel: await lesJson(etatFil, {}) }))); }
  catch (e) { logg(`ADVARSEL: etater feilet (${e.message})`); }
  // WA Public Affairs: hele statsforvaltningen (Enhetsregisteret) og organisasjonskartene (Forvaltningsdatabasen).
  // Endres sjelden, så de hentes på nytt når filen er eldre enn en uke.
  if (ALT) {
    const gammel = async (f) => { const j = await lesJson(f, null); return !j?.oppdatert || Date.now() - new Date(j.oppdatert).getTime() > 6.5 * 86400000; };
    const sfFil = DATA + 'statsforvaltning.json';
    if (await gammel(sfFil)) {
      try { await writeFile(sfFil, JSON.stringify(await hentStatsforvaltning({ logg, departementer: etatCfg.etater, eiere: await lesJson(ROT + 'config/pa/statseierskap.json', {}) }))); }
      catch (e) { logg(`ADVARSEL: statsforvaltningen feilet (${e.message})`); }
    }
    // Logoer for statlige virksomheter (nettstedets ikon), lagret som public/logo/<orgnr>.<ext>. Inntil 120 nye forsøk per
    // kjøring; mislykkede forsøkes igjen etter 30 dager. Kartet orgnr → logo ligger i data/pa/etatslogoer.json.
    try {
      const sf = await lesJson(sfFil, { enheter: {} });
      const lgFil = DATA + 'etatslogoer.json';
      const lg = await lesJson(lgFil, { logo: {}, forsok: {} });
      const ko = Object.entries(sf.enheter || {}).filter(([o, e]) => e.w && !lg.logo[o] && !(lg.forsok[o] && Date.now() - Date.parse(lg.forsok[o]) < 30 * 864e5)).slice(0, 120);
      let nye = 0;
      for (let i = 0; i < ko.length; i += 6) {
        await Promise.all(ko.slice(i, i + 6).map(async ([o, e]) => {
          const l = await hentLogo({ nokkel: o, navn: e.n, domene: domeneFra(e.w) }, `${ROT}public/logo`, null).catch(() => null);
          if (l) { lg.logo[o] = l; delete lg.forsok[o]; nye++; } else lg.forsok[o] = new Date().toISOString();
        }));
      }
      await writeFile(lgFil, JSON.stringify(lg));
      logg(`Etatslogoer: ${nye} nye av ${ko.length} forsøkt, ${Object.keys(lg.logo).length} totalt`);
    } catch (e) { logg(`ADVARSEL: etatslogoer feilet (${e.message})`); }
    const fdbFil = DATA + 'forvaltningsdatabasen.json';
    if (await gammel(fdbFil)) {
      try {
        const r = await hentForvaltningsdatabasen({ departementer: etatCfg.etater, tidligere: await lesJson(fdbFil, {}), logg });
        if (Object.keys(r.departementer).length) await writeFile(fdbFil, JSON.stringify(r));
      } catch (e) { logg(`ADVARSEL: Forvaltningsdatabasen feilet (${e.message})`); }
    }
  }
}

// ---------- Nyhetsstrøm: helse (Dagens Medisin, Medwatch, HealthTalk, DMP, Sykehusinnkjøp, EMA) og fagmediene for maritim og kritisk ----------
// WA Public Affairs: bare saker om norsk politikk (se scripts/lib/politisk.mjs). Statsrådene fra forrige kjøring.
const REGJERING_NAVN = ALT ? ((await lesJson(DATA + 'dashboard.json', {})).hod?.personer || []).map((p) => p.navn) : [];
const paKlassifiser = ALT ? lagPaNyhetKlassifiser({ regler, kategoriAv, representanter: Object.values(personer).filter((p) => p.aktiv).map((p) => p.navn), regjering: REGJERING_NAVN }) : null;
const NYHETSKILDER_AKTIV = ER_HELSE ? NYHETSKILDER : KILDER_PER_SEKTOR[SEKTOR] || [];
let nyhetStatus = {};
{
const nyhetFil = DATA + 'nyheter.json';
const nyheter = await lesJson(nyhetFil, {});
try {
  nyhetStatus = await hentNyheter(nyheter, {
    logg,
    kilder: NYHETSKILDER_AKTIV,
    ...(ER_HELSE ? {} : ALT ? { dager: 45, maksPerKilde: 150 } : { dager: 120, maksPerKilde: 120 }),
    klassifiser: ALT ? paKlassifiser : (a) => {
      const k = regelKlassifiser({ tittel: a.t, ekstra: a.i, type: 'nyhet' }, regler, kategoriAv);
      const und = k.temaer[0] !== 'annet' ? finnUndertemaer({ tittel: a.t, ekstra: a.i }, k.temaer, regler) : [];
      return { kat: k.kategori, tem: k.temaer, und: und.length ? und : undefined, se: k.storEndring || undefined };
    },
  });
} catch (e) { logg(`ADVARSEL: nyheter feilet (${e.message})`); }
await writeFile(nyhetFil, JSON.stringify(nyheter));
}

// Access og Marked (Brønnøysund og studier) gjelder bare WA Helse.
if (ER_HELSE) {
// ---------- Access: EMA, Bestillerforum, Beslutningsforum ----------
const accessFil = DATA + 'access.json';
const access = await lesJson(accessFil, {});
try {
  const nm = await hentNyeMetoder(access, { fra: '2023-01-01', logg });
  Object.assign(access, nm);
} catch (e) { logg(`ADVARSEL: Nye metoder feilet (${e.message})`); }
try {
  const fra = new Date(Date.now() - 730 * 86400000).toISOString().slice(0, 10);
  const ema = await hentEma({ fra });
  access.ema = ema.hendelser;
  access.emaRegister = ema.register;
  logg(`Access: EMA ${access.ema.length} hendelser siden ${fra}`);
} catch (e) { logg(`ADVARSEL: EMA feilet (${e.message})`); }
try {
  const plan = await hentMoteplan();
  if (plan.beslutningsforum.length) access.moteplan = plan;
  logg(`Access: møteplan med ${plan.beslutningsforum.length} datoer for Beslutningsforum`);
} catch (e) { logg(`ADVARSEL: møteplan feilet (${e.message})`); }
try {
  const bla = await hentBlaresept({ logg });
  if (bla.status.length || bla.vurderinger.length) access.blaresept = bla;
} catch (e) { logg(`ADVARSEL: blå resept fra DMP feilet (${e.message})`); }
byggMetoder(access);
access.oppdatert = new Date().toISOString();
access.kilder = { nyheter: nyhetStatus };
await writeFile(accessFil, JSON.stringify(access));

// ---------- Marked: selskaper (Brønnøysund), logoer og fase 3-studier (ClinicalTrials.gov) ----------
const markedFil = DATA + 'marked.json';
const markedGammel = await lesJson(markedFil, { selskaper: [] });
try {
  const cfgSelskaper = await lesJson(ROT + 'config/selskaper.json', { sektorer: [] });
  const cache = Object.fromEntries((markedGammel.selskaper || []).map((s) => [s.nokkel || s.orgnr, s]));
  const selskaper = await hentSelskaper(cfgSelskaper, cache, { rot: ROT, logg });
  await writeFile(markedFil, JSON.stringify({
    oppdatert: new Date().toISOString(),
    sektorer: cfgSelskaper.sektorer.map(({ id, navn, kategori }) => ({ id, navn, kategori })),
    selskaper,
  }));
} catch (e) { logg(`ADVARSEL: selskaper feilet (${e.message})`); }
}

// ---------- Marked for maritim og kritisk: tall fra Brønnøysund for selskapene i config/<sektor>/selskaper.json ----------
if (!ER_HELSE && !ALT) {
  const markedFil = DATA + 'marked.json';
  try {
    const cfg = await lesJson(ROT + 'config/' + SEKTOR + '/selskaper.json', { kategorier: [], selskaper: [] });
    const gammel = await lesJson(markedFil, { selskaper: [] });
    const cache = Object.fromEntries((gammel.selskaper || []).map((s) => [s.orgnr, s]));
    const med = cfg.selskaper.filter((s) => s.orgnr);
    const hentet = await hentSelskaper({ sektorer: [{ id: '', selskaper: med }] }, cache, { rot: ROT, logg, lmiLogoer: false, nokkel: (s) => s.orgnr });
    const FELT = ['id', 'orgnr', 'offisieltNavn', 'ansatte', 'form', 'bransje', 'kommune', 'stiftet', 'hjemmeside', 'slettet', 'ledelse', 'regnskap', 'omsetningNok', 'logo'];
    const selskaper = hentet.map((x) => Object.fromEntries(FELT.filter((f) => x[f] != null).map((f) => [f, x[f]])));
    await writeFile(markedFil, JSON.stringify({ oppdatert: new Date().toISOString(), selskaper }));
  } catch (e) { logg(`ADVARSEL: selskaper feilet (${e.message})`); }
}

// ---------- Tidlige signaler (WA Maritim): direktorater, postjournaler, EU, IMO og internasjonale fagmedier ----------
if (existsSync(`${ROT}config/${SEKTOR}/tidlige-signaler.json`)) {
  try {
    const cfg = JSON.parse(await readFile(`${ROT}config/${SEKTOR}/tidlige-signaler.json`, 'utf8'));
    const taks = JSON.parse(await readFile(ROT + S.taksonomi, 'utf8'));
    const fil = DATA + 'signaler.json';
    const ts = await hentTidligeSignaler({ cfg, sektorord: taks.sektorord || [], gammel: await lesJson(fil, null), logg });
    for (const k of ts.kilder) if (k.feil) logg(`ADVARSEL: tidlige signaler, ${k.navn} feilet`);
    await writeFile(fil, JSON.stringify(ts));
  } catch (e) { logg(`ADVARSEL: tidlige signaler feilet (${e.message})`); }
}

// ---------- Anbud (WA Kritisk infrastruktur og WA Maritim): kommunikasjon og rådgivning fra offentlige oppdragsgivere ----------
// Feltet «ki» er sektortreffet: kritisk infrastruktur i WA Kritisk, maritimt i WA Maritim.
if (SEKTOR === 'kritisk' || SEKTOR === 'maritim') {
  try {
    const ted = await hentAnbud({ logg });
    if (process.env.DOFFIN_API_KEY) {
      try {
        // Kunngjøringer over terskelverdi ligger i begge; behold Doffin-versjonen (norsk tekst) når tittel og oppdragsgiver er like
        const doffin = await hentDoffin({ nokkel: process.env.DOFFIN_API_KEY, logg });
        const nok = (a) => `${a.tittel} ${a.oppdragsgiver[0] || ''}`.toLowerCase().replace(/[^a-zæøå0-9]+/g, ' ').trim();
        const har = new Set(doffin.map(nok));
        ted.anbud = [...doffin, ...ted.anbud.filter((a) => !har.has(nok(a)))].sort((a, b) => (b.publisert || '').localeCompare(a.publisert || ''));
        ted.kilde = 'Doffin og TED';
      } catch (e) { logg(`ADVARSEL: Doffin feilet (${e.message})`); }
    } else logg('Anbud: DOFFIN_API_KEY mangler, bruker bare TED');
    if (SEKTOR === 'maritim') ted.anbud = ted.anbud.map(({ ki: _k, maritim, ...a }) => ({ ...a, ki: maritim })).filter((a) => a.ki);
    else ted.anbud = ted.anbud.map(({ maritim: _m, ...a }) => a);
    await writeFile(DATA + 'anbud.json', JSON.stringify(ted));
  }
  catch (e) { logg(`ADVARSEL: anbud feilet (${e.message})`); }
}

// ---------- Kalender: frister for åpne helsesaker og dagsorden i salen ----------
const HENDELSE = { SENDT: 'sendt', HOERFRIST: 'horingsfrist', HOER: 'horing', AVGFRIST: 'avgivelsesfrist', AVGITT: 'avgitt' };
const norskDato = (s) => { const m = /^(\d\d)\.(\d\d)\.(\d{4})/.exec(s || ''); return m && m[3] !== '0001' ? `${m[3]}-${m[2]}-${m[1]}` : null; };
for (const e of elementer.filter((x) => x.type === 'sak' && ['Til behandling', 'Varslet'].includes(x.status))) {
  try {
    const sak = await sth(`sak?sakid=${e.id.replace('sak-', '')}`);
    const frister = {};
    for (const steg of sak.saksgang?.saksgang_steg_liste || []) for (const h of steg.saksgang_hendelse_liste || []) {
      const d = norskDato(h.dato);
      if (d && HENDELSE[h.id]) frister[HENDELSE[h.id]] = d;
    }
    if (Object.keys(frister).length) e.frister = frister;
  } catch (err) { logg(`Kalender: hopper over ${e.id} (${err.message})`); }
}
const salen = [];
try {
  const moter = (await sth(`moter?sesjonid=${innevaerende}`)).moter_liste || [];
  const igaar = Date.now() - 2 * 86400000;
  for (const m of moter.filter((x) => x.id > 0 && Number(/\((\d+)/.exec(x.mote_dato_tid)?.[1]) > igaar)) {
    const dag = await sth(`dagsorden?moteid=${m.id}`);
    for (const d of dag.dagsordensak_liste || []) {
      const tekst = String(d.dagsordensak_tekst || '').replace(/\s+/g, ' ').trim();
      const helse = ALT || (d.sak_id > 0 && helseSakId.has(String(d.sak_id))) || d.komite_id === KOMITE || regler.helse.test(tekst);
      if (!helse) continue;
      salen.push(rens({ dato: dato(m.mote_dato_tid), sakId: d.sak_id > 0 ? d.sak_id : undefined, tekst: tekst.slice(0, 300), henvisning: d.dagsordensak_henvisning !== 'None' ? d.dagsordensak_henvisning : undefined, komite: d.komite_id !== 'None' ? d.komite_id : undefined, nr: d.dagsordensak_nummer }));
    }
  }
  logg(`Kalender: ${elementer.filter((e) => e.frister).length} saker med frister, ${salen.length} helsesaker på dagsorden i salen`);
} catch (err) { logg(`ADVARSEL: dagsorden feilet (${err.message})`); }
const overvaking = ER_HELSE ? await lesJson(ROT + 'config/overvaking.json', { lister: [] }) : { lister: [] };

const roller = ER_HELSE ? await lesJson(ROT + 'config/komite-roller.json', {}) : {};
const hod = S.ledelse ? await lesJson(ROT + S.ledelse, { personer: [] }) : { personer: [] };
if (ALT) {
  try {
    hod.personer = await hentRegjeringen(sth);
    hod.kilde = 'https://www.regjeringen.no/no/om-regjeringa/noverande/regjeringen-store/id2877247/';
    hod.sistKontrollert = new Date().toISOString().slice(0, 10);
  } catch (e) { logg(`ADVARSEL: regjeringen fra Stortinget feilet (${e.message})`); }
  try {
    const depNavn = Object.fromEntries((await lesJson(ROT + 'config/pa/etater.json', { etater: [] })).etater.filter((e) => e.rss).map((e) => [e.rss, e.navn.replace(/\s*\(.*\)\s*/, '').trim()]));
    const regjering = kandidater.filter((k) => k.type === 'regjering').map((k) => ({ tittel: k.tittel, beskrivelse: k.data.beskrivelse, dep: k.data.dep, dato: k.data.dato }));
    hod.personer.push(...(await hentStatssekretarer({ regjering, depNavn, logg })).filter((x) => !hod.personer.some((p) => p.navn === x.navn)));
  } catch (e) { logg(`ADVARSEL: statssekretærer feilet (${e.message})`); }
  // Manuelt kontrollert liste over hele den politiske ledelsen (regjeringen.no) går foran det automatiske
  const kontrollert = SEKTOR === 'pa' ? await lesJson(ROT + 'config/pa/politisk-ledelse.json', null) : null;
  if (kontrollert?.personer?.length) {
    const like = (a, b) => a === b || (a.split(' ')[0] === b.split(' ')[0] && a.split(' ').pop() === b.split(' ').pop());
    const før = hod.personer;
    hod.personer = kontrollert.personer.map((k, i) => {
      const f = før.find((x) => like(x.navn, k.navn) || (x.statsraad && k.statsraad && x.rolle === k.rolle));
      return { ...(f ? { id: f.id, bilde: f.bilde } : {}), ...k, sortering: f?.sortering ?? 100 + i, kilde: 'regjeringen.no' };
    });
    hod.kilde = kontrollert.kilde; hod.sistKontrollert = kontrollert.kontrollert;
    const nye = kontrollert.personer.filter((k) => !før.some((x) => like(x.navn, k.navn))).length;
    logg(`Politisk ledelse: ${hod.personer.length} fra kontrollert liste (${hod.personer.filter((p) => p.statsraad).length} statsråder), ${nye} manglet i automatisk henting`);
  }
}
if (!ER_HELSE) await hentLedelseBilder(hod, personer, { rot: ROT, logg });
// Ta bare med bilder som faktisk finnes i public/hod/ (helse) eller public/ledelse/
for (const p of hod.personer) if (p.bilde && !existsSync(`${ROT}public/${S.bilder}/${p.bilde}`)) delete p.bilde;
// ---------- WA Public Affairs: målinger, lokalpolitikk og statsregnskapet ----------
const eldreEnn = (g, dager) => !g?.oppdatert || Date.now() - new Date(g.oppdatert).getTime() > dager * 864e5;
if (ALT) {
  for (const [fil, fn] of [
    ['malinger.json', async () => hentMalinger({ logg, rot: ROT, gammel: await lesJson(DATA + 'malinger.json', {}) })],
    ['lokal.json', () => hentLokal({ rot: ROT, logg, data: DATA })],
    ['statsregnskap.json', () => hentStatsregnskap({ logg })],
    ['okonomi.json', async () => hentOkonomi({ logg, gammel: await lesJson(DATA + 'okonomi.json', {}) })],
    ['velgerssb.json', async () => hentVelgerSsb({ logg, gammel: await lesJson(DATA + 'velgerssb.json', {}) })],
    ['nokkeltall.json', async () => hentNokkeltall({ logg, gammel: await lesJson(DATA + 'nokkeltall.json', {}) })],
    // DFØ oppdaterer månedlig og Lovdata når Stortinget vedtar; begge er store nedlastinger, så de hentes sjeldnere
    ['budsjettposter.json', async () => { const g = await lesJson(DATA + 'budsjettposter.json', {}); return eldreEnn(g, 2) ? hentBudsjett({ logg, gulbok: lesGulbok() }) : g; }],
    ['skatt.json', async () => { const g = await lesJson(DATA + 'skatt.json', {}); return eldreEnn(g, 7) ? hentSkatt({ logg, gammel: g }) : g; }],
  ]) {
    try { await writeFile(DATA + fil, JSON.stringify(await fn())); }
    catch (e) { logg(`ADVARSEL: ${fil} feilet (${e.message})`); }
  }
}
if (ALT) {
  try {
    const st = await hentStortinget({
      sth, logg, personer, alleSesjoner: sesjonData.sesjoner_liste.map((x) => x.id), innevaerende,
      katFor: (d) => paKategori({ data: d }), gammel: await lesJson(DATA + 'stortinget.json', {}),
      ekstra: hod.personer.filter((p) => p.statsraad && p.id).map((p) => p.id),
    });
    await writeFile(DATA + 'stortinget.json', JSON.stringify(st));
  } catch (e) { logg(`ADVARSEL: stortinget.json feilet (${e.message})`); }
}
const ut = {
  meta: {
    sektor: SEKTOR, oppdatert: new Date().toISOString(), sesjoner, innevaerende, periode: PERIODE, perioder: ALT ? PERIODER.slice(-1) : PERIODER,
    ki: kiStatus, kiAndel: elementer.length ? elementer.filter((e) => e.kilde === 'ki').length / elementer.length : 0,
    antall: Object.fromEntries(['skriftlig', 'muntlig', 'interpellasjon', 'sak', 'horing', 'regjering'].map((t) => [t, elementer.filter((e) => e.type === t).length])),
  },
  taksonomi: { kategorier: taks.kategorier, temaer: taks.temaer.map(({ id, navn, kategori, komite, undertemaer }) => rens({ id, navn, kategori, komite, undertemaer: (undertemaer || []).map(({ id, navn }) => ({ id, navn })) })).concat({ id: 'annet', navn: 'Annet', kategori: 'regulering' }) },
  komite: { id: KOMITE, navn: komiteNavn[KOMITE], medlemmer: komiteMedlemmer, roller: roller.roller || {} },
  komiteNavn,
  ...(MED_HISTORIKK ? {
    komiteHistorikk,
    // Verv og parti per periode bare for personene som er med i dataene
    verv: Object.fromEntries(Object.entries(verv).filter(([id]) => personerUt[id])),
    partiPer: Object.fromEntries(Object.entries(partiPer).filter(([id]) => personerUt[id])),
    statsrader: Object.values(statsrader).sort((a, b) => (a.fra || '').localeCompare(b.fra || '')),
  } : {}),
  voteringSaker,
  voteringer,
  kalender: { salen },
  overvaking: overvaking.lister,
  nyhetskilder: NYHETSKILDER_AKTIV.map(({ id, navn, type, gruppe }) => rens({ id, navn, type, gruppe, status: nyhetStatus[id] })),
  hod: { personer: hod.personer, kilde: hod.kilde, sistKontrollert: hod.sistKontrollert },
  personer: personerUt,
  elementer,
};
if (ALT && ut.elementer) logg(`Samme prosess, samme politikkområde: ${rettProsessKategori(ut.elementer)} stortingssaker rettet`);
await writeFile(DATA + 'dashboard.json', JSON.stringify(ut));
if (ALT) {
  // Sist oppdatert per datafil. Alderen regnes ut når siden vises, så en innhenting som har stoppet blir også synlig.
  const kilder = {};
  for (const f of DATAKILDER) {
    const j = await lesJson(DATA + f.fil, null); if (!j) continue;
    kilder[f.fil] = { oppdatert: j.oppdatert || j.meta?.oppdatert, ...(j.kjoring ? { kjoring: j.kjoring } : {}) };
  }
  await writeFile(DATA + 'datastatus.json', JSON.stringify({ kjort: new Date().toISOString(), advarsler: ADVARSLER, kilder }, null, 1));
}
logg(`Ferdig: ${elementer.length} elementer`, ut.meta.antall, `KI: ${kiStatus}`);
