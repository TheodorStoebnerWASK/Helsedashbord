// Setningsgrenser for analysetekster. Tekster kortes aldri midt i en setning: punktum i datoer («1. januar»),
// forkortelser («jf.», «nr.», «bl.a.») og desimaltall regnes ikke som setningsslutt.

const MND = 'januar|februar|mars|april|mai|juni|juli|august|september|oktober|november|desember|jan|feb|mar|apr|jun|jul|aug|sep|sept|okt|nov|des';
const FORKORTELSER = 'nr|kap|jf|mv|bl\\.a|m\\.m|pkt|ev|evt|ca|inkl|f\\.eks|St|Prop|Innst|Meld|Dok|vedr|bl|mill|mrd|kr|pst|ref|jfr|osv|dvs|mht|iht|ift|vs|prof|dr';
const SKJULT = '․';

/** Bytter punktum som ikke avslutter en setning med et midlertidig tegn */
function beskytt(t: string): string {
  return t
    .replace(new RegExp(`(\\d{1,2})\\.(?=\\s+(?:${MND})\\b)`, 'giu'), `$1${SKJULT}`)
    .replace(new RegExp(`(^|[\\s(])(${FORKORTELSER})\\.(?=\\s|,)`, 'gu'), (_m, f: string, ord: string) => `${f}${ord.replace(/\./g, SKJULT)}${SKJULT}`)
    .replace(/\b(jan|feb|mar|apr|jun|jul|aug|sep|sept|okt|nov|des)\.(?=\s+\d)/giu, `$1${SKJULT}`)
    .replace(/(\d)\.(?=\d)/gu, `$1${SKJULT}`)
    .replace(/(\d)\.(?=\s+\d)/gu, `$1${SKJULT}`)
    .replace(/\b(\p{Lu})\.(?=\s*\p{Lu}\.)/gu, `$1${SKJULT}`);
}
const tilbake = (t: string) => t.replace(new RegExp(SKJULT, 'g'), '.');

/** Setningene i teksten, hver med avsluttende tegn og eventuelt avsluttende anførselstegn eller parentes */
export function setninger(t: string): string[] {
  const x = beskytt(t.replace(/\s+/g, ' ').trim());
  return (x.match(/[^.!?]+(?:[.!?]+[»")\]]*(?=\s|$)|$)/gu) || [x]).map((s) => tilbake(s).trim()).filter(Boolean);
}

/** Om teksten slutter med en hel setning */
export function slutterHelt(t: string): boolean {
  return /[.!?][»")\]]*\s*$/u.test(t.trim());
}

/** Hele setninger innenfor `maks` tegn. Finnes ingen setningsgrense innenfor rammen, beholdes første setning
 *  dersom den er kortere enn dobbel ramme; ellers kortes teksten ved et ordskille og merkes med « …». */
export function helSetning(t: string, maks: number): string {
  const x = (t || '').replace(/\s+/g, ' ').trim();
  if (x.length <= maks) return x;
  let ut = '';
  for (const s of setninger(x)) {
    const neste = ut ? `${ut} ${s}` : s;
    if (neste.length > maks) break;
    ut = neste;
  }
  if (ut) return ut;
  const forste = setninger(x)[0] || x;
  if (forste.length <= maks * 2 && slutterHelt(forste)) return forste;
  return `${x.slice(0, x.lastIndexOf(' ', maks)).replace(/[,;:\s]+$/u, '')} …`;
}

/** Fjerner en avbrutt setning på slutten av en lagret tekst (eldre analyser ble kortet ved et fast tegnantall).
 *  Er det ingen hel setning å falle tilbake på, merkes teksten som ufullstendig med « …». */
export function utenHalvSetning(t?: string): string {
  const x = (t || '').replace(/\s+/g, ' ').trim();
  // Korte plassholdere («ikke oppgitt») og tekster som slutter helt, står urørt
  if (!x || slutterHelt(x) || / …$/u.test(x) || (x.length < 40 && !/[.!?]/u.test(x))) return x;
  const s = setninger(x);
  const hele = s.filter((y) => slutterHelt(y));
  if (hele.length && slutterHelt(s[s.length - 2] || '')) return s.slice(0, -1).join(' ');
  return `${x.replace(/[,;:\s]+$/u, '')} …`;
}
