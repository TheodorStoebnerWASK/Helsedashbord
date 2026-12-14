// Analysenivåene i radaren (oppdraget punkt 9):
//  - råtreff: formuleringer regelmotoren har funnet. Lagres alltid, men vises ikke som relevante signaler.
//  - politisk signal: en identifisert intensjon, utredning, anbefaling, forslag eller beslutning som er ny.
//  - kommersielt relevant: et politisk signal med en konkret, begrunnet mulig betydning for en bransje, virksomhet
//    eller forretningsmodell.
//  - salgsmulighet: avgjøres i visning.ts (kommersielt relevant signal + begrunnet selskapseksponering).
//
// Uten KI-analyse er vurderingen regelbasert og forsiktig: ingen signaler merkes «Bør vurderes raskt» før den
// kontekstuelle analysen er gjort; de får «Venter på analyse». Poengsummen (vekt) holdes i bakgrunnen.
import type { Kobling, Signal } from './typer';
import { DIMNAVN } from './typer';
import taks from '@/config/pa/radar-taksonomi.json';
/** Dimensjonene må stå i selve funnsetningen. Nabosetninger (for eksempel om dagens anskaffelsesregler) gir ikke dimensjon. */
const DIMRX = new Map((taks as { dimensjoner: { id: string; ord: string }[] }).dimensjoner.map((d) => [d.id, new RegExp(`(?<![\\p{L}\\d])(?:${d.ord})`, 'iu')]));
import { budsjett, historisk, type Kategori } from './kvalitet';
import { sektorerFor, POLITIKKOMRADER, SEKTORNAVN_RADAR } from './sektorer';

export type Niva = 'ratreff' | 'politisk' | 'kommersiell';
export const NIVANAVN: Record<Niva, string> = { ratreff: 'Råtreff', politisk: 'Politisk signal', kommersiell: 'Kommersielt relevant' };

/** Dimensjoner som alene kan gi kommersiell betydning når signalet også har en sektor eller et navngitt regelverk */
const STERKE = new Set(['markedstilgang', 'konsesjon', 'finansiering', 'tilskudd', 'konkurranse', 'data', 'produktkrav', 'anskaffelser', 'tjenesteyting', 'skatt']);
/** Tidlige ledd i prosessen (oppdraget punkt 10): her er det fortsatt mulig å påvirke utfallet */
const TIDLIG = new Set(['tidlig', 'utredning', 'intensjon', 'anbefaling', 'horing']);
const REGELVERK = /(?<![\p{L}])(?:\p{L}+loven|\p{L}+lova|\p{L}+forskriften|forskrift om|\p{L}+ordningen|\p{L}+ordninga|lov om)/iu;

export interface Analyse {
  niva: Niva; kategori: Kategori; venter: boolean;
  /** Frist eller behandling innen 45 dager: eneste grunn til rød markering */
  tidskritisk: boolean; dagerTilFrist?: number;
  /** Radarens vurdering (ikke kildefakta): hva som kan bli påvirket */
  betydning?: string;
  /** Begrunnede selskapskoblinger (dokumentert eller begrunnet mulig eksponering, ikke offentlige aktører) */
  begrunnede: number;
  /** Signalet har kommersiell betydning uavhengig av at et selskap er nevnt (KI eller sterk dimensjon) */
  egenRelevans: boolean;
  /** Intern prioritet 0–100 og grunnlaget for den (vises i «Analysegrunnlag») */
  vekt: number; grunnlag: string[];
}

