// Faste utløsere: Vercel Cron starter GitHub-jobbene til fast tid, fordi GitHubs egen planlegging
// starter dem mange timer for sent eller hopper over dem. Tidene er UTC, som i arbeidsflytene.
// Tidene må stemme med vercel.json (én oppføring per tid, sti /api/cron/<jobb>/<ttmm>).
export const JOBBER = {
  data: { fil: 'oppdater-data.yml', tider: ['05:17', '10:30'] },
  nyheter: { fil: 'pa-nyheter.yml', tider: Array.from({ length: 18 }, (_, i) => `${String(i + 5).padStart(2, '0')}:23`) },
  radar: { fil: 'radar.yml', tider: ['13:07', '20:07'] },
  selskaper: { fil: 'pa-selskaper.yml', tider: ['04:23'], ukedag: 1 },
} as const;

export type Jobb = keyof typeof JOBBER;
export const REPO = 'TheodorStoebnerWASK/WA-dashbord';
