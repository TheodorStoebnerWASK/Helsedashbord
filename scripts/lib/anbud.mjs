// Anbud på kommunikasjon, rådgivning og samfunnskontakt fra norske offentlige oppdragsgivere.
// Kilde: TED (EUs kunngjøringsdatabase), som har et åpent søke-API uten nøkkel. TED har kunngjøringene over
// EØS-terskelverdiene; mindre anbud som bare ligger på Doffin, kommer ikke med her.
const API = 'https://api.ted.europa.eu/v3/notices/search';

// CPV-koder for tjenester WA kan levere
export const CPV = {
  79340000: 'Reklame og markedsføring', 79341000: 'Reklame', 79341400: 'Kampanjer', 79342000: 'Markedsføring',
  79400000: 'Rådgivning', 79410000: 'Virksomhetsrådgivning', 79411000: 'Generell rådgivning', 79411100: 'Forretningsutvikling',
  79413000: 'Markedsføringsrådgivning', 79416000: 'PR og samfunnskontakt', 79416100: 'PR-ledelse', 79416200: 'PR-rådgivning',
  79419000: 'Evaluering', 79310000: 'Markedsundersøkelser', 79311000: 'Undersøkelser', 79822500: 'Grafisk design',
  79950000: 'Konferanser og messer', 79952000: 'Arrangementer', 71317000: 'Beredskap og krisehåndtering', 79417000: 'Sikkerhetsrådgivning',
};
const TYPER = { 'cn-standard': 'Kunngjøring', 'cn-social': 'Kunngjøring', 'cn-desg': 'Kunngjøring', 'pin-only': 'Forhåndskunngjøring', 'pin-cfc-standard': 'Forhåndskunngjøring', 'pin-rtl': 'Forhåndskunngjøring', 'can-standard': 'Tildeling', 'can-social': 'Tildeling', 'veat': 'Direkte tildeling', 'can-modif': 'Endring' };

// Kritisk infrastruktur: oppdragsgivere og ord i tittel/beskrivelse (beskrivelsene er på engelsk i TED)
const KI_KJOPER = /statens vegvesen|nye veier|bane ?nor|jernbanedirektorat|avinor|statnett|kystverket|\bnve\b|\b(\w+ )?energi\b|\bkraft|elvia|\blnett|glitre|\bvann\b|vannverk|avløp|\biks\b|\bhavn\b|\bhamn\b|ruter\b|skyss|kolumbus|\batb\b|brakar|\bdsb\b|sikkerhetsmyndighet|\bnkom\b|sporveien|bybanen|vegforum|enova|gassco|gassnova/i;
const KI_ORD = /\b(road|roads|highway|tunnel|bridge|railway|airport|harbour|ferry|ferries|public transport|water supply|drinking water|wastewater|waste water|sewage|power grid|electricity|grid|energy|hydropower|wind power|district heating|broadband|data cent(re|er)s?|preparedness|crisis management|civil protection|critical infrastructure|security of supply|flood|landslide|climate adaptation)\b/i;

// Hva slags oppdrag det er. Kunngjøringer som ikke passer noen av disse, tas ikke med.
const OMRADER = [
  ['Kommunikasjon og samfunnskontakt', /\b(communication|communications|public relations|\bpr\b|public affairs|stakeholder|press|media relations|reputation|information work|information services|dialogue|engagement|lobby)/i],
  ['Beredskap og krise', /\b(crisis|preparedness|emergency (management|exercise|plan)|stand-by|contingency|exercise|business continuity|risk (and vulnerability )?analys)/i],
  ['Markedsføring og kampanjer', /\b(advertis|marketing|campaign|brand|branding|graphic design|design services|content production|film production|social media)/i],
  ['Rådgivning og analyse', /\b(strategic (advi|consult)|management consult|business consult|advisory|evaluation|analysis|survey|study|studies|change management|organisational development)/i],
  ['Arrangement og konferanser', /\b(event|events|conference|seminar|fair|exhibition)\b/i],
];
const UTENFOR = /\b(pest|cleaning|occupational health|company health|interpretation|translation|recruit|temporary (staff|manager)|legal|lawyer|accounting|auditing|payroll|salvage|auction|catering|hotel|accommodation|software development|it operations|penetration test|architect|engineering design|construction project management|insurance|printing)\b/i;

