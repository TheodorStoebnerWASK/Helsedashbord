// Kundeoppfølging i WA Public Affairs: notater, ansvarlig og status per selskap (org.nr. som nøkkel).
// Privat Blob (kunder/pa.json), aldri i repoet. Selskaper havner her bare når en rådgiver gjør noe med dem,
// aldri fordi de finnes i markedsregisteret.
import { lagKunderRute } from '@/lib/kunderRute';

export const dynamic = 'force-dynamic';
export const { GET, POST } = lagKunderRute('pa');
