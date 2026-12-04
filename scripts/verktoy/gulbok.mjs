// Leser «Forslag til vedtak om statsbudsjettet» i Gul bok (Prop. 1 S, PDF gjort om med `pdftotext -layout`)
// og gir regjeringens forslag per kapittel og post, med programkategori og departement slik dokumentet selv grupperer dem.
// Hver sum i dokumentet (kapittel, programkategori, departement, totalt) kontrolleres mot summen av postene; avvik rapporteres.
// Bruk: node scripts/verktoy/gulbok.mjs <fil.txt> [...]
import { readFileSync } from 'node:fs';

const num = (s) => Number(s.replace(/ /g, ''));
const velformet = (t) => /^-?\d{1,3}$/.test(t[0]) && t.slice(1).every((x) => /^\d{3}$/.test(x));
const renNavn = (n) => n.replace(/\s+/g, ' ').replace(/,?\s*(?:kan overføres|kan nyttes under [^,]*|overslagsbevilgning)(?:,.*)?$/i, '').trim();

/** Deler en linje i navn og tall. Tallene står etter minst to mellomrom; post og kapittelsum kan stå med ett mellomrom mellom. */
function splitt(rest) {
  const m = rest.match(/^(.*?\S)?\s{2,}(-?\d[\d -]*?)\s*$/) || rest.match(/^()\s*(-?\d[\d -]*?)\s*$/);
  if (!m) return { navn: rest.trim(), tokens: [] };
  const tokens = m[2].trim().split(/\s+/);
  if (!tokens.every((t, i) => (i === 0 ? /^-?\d{1,3}$/ : /^-?\d{1,3}$/).test(t))) return { navn: rest.trim(), tokens: [] };
  return { navn: (m[1] || '').trim(), tokens };
}
/** Velger tolkningen av tallene: ett beløp, eller post + kapittelsum (sum = løpende kapittelsum + post). */
function belop(tokens, kapSum) {
  if (!tokens.length) return null;
  for (let k = 1; k < tokens.length; k++) {
    const a = tokens.slice(0, k), b = tokens.slice(k);
    if (velformet(a) && velformet(b) && num(b.join(' ')) === kapSum + num(a.join(' '))) return { post: num(a.join(' ')), kap: num(b.join(' ')) };
  }
  if (velformet(tokens)) return { post: num(tokens.join(' ')) };
  return null;
}

// Navn på øverste nivå (departementer og de faste hovedgruppene i budsjettet)
const DEP = /departement$|departementet$|^Det kongelige hus$|^Regjering(en)?$|^Stortinget|^Høyesterett$|^Ymse|^Folketrygden|^Statens pensjonsfond|^Skatter og avgifter$|^Statsgjeld|^Renter og utbytte|^Statsbankene|^Statens forretningsdrift|^Statens forvaltningsbedrifter$|^Statlig petroleumsvirksomhet$|^Avskrivninger|^Diverse inntekter|^Overføringer|^Statlig petroleumsvirksomhet|^Lånetransaksjoner|^Dekning/i;