const forst = (v) => (Array.isArray(v) ? v[0] : v);
const tekst = (o) => { if (!o) return ''; if (typeof o === 'string') return o; const v = o.nor || o.nob || o.eng || Object.values(o)[0]; return Array.isArray(v) ? v.join(' ') : String(v || ''); };
const liste = (o) => { if (!o) return []; const v = o.nor || o.nob || o.eng || Object.values(o)[0] || []; return [...new Set((Array.isArray(v) ? v : [v]).map((x) => String(x).trim()))]; };
const dato = (s) => (s ? String(s).slice(0, 10) : undefined);

export async function hentAnbud({ logg = console.log, dager = 365 } = {}) {
  const fra = new Date(Date.now() - dager * 864e5).toISOString().slice(0, 10).replaceAll('-', '');
  const query = `buyer-country=NOR AND classification-cpv IN (${Object.keys(CPV).join(' ')}) AND publication-date>=${fra} SORT BY publication-date DESC`;
  const fields = ['notice-title', 'title-proc', 'buyer-name', 'buyer-city', 'publication-date', 'notice-type', 'classification-cpv', 'deadline-receipt-tender-date-lot',
    'estimated-value-proc', 'estimated-value-cur-proc', 'description-proc', 'winner-name', 'tender-value'];
  const ut = [];
  for (let side = 1; side <= 10; side++) {
    const res = await fetch(API, { method: 'POST', headers: { 'Content-Type': 'application/json', Accept: 'application/json' }, body: JSON.stringify({ query, fields, limit: 100, page: side, scope: 'ALL' }) });
    if (!res.ok) throw new Error(`TED svarte ${res.status}`);
    const d = await res.json();
    for (const n of d.notices || []) {
      const tittel = tekst(n['title-proc']) || tekst(n['notice-title']).split(' – ').slice(2).join(' – ');
      const oppdragsgiver = liste(n['buyer-name']);
      const beskrivelse = tekst(n['description-proc']).replace(/\s+/g, ' ').trim();
      const cpv = [...new Set(n['classification-cpv'] || [])];
      const frister = (n['deadline-receipt-tender-date-lot'] || []).map(dato).filter(Boolean).sort();
      const tekstAlt = `${tittel} ${beskrivelse}`;
      const omrader = OMRADER.filter(([, rx]) => rx.test(tekstAlt)).map(([n]) => n);
      // Bare oppdrag WA kan levere: må treffe et område, og tittelen skal ikke handle om noe helt annet
      if (!omrader.length || (UTENFOR.test(tittel) && !/communication|crisis|preparedness|advertis|marketing/i.test(tittel))) continue;
      const kiTreff = KI_KJOPER.exec(oppdragsgiver.join(' ')) || KI_ORD.exec(tekstAlt);
      ut.push({ omrader,
        id: n['publication-number'], tittel: tittel.replace(/\s+/g, ' ').trim(), type: TYPER[n['notice-type']] || n['notice-type'],
        oppdragsgiver, sted: liste(n['buyer-city'])[0], publisert: dato(n['publication-date']), frist: frister[0],
        verdi: Number(forst(n['estimated-value-proc'])) || undefined, valuta: forst(n['estimated-value-cur-proc']),
        tjenester: [...new Set(cpv.map((c) => CPV[c]).filter(Boolean))], cpv,
        vinnere: liste(n['winner-name']).slice(0, 6),
        beskrivelse: beskrivelse.slice(0, 700) || undefined,
        url: n.links?.html?.ENG || `https://ted.europa.eu/en/notice/-/detail/${n['publication-number']}`,
        ki: kiTreff ? kiTreff[0].toLowerCase() : undefined,
      });
    }
    if ((d.notices || []).length < 100) break;
  }
  logg(`Anbud: ${ut.length} kunngjøringer fra TED siste ${dager} dager, ${ut.filter((a) => a.ki).length} innen kritisk infrastruktur`);
  return { oppdatert: new Date().toISOString(), kilde: 'TED (ted.europa.eu)', anbud: ut };
}
