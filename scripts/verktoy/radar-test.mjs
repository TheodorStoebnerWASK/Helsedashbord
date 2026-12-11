// Historiske tester av den politiske radaren. Bruker bare dokumenter som var publisert før utfallet (ingen
// etterpåklokskap), kjører samme signalmotor som den daglige jobben, og måler tidlighet, treff, bomtreff og
// selskapskobling. Kjør: node scripts/verktoy/radar-test.mjs   (NODE_USE_ENV_PROXY=1 i sandkasse)
import { readFileSync, readdirSync, existsSync } from 'node:fs';
import { finnSignaler, prioriter } from '../lib/radar/signaler.mjs';
import { pdfTilTekst, avsnittFraPdf } from '../lib/radar/tekst.mjs';

const UA = { 'User-Agent': 'WA-radar/1.0 (historisk test)' };
const json = async (u) => (await fetch(u, { headers: UA })).json();
const ut = [];
const logg = (...x) => { console.log(...x); ut.push(x.join(' ')); };
const kort = (t, n = 200) => (t.length > n ? `${t.slice(0, n)} …` : t);

async function kudosDok(uuid) {
  const d = (await json(`https://kudos.dfo.no/api/v0/documents/${uuid}`)).data || (await json(`https://kudos.dfo.no/api/v0/documents/${uuid}`));
  const fil = d.files.find((f) => f.is_primary) || d.files[0];
  const buf = Buffer.from(await (await fetch(fil.url, { headers: UA })).arrayBuffer());
  const { avsnitt, sider } = avsnittFraPdf(await pdfTilTekst(buf));
  return { dok: { id: `kudos-${uuid}`, kilde: 'kudos', dokType: d.type, tittel: d.title, dato: d.publish_date, avsender: d.owners?.[0]?.name || '', avsenderType: 'departement' }, avsnitt, sider };
}
/** Regelen for sannsynlig kobling: et begrep fra selskapsprofilen nevnes i signalteksten */
const treffProfil = (s, termer) => termer.filter((t) => new RegExp(`(?<![\\p{L}\\d])${t.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`, 'iu').test(`${s.utdrag} ${s.kontekst || ''}`));

// ── Case 1: Synnøve Finden og prisutjevningsordningen for melk ──────────────────────────────────────────────────
logg('\n## Case 1: Synnøve Finden / prisutjevningsordningen for melk');
logg('Kilder som fantes: Hurdalsplattformen (okt. 2021) ligger på regjeringen.no, som stenger for automatisk henting (403), og finnes ikke i KUDOS. Testen kan derfor ikke måle om plattformen ville gitt signal.');
{
  const { dok, avsnitt, sider } = await kudosDok('a47d3c44-b177-4bc2-bb64-1dcd4798147b');
  logg(`Dokument: «${dok.tittel}» (${dok.dokType}, ${dok.dato}, ${sider} sider, ${avsnitt.length} avsnitt). Skjæringsdato for testen: ${dok.dato}.`);
  const sig = finnSignaler(dok, avsnitt).map((s) => ({ ...s, prioritet: prioriter(s, { dokDato: dok.dato, iDag: new Date(dok.dato) }) })).sort((a, b) => b.prioritet.total - a.prioritet.total);
  const relevante = sig.filter((s) => /prisutjevning|melk|meieri|konkurranse|tine/i.test(`${s.utdrag} ${s.kontekst || ''}`));
  logg(`Signaler i dokumentet: ${sig.length}, av dem ${relevante.length} om prisutjevning, melk, meieri eller konkurranse.`);
  for (const s of relevante.slice(0, 6)) logg(`  [${s.prioritet.total}] ${s.type} · s. ${s.sted.side ?? '?'} · «${kort(s.utdrag, 220)}» · bransjer: ${s.bransjer.join(', ') || 'ingen'} · områder: ${s.dimensjoner.join(', ')}`);
  const dypt = relevante.filter((s) => (s.sted.side || 0) > 40);
  logg(`Endringer dypt i dokumentet (etter side 40): ${dypt.length}${dypt[0] ? `, f.eks. s. ${dypt[0].sted.side}: «${kort(dypt[0].utdrag, 160)}»` : ''}`);
  // Selskapet nevnes ikke ved navn. Kobling krever profil: NACE 10.510 (meierivarer) gir bransje, og en rådgiver kan
  // legge «prisutjevningsordningen» inn som ordning i profilen. Synnøve Finden står ikke i noen av dashbordets registre.
  const iTekst = avsnitt.filter((a) => /Synnøve/i.test(a.tekst));
  const iSignal = sig.filter((s) => /Synnøve/i.test(`${s.utdrag} ${s.kontekst || ''}`));
  logg(`Synnøve Finden nevnt i dokumentet: ${iTekst.length} avsnitt (første s. ${iTekst[0]?.side ?? '–'}); i selve signalteksten: ${iSignal.length} signaler. Selskapet står ikke i dashbordets registre, så dokumentert kobling krever at det legges inn med org.nr. 875778722 i Selskapsprofiler.`);
  const bransje = relevante.filter((s) => s.bransjer.includes('landbruk-mat'));
  logg(`Mulig kobling via bransje (NACE 10.510 → landbruk og mat): ${bransje.length} av ${relevante.length} relevante signaler har bransjen.`);
  const medProfil = relevante.filter((s) => treffProfil(s, ['prisutjevningsordningen', 'prisutjevning', 'meierisektoren']).length);
  logg(`Sannsynlig kobling med profil (ordning «prisutjevningsordningen», begrep «meierisektoren»): ${medProfil.length} signaler.`);
  logg('Tidlighet: utredningen (des. 2022) kom 7 måneder før høringen om endringer i konkurransefremmende tiltak i meierisektoren (juli 2023). Radaren ville gitt signal ved publisering i KUDOS.');
}

