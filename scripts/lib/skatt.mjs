// WA Public Affairs: vedtatte skatte- og avgiftssatser fra Stortingets årlige vedtak (Norsk Lovtidend avd. I),
// hentet fra Lovdatas åpne data (api.lovdata.no/v1/publicData, NLOD 2.0). Hvert tall lagres med vedtaket det
// kommer fra og lenke til Lovdata. Tall som ikke kan leses sikkert, utelates (ingen anslag).
import { execFileSync } from 'node:child_process';
import { mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync, existsSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };
const FRA = 2013;

const rens = (x) => x.replace(/<[^>]*>/g, ' ').replace(/&#xa0;|&nbsp;| /g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&#x([0-9a-f]+);/gi, (_, h) => String.fromCodePoint(parseInt(h, 16))).replace(/\s+/g, ' ');
const tall = (s) => (s == null ? null : Number(String(s).replace(/[\s.]/g, '').replace(',', '.')));
const pst = (re, x) => { const m = re.exec(x); return m ? tall(m[1]) : null; };
/** Teksten fra en paragrafoverskrift til neste paragraf på samme nivå. */
function del(x, start, maks = 2500) {
  const i = x.search(start);
  if (i < 0) return '';
  const rest = x.slice(i, i + maks);
  const j = rest.slice(10).search(/§ \d+-\d+ ?[A-Z]?\s?\. [A-ZÆØÅ]/);
  return j > 0 ? rest.slice(0, j + 10) : rest;
}

function lesSkattevedtak(x) {
  const r = {};
  // Selskapsskatt (= skattesatsen på alminnelig inntekt)
  r.selskap = pst(/Selskaper og innretninger[^§]{0,300}?skatt til staten med ([\d,]+) pst/i, x) ?? pst(/svarer skatt til staten med ([\d,]+) pst\. av inntekten/i, x);
  r.finansskattSelskap = pst(/finansskatt på lønn[^§]{0,200}?skatt til staten med ([\d,]+) pst/i, x);
  // Formuesskatt
  const f1 = del(x, /§ 2-1 ?\. ?Formuesskatt til staten/i);
  r.formueStat = pst(/Satsen skal være ([\d,]+) pst/i, f1) ?? pst(/formuesskatt til staten med ([\d,]+) pst/i, f1);
  r.formueBunnfradrag = pst(/overstiger ([\d ]+) kroner/i, f1);
  const t2 = /og ([\d,]+) pst\. for den del(?:en)? av formuen som overstiger ([\d ]+) kroner/i.exec(f1);
  if (t2) { r.formueStat2 = tall(t2[1]); r.formueTrinn2 = tall(t2[2]); }
  const f3 = del(x, /§ 2-3 ?\. ?Formuesskatt til kommunene/i);
  r.formueKommune = pst(/maksimum ([\d,]+) pst/i, f3) ?? pst(/kommunene skal være ([\d,]+) pst/i, f3) ?? pst(/([\d,]+) pst/i, f3.replace(/^[^.]*fradrag[^.]*\./i, ''));
  // Trinnskatt (fra 2016) / toppskatt (før)
  const ts = del(x, /§ 3-1 ?\. ?(Trinnskatt|Toppskatt)/i, 1800);
  const trinn = []; let forrige = -1;
  for (const m of ts.matchAll(/([\d,]+) pst\.? (?:for|av) den del(?:en)? av (?:person)?inntekten som overstiger ([\d ]+) kroner/gi)) {
    const g = tall(m[2]); if (g <= forrige) break; forrige = g; trinn.push({ sats: tall(m[1]), fra: g });
  }
  if (trinn.length) r.trinnskatt = trinn;
  // Kommune- og fylkesskatt (maksimale skattører)
  const k = del(x, /§ 3-8 ?\. ?Inntektsskatt til kommunene/i, 900) || x;
  r.skattoreKommune = pst(/kommunale inntektsskattøren[^.]{0,120}?maksimum ([\d,]+) pst/i, k);
  r.skattoreFylke = pst(/fylkeskommunale inntektsskattøren[^.]{0,120}?maksimum ([\d,]+) pst/i, k);
  r.fellesskatt = pst(/For personlig skattepliktig(?:e)? og dødsbo ellers:? ([\d,]+) pst/i, x);
  // Grunnrente og petroleum
  r.grunnrenteVannkraft = pst(/grunnrenteinntekt i vannkraft[^§]{0,250}?med ([\d,]+) pst/i, x) ?? pst(/grunnrenteskatt[^§]{0,250}?vannkraft[^§]{0,100}?med ([\d,]+) pst/i, x);
  r.grunnrenteVind = pst(/vindkraftanlegg[^§]{0,150}?grunnrenteskatt til staten med ([\d,]+) pst/i, x);
  r.grunnrenteHavbruk = pst(/grunnrenteinntekt i havbruk[^§]{0,250}?med ([\d,]+) pst/i, x);
  r.petroleumSaerskatt = pst(/særskatt med ([\d,]+) pst/i, x);
  // Utbytte (oppjusteringsfaktor for aksjeinntekter, fra 2016)
  r.oppjustering = pst(/oppjuster\w*[^§]{0,250}?(?:faktor(?:en)?|med) ?([1-2],\d+)/i, x);
  // Fradrag
  r.personfradrag = pst(/personfradrag[^§]{0,200}?klasse 1[^§]{0,40}?([\d ]{5,}) kroner/i, x) ?? pst(/personfradrag[^§]{0,160}?([\d ]{5,}) kroner/i, x);
  r.minstefradragSats = pst(/minstefradrag[^§]{0,200}?lønnsinntekt[^§]{0,120}?([\d,]+) pst/i, x);
  r.minstefradragMaks = pst(/minstefradrag[^§]{0,400}?lønnsinntekt[^§]{0,300}?(?:høyst|maksimalt|øvre grense)[^§]{0,40}?([\d ]{5,}) kroner/i, x);
  for (const k2 of Object.keys(r)) if (r[k2] == null || Number.isNaN(r[k2])) delete r[k2];
  return r;
}
function lesFolketrygd(x) {
  const r = {};
  r.agaSone1 = pst(/[Ss]one I(?![IVa-z])[^0-9]{0,40}([\d,]+) pst/, x);
  r.agaSone5 = pst(/[Ss]one V(?![a-z])[^0-9]{0,40}([\d,]+) pst/, x);
  r.trygdeavgiftLonn = pst(/(?:av )?lønnsinntekt[^§]{0,160}?([\d,]+) pst/i, x);
  r.trygdeavgiftNaering = pst(/næringsinntekt[^§]{0,160}?([\d,]+) pst/i, x);
  const ek = /([\d,]+) pst\.?[^.]{0,120}?(?:overstiger|over) ([\d ]{6,}) kroner/i.exec(x.slice(x.search(/(ekstra|forhøyet|høyere) arbeidsgiveravgift|tilleggsavgift/i)));
  if (/(ekstra|forhøyet|høyere) arbeidsgiveravgift|tilleggsavgift/i.test(x) && ek) { r.agaEkstra = tall(ek[1]); r.agaEkstraGrense = tall(ek[2]); }
  for (const k of Object.keys(r)) if (r[k] == null || Number.isNaN(r[k])) delete r[k];
  return r;
}
function lesMva(x) {
  const r = {};
  r.alminnelig = pst(/§ 2\b[^§]{0,400}?([\d,]+) pst/i, x) ?? pst(/([\d,]+) pst/i, x);
  r.naeringsmidler = pst(/næringsmidler[^§]{0,250}?([\d,]+) pst/i, x) ?? pst(/([\d,]+) pst\.?[^§]{0,250}?næringsmidler/i, x);
  r.lav = pst(/persontransport[^§]{0,300}?([\d,]+) pst/i, x) ?? pst(/([\d,]+) pst\.?[^§]{0,300}?persontransport/i, x);
  for (const k of Object.keys(r)) if (r[k] == null || Number.isNaN(r[k])) delete r[k];
  return r;
}

const ARKIV = (aar) => (aar <= 2025 ? 'lovtidend-avd1-2001-2025' : `lovtidend-avd1-${aar}`);

export async function hentSkatt({ logg = console.log, gammel = {} } = {}) {
  const mappe = mkdtempSync(join(tmpdir(), 'lov-'));
  try {
    const iAar = new Date().getFullYear();
    const arkiver = [...new Set([ARKIV(2025), ...Array.from({ length: iAar - 2025 }, (_, i) => ARKIV(2026 + i))])];
    for (const a of arkiver) {
      const r = await fetch(`https://api.lovdata.no/v1/publicData/get/${a}.tar.bz2`, { headers: UA, signal: AbortSignal.timeout(600000) });
      if (!r.ok) { logg(`Skatt: ${a} ga ${r.status}`); continue; }
      const fil = join(mappe, `${a}.tar.bz2`);
      writeFileSync(fil, Buffer.from(await r.arrayBuffer()));
      const mønstre = Array.from({ length: iAar - FRA + 1 }, (_, i) => `lti/${FRA - 1 + i}/*`).concat(`lti/${iAar}/*`);
      try { execFileSync('tar', ['-xjf', fil, '-C', mappe, '--wildcards', '--no-anchored', ...new Set(mønstre)], { stdio: 'ignore' }); }
      catch { /* tar avslutter med feil når et mønster ikke finnes */ }
      rmSync(fil);
    }
    const vedtak = [];
    const rot = join(mappe, 'lti');
    if (!existsSync(rot)) throw new Error('fant ingen lti-mappe i arkivet');
    for (const dir of readdirSync(rot).filter((d) => +d >= FRA - 1)) {
      for (const f of readdirSync(join(rot, dir)).filter((f) => f.endsWith('.xml'))) {
        const raa = readFileSync(join(rot, dir, f), 'utf8');
        const tittel = rens((/<title>([\s\S]*?)<\/title>/i.exec(raa) || [])[1] || '').trim();
        if (!/^Stortingsvedtak/i.test(tittel) || /Svalbard|forretningsorden|instruks|Ombudsmann/i.test(tittel)) continue;
        const m = /(?:inntektsåret|budsjettåret|budsjetterminen|for) (\d{4})\b/i.exec(tittel);
        if (!m) continue;
        const id = /sf-(\d{4})(\d\d)(\d\d)-(\d+)/.exec(f);
        vedtak.push({
          aar: +m[1], tittel, endring: /^Stortingsvedtak om endring/i.test(tittel),
          dato: id ? `${id[1]}-${id[2]}-${id[3]}` : null,
          lenke: id ? `https://lovdata.no/dokument/LTI/forskrift/${id[1]}-${id[2]}-${id[3]}-${id[4]}` : null,
          tekst: rens(raa.replace(/<head>[\s\S]*?<\/head>/i, '')),
        });
      }
    }
    vedtak.sort((a, b) => (a.dato || '').localeCompare(b.dato || ''));
    const aar = {};
    for (const v of vedtak) {
      const y = (aar[v.aar] ||= { vedtak: [] });
      y.vedtak.push({ tittel: v.tittel, dato: v.dato, lenke: v.lenke, endring: v.endring || undefined });
      if (v.endring) continue;
      if (process.env.SKATT_DEBUG && [2014, 2016, 2020, 2026].includes(v.aar) && /skatt av inntekt og formue|folketrygden|^Stortingsvedtak om merverdiavgift|CO2|mineralsk/i.test(v.tittel)) {
        for (const re of [/§ 2-1 ?\./, /§ 2-3 ?\./, /§ 3-1 ?\./, /§ 3-3 ?\./, /oppjuster/i, /personfradrag/i, /minstefradrag/i, /Sone I/, /lønnsinntekt/i, /§ 2\b/, /næringsmidler/i, /CO2/]) {
          const i = v.tekst.search(re); if (i >= 0) logg(`  [${v.aar} ${v.tittel.slice(15, 60)}] ${re}: ${v.tekst.slice(i, i + 500)}`);
        }
      }
      if (/skatt av inntekt og formue/i.test(v.tittel)) { y.skatt = lesSkattevedtak(v.tekst); y.skattKilde = { tittel: v.tittel, lenke: v.lenke, dato: v.dato }; }
      else if (/avgifter mv\. til folketrygden/i.test(v.tittel)) { y.folketrygd = lesFolketrygd(v.tekst); y.folketrygdKilde = { tittel: v.tittel, lenke: v.lenke, dato: v.dato }; }
      else if (/^Stortingsvedtak om merverdiavgift/i.test(v.tittel)) { y.mva = lesMva(v.tekst); y.mvaKilde = { tittel: v.tittel, lenke: v.lenke, dato: v.dato }; }
    }
    for (const [a, y] of Object.entries(aar)) {
      if (+a < FRA) { delete aar[a]; continue; }
      logg(`Skatt ${a}: ${y.vedtak.length} vedtak; skatt ${JSON.stringify(y.skatt || {})}; trygd ${JSON.stringify(y.folketrygd || {})}; mva ${JSON.stringify(y.mva || {})}`);
    }
    return {
      oppdatert: new Date().toISOString(),
      kilde: 'Stortingets vedtak om skatter og avgifter, Norsk Lovtidend avd. I, via Lovdatas åpne data (NLOD 2.0). Satsene er lest automatisk fra vedtaksteksten.',
      aar,
    };
  } catch (e) {
    logg(`ADVARSEL: skattevedtak feilet (${e.message.slice(0, 200)})`);
    if (gammel.aar) return gammel;
    throw e;
  } finally { rmSync(mappe, { recursive: true, force: true }); }
}

// Til kontroll i GitHub Actions: skriv ut tekstutdrag fra ett vedtak
export function utdrag(fil, re, n = 800) { const x = rens(readFileSync(fil, 'utf8')); const i = x.search(re); return i < 0 ? '' : x.slice(i, i + n); }
