// Legg til et selskap i markedslisten for dette dashbordet: søk i Brønnøysund, hent tall og lagre privat (aldri i repoet).
import cfg from '@/config/maritim/selskaper.json';
import tall from '@/data/maritim/marked.json';
import { lagEkstraRute } from '@/lib/ekstraRute';
import { tilMarkedData, type SektorMarked, type SektorTall } from '@/lib/sektorMarked';

export const dynamic = 'force-dynamic';
export const { GET, POST, DELETE } = lagEkstraRute('maritim', tilMarkedData(cfg as SektorMarked, tall as SektorTall));