export function lesGulbok(tekst) {
  const l = tekst.replace(/\u2212/g, '-').split('\n');
  const forside = l.findIndex((x, i) => /til vedtak om statsbudsjettet/.test(x) && /^\s*budsjett(?:året|terminen)/.test(l[i + 1] || ''));
  const start = forside < 0 ? -1 : l.findIndex((x, i) => i > forside && /^\s*Utgifter:\s*$/.test(x));
  if (start < 0) throw new Error('fant ikke vedtaksforslaget');
  const poster = []; const kategorier = []; const departementer = []; const avvik = []; const total = {};
  let del = 'u'; let kap = null; let kapNavn = ''; let kapSum = 0; let ventende = null; let resultat = null; // post med underlinjer (driftsresultat)
  let fraKat = 0; let fraDep = 0; // indeks i poster der gjeldende kategori/departement startet
  const hode = (x) => /Prop\. 1 S|Statsbudsjettet \d{4}|^\s*Kap\.\s+Post|^\s*Kroner\s|^\s*\d{4}–\d{4}\s*$|^\s*\d{1,3}\s*$/.test(x);
  const sumFra = (i) => poster.slice(i).reduce((a, p) => a + p.b, 0);
  const leggPost = (nr, navn, b) => { poster.push({ del, kap, kn: kapNavn, post: nr, n: renNavn(navn), b }); kapSum += b; };
  const sumLinje = (navn, verdi) => {
    navn = navn.replace(/\s+/g, ' ').trim();
    const sk = sumFra(fraKat), sd = sumFra(fraDep);
    const depNavn = DEP.test(navn);
    if (fraKat !== fraDep && verdi === sk && !(depNavn && verdi === sd)) { kategorier.push({ navn, fra: fraKat, til: poster.length, sum: verdi }); fraKat = poster.length; return; }
    if (fraKat === fraDep && verdi === sk && !depNavn) { kategorier.push({ navn, fra: fraKat, til: poster.length, sum: verdi }); fraKat = poster.length; return; }
    if (verdi === sd) { departementer.push({ navn, fra: fraDep, til: poster.length, sum: verdi, del }); fraDep = fraKat = poster.length; return; }
    // Hovedgruppe over flere departementer (f.eks. «Inntekter under departementene»)
    if (departementer.some((d) => sumFra(d.fra) === verdi) || sumFra(0) === verdi || poster.some((p, i) => p.del === del && (i === 0 || poster[i - 1].del !== del) && sumFra(i) === verdi)) return;
    avvik.push(`Sum ${navn}: dokumentet ${verdi}, postene ${sk} (kategori) / ${sd} (departement)`);
  };
  for (let i = start + 1; i < l.length; i++) {
    const x = l[i];
    if (/^\s*Inntekter:\s*$/.test(x)) { del = 'i'; continue; }
    let m = x.match(/^\s*Totale (utgifter|inntekter):?\s+([\d ]+?)\s*$/);
    if (m) { total[m[1]] = num(m[2]); if (m[1] === 'inntekter') break; continue; }
    if (!x.trim() || hode(x)) continue;
    if (ventende) {
      const t = x.trim();
      if (((/^\d{1,4}\s{2,}\S/.test(t) || /^\d{1,4}\s\p{Lu}/u.test(t)) && !/(?:post|kap\.)$/.test(ventende.navn.trim())) || /^Sum\s/.test(t)) { avvik.push(`ufullstendig linje: ${ventende.navn}`); ventende = null; }
      else {
        const s = splitt(x);
        const navn = `${ventende.navn} ${s.navn}`;
        if (ventende.sum) { if (s.tokens.length) { sumLinje(navn, num(s.tokens.join(' '))); ventende = null; } else ventende.navn = navn; continue; }
        const b = belop(s.tokens, kapSum);
        if (b) { leggPost(ventende.nr, navn, b.post); ventende = null; continue; }
        if (/:$/.test(navn.trim())) { kap = ventende.nr; kapNavn = navn.trim().replace(/:$/, '').replace(/\s+/g, ' '); kapSum = 0; ventende = null; continue; }
        ventende.navn = navn; continue;
      }
    }
    if (resultat) {
      // Underlinjene i et driftsresultat: «1 Driftsinntekter -7 996 000 000» … siste linje har også postens sum
      // Underlinje, eller fortsettelsen av en underlinje som brøt (da står beløpet alene på neste linje)
      const u = x.match(/^\s*(\d)\s{1,}(\S.*)$/) || (!/^\s*(?:\d{2,4}\s|Sum\s)/.test(x) ? x.match(/^()\s*(\S.*)$/) : null);
      if (u) {
        const s = splitt(u[2]);
        const t = s.tokens; let b = null;
        // Tre tall: underlinje, postens sum og kapittelsum
        for (let a = 1; a < t.length - 1 && !b; a++) for (let c = a + 1; c < t.length && !b; c++) {
          const x1 = t.slice(0, a), x2 = t.slice(a, c), x3 = t.slice(c);
          if (velformet(x1) && velformet(x2) && velformet(x3) && num(x2.join(' ')) === resultat.acc + num(x1.join(' ')) && num(x3.join(' ')) === kapSum + num(x2.join(' '))) b = { kap: num(x2.join(' ')) };
        }
        b ||= belop(t, resultat.acc);
        if (b && b.kap !== undefined) { const post = { nr: resultat.nr, navn: resultat.navn }; resultat = null; leggPost(post.nr, post.navn, b.kap); continue; }
        if (b) { resultat.acc += b.post; continue; }
        continue; // navnet brøt over flere linjer
      }
      if (!/^\s*(?:\d{2,4}\s{2,}|Sum\s)/.test(x)) continue;
      avvik.push(`driftsresultat uten sum: post ${resultat.nr}`); resultat = null;
    }
    m = x.match(/^\s*Sum\s+(.*)$/);
    if (m) { const s = splitt(m[1]); if (s.tokens.length && velformet(s.tokens)) sumLinje(s.navn, num(s.tokens.join(' '))); else ventende = { sum: true, navn: s.navn || m[1] }; continue; }
    m = x.match(/^\s*(\d{1,4})\s{2,}(\S.*)$/) || x.match(/^\s*(\d{1,4})\s(\p{Lu}.*)$/u);
    if (!m) { if (/\d{3}\s*$/.test(x)) avvik.push(`ubrukt linje ${i + 1}: ${x.trim().replace(/\s+/g, ' ')}`); continue; }
    const nr = Number(m[1]); const s = splitt(m[2]);
    if (/:$/.test(s.navn) && !s.tokens.length && nr < 100 && /resultat/i.test(s.navn)) { resultat = { nr, navn: s.navn.replace(/:$/, ''), acc: 0 }; continue; }
    if (/:$/.test(s.navn) && !s.tokens.length) { kap = nr; kapNavn = s.navn.replace(/:$/, ''); kapSum = 0; continue; }
    const b = belop(s.tokens, kapSum);
    if (b) { leggPost(nr, s.navn, b.post); continue; }
    ventende = { nr, navn: s.navn || m[2].trim() };
  }
  // Knytt postene til kategori og departement
  for (const k of kategorier) for (let i = k.fra; i < k.til; i++) poster[i].kat = k.navn;
  for (const d of departementer) for (let i = d.fra; i < d.til; i++) poster[i].dep = d.navn;
  // Hovedgrupper uten departementsnavn (f.eks. skatter og avgifter): bruk gruppens egen sum som departement
  for (const p of poster) if (!p.dep && p.kat) p.dep = p.kat;
  const tu = poster.filter((p) => p.del === 'u').reduce((a, p) => a + p.b, 0);
  const ti = poster.filter((p) => p.del === 'i').reduce((a, p) => a + p.b, 0);
  if (total.utgifter !== tu) avvik.push(`totale utgifter: dokumentet ${total.utgifter}, postene ${tu}`);
  if (total.inntekter !== ti) avvik.push(`totale inntekter: dokumentet ${total.inntekter}, postene ${ti}`);
  const udekket = poster.filter((p) => !p.dep).length;
  if (udekket) avvik.push(`${udekket} poster uten departement`);
  return { poster, total, avvik, antallDep: departementer.length, antallKat: kategorier.length };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  for (const f of process.argv.slice(2)) {
    const r = lesGulbok(readFileSync(f, 'utf8'));
    console.error(f.split('/').pop().slice(3, 11), 'poster', r.poster.length, 'dep', r.antallDep, 'kat', r.antallKat, 'avvik', r.avvik.length, r.avvik.slice(0, 3).join(' | '));
  }
}
