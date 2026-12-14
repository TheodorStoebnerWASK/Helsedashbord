// Saksgangen bak en høring, hentet fra eInnsyn (offentlige journalposter). RSS-en fra regjeringen.no sier bare at en
// høring er sendt ut, og regjeringen.no stenger for automatisk henting av selve høringsnotatet. Departementenes
// journaler viser likevel hvordan saken har vokst fram: oppdrag til underliggende etater, arbeidsutkast,
// departementsforeleggelser, møter og brev fra virksomheter og bransjeforeninger, og etter fristen hvem som har sendt
// høringssvar. Alt er strukturert informasjon som hentes med kode, uten KI.
//
// Bare offentlige titler og avsender/mottaker lagres. Navn på privatpersoner lagres ikke: en part tas bare med når
// den ser ut som en virksomhet, et organ eller en organisasjon.
const STOPP = new Set(['høring', 'høringsnotat', 'forslag', 'endringer', 'endring', 'forskrift', 'forskriften', 'forskriftsfestet', 'gjennomføring', 'regelverk', 'utkast', 'norsk', 'norske', 'norge', 'nasjonal', 'regjeringen', 'departementet', 'departementets', 'samt', 'eller', 'andre', 'annet', 'under', 'over', 'etter', 'gjennom', 'mellom', 'knyttet', 'ifølge', 'tilknyttede', 'bestemmelser']);
const ORG = /\b(?:AS|ASA|SA|ANS|DA|NUF|SF|HF|IKS|KF|AB|GmbH|Ltd|Inc)\b|departement|direktorat|tilsyn|etat|forening|forbund|organisasjon|union|rådet|ombud|kommune|fylke|universitet|høgskole|institutt|senter|stortinget|statsministerens|forsvaret|forsvarsmateriell|politi|domstol|selskap|industri|gruppen|group|europe|europa|komité|komite|nato|nho|lo\b|unio|ys\b|akademikerne|spekter|virke|finans norge/i;
const RETNING = { inngaaende_dokument: 'inn', utgaaende_dokument: 'ut', organinternt_dokument_for_oppfoelging: 'intern', organinternt_dokument_uten_oppfoelging: 'intern', saksframlegg: 'intern' };
const ren = (t) => String(t || '').replace(/\s+/g, ' ').trim();
const skjermet = (t) => !t || /^-?\s*avskjermet\b/i.test(ren(t)) || /\*{3}/.test(t);

/** Nøkkelord fra høringstittelen (de mest særpregede ordene) */
export function nokkelord(tittel) {
  const t = ren(tittel).toLowerCase()
    .replace(/^(?:høring(?:snotat)?|høringsbrev)\s*(?:[-–:]\s*|av\s+|om\s+)?/, '')
    .replace(/^(?:forslag|utkast)\s+(?:til|om)\s+/, '');
  const ord = [...new Set(t.match(/[\p{L}\d]{5,}/gu) || [])].filter((o) => !STOPP.has(o));
  return ord.sort((a, b) => b.length - a.length).slice(0, 4);
}
const stamme = (o) => o.slice(0, Math.max(5, Math.min(8, o.length - 2)));
const andel = (tittel, ord) => { const t = ren(tittel).toLowerCase(); return ord.length ? ord.filter((o) => t.includes(stamme(o))).length / ord.length : 0; };

/**
 * Henter saksgangen for høringer (og andre dokumenter uten fulltekst) fra eInnsyn.
 * @param dokumenter radarens dokumentregister
 * @param gammel tidligere resultat (data/pa/radar/prosess.json)
 */
