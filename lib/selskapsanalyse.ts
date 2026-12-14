// Felles analyse av ett selskap: metoder i Nye metoder, EMA, pipeline, blå resept, anledninger til kontakt
// og tidslinje. Brukes av Selskapsradaren, Salgsmuligheter og selskapsrapporten (PDF), så reglene er like overalt.
import type { AccessData, MarkedData, Metode, Nyhet, Selskap } from './types';
type NyhetMedUrl = Nyhet & { url: string };
import { legemiddelNokkel, veienTilNorge, terapiomrade } from './studier';
import { sakslisteTreff, blaresept, konkurrenter, merkenavn, rxAv, BLA_STATUS_FORKLARING } from './kundesignal';
import { datoKort } from './analyse';

export const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const KURS: Record<string, number> = { NOK: 1, EUR: 11.6, USD: 10.6, SEK: 1.0, DKK: 1.55, GBP: 13.6, CHF: 12.4 };
export const mill = (v: number | null | undefined, valuta = 'NOK') => (v == null ? null : Math.round((v * (KURS[valuta] || 1)) / 1e6));
const dagerSiden = (d: string) => Math.round((Date.now() - new Date(d).getTime()) / 86400000);
export const mndSiden = (d: string) => Math.max(0, Math.round(dagerSiden(d) / 30.4));
const BESTILT = ['full', 'forenklet', 'prisnotat'];
const dagerFra = (n: number) => new Date(Date.now() + n * 86400000).toISOString().slice(0, 10);

/** Rent søkenavn: «Roche Norge» → «Roche», «Novo Nordisk Norway» → «Novo Nordisk». */
export const sokenavn = (s: Selskap) => s.navn.replace(/\(.*?\)/g, '').replace(/\b(Norge|Norway|Nordic|Nordics|Scandinavia|AS|ASA|NUF)\b/gi, '').replace(/\s+/g, ' ').trim();

/** «Obinutuzumab (Gazyvaro) i kombinasjon med … til behandling av …» → legemiddel og indikasjon hver for seg. */
export function delTittel(t: string) {
  const m = /^(.{3,90}?\))\s*(.*)$/.exec(t);
  const navn = m ? m[1] : t.split(/\s+(?:til|som|ved|i kombinasjon)\s+/)[0].slice(0, 80);
  const rest = (m ? m[2] : t.slice(navn.length)).replace(/^[\s–-]+/, '').replace(/^(som monoterapi |i kombinasjon med [^,]+? )?(til behandling av |til |ved |for )/i, '');
  return { navn, indikasjon: rest.charAt(0).toUpperCase() + rest.slice(1) };
}

export type Fase = 'vurdering' | 'innfort' | 'ikke-innfort' | 'avsluttet';
export interface MetodeRad { id: string; m: Metode; fase: Fase; dato: string; bestilt?: string; navn: string; indikasjon: string; omrade: string }

export function fase(m: Metode): { fase: Fase; dato: string; bestilt?: string } {
  const siste = m.h.at(-1)!;
  const bsf = [...m.h].reverse().find((h) => h.f === 'bsf');
  const bestilt = m.h.find((h) => h.f === 'bf' && BESTILT.includes(h.s))?.d;
  if (bsf?.s === 'innfort') return { fase: 'innfort', dato: bsf.d, bestilt };
  if (bsf?.s === 'ikke-innfort') return { fase: 'ikke-innfort', dato: bsf.d, bestilt };
  const sisteBf = [...m.h].reverse().find((h) => h.f === 'bf');
  if (!bsf && sisteBf && ['avsluttet', 'ikke-oppdrag'].includes(sisteBf.s)) return { fase: 'avsluttet', dato: sisteBf.d, bestilt };
  return { fase: 'vurdering', dato: siste.d, bestilt };
}

export const FASER: { id: Fase; navn: string; farge: string; hjelp: string }[] = [
  { id: 'vurdering', navn: 'Under vurdering', farge: '#2F86B8', hjelp: 'Bestilt i Bestillerforum, venter på beslutning' },
  { id: 'innfort', navn: 'Innført', farge: '#2E9E6E', hjelp: 'Ja i Beslutningsforum' },
  { id: 'ikke-innfort', navn: 'Ikke innført', farge: '#E5402A', hjelp: 'Nei i Beslutningsforum, ofte på grunn av pris' },
  { id: 'avsluttet', navn: 'Avsluttet', farge: '#8A877F', hjelp: 'Avsluttet eller ikke gitt oppdrag' },
];

/** En anledning til kontakt. «navn» vises i fet skrift foran teksten. */
export interface Anledning { type: string; farge: string; dato: string; vekt: number; navn: string; tekst: string; url?: string; urlTekst?: string }
export interface Hendelse { dato: string; type: string; farge: string; navn?: string; tekst: string; url?: string }