export function analyser(s: Signal, kob: Kobling[] = [], iDag = new Date()): Analyse {
  const grunnlag: string[] = [];
  const hist = historisk(s), bud = budsjett(s);
  const sektorer = sektorerFor(s).filter((x) => !POLITIKKOMRADER.has(x));
  const begr = kob.filter((k) => k.niva !== 'mulig' && !k.offentlig);
  const dims = (s.dimensjoner || []).filter((d) => { const rx = DIMRX.get(d); return !rx || rx.test(s.utdrag) || rx.test(s.endring || ''); });
  const dagerTilFrist = s.milepael?.dato ? Math.round((new Date(s.milepael.dato).getTime() - iDag.getTime()) / 864e5) : undefined;
  const tidskritisk = dagerTilFrist !== undefined && dagerTilFrist >= 0 && dagerTilFrist <= 45;

  // 1. Råtreff eller politisk signal
  let niva: Niva = 'politisk';
  const rå: string[] = [];
  if (hist) rå.push(`viser til et eldre dokument (${hist.aar})`);
  if (s.utelatt) rå.push(s.utelatt);
  if (s.avvist && !s.ki) rå.push('forslaget avvises eller anbefales ikke');
  if (bud) rå.push('ordinær budsjettbevilgning');
  if (s.negert && !s.avvist) rå.push('nektende setning');
  // Et nytt formelt steg (utkast, høring, representantforslag) med samme tittel som et tidligere dokument er ny utvikling
  // i saken, ikke en gjentakelse. Slike dokumenter samles i samme sak i saksmodellen i stedet for å forkastes.
  if (s.gjentakelse?.art === 'gjentatt' && !s.metadata && !['horing', 'dok8'].includes(s.kilde)) rå.push('gjentar en kjent intensjon');
  if (s.type === 'innspill') rå.push('synspunkt fra høringsinstans');
  // Administrative setninger: hvem høringen er sendt til, adresselister, saksbehandling
  if (/sendt (?:direkte )?til (?:følgende|disse) (?:høringsinstanser|instanser|mottakere)|høringsinstanser(?:ne)?:|høringslisten|adresselisten/i.test(s.utdrag)) rå.push('administrativ setning (høringsliste)');
  // Beskrivelse av en ordning som er avviklet eller eksisterte tidligere
  if (/\b(?:det tidligere eksisterte|eksisterte tidligere|ble avviklet (?:i|fra|med)|ble faset ut)\b/i.test(s.utdrag) && !/(?:foreslår|vil|bør|ber regjeringen)\s+(?:\S+\s+){0,4}(?:gjeninnføre|gjenopprette)/i.test(s.utdrag)) rå.push('beskriver en tidligere ordning');
  if (s.ki && !s.ki.signal) rå.push('KI-analysen fant ikke et reelt signal');
  // Et anmodningsvedtak er Stortingets konkrete bestilling og regnes ikke som råtreff selv uten tydelig retning
  if (!s.retning.length && !dims.length && !s.metadata && s.regel !== 'anmodning') rå.push('ingen endring eller kommersiell dimensjon');
  if (rå.length) { niva = 'ratreff'; grunnlag.push(`Råtreff: ${rå.join(', ')}`); }

  // 2. Kommersiell relevans
  let betydning: string | undefined;
  let egenRelevans = false;
  if (niva === 'politisk') {
    if (s.ki) {
      const k = s.ki.kommersiell ?? (s.ki.konsekvenser.length ? 'middels' : 'ingen');
      if (k !== 'ingen') { niva = 'kommersiell'; egenRelevans = true; }
      grunnlag.push(`KI-vurdering av kommersiell betydning: ${k}`);
      betydning = s.ki.hvordan || s.ki.dyp?.konsekvenser.map((x) => x.tekst).join(' ') || s.ki.konsekvenser.map((x) => x.tekst).join(' ') || undefined;
    } else {
      const sterke = dims.filter((d) => STERKE.has(d) && (d !== 'skatt' || sektorer.length));
      const objekt = REGELVERK.test(s.utdrag) || !!s.metadata;
      egenRelevans = sterke.length > 0 && (sektorer.length > 0 || objekt);
      if (begr.length) { niva = 'kommersiell'; grunnlag.push(`Begrunnet selskapseksponering: ${begr.length} ${begr.length === 1 ? 'virksomhet' : 'virksomheter'}`); }
      else if (sterke.length && (sektorer.length || objekt)) { niva = 'kommersiell'; grunnlag.push(`Kommersiell dimensjon (${sterke.map((d) => DIMNAVN[d] || d).join(', ')}) ${sektorer.length ? 'i en bestemt sektor' : 'i navngitt regelverk'}`); }
      else grunnlag.push(dims.length ? `Bare svake dimensjoner (${dims.map((d) => DIMNAVN[d] || d).join(', ')}) uten sektor eller selskapseksponering` : 'Ingen konkret kommersiell konsekvens funnet');
      if (niva === 'kommersiell') {
        const hva = dims.filter((d) => STERKE.has(d) || d === 'kostnad' || d === 'rapportering').map((d) => (DIMNAVN[d] || d).toLowerCase());
        const hvem = sektorer.map((x) => SEKTORNAVN_RADAR[x] || x);
        const deler = [hva.length ? `Kan påvirke ${hva.slice(0, 3).join(', ')}` : 'Kan påvirke rammevilkårene', hvem.length ? `for ${hvem.slice(0, 3).join(', ').toLowerCase()}` : ''];
        // Uten konkret dimensjon gis ingen generell «kan påvirke rammevilkårene»-tekst
        if (hva.length) betydning = `${deler.filter(Boolean).join(' ')}.` + (begr.length ? ` Berører virksomheter med ${begr.some((k) => k.niva === 'dokumentert') ? 'dokumentert eksponering' : 'regulatoriske avhengigheter'} som nevnes i signalet.` : '');
      }
    }
  }

  // 3. Intern prioritet: kommersiell betydning, selskapseksponering, tidskritikalitet, hvor tidlig, nyhet, kildekvalitet
  const kommersiell = niva === 'kommersiell' ? Math.min(30, 10 + dims.filter((d) => STERKE.has(d)).length * 6 + (sektorer.length ? 4 : 0)) : niva === 'politisk' ? 6 : 0;
  const selskap = Math.min(20, begr.filter((k) => k.niva === 'dokumentert').length * 8 + begr.filter((k) => k.niva === 'sannsynlig').length * 3 + (begr.some((k) => k.kunde) ? 6 : 0));
  const tid = tidskritisk ? 15 : dagerTilFrist !== undefined && dagerTilFrist > 0 && dagerTilFrist <= 180 ? 8 : 0;
  const tidlig = TIDLIG.has(s.ki?.type || s.type) ? 12 : s.type === 'forslag' ? 8 : s.type === 'opposisjon' ? 3 : 5;
  const nyhet = Math.round((s.prioritet.nyhet || 0) * 0.6);
  const kilde = s.metadata ? 2 : 5;
  const vekt = niva === 'ratreff' ? Math.min(30, Math.round(s.prioritet.total * 0.3)) : Math.min(100, kommersiell + selskap + tid + tidlig + nyhet + kilde);
  grunnlag.push(`Vekt ${vekt}: kommersiell ${kommersiell}, selskapseksponering ${selskap}, tid ${tid}, tidlig fase ${tidlig}, nyhet ${nyhet}, kilde ${kilde}`);

  // 4. Kategori
  let kategori: Kategori = 'folg', venter = false;
  if (niva === 'kommersiell') {
    if (s.ki) {
      const k = s.ki.kommersiell ?? 'middels';
      kategori = k === 'høy' && (tidskritisk || vekt >= 55) ? 'raskt' : k === 'lav' ? 'folg' : 'oppfolging';
    } else if (vekt >= 55) { kategori = 'venter'; venter = true; }
    else kategori = vekt >= 35 ? 'oppfolging' : 'folg';
  }
  return { niva, kategori, venter, tidskritisk, dagerTilFrist, betydning, begrunnede: begr.length, egenRelevans, vekt, grunnlag };
}