export async function prosesshistorikk({ dokumenter, gammel = {}, hent, vent, logg = console.log, maks = 25 }) {
  const nå = Date.now();
  const ut = { ...gammel };
  const kandidater = Object.entries(dokumenter)
    .filter(([, d]) => d.kilde === 'horing' && d.dato && nå - new Date(d.dato).getTime() < 400 * 864e5)
    .filter(([id, d]) => {
      const f = gammel[id]; if (!f) return true;
      // Mens høringen er fersk kommer det nye journalposter (foreleggelser, høringssvar): sjekkes ukentlig, ellers månedlig
      const alder = nå - new Date(f.hentet).getTime(), fersk = nå - new Date(d.dato).getTime() < 150 * 864e5;
      return alder > (!f.mapper?.length ? 3 : fersk ? 7 : 30) * 864e5;
    })
    .sort((a, b) => String(b[1].dato).localeCompare(String(a[1].dato)))
    .slice(0, maks);
  let funnet = 0;
  for (const [id, d] of kandidater) {
    const ord = nokkelord(d.tittel);
    if (ord.length < 2) { ut[id] = { hentet: new Date().toISOString(), sok: ord.join(' '), mapper: [], poster: [], skjermet: 0 }; continue; }
    // Søket krever alle ordene. To særpregede ord gir best treff; ett ord med skrivefeil i tittelen
    // («tilskuddordning») ville ellers gitt null treff. Relevansen sjekkes mot alle nøkkelordene etterpå.
    const q = ord.slice(0, 2).join(' ');
    let treff = [];
    try { treff = (await hent(`https://api.einnsyn.no/search?query=${encodeURIComponent(q)}&limit=100`, { type: 'json', tid: 30000 })).items || []; }
    catch (e) { logg(`eInnsyn saksgang «${q}»: ${e.message}`); continue; }
    // Saksmappene der journalpostene (eller mappen selv) har samme tema som høringen
    const perMappe = new Map();
    for (const x of treff) {
      const mappe = x.entity === 'Saksmappe' ? x.id : x.saksmappe;
      if (!mappe || andel(x.offentligTittel, ord) < 0.67) continue;
      perMappe.set(mappe, (perMappe.get(mappe) || 0) + 1);
    }
    const mapper = [...perMappe].sort((a, b) => b[1] - a[1]).slice(0, 3).map(([m]) => m);
    const poster = [], info = [];
    let skj = 0;
    for (const m of mapper) {
      try {
        const sm = await hent(`https://api.einnsyn.no/saksmappe/${m}`, { type: 'json', tid: 30000 });
        info.push({ id: m, saksnummer: sm.saksnummer, tittel: ren(sm.offentligTittel), url: `https://einnsyn.no/sok?q=${encodeURIComponent(ren(sm.offentligTittel).slice(0, 80))}` });
        let url = `https://api.einnsyn.no/saksmappe/${m}/journalpost?limit=100&expand=korrespondansepart`;
        for (let side = 0; url && side < 3; side++) {
          const j = await hent(url, { type: 'json', tid: 30000 });
          for (const p of j.items || []) {
            if (skjermet(p.offentligTittel)) { skj++; continue; }
            const parter = [...new Set((p.korrespondansepart || []).map((k) => ren(k?.korrespondansepartNavn)).filter((n) => n && !/avskjermet/i.test(n) && ORG.test(n)))].slice(0, 8);
            poster.push({ dato: p.journaldato || p.dokumentetsDato, retning: RETNING[p.journalposttype] || 'annet', tittel: ren(p.offentligTittel).slice(0, 220), parter, mappe: m });
          }
          url = j.next ? new URL(j.next, 'https://api.einnsyn.no').href : null;
          await vent(300);
        }
      } catch (e) { logg(`eInnsyn saksmappe ${m}: ${e.message}`); }
    }
    // Samme journalpost kan ligge i flere mapper (foreleggelser sendes til flere departementer)
    const sett = new Set();
    const unike = poster.filter((p) => { const k = `${p.dato}|${p.tittel.toLowerCase()}|${p.retning}`; if (sett.has(k)) return false; sett.add(k); return true; })
      .sort((a, b) => String(a.dato).localeCompare(String(b.dato)));
    ut[id] = { hentet: new Date().toISOString(), sok: q, mapper: info, poster: unike.slice(-150), skjermet: skj };
    if (unike.length) funnet++;
    await vent(400);
  }
  logg(`eInnsyn saksgang: ${kandidater.length} høringer sjekket, ${funnet} med journalposter`);
  return ut;
}
