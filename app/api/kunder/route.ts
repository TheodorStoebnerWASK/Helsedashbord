// Kundestatus og notater som hele teamet deler. Lagres som én privat JSON-fil i Vercel Blob,
// så ingenting havner i det offentlige repoet. Ruten ligger bak passordet (middleware).
import { lagKunderRute } from '@/lib/kunderRute';

export const dynamic = 'force-dynamic';
export const { GET, POST } = lagKunderRute('helse');
