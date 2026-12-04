'use client';
// WA Public Affairs: hele Stortinget i tall. Spørsmål og saker per komitéområde og parti, hvem som spør hvem,
// svartider, regjering mot opposisjon og utviklingen over tid.
import { useMemo, useState } from 'react';
import { useData, Seksjon, Segment, Stat } from '../../felles';
import { Graf } from '../../Graf';
import type { GrafSpec } from '@/lib/graf';
import { PARTIER, PARTI_REKKEFOLGE, partiFarge, partiKort } from '@/lib/parti';
import { maneder, mndNavn, mndNokkel } from '@/lib/analyse';
import { kategoriOverTid } from '@/lib/byggere';
import type { Element } from '@/lib/types';

const SP = ['skriftlig', 'muntlig', 'interpellasjon'];
const dager = (a?: string, b?: string) => (a && b ? (new Date(b).getTime() - new Date(a).getTime()) / 86400000 : null);
const kortKomite = (n: string) => n.replace(/^(Stortingets )?/, '').replace(/komiteen$/, '').replace(/-$/, '');
const statsrad = (til?: string) => (til || '').replace(/^(statsråd|statsminister)\s*/i, (m) => m).trim();

export type StatDel = 'alle' | 'dagsorden' | 'aktivitet' | 'regjering';