const BSF_TEKST: Record<string, string> = { innfort: 'innført', 'ikke-innfort': 'ikke innført', utsatt: 'utsatt' };
const BF_TEKST: Record<string, string> = { full: 'full metodevurdering bestilt', forenklet: 'forenklet vurdering bestilt', prisnotat: 'prisnotat bestilt', avsluttet: 'avsluttet', 'ikke-oppdrag': 'ikke gitt oppdrag', utsatt: 'utsatt' };
const EMA_TEKST: Record<string, string> = { opinion: 'positiv CHMP-opinion', godkjent: 'godkjent i EU', avslag: 'avslag', trukket: 'søknad trukket' };

/** Ordene selskapet omtales med: søkenavn, merkenavn og egne ord. */
export function selskapsOrd(s: Selskap, merker: string[], ekstra = '') {
  return [esc(sokenavn(s)) + '\\b', ...merker.map((m) => esc(m) + '\\b'), ...ekstra.split(',').map((x) => x.trim()).filter(Boolean)];
}
export function ordRegex(ord: string[]) {
  return new RegExp(ord.map((o) => o.replaceAll('\\b', '(?![\\p{L}\\d])')).map((o) => `(?<![\\p{L}\\d])${o}`).join('|'), 'iu');
}

/** Alt om ett selskap. Uten nyheter/marked blir omtale og konkurrenter tomme (raskere for mange selskaper). */
export function analyserSelskap(s: Selskap, acc: AccessData, opts: { nyheter?: NyhetMedUrl[]; marked?: MarkedData; ekstra?: string } = {}) {
  const rx = rxAv(s.match);
  const idag = new Date().toISOString().slice(0, 10);
  const aarSiden = dagerFra(-365);
  const omAar = dagerFra(365).slice(0, 7);
  const merker = merkenavn(s, acc);
  const metoder: MetodeRad[] = Object.entries(acc.metoder || {}).filter(([, m]) => rx && m.selskap && rx.test(m.selskap)).map(([id, m]) => {
    const { navn, indikasjon } = delTittel(m.tittel);
    return { id, m, ...fase(m), navn, indikasjon, omrade: terapiomrade(m.tittel) };
  }).sort((a, b) => b.dato.localeCompare(a.dato));
  const ema = (acc.ema || []).filter((e) => rx && rx.test(e.innehaver || ''));
  const ord = selskapsOrd(s, merker, opts.ekstra);
  const ordRx = ordRegex(ord);
  const omtale = (opts.nyheter || []).filter((n) => ordRx.test(`${n.t} ${n.i || ''}`));
  const pipeline = (s.studier || []).map((x) => ({ ...x, veien: veienTilNorge(x.ferdig), omrade: terapiomrade(`${x.tilstand.join(' ')} ${x.t}`), nokkel: legemiddelNokkel(x.legemiddel) }));
  const grense = aarSiden.slice(0, 7);
  const naer = (f?: string) => (!f ? '9999' : f.slice(0, 7) < grense ? `5${f}` : f);
  pipeline.sort((a, b) => naer(a.ferdig).localeCompare(naer(b.ferdig)));
  const nesteMote = (acc.moteplan?.beslutningsforum || []).find((d) => d >= idag);

  // Anledninger til kontakt: regelbaserte, med vekt for rekkefølge
  const anl: Anledning[] = [];
  for (const x of metoder) {
    if (x.fase === 'ikke-innfort' && x.dato >= dagerFra(-540)) {
      anl.push({ type: 'Ikke innført', farge: '#E5402A', dato: x.dato, vekt: 3, navn: x.navn, tekst: `ble ikke innført i Beslutningsforum ${datoKort(x.dato)} (${x.id}${x.indikasjon ? `, ${x.indikasjon.slice(0, 90).toLowerCase()}` : ''}).` });
    }
    if (x.fase === 'vurdering' && x.bestilt && x.bestilt >= dagerFra(-730)) {
      anl.push({ type: 'Venter på beslutning', farge: '#2F86B8', dato: x.bestilt, vekt: 2, navn: x.navn, tekst: `metodevurdering bestilt ${datoKort(x.bestilt)}, ${mndSiden(x.bestilt)} ${mndSiden(x.bestilt) === 1 ? "måned" : "måneder"} siden (${x.id}).${nesteMote ? ` Neste møte i Beslutningsforum er ${datoKort(nesteMote)}.` : ''}` });
    }
  }
  for (const e of ema.filter((e) => e.dato >= aarSiden && (e.type === 'godkjent' || e.type === 'opinion'))) {
    const iNm = metoder.some((x) => x.m.tittel.toLowerCase().includes(e.navn.toLowerCase()));
    anl.push({ type: e.type === 'godkjent' ? 'Ny EU-godkjenning' : 'Positiv CHMP-opinion', farge: '#8A5AB0', dato: e.dato, vekt: iNm ? 1 : 2.5, navn: e.navn, tekst: `${e.type === 'godkjent' ? 'fikk markedsføringstillatelse i EU' : 'fikk positiv anbefaling fra EMA'} ${datoKort(e.dato)}${e.omrade.length ? ` (${e.omrade.slice(0, 2).join(', ')})` : ''}. ${iNm ? 'Ligger allerede i Nye metoder.' : 'Ingen sak funnet i Nye metoder ennå.'}`, url: e.url });
  }
  const snart = pipeline.filter((x) => x.ferdig && x.ferdig >= idag.slice(0, 7) && x.ferdig.slice(0, 7) <= omAar);
  for (const x of [...snart].sort((a, b) => Number(!!b.norge) - Number(!!a.norge)).slice(0, 3)) {
    // Forventet ferdigdato er ikke et publisert resultat. Er datoen passert, sier vi det rett ut.
    const passert = x.ferdig! < idag;
    const naar = new Date(x.ferdig!).toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' });
    anl.push({ type: 'Fase 3-resultat snart', farge: '#DDA21A', dato: x.ferdig!, vekt: x.norge ? 1.8 : 1.2, navn: x.legemiddel[0] || x.id, tekst: `fase 3-studie mot ${x.tilstand[0]?.toLowerCase()}: ${passert ? `forventet ferdig ${naar} ifølge ClinicalTrials.gov, resultat ikke registrert` : `hovedresultat forventet ${naar} ifølge ClinicalTrials.gov`}.${x.norge ? ' Norske sykehus deltar.' : ''}`, url: `https://clinicaltrials.gov/study/${x.id}` });
  }
  const saksliste = sakslisteTreff(s, acc, merker);
  for (const t of saksliste) anl.push({ type: `På sakslisten: ${t.forum}`, farge: '#B5651D', dato: t.dato, vekt: 5, navn: t.tittel.split(/\s+(?:til|som|i kombinasjon)\s/)[0], tekst: `(${t.id}) skal opp i ${t.forum} ${datoKort(t.dato)}.`, url: t.url, urlTekst: 'Se sakslisten' });
  const bla = blaresept(s, acc, merker);
  for (const b of bla.saker.filter((b) => !b.avsluttet)) anl.push({ type: 'Blå resept under behandling', farge: '#3D99C7', dato: b.akseptert || b.mt || '', vekt: b.status === 'Klokkestopp' ? 3.5 : 2.2, navn: b.preparat, tekst: `(${b.sykdom?.toLowerCase()}): ${b.status?.toLowerCase()}${BLA_STATUS_FORKLARING[b.status || ''] ? `, ${BLA_STATUS_FORKLARING[b.status || ''].toLowerCase()}` : ''}. ${b.dager ? `${b.dager} dager totalt hos DMP så langt.` : ''}` });
  for (const b of bla.saker.filter((b) => b.avsluttet && b.avsluttet >= aarSiden)) {
    const avslag = /avslag/i.test(b.status || '');
    anl.push({ type: avslag ? 'Avslag blå resept' : 'Blå resept avgjort', farge: avslag ? '#E5402A' : '#2E9E6E', dato: b.avsluttet!, vekt: avslag ? 3 : 1.5, navn: b.preparat, tekst: `(${b.sykdom?.toLowerCase()}): ${BLA_STATUS_FORKLARING[b.status || '']?.toLowerCase() || b.status} ${datoKort(b.avsluttet!)}.` });
  }
  anl.sort((a, b) => b.vekt - a.vekt || b.dato.localeCompare(a.dato));

  // Tidslinje siste 12 måneder
  const hend: Hendelse[] = [];
  for (const x of metoder) for (const h of x.m.h.filter((h) => h.d >= aarSiden)) {
    const bsf = h.f === 'bsf';
    hend.push({ dato: h.d, type: bsf ? 'Beslutningsforum' : 'Bestillerforum', farge: bsf ? (h.s === 'innfort' ? '#2E9E6E' : h.s === 'ikke-innfort' ? '#E5402A' : '#DDA21A') : '#2F86B8', navn: x.navn, tekst: (bsf ? BSF_TEKST[h.s] : BF_TEKST[h.s]) || h.s });
  }
  for (const e of ema.filter((e) => e.dato >= aarSiden)) hend.push({ dato: e.dato, type: 'EMA', farge: '#8A5AB0', navn: e.navn, tekst: EMA_TEKST[e.type] || e.type, url: e.url });
  for (const n of omtale.filter((n) => n.d >= aarSiden)) hend.push({ dato: n.d.slice(0, 10), type: 'Media', farge: '#685048', tekst: n.t, url: n.url });
  for (const b of bla.saker) {
    if (b.akseptert && b.akseptert >= aarSiden) hend.push({ dato: b.akseptert, type: 'Blå resept', farge: '#3D99C7', navn: b.preparat, tekst: 'søknad tatt til behandling hos DMP' });
    if (b.avsluttet && b.avsluttet >= aarSiden) hend.push({ dato: b.avsluttet, type: 'Blå resept', farge: '#3D99C7', navn: b.preparat, tekst: BLA_STATUS_FORKLARING[b.status || '']?.toLowerCase() || b.status || '' });
  }
  hend.sort((a, b) => b.dato.localeCompare(a.dato));

  const konk = opts.marked ? konkurrenter(s, opts.marked, acc) : [];
  return { merker, metoder, ema, ord, ordRx, omtale, pipeline, anl, hend, nesteMote, snart, aarSiden, saksliste, bla, konk };
}
export type SelskapsAnalyse = ReturnType<typeof analyserSelskap>;
