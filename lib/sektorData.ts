// Datagrunnlaget for WA Helse, WA Maritim og WA Kritisk infrastruktur slik API-rutene sender det.
import helse from '@/data/dashboard.json';
import maritim from '@/data/maritim/dashboard.json';
import kritisk from '@/data/kritisk/dashboard.json';
import faste from '@/config/maritim/faste-prosesser.json';
import { delOpp } from './delData';

type Rå = Parameters<typeof delOpp>[0];

export const helseData = delOpp(helse as unknown as Rå);
// Faste årlige prosesser (kvoteråd, forhandlinger, IMO-møter, rapporteringsfrister) legges inn i kalenderen
export const maritimData = delOpp({ ...(maritim as unknown as Rå), kalender: { ...(maritim as { kalender?: object }).kalender, faste: faste.prosesser } } as Rå);
export const kritiskData = delOpp(kritisk as unknown as Rå);