export function PaStatistikk({ del = 'alle' }: { del?: StatDel } = {}) {
  const vis = (...d: StatDel[]) => del === 'alle' || d.includes(del);
  const c = useData();
  const { data, filtrert } = c;
  const [type, setType] = useState<'skriftlig' | 'alle'>('skriftlig');
  const sp = useMemo(() => filtrert.filter((e) => (type === 'alle' ? SP.includes(e.type) : e.type === 'skriftlig')), [filtrert, type]);
  const saker = useMemo(() => filtrert.filter((e) => e.type === 'sak'), [filtrert]);
  const horinger = useMemo(() => filtrert.filter((e) => e.type === 'horing'), [filtrert]);
  const kat = data.taksonomi.kategorier as { id: string; navn: string; farge: string; komite?: string }[];
  const komiteKat = kat.filter((k) => k.komite);
  const parti = (e: Element) => (e.fra ? data.personer[e.fra]?.parti : undefined);
  // Regjeringspartiene: partiene til statsrådene
  const regjering = useMemo(() => new Set((data.hod?.personer || []).filter((p) => p.statsraad && p.parti).map((p) => p.parti === 'Ap' ? 'A' : p.parti!)), [data]);
  const seter = useMemo(() => {
    const m: Record<string, number> = {};
    for (const p of Object.values(data.personer)) if (p.aktiv && !p.vara && p.parti) m[p.parti] = (m[p.parti] || 0) + 1;
    return m;
  }, [data]);
  const partier = PARTI_REKKEFOLGE.filter((p) => sp.some((e) => parti(e) === p));
  const etikett = type === 'skriftlig' ? 'Skriftlige spørsmål' : 'Spørsmål';

  const svartid = useMemo(() => sp.filter((e) => e.type === 'skriftlig').map((e) => dager(e.dato, e.besvartDato)).filter((x): x is number => x != null && x >= 0 && x < 200), [sp]);
  const snittSvar = svartid.length ? svartid.reduce((a, b) => a + b, 0) / svartid.length : 0;
  const ubesvart = sp.filter((e) => e.type === 'skriftlig' && !e.besvartDato).length;

  const perMnd = useMemo(() => kategoriOverTid(sp, c, { id: `pa-stat-mnd-${type}`, tittel: `${etikett} per måned`, undertittel: 'Fordelt på komitéområde' }), [sp, c, type, etikett]);
  const perPartiSete: GrafSpec = useMemo(() => ({
    id: `pa-stat-parti-sete-${type}`, tittel: `${etikett} per representant`, undertittel: 'Antall spørsmål delt på partiets faste representanter', form: 'stolpe', kilde: 'Stortinget',
    kategorier: partier.map((p) => partiKort(p)),
    serier: [{ navn: 'Per representant', data: partier.map((p) => Math.round((sp.filter((e) => parti(e) === p).length / Math.max(1, seter[p] || 1)) * 10) / 10), fargerPerPunkt: partier.map(partiFarge) }],
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }), [sp, partier, seter, type]);
  const regOpp: GrafSpec = useMemo(() => {
    const mnd = maneder().slice(-24);
    return {
      id: `pa-stat-regopp-${type}`, tittel: `${etikett} fra regjeringspartier og opposisjon`, undertittel: `Per måned. Regjeringspartier: ${[...regjering].map((p) => partiKort(p)).join(', ') || 'ukjent'}`, form: 'stolpe', stablet: true, kilde: 'Stortinget',
      kategorier: mnd.map(mndNavn),
      serier: [
        { navn: 'Opposisjonen', farge: '#2F86B8', data: mnd.map((m) => sp.filter((e) => e.dato && mndNokkel(e.dato) === m && parti(e) && !regjering.has(parti(e)!)).length) },
        { navn: 'Regjeringspartier', farge: '#E5402A', data: mnd.map((m) => sp.filter((e) => e.dato && mndNokkel(e.dato) === m && parti(e) && regjering.has(parti(e)!)).length) },
      ],
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sp, regjering, type]);
  const tilStatsrad: GrafSpec = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of sp) if (e.til) m.set(statsrad(e.til), (m.get(statsrad(e.til)) || 0) + 1);
    const topp = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 20);
    return { id: `pa-stat-til-${type}`, tittel: `Hvem får flest spørsmål`, undertittel: `${etikett} per statsråd`, form: 'liggende', kilde: 'Stortinget', kategorier: topp.map(([n]) => n.charAt(0).toUpperCase() + n.slice(1)), serier: [{ navn: 'Spørsmål', farge: '#2F86B8', data: topp.map(([, n]) => n) }] };
  }, [sp, type, etikett]);
  const svarPerStatsrad: GrafSpec = useMemo(() => {
    const m = new Map<string, number[]>();
    for (const e of sp) { const d = e.type === 'skriftlig' ? dager(e.dato, e.besvartDato) : null; if (e.til && d != null && d >= 0 && d < 200) m.set(statsrad(e.til), [...(m.get(statsrad(e.til)) || []), d]); }
    const rader = [...m.entries()].filter(([, l]) => l.length >= 5).map(([n, l]) => [n, Math.round((l.reduce((a, b) => a + b, 0) / l.length) * 10) / 10] as const).sort((a, b) => b[1] - a[1]).slice(0, 20);
    return { id: 'pa-stat-svartid', tittel: 'Svartid på skriftlige spørsmål', undertittel: 'Gjennomsnittlig antall dager fra spørsmålet ble stilt til svaret kom (minst 5 svar). Fristen er seks virkedager.', form: 'liggende', enhet: 'dager', kilde: 'Stortinget', kategorier: rader.map(([n]) => n.charAt(0).toUpperCase() + n.slice(1)), serier: [{ navn: 'Dager', farge: '#DDA21A', data: rader.map(([, v]) => v) }] };
  }, [sp]);
  const mestAktive: GrafSpec = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of sp) if (e.fra) m.set(e.fra, (m.get(e.fra) || 0) + 1);
    const topp = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 15);
    return { id: `pa-stat-aktive-${type}`, tittel: 'Mest aktive spørrere', undertittel: etikett, form: 'liggende', kilde: 'Stortinget', kategorier: topp.map(([id]) => `${data.personer[id]?.navn} (${partiKort(data.personer[id]?.parti)})`), serier: [{ navn: 'Spørsmål', data: topp.map(([, n]) => n), fargerPerPunkt: topp.map(([id]) => partiFarge(data.personer[id]?.parti)) }] };
  }, [sp, data, type, etikett]);
  const sakerPerKomite: GrafSpec = useMemo(() => {
    const rader = komiteKat.map((k) => ({ k, alle: saker.filter((e) => e.kategori === k.id), h: horinger.filter((e) => e.kategori === k.id).length })).sort((a, b) => b.alle.length - a.alle.length);
    return {
      id: 'pa-stat-saker-komite', tittel: 'Saker og høringer per komité', undertittel: 'Saker i perioden etter status, og høringer', form: 'liggende', stablet: true, kilde: 'Stortinget',
      kategorier: rader.map((r) => kortKomite(data.komiteNavn[r.k.komite!] || r.k.navn)),
      serier: [
        { navn: 'Til behandling', farge: '#E5402A', data: rader.map((r) => r.alle.filter((e) => e.status === 'Til behandling' || e.status === 'Varslet').length) },
        { navn: 'Behandlet', farge: '#2F86B8', data: rader.map((r) => r.alle.filter((e) => e.status !== 'Til behandling' && e.status !== 'Varslet').length) },
        { navn: 'Høringer', farge: '#DDA21A', data: rader.map((r) => r.h) },
      ],
    };
  }, [saker, horinger, komiteKat, data]);
  const sakstyper: GrafSpec = useMemo(() => {
    const m = new Map<string, number>();
    for (const e of saker) { const t = e.sakType || e.dokType || 'Annet'; m.set(t, (m.get(t) || 0) + 1); }
    const topp = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10);
    return { id: 'pa-stat-sakstyper', tittel: 'Sakene etter type', form: 'liggende', kilde: 'Stortinget', kategorier: topp.map(([t]) => t.charAt(0).toUpperCase() + t.slice(1)), serier: [{ navn: 'Saker', farge: '#2E9E6E', data: topp.map(([, n]) => n) }] };
  }, [saker]);
  const representanterPerParti: GrafSpec = useMemo(() => {
    const p = PARTI_REKKEFOLGE.filter((x) => seter[x]);
    return { id: 'pa-stat-seter', tittel: 'Stortinget: representanter per parti', undertittel: `${Object.values(seter).reduce((a, b) => a + b, 0)} faste representanter. 85 gir flertall.`, form: 'stolpe', kilde: 'Stortinget', kategorier: p.map((x) => partiKort(x)), serier: [{ navn: 'Representanter', data: p.map((x) => seter[x]), fargerPerPunkt: p.map(partiFarge) }] };
  }, [seter]);

  // Kryss: parti × komitéområde
  const kryss = useMemo(() => partier.map((p) => ({ p, tall: komiteKat.map((k) => sp.filter((e) => parti(e) === p && e.kategori === k.id).length) })),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sp, partier, komiteKat]);
  const kryssMaks = Math.max(1, ...kryss.flatMap((r) => r.tall));

  return (
    <>
      <div className="lokale-filtre">
        <Segment etikett="Spørsmål" verdi={type} sett={setType} valg={[{ id: 'skriftlig', navn: 'Skriftlige spørsmål' }, { id: 'alle', navn: 'Alle spørsmål' }]} />
      </div>
      {vis('regjering', 'aktivitet') && <div className="stats kompakt">
        <Stat tall={sp.length.toLocaleString('nb-NO')} etikett={etikett.toLowerCase()} hint="i valgt periode" />
        <Stat tall={snittSvar ? `${snittSvar.toLocaleString('nb-NO', { maximumFractionDigits: 1 })} d` : '–'} etikett="gjennomsnittlig svartid" hint="skriftlige spørsmål" />
        <Stat tall={ubesvart} etikett="skriftlige spørsmål venter på svar" />
        <Stat tall={saker.length} etikett="saker i Stortinget" hint={`${saker.filter((e) => e.status === 'Til behandling').length} til behandling`} />
        <Stat tall={horinger.length} etikett="høringer i komiteene" />
      </div>}
      {vis('dagsorden') && <Graf spec={perMnd} hoyde={340} />}
      {vis('aktivitet') && <div className="rutenett-2">
        <Graf spec={regOpp} />
        <Graf spec={perPartiSete} />
      </div>}
      {vis('dagsorden') && <Seksjon tittel={`${etikett} etter parti og komitéområde`}>
        <div className="tabell-rull">
          <table className="pa-tabell kryss">
            <thead><tr><th>Parti</th>{komiteKat.map((k) => <th key={k.id} title={data.komiteNavn[k.komite!]}>{kortKomite(data.komiteNavn[k.komite!] || k.navn)}</th>)}<th>Sum</th></tr></thead>
            <tbody>
              {kryss.map((r) => (
                <tr key={r.p}>
                  <td><i className="prikk" style={{ background: partiFarge(r.p) }} /> {PARTIER[r.p]?.navn}</td>
                  {r.tall.map((n, i) => <td key={i} style={{ background: n ? `rgba(47,134,184,${0.08 + (n / kryssMaks) * 0.75})` : undefined, color: n / kryssMaks > 0.55 ? '#fff' : undefined }}>{n || ''}</td>)}
                  <td><strong>{r.tall.reduce((a, b) => a + b, 0)}</strong></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className="dempet liten-tekst">Mørkere farge betyr flere spørsmål. Spørsmålene får området til statsråden de er stilt til.</p>
      </Seksjon>}
      {vis('regjering') && <div className="rutenett-2">
        <Graf spec={tilStatsrad} />
        <Graf spec={svarPerStatsrad} />
      </div>}
      {vis('aktivitet') && <div className="rutenett-2">
        <Graf spec={mestAktive} />
        <Graf spec={representanterPerParti} />
      </div>}
      {vis('aktivitet') && <div className="rutenett-2">
        <Graf spec={sakerPerKomite} />
        <Graf spec={sakstyper} />
      </div>}
    </>
  );
}
