// Diskret metodeforklaring: forklaringer, forbehold og definisjoner som ikke skal stå i løpende visning.
// Lukket som standard; åpnes med et klikk (fungerer også på mobil, i motsetning til title-verktøytips).
export function Metode({ tittel = 'Metode', children }: { tittel?: string; children: React.ReactNode }) {
  return <details className="metode-tips"><summary>{tittel}</summary><div className="metode-tips-tekst">{children}</div></details>;
}
