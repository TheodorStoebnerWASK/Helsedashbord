// Ferdige grafoppskrifter som brukes på tvers av visningene.
import type { Data, Element } from './types';
import { S } from '@/lib/sektor';
import type { GrafSpec } from './graf';
import { PARTIER, PARTI_REKKEFOLGE, partiFarge, partiKort } from './parti';
import { telle, maneder, mndNokkel, mndNavn, sesjonKort, dagISesjon } from './analyse';

type Ctx = { data: Data; temaNavn: (id: string) => string; katFarge: (id: string) => string; katNavn: (id: string) => string };

const partiAv = (data: Data, e: Element) => (e.fra ? data.personer[e.fra]?.parti : undefined);

export function perParti(liste: Element[], c: Ctx, o: { tittel: string; undertittel?: string; id: string; etterKategori?: boolean }): GrafSpec {
  const partier = PARTI_REKKEFOLGE.filter((p) => liste.some((e) => partiAv(c.data, e) === p));
  if (o.etterKategori) {
    return {
      id: o.id, tittel: o.tittel, undertittel: o.undertittel, form: 'liggende', stablet: true,
      kategorier: partier.map((p) => PARTIER[p].navn),
      serier: c.data.taksonomi.kategorier.map((k) => ({
        navn: k.navn, farge: k.farge,
        data: partier.map((p) => liste.filter((e) => partiAv(c.data, e) === p && e.kategori === k.id).length),
      })),
    };
  }
  const m = telle(liste, (e) => partiAv(c.data, e));
  const sortert = partier.sort((a, b) => (m.get(b) || 0) - (m.get(a) || 0));
  return {
    id: o.id, tittel: o.tittel, undertittel: o.undertittel, form: 'liggende', enhet: 'stk',
    kategorier: sortert.map((p) => PARTIER[p].navn),
    serier: [{ navn: 'Antall', data: sortert.map((p) => m.get(p) || 0), fargerPerPunkt: sortert.map(partiFarge) }],
  };
}

export function perRepresentant(liste: Element[], c: Ctx, o: { tittel: string; undertittel?: string; id: string; topp?: number; kunKomite?: boolean }): GrafSpec {
  const m = telle(liste, (e) => e.fra);
  if (o.kunKomite) for (const id of [...m.keys()]) if (!c.data.komite.medlemmer.includes(id)) m.delete(id);
  const topp = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, o.topp ?? 15);
  const utenfor = topp.filter(([id]) => !c.data.komite.medlemmer.includes(id)).length;
  return {
    id: o.id, tittel: o.tittel, form: 'liggende', enhet: 'stk',
    undertittel: [o.undertittel, o.kunKomite ? `Medlemmer av ${S().komite.toLowerCase()}` : null, utenfor ? `Kursiv: ikke medlem av ${S().komite.toLowerCase()}` : null].filter(Boolean).join(' · '),
    kategoriStil: topp.map(([id]) => (c.data.komite.medlemmer.includes(id) ? null : 'dempet')),
    kategorier: topp.map(([id]) => `${c.data.personer[id]?.navn || id} (${partiKort(c.data.personer[id]?.parti)})`),
    serier: [{ navn: 'Antall', data: topp.map(([, n]) => n), fargerPerPunkt: topp.map(([id]) => partiFarge(c.data.personer[id]?.parti)) }],
  };
}

export function perTema(liste: Element[], c: Ctx, o: { tittel: string; undertittel?: string; id: string; topp?: number; kunHovedtema?: boolean }): GrafSpec {
  // «Partier, valg og regjeringer» ble tidligere satt som sidetema på nesten alle spørsmål; tell det bare der det er hovedområdet
  const m = telle(liste, (e) => (o.kunHovedtema ? e.temaer[0] : e.temaer.filter((t) => t !== 'partier' || e.kategori === 'politikk')));
  m.delete('annet');
  const topp = [...m.entries()].sort((a, b) => b[1] - a[1]).slice(0, o.topp ?? 15);
  const temaKat = Object.fromEntries(c.data.taksonomi.temaer.map((t) => [t.id, t.kategori]));
  return {
    id: o.id, tittel: o.tittel, undertittel: o.undertittel, form: 'liggende', enhet: 'stk',
    kategorier: topp.map(([id]) => c.temaNavn(id)),
    serier: [{ navn: 'Antall', data: topp.map(([, n]) => n), fargerPerPunkt: topp.map(([id]) => c.katFarge(temaKat[id])) }],
  };
}

