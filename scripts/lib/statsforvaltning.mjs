// Statsforvaltningen fra Enhetsregisteret (Brønnøysundregistrene, åpne data, NLOD): alle enheter i institusjonell
// sektor 6100 (statsforvaltningen) og alle statsforetak (SF), med overordnet enhet. Ut fra kjeden av overordnede
// enheter finner vi departementet en virksomhet hører under. Virksomhetstypen settes ut fra organisasjonsform og navn
// og er merket som avledet; tilknytningsform og eierskap i Forvaltningsdatabasen er ikke tilgjengelig fra innhentingen.
const BRREG = 'https://data.brreg.no/enhetsregisteret/api/enheter';
const UA = { 'User-Agent': 'WA-dashbord/1.0 (datainnhenting)' };

async function hentJson(url) {
  for (let forsok = 0; forsok < 3; forsok++) {
    try {
      const r = await fetch(url, { headers: UA, signal: AbortSignal.timeout(30000) });
      if (r.ok) return r.json();
      if (r.status === 404) return null;
    } catch { /* prøv igjen */ }
    await new Promise((x) => setTimeout(x, 1500 * (forsok + 1)));
  }
  throw new Error(`kunne ikke hente ${url}`);
}

async function alle(sporring) {
  const ut = [];
  for (let side = 0; side < 50; side++) {
    const j = await hentJson(`${BRREG}?${sporring}&size=100&page=${side}`);
    ut.push(...(j?._embedded?.enheter || []));
    if (!j || side + 1 >= j.page.totalPages) break;
  }
  return ut;
}

// Navnene står med store bokstaver i registeret. Små bokstaver, men behold forkortelser og stedsnavn etter «i»/«på».
const FORK = new Set(['RHF', 'HF', 'SF', 'AS', 'NAV', 'NTNU', 'NHH', 'NMBU', 'OSLOMET', 'UIT', 'DSB', 'DFØ', 'NVE', 'NKOM', 'IKT', 'FN', 'EU', 'NRK', 'SIVA', 'IMDI', 'UDI', 'NOKUT', 'STI', 'SDØE', 'KS', 'NSM', 'PST', 'NIFU', 'NUPI', 'FHI', 'SSB', 'HK-DIR', 'NORAD', 'NORFUND', 'CO2', 'II']);
export function pentNavn(s) {
  const ord = String(s || '').toLowerCase().split(' ');
  return ord.map((w, i) => {
    const stor = w.toUpperCase();
    if (FORK.has(stor.replace(/[(),.]/g, '')) || /^\(\p{L}{2,6}\)$/u.test(w)) return stor;
    const forrige = ord[i - 1];
    if (i === 0 || ['i', 'på', 'helse', 'st.', '-', 'sykehuset', 'sykehus', 'universitetssykehuset'].includes(forrige) || (forrige === 'og' && ord[0] === 'helse')) {
      return w.split('-').map((d, j) => (j === 0 || /^(øst|vest|nord|sør|midt|norge|trøndelag)$/.test(d) ? d.charAt(0).toUpperCase() + d.slice(1) : d)).join('-');
    }
    return w;
  }).join(' ');
}

// Virksomhetstype ut fra organisasjonsform og navn (avledet, ikke offisiell klassifisering)
const TYPER = [
  ['departement', (e) => e.organisasjonsform?.kode === 'STAT' && /DEPARTEMENT|STATSMINISTERENS KONTOR/.test(e.navn)],
  ['statsforetak', (e) => e.organisasjonsform?.kode === 'SF'],
  ['helseforetak', (e) => /\bR?HF$/.test(e.navn)],
  ['aksjeselskap', (e) => ['AS', 'ASA'].includes(e.organisasjonsform?.kode)],
  ['stiftelse', (e) => e.organisasjonsform?.kode === 'STI'],
  ['saerlov', (e) => e.organisasjonsform?.kode === 'SÆR'],
  ['domstol', (e) => /TINGRETT|LAGMANNSRETT|HØYESTERETT|JORDSKIFTE|DOMSTOL|ARBEIDSRETTEN|TRYGDERETTEN|UTMARKSDOMSTOL/.test(e.navn)],
  ['tilsyn', (e) => /TILSYN/.test(e.navn)],
  ['direktorat', (e) => /DIREKTORAT/.test(e.navn)],
  ['nemnd', (e) => /NEMND|KLAGEORGAN|OMBUD|RÅDET\b|\bRÅD\b|KOMMISJON|UTVALG/.test(e.navn)],
  ['statsforvalter', (e) => /^STATSFORVALTEREN/.test(e.navn)],
  ['politi', (e) => /POLITI|PÅTALE|STATSADVOKAT|RIKSADVOKAT|KRIMINALOMSORG|FENGSEL/.test(e.navn)],
  ['utdanning', (e) => /UNIVERSITET|HØGSKOLE|HØYSKOLE|HØGSKULE|SKOLE/.test(e.navn)],
  ['kultur', (e) => /MUSEUM|MUSEET|BIBLIOTEK|ARKIV|TEATER|OPERA|GALLERI|SENTER/.test(e.navn)],
  ['forsvar', (e) => /FORSVAR|ETTERRETNING|HEIMEVERN/.test(e.navn)],
];
export const TYPE_NAVN = {
  departement: 'Departement', direktorat: 'Direktorat', tilsyn: 'Tilsyn', etat: 'Etat og annet forvaltningsorgan', domstol: 'Domstol',
  nemnd: 'Nemnd, råd og ombud', statsforvalter: 'Statsforvalter', politi: 'Politi, påtalemyndighet og kriminalomsorg', utdanning: 'Universitet og høyskole',
  kultur: 'Museum, arkiv og kultur', forsvar: 'Forsvar og sikkerhet', statsforetak: 'Statsforetak', helseforetak: 'Helseforetak', aksjeselskap: 'Statlig aksjeselskap',
  stiftelse: 'Stiftelse', saerlov: 'Særlovsselskap',
};
const typeFor = (e) => TYPER.find(([, f]) => f(e))?.[0] || 'etat';

