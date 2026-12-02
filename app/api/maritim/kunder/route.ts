// Pitch, kontakter, møter og notater for dette dashbordet. Privat Blob (kunder/maritim.json), aldri i repoet.
import { lagKunderRute } from '@/lib/kunderRute';

export const dynamic = 'force-dynamic';
export const { GET, POST } = lagKunderRute('maritim');
