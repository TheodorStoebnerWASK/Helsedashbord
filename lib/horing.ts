// Stortinget lar skriftlige høringer stå som «Aktiv» også etter at innspillsfristen har gått ut.
// Statusen som vises, regnes derfor ut fra fristen og høringstidspunktene.
type H = { horingStatus?: string; frist?: string; skriftlig?: boolean; tider?: { tid: string; sted?: string }[] };

export function horingStatus(e: H, na = new Date().toISOString()): string | undefined {
  if (e.horingStatus !== 'Aktiv') return e.horingStatus;
  const slutt = [e.frist, ...(e.tider || []).map((t) => t.tid)].filter(Boolean).sort().pop();
  if (!slutt || slutt >= na) return e.horingStatus;
  const muntlig = (e.tider || []).some((t) => t.sted && t.sted !== 'skriftlig');
  return muntlig ? 'Avholdt' : 'Innspillsfristen er ute';
}
