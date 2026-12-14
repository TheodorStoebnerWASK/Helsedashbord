// Nøkkeltall i en sak, hentet med vanlig kode fra kildeutdragene: beløpsgrenser, rammer, satser og andeler.
// Bare tall som står i teksten tas med, med ordene rundt som forklaring. Ingenting regnes ut eller anslås.
export interface Nokkeltall { verdi: string; hva: string; kilde?: string }

const BELOP = /(?:(inntil|opptil|maksimalt|minst|over|under|om lag|omtrent|rundt|ca\.)\s+)?(\d{1,3}(?:[  .]\d{3})*(?:,\d+)?)\s*(mrd\.?|milliarder|milliard|mill\.?|millioner|million)?\s*(?:kroner|kr\.?|NOK)(?![\p{L}])/giu;
const PROSENT = /(?:(inntil|opptil|maksimalt|minst|over|under)\s+)?(\d{1,3}(?:,\d+)?)\s*(?:prosent|%)(?![\p{L}])/giu;
/** Ord som gjør et tall kommersielt interessant (og ikke bare en historisk opplysning) */
const VIKTIG = /tilskudd|støtte|ramme|grense|sats|avgift|skatt|gebyr|bevilg|løyv|finansier|lån|garanti|terskel|krav|egenandel|kompensasjon|pris|tak\b|maks|minst|inntil|opptil|andel|toll/iu;
const ENHET: Record<string, string> = { mrd: 'mrd.', 'mrd.': 'mrd.', milliarder: 'mrd.', milliard: 'mrd.', mill: 'mill.', 'mill.': 'mill.', millioner: 'mill.', million: 'mill.' };

/** Ordene foran tallet (inntil åtte), som forklaring på hva tallet gjelder */
function forklaring(tekst: string, start: number, slutt: number) {
  const før = tekst.slice(Math.max(0, start - 140), start).split(/[.;:!?]\s/).pop() || '';
  const ord = før.trim().split(/\s+/).filter(Boolean).slice(-8).join(' ');
  const etter = tekst.slice(slutt, slutt + 80).split(/[.;:!?,]\s|\s(?:og|men|som)\s/)[0].trim().split(/\s+/).slice(0, 6).join(' ');
  const t = `${ord}${ord && etter ? ' … ' : ''}${!ord ? etter : etter && etter.length < 40 ? etter : ''}`.replace(/\s+/g, ' ').trim();
  const r = t.replace(/\s*…\s*[.,]?$/u, '').replace(/[.,]$/u, '');
  return r.charAt(0).toUpperCase() + r.slice(1);
}

/** Inntil `maks` nøkkeltall fra tekstene (de som står sammen med ord som tilskudd, ramme, sats, grense først) */
export function nokkeltallFra(tekster: { tekst: string; kilde?: string }[], maks = 4): Nokkeltall[] {
  const funn: (Nokkeltall & { poeng: number; nøkkel: string })[] = [];
  for (const { tekst, kilde } of tekster) {
    for (const rx of [BELOP, PROSENT]) {
      rx.lastIndex = 0;
      for (let m; (m = rx.exec(tekst));) {
        const tall = m[2];
        // Årstall, paragrafer og løpenumre er ikke beløp
        if (rx === BELOP && !m[3] && Number(tall.replace(/[  .]/g, '').replace(',', '.')) < 1000) continue;
        const hva = forklaring(tekst, m.index, m.index + m[0].length);
        if (!hva || hva.length < 6) continue;
        const verdi = rx === BELOP ? `${m[1] ? `${m[1]} ` : ''}${tall.replace(/[ .]/g, ' ')}${m[3] ? ` ${ENHET[m[3].toLowerCase()] || m[3]}` : ''} kr` : `${m[1] ? `${m[1]} ` : ''}${tall} %`;
        const kontekst = tekst.slice(Math.max(0, m.index - 120), m.index + m[0].length + 60);
        const poeng = (VIKTIG.test(kontekst) ? 10 : 0) + (m[1] ? 3 : 0) + (rx === BELOP ? 2 : 0) - (/(?:19|20)\d{2}\s*[-–]\s*(?:19|20)\d{2}|i (?:19|20)[0-2]\d\b/.test(kontekst) ? 2 : 0);
        funn.push({ verdi: verdi.charAt(0).toUpperCase() + verdi.slice(1), hva: hva.slice(0, 110), kilde, poeng, nøkkel: verdi.toLowerCase() });
      }
    }
  }
  const sett = new Set<string>();
  return funn.filter((f) => f.poeng >= 10).sort((a, b) => b.poeng - a.poeng)
    .filter((f) => (sett.has(f.nøkkel) ? false : (sett.add(f.nøkkel), true)))
    .slice(0, maks).map(({ poeng: _p, nøkkel: _n, ...f }) => f);
}
