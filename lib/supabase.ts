// Supabase via REST (ingen klientbibliotek). Nøklene legges inn av Supabase-integrasjonen i Vercel og brukes bare på serveren,
// bortsett fra den offentlige nøkkelen, som bare kan logge inn (tabellen har RLS uten policyer).

export const sbUrl = () => (process.env.SUPABASE_URL || process.env.NEXT_PUBLIC_SUPABASE_URL || '').replace(/\/$/, '');
const offentlig = () => process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY || process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || process.env.SUPABASE_ANON_KEY || '';
const hemmelig = () => process.env.SUPABASE_SECRET_KEY || process.env.SUPABASE_SERVICE_ROLE_KEY || '';

export const sbInnlogging = () => !!(sbUrl() && offentlig());
export const sbLagring = () => !!(sbUrl() && hemmelig());
/** Lagringen bytter til Supabase først når LAGRING=supabase er satt i Vercel (etter selvtest og flytting). */
export const supabaseAktiv = () => process.env.LAGRING === 'supabase' && sbLagring();

/** De nye nøklene (sb_…) sendes bare som apikey; de gamle JWT-nøklene også som Bearer. */
const hoder = (n: string, ekstra: Record<string, string> = {}) => ({ apikey: n, ...(n.startsWith('eyJ') ? { Authorization: `Bearer ${n}` } : {}), ...ekstra });

// ---------- Lagring (tabellen public.dokumenter) ----------
export interface Rad<T> { data: T; versjon: number }
const rest = (q: string) => `${sbUrl()}/rest/v1/dokumenter${q}`;
const enc = encodeURIComponent;

export async function sbLes<T>(sti: string): Promise<Rad<T> | null> {
  const r = await fetch(rest(`?sti=eq.${enc(sti)}&select=data,versjon`), { headers: hoder(hemmelig()), cache: 'no-store' });
  if (!r.ok) throw new Error(`Supabase lesing ${r.status}: ${(await r.text()).slice(0, 200)}`);
  const rader = (await r.json()) as Rad<T>[];
  return rader[0] ?? null;
}

/** Ny rad. Returnerer false hvis raden allerede finnes. */
export async function sbNy(sti: string, data: unknown): Promise<boolean> {
  const r = await fetch(rest(''), { method: 'POST', headers: hoder(hemmelig(), { 'Content-Type': 'application/json', Prefer: 'return=minimal' }), body: JSON.stringify({ sti, data, versjon: 1 }) });
  if (r.status === 409) return false;
  if (!r.ok) throw new Error(`Supabase lagring ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return true;
}

/** Oppdaterer bare hvis ingen andre har lagret siden versjonen ble lest. Returnerer false ved konflikt. */
export async function sbOppdater(sti: string, data: unknown, versjon: number): Promise<boolean> {
  const r = await fetch(rest(`?sti=eq.${enc(sti)}&versjon=eq.${versjon}`), {
    method: 'PATCH', headers: hoder(hemmelig(), { 'Content-Type': 'application/json', Prefer: 'return=representation' }),
    body: JSON.stringify({ data, versjon: versjon + 1, oppdatert: new Date().toISOString() }),
  });
  if (!r.ok) throw new Error(`Supabase lagring ${r.status}: ${(await r.text()).slice(0, 200)}`);
  return ((await r.json()) as unknown[]).length > 0;
}

/** Skriver uansett (brukes bare ved flytting fra Blob før Supabase er tatt i bruk). */
export async function sbSkriv(sti: string, data: unknown): Promise<void> {
  const r = await fetch(rest('?on_conflict=sti'), { method: 'POST', headers: hoder(hemmelig(), { 'Content-Type': 'application/json', Prefer: 'resolution=merge-duplicates,return=minimal' }), body: JSON.stringify({ sti, data, versjon: 1, oppdatert: new Date().toISOString() }) });
  if (!r.ok) throw new Error(`Supabase lagring ${r.status}: ${(await r.text()).slice(0, 200)}`);
}

export async function sbSlett(sti: string): Promise<void> {
  const r = await fetch(rest(`?sti=eq.${enc(sti)}`), { method: 'DELETE', headers: hoder(hemmelig()) });
  if (!r.ok) throw new Error(`Supabase sletting ${r.status}`);
}

export async function sbStier(): Promise<string[]> {
  const r = await fetch(rest('?select=sti&order=sti'), { headers: hoder(hemmelig()), cache: 'no-store' });
  if (!r.ok) throw new Error(`Supabase lesing ${r.status}`);
  return ((await r.json()) as { sti: string }[]).map((x) => x.sti);
}

// ---------- Innlogging (Supabase Auth) ----------
const auth = (sti: string) => `${sbUrl()}/auth/v1/${sti}`;

/** E-post og passord. Returnerer e-postadressen ved riktig innlogging. */
export async function sbLoggInn(epost: string, pw: string): Promise<string | null> {
  const r = await fetch(auth('token?grant_type=password'), { method: 'POST', headers: hoder(offentlig(), { 'Content-Type': 'application/json' }), body: JSON.stringify({ email: epost, password: pw }) });
  if (!r.ok) return null;
  return ((await r.json()) as { user?: { email?: string } }).user?.email?.toLowerCase() || null;
}

/** Setter passord med tilgangsnøkkelen fra invitasjons- eller tilbakestillingslenken. */
export async function sbSettPassord(tilgang: string, pw: string): Promise<{ epost?: string; feil?: string }> {
  const r = await fetch(auth('user'), { method: 'PUT', headers: { apikey: offentlig(), Authorization: `Bearer ${tilgang}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ password: pw }) });
  const j = (await r.json().catch(() => ({}))) as { email?: string; msg?: string; error_description?: string; message?: string };
  if (!r.ok) return { feil: j.msg || j.error_description || j.message || `Feil ${r.status}` };
  return { epost: j.email?.toLowerCase() };
}

/** Sender lenke for nytt passord. Svarer likt uansett om adressen finnes. */
export async function sbGlemtPassord(epost: string, tilbake: string): Promise<void> {
  await fetch(`${auth('recover')}?redirect_to=${enc(tilbake)}`, { method: 'POST', headers: hoder(offentlig(), { 'Content-Type': 'application/json' }), body: JSON.stringify({ email: epost }) }).catch(() => null);
}