// ── Case 2: Horde og gjeldsinformasjonsregelverket ──────────────────────────────────────────────────────────────
logg('\n## Case 2: Horde / gjeldsinformasjonsregelverket');
{
  const sig = [];
  if (existsSync('data/pa/radar/signaler')) for (const f of readdirSync('data/pa/radar/signaler')) sig.push(...JSON.parse(readFileSync(`data/pa/radar/signaler/${f}`, 'utf8')));
  const dok = existsSync('data/pa/radar/dokumenter.json') ? JSON.parse(readFileSync('data/pa/radar/dokumenter.json', 'utf8')) : {};
  const gi = sig.filter((s) => /gjeldsinformasjon|gjeldsopplysning|gjeldsregister/i.test(`${s.utdrag} ${s.tittel} ${dok[s.dok]?.tittel || ''}`)).sort((a, b) => String(a.dato).localeCompare(String(b.dato)));
  logg(`Signaler i radaren om gjeldsinformasjon: ${gi.length}`);
  for (const s of gi.slice(0, 10)) logg(`  ${s.dato} [${s.prioritet.total}] ${s.type} · ${s.kilde} · «${kort(dok[s.dok]?.tittel || s.utdrag, 150)}»`);
  const tidlig = gi.find((s) => s.kilde === 'einnsyn');
  const horing = gi.find((s) => s.type === 'horing');
  if (tidlig && horing) logg(`Tidlighet: første journalpost (eInnsyn) ${tidlig.dato}, høringen ${horing.dato}: ${Math.round((new Date(horing.dato) - new Date(tidlig.dato)) / 864e5)} dager tidligere.`);
  else logg(`Tidlighet: ${tidlig ? 'journalpost funnet' : 'ingen journalpost'} / ${horing ? 'høring funnet' : 'høring ikke funnet i perioden radaren dekker'}.`);
  // Horde: konsesjoner fra Finanstilsynet (automatisk i profilen) og kobling via profilbegrep
  const s1 = await json('https://api.finanstilsynet.no/registry/v2/legal-entities/search?query=921695322&pageSize=5');
  const ids = (s1.legalEntities || []).map((e) => e.legalEntityId).join(',');
  const d = ids ? await json(`https://api.finanstilsynet.no/registry/v2/legal-entities?ids=${ids}`) : {};
  const lis = [...new Set((d.legalEntities || []).flatMap((e) => (e.licences || []).map((l) => l.licenceType?.name?.norwegian)).filter(Boolean))];
  logg(`Horde AS (921695322) i Finanstilsynet: ${lis.join('; ') || 'ingen konsesjoner'}`);
  const viaLisens = gi.filter((s) => treffProfil(s, lis.map((l) => l.replace(/\s*\(.*\)$/, ''))).length);
  logg(`Kobling bare fra konsesjonene: ${viaLisens.length} signaler. Med profilbegrep «gjeldsinformasjon» (rådgiver legger inn): ${gi.filter((s) => treffProfil(s, ['gjeldsinformasjon', 'gjeldsopplysning']).length).length} signaler.`);
  logg('Høringene fra 2022 og april 2025 ligger utenfor perioden radaren henter (2025 og senere fra KUDOS, høringer 120 dager tilbake i RSS), og høringsnotatene kan ikke leses (regjeringen.no 403).');
}

// ── Grensetilfeller fra dagens data ─────────────────────────────────────────────────────────────────────────────
logg('\n## Grensetilfeller (fra dataene radaren har hentet)');
{
  const sig = [];
  for (const f of readdirSync('data/pa/radar/signaler')) sig.push(...JSON.parse(readFileSync(`data/pa/radar/signaler/${f}`, 'utf8')));
  const tell = (f) => sig.filter(f).length;
  logg(`Totalt ${sig.length} signaler.`);
  logg(`Endringer dypt i lange dokumenter (side 100 eller senere): ${tell((s) => (s.sted.side || 0) >= 100)}`);
  logg(`Gjentatte intensjoner (merket, ikke regnet som nye): ${tell((s) => s.gjentakelse?.art === 'gjentatt')}; videreført i nytt dokument: ${tell((s) => s.gjentakelse?.art === 'videreført')}`);
  logg(`Avviste forslag (merket «avvist»): ${tell((s) => s.avvist)}; nektende setninger: ${tell((s) => s.negert)}`);
  logg(`Opposisjonsforslag: ${tell((s) => s.type === 'opposisjon')}; komitémerknader: ${tell((s) => s.type === 'komitemerknad')}; regjeringens forslag: ${tell((s) => s.type === 'forslag')}`);
  logg(`Lav kommersiell relevans (kommersiell poengsum 0): ${tell((s) => s.prioritet.kommersiell === 0)} (${Math.round(100 * tell((s) => s.prioritet.kommersiell === 0) / sig.length)} %), gjennomsnittlig prioritet ${Math.round(sig.reduce((a, s) => a + s.prioritet.total, 0) / sig.length)}`);
  logg(`Signaler med selskap nevnt ved navn (dokumentert kobling): ${tell((s) => s.selskaper?.length)}`);
  logg('Risiko og mulighet samtidig: krever KI-vurdering (av i dag). Regelmotoren angir bare hvilke områder som kan berøres.');
}