export function kategoriOverTid(liste: Element[], c: Ctx, o: { tittel: string; undertittel?: string; id: string }): GrafSpec {
  const mnd = maneder();
  return {
    id: o.id, tittel: o.tittel, undertittel: o.undertittel, form: 'stolpe', stablet: true,
    kategorier: mnd.map(mndNavn),
    serier: c.data.taksonomi.kategorier.map((k) => ({
      navn: k.navn, farge: k.farge,
      data: mnd.map((m) => liste.filter((e) => e.kategori === k.id && e.dato && mndNokkel(e.dato) === m).length),
    })),
  };
}

export interface Enhet { id: string; navn: string; farge: string; treff: (e: Element) => boolean }

/** Sammenligning over tid (linjer, én per enhet). */
export function sammenlignOverTid(liste: Element[], enheter: Enhet[], o: { tittel: string; undertittel?: string; id: string; kumulativ?: boolean }): GrafSpec {
  const mnd = maneder();
  return {
    id: o.id, tittel: o.tittel, undertittel: o.undertittel, form: 'linje',
    kategorier: mnd.map(mndNavn),
    serier: enheter.map((en) => {
      let sum = 0;
      return {
        navn: en.navn, farge: en.farge,
        data: mnd.map((m) => {
          const n = liste.filter((e) => e.dato && mndNokkel(e.dato) === m && en.treff(e)).length;
          sum += n;
          return o.kumulativ ? sum : n;
        }),
      };
    }),
  };
}

/** Sammenligning per sesjon (grupperte stolper). «Samme periode» sammenligner like mange dager inn i hver sesjon. */
export function sammenlignPerSesjon(
  liste: Element[], enheter: Enhet[], sesjoner: string[],
  o: { tittel: string; undertittel?: string; id: string; sammePeriode?: boolean; enhet?: string },
): GrafSpec {
  const grense = o.sammePeriode ? dagISesjon(new Date().toISOString()) : Infinity;
  const l = liste.filter((e) => e.dato && dagISesjon(e.dato) <= grense);
  // Hver enhet beholder sin egen farge: eldste sesjon lysest, inneværende i full farge
  const n = sesjoner.length;
  const tone = (hex: string, lys: number) => {
    const h = hex.replace('#', ''); if (h.length !== 6) return hex;
    const k = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)).map((v) => Math.round(v + (255 - v) * lys));
    return '#' + k.map((v) => v.toString(16).padStart(2, '0')).join('');
  };
  return {
    id: o.id, tittel: o.tittel, form: 'stolpe', skjulLegende: true, enhet: o.enhet,
    undertittel: [o.undertittel, n > 1 ? `Lys stolpe: ${sesjoner.slice(0, -1).map(sesjonKort).join(', ')}. Mørk stolpe: ${sesjonKort(sesjoner[n - 1])}` : null].filter(Boolean).join(' · '),
    kategorier: enheter.map((e) => e.navn),
    serier: sesjoner.map((s, i) => {
      const lys = n > 1 ? ((n - 1 - i) / n) * 0.75 : 0;
      return {
        navn: `Sesjonen ${sesjonKort(s)}${o.sammePeriode ? ' (samme periode)' : ''}`,
        farge: tone('#4A4843', lys),
        fargerPerPunkt: enheter.map((en) => tone(en.farge, lys)),
        data: enheter.map((en) => l.filter((e) => e.sesjon === s && en.treff(e)).length),
      };
    }),
  };
}
