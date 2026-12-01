// WA Helse-teamet som kan ha pitchansvar. Bildene ligger i public/team.
export const TEAM = [
  { id: 'geiro', navn: 'Geiro', fullt: 'Geiro Harnes' },
  { id: 'nicklas', navn: 'Nicklas', fullt: 'Nicklas Storeng Smelror' },
  { id: 'sebastian', navn: 'Sebastian', fullt: 'Sebastian Otterhals' },
  { id: 'theodor', navn: 'Theodor', fullt: 'Theodor Kilen Stoebner' },
] as const;
export type TeamNavn = (typeof TEAM)[number]['navn'];
/** Finner teammedlemmet ut fra et fritt navn («geiro», «Seb» osv.). */
export const finnTeam = (t?: string) => {
  const x = (t || '').trim().toLowerCase();
  if (!x) return undefined;
  return TEAM.find((p) => p.id === x || p.navn.toLowerCase() === x || p.fullt.toLowerCase() === x || (x.length >= 3 && p.id.startsWith(x)));
};