export async function hentStatsforvaltning({ logg = console.log, departementer = [], eiere = {} } = {}) {
  const enheter = new Map();
  for (const sp of ['institusjonellSektorkode=6100', 'organisasjonsform=SF']) for (const e of await alle(sp)) enheter.set(e.organisasjonsnummer, e);
  // Overordnede enheter som ikke er med i utvalget (for å kunne følge kjeden helt opp)
  for (let runde = 0; runde < 4; runde++) {
    const mangler = [...new Set([...enheter.values()].map((e) => e.overordnetEnhet).filter((o) => o && !enheter.has(o)))];
    if (!mangler.length) break;
    for (const o of mangler) { const e = await hentJson(`${BRREG}/${o}`); if (e) enheter.set(o, e); }
  }
  const depOrg = new Set(departementer.map((d) => d.orgnr));
  const ut = {};
  for (const e of enheter.values()) {
    if (e.konkurs || e.underAvvikling || e.slettedato) continue;
    const type = depOrg.has(e.organisasjonsnummer) ? 'departement' : typeFor(e);
    ut[e.organisasjonsnummer] = {
      n: pentNavn(e.navn), t: type, f: e.organisasjonsform?.kode, o: e.overordnetEnhet || undefined,
      a: e.harRegistrertAntallAnsatte ? e.antallAnsatte : undefined, nk: e.naeringskode1?.beskrivelse, w: e.hjemmeside || undefined,
      k: e.forretningsadresse?.kommune || e.postadresse?.kommune || undefined, r: e.registreringsdatoEnhetsregisteret || undefined,
      s: e.institusjonellSektorkode?.kode,
    };
  }
  // Departementet: første departement i kjeden av overordnede enheter
  for (const [nr, x] of Object.entries(ut)) {
    let cur = x; const sett = new Set();
    while (cur?.o && !sett.has(cur.o)) { sett.add(cur.o); if (ut[cur.o]?.t === 'departement') { x.d = cur.o; break; } cur = ut[cur.o]; }
    if (x.t === 'departement') x.d = nr;
  }
  // Eierdepartement for selskaper og foretak uten overordnet enhet i registeret (dokumentert i config/pa/statseierskap.json)
  const depAv = Object.fromEntries(Object.entries(ut).filter(([, x]) => x.t === 'departement').map(([nr, x]) => [x.n.replace(/\s*\(.*\)$/, '').toLowerCase(), nr]));
  for (const [nr, x] of Object.entries(ut)) {
    if (x.d) continue;
    const e = eiere.enheter?.[nr] || (x.t === 'helseforetak' ? eiere.regler?.helseforetak : null);
    const d = e && depAv[e.dep.toLowerCase()];
    if (d) { x.d = d; x.eier = e.merknad || 'eierdepartement'; }
  }
  // Leder (daglig leder i Enhetsregisteret) for virksomhetene under et departement. Offentlig rolle, ikke kontaktinformasjon.
  const medDep = Object.entries(ut).filter(([, x]) => x.d && x.t !== 'domstol');
  for (let i = 0; i < medDep.length; i += 6) {
    await Promise.all(medDep.slice(i, i + 6).map(async ([nr, x]) => {
      try {
        const r = await hentJson(`${BRREG}/${nr}/roller`);
        const roller = (r?.rollegrupper || []).flatMap((g) => g.roller || []).filter((y) => !y.fratraadt && !y.avregistrert);
        const p = roller.find((y) => y.type?.kode === 'DAGL')?.person?.navn;
        if (p) x.l = [p.fornavn, p.mellomnavn, p.etternavn].filter(Boolean).join(' ').toLowerCase().replace(/(^|[\s-])(\p{L})/gu, (_, a, b) => a + b.toUpperCase());
      } catch { /* leder mangler */ }
    }));
  }
  logg(`Statsforvaltningen: ${Object.keys(ut).length} enheter fra Enhetsregisteret, ${Object.values(ut).filter((x) => x.l).length} med leder`);
  return { oppdatert: new Date().toISOString(), kilde: 'Brønnøysundregistrene, Enhetsregisteret (data.brreg.no, NLOD): institusjonell sektor 6100 Statsforvaltningen og organisasjonsform SF', enheter: ut };
}
