'use client';
// Mini-tidslinje fra publisering til frist: hvor langt fristen har kommet, med i dag markert og dager igjen.
// Brukes ved høringer (regjeringen og Stortinget) og andre saker med en kjent frist eller behandling.
const dag = (iso: string) => Date.parse(iso.slice(0, 10) + 'T12:00:00Z');
const kort = (iso: string) => new Date(dag(iso)).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function FristLinje({ fra, til, etikett = 'Frist', bred = false }: { fra?: string | null; til: string; etikett?: string; bred?: boolean }) {
  const idag = dag(new Date().toISOString());
  const slutt = dag(til);
  const start = fra ? Math.min(dag(fra), idag) : idag;
  const lengde = Math.max(slutt - start, 864e5);
  const andel = Math.max(0, Math.min(1, (idag - start) / lengde));
  const igjen = Math.round((slutt - idag) / 864e5);
  const tone = igjen < 0 ? 'passert' : igjen <= 7 ? 'snart' : igjen <= 21 ? 'naer' : 'god';
  return (
    <span className={`frist-linje frist-${tone}${bred ? ' frist-linje--bred' : ''}`} title={`${fra ? `Publisert ${kort(fra)}. ` : ''}${etikett} ${kort(til)}.`}>
      {/* Uten kjent startdato vises bare nedtellingen: et spor ville vært konstruert */}
      {fra && <span className="frist-spor" aria-hidden>
        <i className="frist-fyll" style={{ width: `${andel * 100}%` }} />
        <i className="frist-idag" style={{ left: `${andel * 100}%` }} />
      </span>}
      <span className="frist-tekst">{igjen < 0 ? `${etikett.toLowerCase()} passert ${kort(til)}` : igjen === 0 ? `${etikett.toLowerCase()} i dag` : `${igjen} d igjen`}</span>
    </span>
  );
}
