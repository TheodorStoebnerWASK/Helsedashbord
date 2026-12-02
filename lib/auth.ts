// Enkel passordbeskyttelse som fungerer på alle Vercel-planer. Hvert dashbord har sitt eget passord:
//   WA Helse: DASHBOARD_PASSWORD · WA Maritim: DASHBOARD_PASSWORD_MARITIM · WA Kritisk infrastruktur: DASHBOARD_PASSWORD_KRITISK
//   WA Public Affairs: DASHBOARD_PASSWORD_PA
// Passordene settes KUN som miljøvariabler (i Vercel, eller i .env.local lokalt). De står bevisst ikke i koden,
// siden repoet kan være offentlig. Mangler variabelen, slipper ingen inn på det dashbordet.
export type Tilgang = 'helse' | 'maritim' | 'kritisk' | 'pa';
export const TILGANGER: Tilgang[] = ['helse', 'maritim', 'kritisk', 'pa'];
export const STI: Record<Tilgang, string> = { helse: '/', maritim: '/maritim', kritisk: '/kritisk', pa: '/pa' };
export const NAVN: Record<Tilgang, string> = { helse: 'WA Helse', maritim: 'WA Maritim', kritisk: 'WA Kritisk infrastruktur', pa: 'WA Public Affairs' };
export const COOKIE = 'wa_helse_tilgang';
export const cookieFor = (s: Tilgang) => (s === 'helse' ? COOKIE : `wa_${s}_tilgang`);

// Skrevet ut for hver variabel, så de også leses riktig i middleware
export const passord = (s: Tilgang = 'helse') =>
  (s === 'maritim' ? process.env.DASHBOARD_PASSWORD_MARITIM : s === 'kritisk' ? process.env.DASHBOARD_PASSWORD_KRITISK : s === 'pa' ? process.env.DASHBOARD_PASSWORD_PA : process.env.DASHBOARD_PASSWORD) || '';

export async function lagToken(pw: string, s: Tilgang = 'helse'): Promise<string> {
  const salt = process.env.AUTH_SECRET || 'wa-helsedashbord';
  // Helse beholder det gamle formatet, så ingen blir logget ut
  const data = new TextEncoder().encode(s === 'helse' ? `${salt}:${pw}` : `${salt}:${s}:${pw}`);
  const hash = await crypto.subtle.digest('SHA-256', data);
  return Array.from(new Uint8Array(hash), (b) => b.toString(16).padStart(2, '0')).join('');
}

/** Hvilket dashbord en adresse hører til. */
export const tilgangFor = (sti: string): Tilgang | null =>
  /^\/(api\/)?maritim(\/|$)/.test(sti) ? 'maritim' : /^\/(api\/)?kritisk(\/|$)/.test(sti) ? 'kritisk' : /^\/(api\/)?pa(\/|$)/.test(sti) ? 'pa' : /^\/api\/(tilgang|logout)$/.test(sti) ? null : 'helse';

/** Dashbordene den innloggede har tilgang til, ut fra informasjonskapslene. */
export async function tilganger(hent: (navn: string) => string | undefined): Promise<Tilgang[]> {
  const ut: Tilgang[] = [];
  for (const s of TILGANGER) {
    const pw = passord(s), c = hent(cookieFor(s));
    if (pw && c && c === (await lagToken(pw, s))) ut.push(s);
  }
  return ut;
}
