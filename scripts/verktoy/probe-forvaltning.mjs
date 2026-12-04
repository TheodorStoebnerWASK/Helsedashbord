// Sjekker hvilke offisielle kilder om statsforvaltningen som svarer fra CI: Forvaltningsdatabasen (Sikt),
// DFØ og en høringsside på regjeringen.no (frist og status). Bare lesing, vanlig klientnavn, ingen omgåelse.
const UA = { 'User-Agent': 'WA-PublicAffairs-dashbord (statistikk; kontakt via GitHub)' };
const URLER = [
  'https://forvaltningsdatabasen.sikt.no/',
  'https://forvaltningsdatabasen.sikt.no/api/',
  'https://forvaltningsdatabasen.sikt.no/data/',
  'https://api.forvaltningsdatabasen.sikt.no/',
  'https://www.dfo.no/statlige-virksomheter',
  'https://data.norge.no/api/search/datasets?q=forvaltningsdatabasen',
  'https://www.regjeringen.no/no/dokumenter/horing-forslag-til-endring-i-forskrift-om-forenklet-forelegg-i-vegtrafikk-saker-oppjustering-av-botesatser-lavere-botesatser-for-mindrearige-mv/id3195829/',
  'https://www.regjeringen.no/no/dep/hod/org/id416/',
];
const LISTE = process.argv[2] ? process.argv[2].split(' ').filter(Boolean) : URLER;
for (const u of LISTE) {
  try {
    const r = await fetch(u, { headers: UA, redirect: 'follow' });
    const t = await r.text();
    const lenker = [...t.matchAll(/href="([^"]+)"/g)].map((m) => m[1]).filter((h) => /api|data|csv|json|xlsx|nedlast|download|frist|status|eksport/i.test(h)).slice(0, 40);
    const frist = [...t.matchAll(/(Høringsfrist|Høyringsfrist|Status)[^<]{0,20}<[^>]*>[^<]{0,80}/gi)].map((m) => m[0].replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ')).slice(0, 6);
    console.log(`\n### ${u}\n${r.status} ${r.headers.get('content-type')} ${t.length} tegn`);
    console.log(t.replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/g, '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').slice(0, Number(process.env.LENGDE || 700)));
    if (lenker.length) console.log('lenker:', lenker.join(' '));
    if (frist.length) console.log('frist/status:', frist.join(' | '));
  } catch (e) { console.log(`\n### ${u}\nFEIL ${e.message}`); }
}
