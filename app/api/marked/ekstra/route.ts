// Legg til et selskap i markedslisten: søk i Brønnøysund, hent tall og lagre privat.
import { lagEkstraRute } from '@/lib/ekstraRute';
import data from '@/data/marked.json';
import type { MarkedData } from '@/lib/types';

export const dynamic = 'force-dynamic';
export const { GET, POST, DELETE } = lagEkstraRute('helse', data as unknown as MarkedData);
