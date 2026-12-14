'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Data } from '@/lib/types';
import { sok, sesjonKort, datoTid, sesjonerI, settMndStart } from '@/lib/analyse';
import { DataCtx, Chips, Segment, type Filtre } from './felles';
import { SamlingProvider, SamlingKnapp } from './Samling';
import { PersonPanel } from './PersonPanel';
import { Oversikt } from './visninger/Oversikt';
import { Komite } from './visninger/Komite';
import { Sporsmal } from './visninger/Sporsmal';
import { Saker } from './visninger/Saker';
import { Regjeringen } from './visninger/Regjeringen';
import { Temaer } from './visninger/Temaer';
import { StoreEndringer } from './visninger/StoreEndringer';
import { Voteringer } from './visninger/Voteringer';
import { Innspill } from './visninger/Innspill';
import { Debatter } from './visninger/Debatter';
import { Overvaking } from './visninger/Overvaking';
import { Kalender } from './visninger/Kalender';
import { Nyheter } from './visninger/Nyheter';
import { Access, type AccessVisning } from './visninger/Access';
import { Marked } from './visninger/Marked';
import { Selskapsradar } from './visninger/Selskapsradar';
import { KundeOversikt, KundeMoter } from './visninger/KundeOversikt';
import { Kundekort } from './visninger/Kundekort';
import { Kontaktinfo, Pitch } from './visninger/KundeKontakter';
import { Salgsmuligheter } from './visninger/Salgsmuligheter';
import { Salgsoppfolging } from './visninger/ks/Salgsoppfolging';
import { Selskaper } from './visninger/ks/Selskaper';
import { SelskapsProfil } from './visninger/ks/Profil';
import { MinOversikt } from './visninger/ks/MinOversikt';
import { Moter } from './visninger/ks/Moter';
import { Registreringer, Snarveier } from './visninger/ks/Registrering';
import { AlleSaker } from './visninger/AlleSaker';
import { Salgsforside } from './visninger/Salgsforside';
import { MoteImport } from './visninger/MoteImport';
import { GlobalSok, type SokSide } from './GlobalSok';
import { Etater } from './visninger/Etater';
import { MarkedSektor } from './visninger/MarkedSektor';
import { Anbud } from './visninger/Anbud';
import { team } from '@/lib/team';
import { SektorAktuelt, SektorSalg, SektorProfil } from './visninger/KunderSektor';
import { S, settSektor, type SektorId } from '@/lib/sektor';
import { Komiteer } from './visninger/pa/Komiteer';
import { Statsbudsjett } from './visninger/pa/Statsbudsjett';
import { Okonomi } from './visninger/pa/Okonomi';
import { Sammendrag as OkSammendrag } from './visninger/pa/okonomi/Sammendrag';
import { BudsjettEndringer, BudsjettPoster, BudsjettProsess } from './visninger/pa/okonomi/Budsjett';
import { Prioriteringer } from './visninger/pa/okonomi/Prioriteringer';
import { Regjeringer as BudsjettRegjeringer } from './visninger/pa/okonomi/Regjeringer';
import { Finanspolitikk } from './visninger/pa/okonomi/Finanspolitikk';
import { Skatt } from './visninger/pa/okonomi/Skatt';
import { Naering } from './visninger/pa/okonomi/Naering';
import { Nokkeltall } from './visninger/pa/okonomi/Nokkeltall';
import { MalingSammendrag } from './visninger/pa/malinger/Sammendrag';
import { Partiutvikling } from './visninger/pa/malinger/Partiutvikling';
import { Mandater } from './visninger/pa/malinger/Mandater';
import { Historisk } from './visninger/pa/malinger/Historisk';
import { Lokale } from './visninger/pa/malinger/Lokale';
import { Arkiv } from './visninger/pa/malinger/Arkiv';
import { Lokalpolitikk } from './visninger/pa/Lokalpolitikk';
import { PaStatistikk } from './visninger/pa/Statistikk';
import { Velgerne } from './visninger/pa/velgere/Seksjoner';
import { Departementer } from './visninger/pa/Departementer';
import { LokaltFilter } from './visninger/pa/stortinget/felles';
import { PaSammendrag } from './visninger/pa/oversikt/Sammendrag';
import { KsSammendrag, KsSignaler, KsSalgsmuligheter, KsKundeoppfolging } from './visninger/pa/kunder/KunderSalg';
import { MinOvervaking } from './visninger/pa/overvaking/MinOvervaking';
import { SakerJegFolger } from './visninger/pa/overvaking/Saker';
import { LagredeSok } from './visninger/pa/overvaking/LagredeSok';
import { FellesOvervaking } from './visninger/pa/overvaking/FellesOvervaking';
import { ProfilMeny } from './visninger/pa/overvaking/felles';
import { PaMarkedsoversikt, PaSelskaper, PaSammenlign, PaSelskapsprofil, PaTeamOversikt } from './visninger/pa/marked/Marked';
import { Selskapsprofiler } from './visninger/pa/overvaking/radar/Muligheter';
import { RadarRapporter, RadarVarsling, RadarKilder } from './visninger/pa/overvaking/radar/Rapporter';
import { KiForbruk } from './visninger/pa/overvaking/radar/KiForbruk';
import { forhandslastRadar } from './visninger/pa/overvaking/radar/felles';
import { PaKalender } from './visninger/pa/oversikt/Kalender';
import { PaOmrader } from './visninger/pa/oversikt/Omrader';
import { PaEndringer } from './visninger/pa/oversikt/Endringer';
import { PaNyheter } from './visninger/pa/oversikt/Nyheter';
import { StortingSammendrag } from './visninger/pa/stortinget/Sammendrag';
import { Representanter } from './visninger/pa/stortinget/Representanter';
import { Partier } from './visninger/pa/stortinget/Partier';
import { SakerVedtak } from './visninger/pa/stortinget/SakerVedtak';
import { Horinger } from './visninger/pa/stortinget/Horinger';
import { PolitiskAnalyse } from './visninger/pa/stortinget/Analyse';
import { RegSammendrag } from './visninger/pa/regjering/Sammendrag';
import { Ledelse } from './visninger/pa/regjering/Ledelse';
import { Statsforvaltning } from './visninger/pa/regjering/Statsforvaltning';
import { RegHoringer } from './visninger/pa/regjering/Horinger';
import { Utredninger } from './visninger/pa/regjering/Utredninger';
import { Publiseringer } from './visninger/pa/regjering/Publiseringer';
import { PolOversikt } from './visninger/pol/Oversikt';
import { PolKalender } from './visninger/pol/Kalender';
import { PolitiskeSaker } from './visninger/pol/Saker';
import { TemaSider } from './visninger/pol/Temaer';
import { Aktorer } from './visninger/pol/Aktorer';
import { PolStatistikk } from './visninger/pol/Statistikk';
import { PeriodeRamme } from './visninger/pol/Periode';
import { PolitikerPanel } from './visninger/pol/Profil';
import { settTemaer } from '@/lib/politikk';

// Seks hovedfaner med få undervalg. Nært beslektede visninger deler et undervalg og byttes med knapper øverst.
// Adressen er #hovedfane/visning.
// Oversikt for de andre dashbordene: sammendrag, kalender og temaer
const OVERSIKT_UNDER = [
  { id: 'sammendrag', navn: 'Sammendrag' }, { id: 'kalender', navn: 'Kalender' },
  { id: 'temaer', navn: 'Politikkområder', deler: [{ id: 'temaer', navn: 'Politikkområder' }, { id: 'endringer', navn: 'Store endringer' }] },
] as const;
// Politikk slik den var før forenklingen. Ingen dashbord har disse fanene lenger; listen gir bare navnene på de gamle visningene.
const POLITIKK_FELLES = [
  { id: 'polsammendrag', navn: 'Oversikt' },
  { id: 'kalender', navn: 'Kalender' },
  { id: 'temaer', navn: 'Temaer og store endringer', deler: [{ id: 'temaer', navn: 'Temaer' }, { id: 'endringer', navn: 'Store endringer' }] },
  { id: 'sporsmal', navn: 'Spørsmål' },
  { id: 'saker', navn: 'Saker og høringer', deler: [{ id: 'saker', navn: 'Saker og høringer' }, { id: 'innspill', navn: 'Høringsinnspill' }] },
  { id: 'debatter', navn: 'Debatter' },
  { id: 'komite', navn: 'Komiteen og regjeringen', deler: [{ id: 'komite', navn: 'Komiteen' }, { id: 'regjeringen', navn: 'Regjeringen' }] },
  { id: 'etater', navn: 'Etater' },
  { id: 'spstat', navn: 'Statistikk', deler: [{ id: 'spstat', navn: 'Spørsmål' }, { id: 'sakstat', navn: 'Saker og høringer' }, { id: 'debstat', navn: 'Debatter' }, { id: 'voteringer', navn: 'Voteringer' }] },
] as const;
// WA Helse: fem hovedfaner med få underfaner. Nært beslektede visninger deler en underfane og byttes med knapper øverst.
// «skjult» er sider uten egen fane (selskapsprofilen og Min oversikt). En del med «i» hører til delen den peker på,
// og vises som et ekstra valg inne i den (for eksempel Bestillerforum inne i Nye metoder).
const FANER = [
  { id: 'oversikt', navn: 'Oversikt', under: [{ id: 'sammendrag', navn: 'Sammendrag' }] },
  { id: 'kunder', navn: 'Kunder og salg', under: [
    { id: 'pitch', navn: 'Salgsoppfølging' },
    { id: 'kontakter', navn: 'Pitchliste' },
    { id: 'salg', navn: 'Salgsmuligheter', deler: [{ id: 'salg', navn: 'Salgsmuligheter' }, { id: 'regulatorisk', navn: 'Regulatoriske saker' }, { id: 'lister', navn: 'Egne søkelister' }] },
    { id: 'moter', navn: 'Møteoversikt' },
    { id: 'profil', navn: 'Selskapsprofil', skjult: true, fane: 'kontakter' },
    { id: 'mitt', navn: 'Min oversikt', skjult: true },
  ] },
  { id: 'marked', navn: 'Marked', under: [
    { id: 'selskaper', navn: 'Markedsoversikt', deler: [{ id: 'selskaper', navn: 'Største selskaper' }, { id: 'sammenlign', navn: 'Sammenlign' }] },
    { id: 'kommer', navn: 'Legemidler på vei til Norge', deler: [{ id: 'kommer', navn: 'Anbefalt eller godkjent i EU' }, { id: 'pipeline', navn: 'Kliniske studier (fase 3)' }, { id: 'ema', navn: 'Alle EMA-vedtak' }] },
    { id: 'beslutning', navn: 'Legemiddeltilgang', deler: [
      { id: 'beslutning', navn: 'Nye metoder', delNavn: 'Beslutningsforum' }, { id: 'bestilling', navn: 'Bestillerforum', i: 'beslutning' }, { id: 'metode', navn: 'Finn metode', i: 'beslutning' },
      { id: 'blaresept', navn: 'Blå resept' },
    ] },
  ] },
  { id: 'nyheter', navn: 'Nyheter', under: [] },
  // Politikk: fem faner pluss Statistikk. Statistikken vises også på sidene den hører til.
  { id: 'politikk', navn: 'Politikk', under: [
    { id: 'polsammendrag', navn: 'Oversikt' },
    { id: 'kalender', navn: 'Kalender' },
    { id: 'polalle', navn: 'Politiske saker' },
    { id: 'temaer', navn: 'Helsepolitiske temaer' },
    { id: 'komite', navn: 'Politikere og aktører' },
    { id: 'polstat', navn: 'Statistikk', deler: [
      { id: 'polstat', navn: 'Aktivitet over tid' }, { id: 'spstat', navn: 'Spørsmål' }, { id: 'sakstat', navn: 'Saker og høringer' },
      { id: 'debstat', navn: 'Debatter' }, { id: 'voteringer', navn: 'Voteringer' },
    ] },
  ] },
] as const;
// WA Maritim og WA Kritisk infrastruktur: samme politikkvisninger, eget marked, egen pitch og (for kritisk infrastruktur) anbud
// Maritim og kritisk har salgsforsiden på Oversikt, som WA Helse, og politikkoversikten under Politikk
// Politikk er bygd likt WA Helse. Gamle adresser (#politikk/sporsmal, #politikk/saker osv.) sendes til Politiske saker.
const politikk = { id: 'politikk', navn: 'Politikk', under: [
  { id: 'polsammendrag', navn: 'Oversikt' },
  { id: 'kalender', navn: 'Kalender' },
  { id: 'polalle', navn: 'Politiske saker' },
  { id: 'temaer', navn: 'Politiske temaer' },
  { id: 'komite', navn: 'Politikere og aktører' },
  { id: 'polstat', navn: 'Statistikk', deler: [
    { id: 'polstat', navn: 'Aktivitet over tid' }, { id: 'spstat', navn: 'Spørsmål' }, { id: 'sakstat', navn: 'Saker og høringer' },
    { id: 'debstat', navn: 'Debatter' }, { id: 'voteringer', navn: 'Voteringer' },
  ] },
] } as const;
// Kunder og salg er bygd likt WA Helse: Salgsoppfølging, Pitchliste (selskapsregisteret med profil), Salgsmuligheter og Møteoversikt.
// Rekkefølgen på hovedfanene følger også WA Helse. Gamle adresser (#marked/kundekort, #kunder/kontakter osv.) virker fortsatt.
const FANER_MARITIM = [
  { id: 'oversikt', navn: 'Oversikt', under: [{ id: 'sammendrag', navn: 'Sammendrag' }] },
  { id: 'kunder', navn: 'Kunder og salg', under: [
    { id: 'pitch', navn: 'Salgsoppfølging' },
    { id: 'kontakter', navn: 'Pitchliste' },
    { id: 'salg', navn: 'Salgsmuligheter', deler: [{ id: 'salg', navn: 'Salgsmuligheter' }, { id: 'kundeoversikt', navn: 'Aktuelt om selskapene' }] },
    { id: 'moter', navn: 'Møteoversikt' },
    { id: 'profil', navn: 'Selskapsprofil', skjult: true, fane: 'kontakter' },
    { id: 'mitt', navn: 'Min oversikt', skjult: true },
  ] },
  { id: 'marked', navn: 'Marked', under: [
    { id: 'selskaper', navn: 'Markedsoversikt', deler: [{ id: 'selskaper', navn: 'Største selskaper' }, { id: 'sammenlign', navn: 'Sammenlign' }] },
  ] },
  { id: 'nyheter', navn: 'Nyheter', under: [] },
  politikk,
] as const;
const FANER_KRITISK = [FANER_MARITIM[0], FANER_MARITIM[1], FANER_MARITIM[2], { id: 'anbud', navn: 'Anbud', under: [] }, FANER_MARITIM[3], FANER_MARITIM[4]] as const;
// WA Public Affairs: hele norsk politikk, uten kunder og marked
// Hovednavigasjonen i WA Public Affairs i tre grupper: arbeidsverktøy, politisk informasjon og politisk analyse
const GRUPPESTART = new Set(['nyheter', 'opinion']);
const FANER_PA = [
  { id: 'oversikt', navn: 'Oversikt', under: OVERSIKT_UNDER },
  // Kunder og salg: Marked og Overvåking i én hovedfane, som Kunder og salg i WA Helse.
  // Skjulte sider (profil, sammenligning, rapporter, varsling, kilder) har ingen egen fane, men adressene virker.
  { id: 'kunder', navn: 'Kunder og salg', under: [
    { id: 'ovsammendrag', navn: 'Sammendrag' },
    { id: 'pselskaper', navn: 'Pitchliste' },
    { id: 'ovmuligheter', navn: 'Salgsmuligheter' },
    { id: 'ovsignaler', navn: 'Politiske signaler', deler: [{ id: 'ovsignaler', navn: 'Prioriterte saker' }, { id: 'ovalle', navn: 'Alle saker' }, { id: 'ovmin', navn: 'Min overvåking' }, { id: 'ovsaker', navn: 'Saker jeg følger', i: 'ovmin' }, { id: 'ovsok', navn: 'Overvåkingssøk', i: 'ovmin' }, { id: 'ovfelles', navn: 'Felles overvåking' }] },
    { id: 'ovkunder', navn: 'Kundeoppfølging' },
    { id: 'pprofil', navn: 'Selskapsprofil', skjult: true, fane: 'pselskaper' },
    { id: 'psammenlign', navn: 'Sammenlign', skjult: true, fane: 'pselskaper' },
    { id: 'pmarked', navn: 'Markedsoversikt', skjult: true, fane: 'pselskaper' },
    { id: 'pteam', navn: 'Rådgiveroversikt', skjult: true, fane: 'pselskaper' },
    { id: 'ovselskaper', navn: 'Eksponeringsprofiler', skjult: true, fane: 'ovkunder' },
    { id: 'ovrapporter', navn: 'Rapporter og varsling', skjult: true, fane: 'ovsammendrag', deler: [{ id: 'ovrapporter', navn: 'Ukesrapport' }, { id: 'ovvarsling', navn: 'Varsling' }, { id: 'ovkilder', navn: 'Kilder og kjøringer' }, { id: 'ovki', navn: 'KI-agent' }] },
  ] },
  { id: 'nyheter', navn: 'Nyheter', under: [] },
  { id: 'stortinget', navn: 'Stortinget', under: [
    { id: 'ssammendrag', navn: 'Sammendrag' },
    { id: 'komiteer', navn: 'Komiteene' },
    { id: 'representanter', navn: 'Representantene' },
    { id: 'partier', navn: 'Partiene' },
    { id: 'saker', navn: 'Saker og vedtak' },
    { id: 'horinger', navn: 'Høringer' },
    { id: 'sporsmal', navn: 'Spørsmål' },
    { id: 'adagsorden', navn: 'Politisk analyse', deler: [{ id: 'adagsorden', navn: 'Politisk dagsorden' }, { id: 'aaktivitet', navn: 'Parlamentarisk aktivitet' }, { id: 'avoteringer', navn: 'Voteringer og samarbeid' }, { id: 'ahoringer', navn: 'Høringer og deltakelse' }, { id: 'aregjering', navn: 'Regjeringen og Stortinget' }] },
  ] },
  { id: 'regjering', navn: 'Regjeringen', under: [
    { id: 'rsammendrag', navn: 'Sammendrag' },
    { id: 'etater', navn: 'Departementene' },
    { id: 'rledelse', navn: 'Politisk ledelse' },
    { id: 'rforvaltning', navn: 'Statsforvaltningen' },
    { id: 'rhoringer', navn: 'Høringer' },
    { id: 'rutredninger', navn: 'Utredninger og strategier' },
    { id: 'rpubliseringer', navn: 'Publiseringer' },
  ] },
  { id: 'okonomi', navn: 'Økonomi', under: [
    { id: 'osammendrag', navn: 'Sammendrag' },
    { id: 'budsjett', navn: 'Statsbudsjettet', deler: [{ id: 'budsjett', navn: 'Budsjettoversikt' }, { id: 'bendring', navn: 'Endringer og historikk' }, { id: 'bpost', navn: 'Kapitler og poster' }, { id: 'bprosess', navn: 'Budsjettprosessen' }] },
    { id: 'prioriteringer', navn: 'Politiske prioriteringer', deler: [{ id: 'pregjering', navn: 'Regjeringenes budsjetter' }, { id: 'prioriteringer', navn: 'Per politikkområde' }] },
    { id: 'finanspolitikk', navn: 'Finanspolitikk' },
    { id: 'skatt', navn: 'Skatt og avgift' },
    { id: 'naering', navn: 'Næringsliv' },
    { id: 'nokkeltall', navn: 'Norsk økonomi', deler: [{ id: 'nokkeltall', navn: 'Konjunkturer' }, { id: 'noff', navn: 'Offentlige finanser' }, { id: 'nhus', navn: 'Husholdninger' }, { id: 'narbeid', navn: 'Arbeidsmarked' }, { id: 'nnaering', navn: 'Næringsliv' }, { id: 'nlang', navn: 'Langsiktige utviklingstrekk' }, { id: 'nint', navn: 'Internasjonalt' }, { id: 'nprognose', navn: 'Prognoser' }] },
  ] },
  { id: 'opinion', navn: 'Opinion', under: [
    { id: 'msammendrag', navn: 'Sammendrag' },
    { id: 'mparti', navn: 'Målinger', deler: [{ id: 'mparti', navn: 'Nasjonalt' }, { id: 'mlokal', navn: 'Kommune' }, { id: 'mfylke', navn: 'Fylke' }, { id: 'markiv', navn: 'Målingsarkiv' }] },
    { id: 'mmandat', navn: 'Mandater og flertall' },
    { id: 'vvandring', navn: 'Velgeratferd', deler: [{ id: 'vvandring', navn: 'Velgervandringer' }, { id: 'vprofil', navn: 'Velgerprofiler' }, { id: 'vholdning', navn: 'Holdninger og tillit' }] },
    { id: 'vsaker', navn: 'Saker og sakseierskap' },
    { id: 'vhistorikk', navn: 'Historikk', deler: [{ id: 'vhistorikk', navn: 'Valgresultater' }, { id: 'mhistorisk', navn: 'Målinger og valgkamper' }] },
  ] },
  { id: 'lokal', navn: 'Lokalpolitikk', under: [
    { id: 'kommuner', navn: 'Kommunene' },
    { id: 'fylker', navn: 'Fylkene' },
  ] },
] as const;
type AlleFaner = typeof FANER[number] | typeof FANER_KRITISK[number] | typeof FANER_PA[number];
type Hoved = AlleFaner['id'];
// Den gamle politikkinndelingen har ingen faner lenger, men adressene og visningene finnes fortsatt (WA Public Affairs og gamle lenker)
type UnderValg = AlleFaner['under'][number] | typeof POLITIKK_FELLES[number];
type DelIder<T> = T extends { deler: readonly { id: infer I }[] } ? I : never;
export type Visning = Hoved | UnderValg['id'] | DelIder<UnderValg>;
type Del = { id: string; navn: string; i?: string; delNavn?: string };
type Gruppe = { id: string; navn: string; deler?: readonly Del[]; skjult?: boolean; fane?: string };
type Fane = { id: Hoved; navn: string; under: readonly Gruppe[] };

/** Visning → hovedfane, visning → undervalget den hører til, og sidene søket øverst kan hoppe til. */
function lagKart(faner: readonly Fane[]) {
  const FORELDER: Record<string, Hoved> = {};
  const GRUPPE: Record<string, Gruppe> = {};
  for (const f of faner) {
    FORELDER[f.id] = f.id;
    for (const u of f.under) { FORELDER[u.id] = f.id; GRUPPE[u.id] = u; for (const d of u.deler || []) { FORELDER[d.id] = f.id; GRUPPE[d.id] = u; } }
  }
  FORELDER.overvaking = 'kunder';
  GRUPPE.overvaking = GRUPPE.lister;
  const SIDER: SokSide[] = faner.flatMap((f) => (f.under.length ? f.under.filter((u) => !u.skjult).flatMap((u) => (u.deler ? u.deler.map((d) => ({ id: d.id, navn: d.navn, sti: `${f.navn} › ${u.navn}` })) : [{ id: u.id, navn: u.navn, sti: f.navn }])) : [{ id: f.id, navn: f.navn, sti: 'Hovedfane' }]));
  return { faner, FORELDER, GRUPPE, SIDER };
}
const KART = {
  helse: lagKart(FANER as unknown as readonly Fane[]),
  maritim: lagKart(FANER_MARITIM as unknown as readonly Fane[]),
  kritisk: lagKart(FANER_KRITISK as unknown as readonly Fane[]),
  pa: lagKart(FANER_PA as unknown as readonly Fane[]),
};
// Faner der de globale filtrene (periode, kategori, søk) gir mening
// WA Helse: gamle adresser i Politikk → [ny side, utvalg på siden]
const GAMMEL_HELSE: Record<string, [string, string?]> = {
  sporsmal: ['polalle', 'type:sporsmal'], saker: ['polalle', 'type:sak'], innspill: ['polalle', 'type:horing'], debatter: ['polalle', 'type:debatt'],
  endringer: ['polalle', 'type:viktige'], regjeringen: ['komite', 'regjeringen'], etater: ['komite', 'etater'],
};
const FILTRE_START: Filtre = { sesjon: 'p:2025-2029', kategorier: [], sok: '', kunStore: false };
const MED_FILTER = new Set<string>(['oversikt', 'politikk', 'kunder', 'stortinget', 'regjering']);

// Kort forklaring øverst i hver visning
const INTRO: Record<string, string> = {
  kalender: 'Her kan du se hva som skjer de neste månedene: høringer, høringsfrister, frister for komiteens innstilling, debatter i salen og viktige datoer i budsjettåret.',
  temaer: 'Her kan du utforske helsepolitikken tema for tema, fra kreft og legemiddeltilgang til psykisk helse og digitalisering. Klikk på et tema for undertemaer, utvikling over tid og alle saker.',
  endringer: 'Her kan du se saker som kan bety omfattende endringer: nye lover og forskrifter, reformer, endret finansiering og nedleggelser. Sakene flagges automatisk ut fra nøkkelord, og grunnen står under hver sak.',
  polsammendrag: 'Helsepolitikken i korte trekk: spørsmål og saker på Stortinget, høringer på gang, det siste fra departementet og i mediene, og de store endringene. Detaljene ligger i fanene til høyre.',
  sporsmal: 'Her kan du lese alle helsespørsmål fra stortingsrepresentantene: skriftlige spørsmål, spørretimen og interpellasjoner. Grafer og sammenligninger ligger under Statistikk.',
  spstat: 'Her kan du sammenligne helsespørsmålene etter parti, representant og tema, og se utviklingen over tid.',
  sakstat: 'Her kan du se sakene i Stortinget fordelt på dokumenttype, og hvilke partier som står bak representantforslagene.',
  debstat: 'Her kan du se hvilke partier og representanter som deltar mest i helsedebattene og spørretimen.',
  saker: 'Her kan du følge sakene Stortinget behandler og høringene i komiteene, med status, saksordfører og frister.',
  innspill: 'Her kan du se hvem som har levert høringsinnspill eller deltatt i komiteens høringer, og hva de har sagt.',
  debatter: 'Her kan du lese hva representantene og statsrådene har sagt i helsedebattene i Stortinget og i spørretimen.',
  voteringer: 'Her kan du se hvordan partiene har stemt i helsesaker, og hvor ofte de stemmer likt med hverandre.',
  komite: 'Her kan du bli kjent med Helse- og omsorgskomiteen: medlemmene, rollene og hvor aktive de er.',
  regjeringen: 'Her kan du følge Helse- og omsorgsdepartementet: nyheter, dokumenter og høringer, og se den politiske ledelsen.',
  beslutning: 'Her kan du se alle beslutninger i Beslutningsforum om nye legemidler og metoder skal tas i bruk i sykehusene, møte for møte, med beslutning og selskap.',
  bestilling: 'Her kan du se hva Bestillerforum har bestilt: hvilke legemidler og metoder som skal vurderes, og hvilken type vurdering de får.',
  ema: 'Her kan du følge EMA: hvilke legemidler som har fått positiv anbefaling, godkjenning, avslag eller trukket søknaden i EU de siste to årene.',
  metode: 'Her kan du søke opp et legemiddel, et selskap eller en metode og se hele løpet fra EMA og bestilling til beslutning.',
  blaresept: 'Her kan du følge det politiske løpet for legemidler på blå resept, og hva som skjer på Stortinget og hos etatene.',
  selskaper: 'Her kan du se de største helseselskapene i Norge per sektor, med ansatte, omsetning og resultat. Klikk på et selskap for regnskap, EMA-saker, studier og omtale.',
  nyheter: 'Her kan du lese siste nytt fra Dagens Medisin, Medwatch og helsemyndighetene, sortert etter tema. Velg kilder og tidsrom, eller søk i nyhetene.',
  radar: 'Her kan du velge et selskap og analysere det: anledninger til kontakt, metoder i Nye metoder, blå resept, pipeline, konkurrenter og omtale.',
  kundeoversikt: 'Startsiden for kunde- og salgsarbeidet. Her ser du ukens møter, hva som krever oppfølging nå, nytt hos kundene og prospektene, og nye salgsmuligheter. Det viktigste står øverst. Filtrer på rådgiver, sektor og kundestatus. Filtrene gjelder bare den fanen du står i. Klikk på et selskap for å åpne profilen.',
  moter: 'Alle kundemøter, kommende og gjennomførte. Filtrer på rådgiver, sektor og kundestatus, og legg inn nye møter. Hvert møte knyttes til selskapet og vises i selskapsprofilen og i Salgsoppfølging.',
  kontakter: 'Registeret over alle selskapene: kunder, prospekter og øvrige selskaper. Søk og filtrer, og klikk på et selskap for profilen med kontaktpersoner, ansvarlig rådgiver, kundestatus, saker, salgsmuligheter, møtehistorikk og notater. Under «Kontaktinfo» finner du alle kontaktpersonene samlet, og kan laste dem ned som CSV.',
  pitch: 'Verktøyet for det aktive salgsarbeidet. Her ser du hvem som skal kontaktes, hvilke tilbud som er sendt og hvilke prospekter som trenger oppfølging. Sett ansvarlig rådgiver, fase, siste kontakt, avtalt møte og neste steg direkte i tabellen. Alt lagres med en gang og deles med teamet.',
  salg: 'Hvem bør vi kontakte nå, og hvorfor? Selskapene står i prioritert rekkefølge: beslutninger som er nære, ferske regulatoriske hendelser og flere grunner samtidig kommer først. Hvert selskap har en kort begrunnelse, hvor tidskritisk saken er og et anbefalt neste steg. Vil du se hva som skjer i markedet, bruk Regulatoriske saker. Vil du følge bestemte kunder, produkter eller temaer, bruk Egne søkelister.',
  kundekort: 'Her finner du alt om ett selskap samlet: hva de driver med, terapiområder, ledelse og kontaktpersoner, hva som er aktuelt i Nye metoder og hos DMP, og teamets notater.',
  lister: 'Hva skjer for bestemte kunder, produkter eller temaer? Lag egne søkelister, for eksempel for en kunde eller et produkt. Du ser alle treff i Stortinget, regjeringen, høringsinnspill, debatter og nyheter.',
  regulatorisk: 'Hva skjer i markedet og i prosessene? Detaljert oversikt over de regulatoriske prosessene for kundene og prospektene: siste beslutninger i Nye metoder, kommende sakslister, blå resept hos DMP og nytt fra EMA. Velg «Alle selskaper» for å se hele markedet. Alt her er hentet automatisk.',
};

// WA Helse: én forklaring per underfane (gjelder alle visningene i den), med ord fra brukerne selv.
const INTRO_GRUPPE: Record<string, string> = {
  pitch: 'Her følger vi opp kunder og prospekter. Se hvem som skal kontaktes, hvilke møter som er avtalt, og hva som er neste steg i salgsarbeidet.',
  kontakter: 'Søk blant selskaper i helsemarkedet, våre kunder og prospekter. Klikk på et selskap for å se kontaktpersoner, økonomi, aktuelle saker og vår dialog med selskapet.',
  salg: 'Selskaper vi bør vurdere å kontakte, basert på utviklingen i helsemarkedet, regulatoriske prosesser og politiske beslutninger.',
  moter: 'Oversikt over kommende og avholdte møter med kunder og prospekter. Møtene knyttes automatisk til selskapet og den ansvarlige rådgiveren.',
  mitt: 'Dine kunder, prospekter, møter og oppfølginger samlet på ett sted.',
  selskaper: 'Utforsk det norske helsemarkedet. Se de største selskapene innen hver sektor, sammenlign økonomi og ansatte, og gå videre til selskapsprofilene.',
  kommer: 'Følg legemidler under utvikling og legemidler som nærmer seg det norske markedet. Se hvilke selskaper som står bak, og hvor langt de har kommet i godkjenningsprosessen.',
  beslutning: 'Følg veien fra godkjenning av et legemiddel til offentlig finansiering og tilgang for norske pasienter.',
  nyheter: 'Siste nytt fra helsemediene og helsemyndighetene. Følg utviklingen i helsemarkedet, eller se saker som er relevante for dine kunder og prospekter.',
  // Oversikt har egen overskrift og ingress i visningen
  kalender: 'Kommende høringsfrister, stortingsbehandlinger, beslutninger og viktige datoer i budsjettåret.',
  polalle: 'Søk i stortingssaker, høringer, spørsmål, debatter og regjeringsdokumenter. Se hva som er foreslått, diskutert og vedtatt.',
  temaer: 'Følg den politiske utviklingen innen ulike helseområder. Se aktuelle saker, hva politikerne har sagt, og hvordan oppmerksomheten har utviklet seg over tid.',
  komite: 'Sentrale aktører i norsk helsepolitikk. Se hvem som har ansvar for ulike områder, hvilke saker de arbeider med, og hva de har sagt om ulike helsetemaer.',
  polstat: 'All politisk statistikk samlet: aktivitet over tid, spørsmål, saker og høringer, debatter og voteringer. Velg stortingsperiode øverst på hver side.',
};

// Forklaringene for WA Maritim og WA Kritisk infrastruktur, med fagfeltets egne ord
const introSektor = (): Record<string, string> => {
  const s = S();
  return {
    polsammendrag: `${s.politikken} i korte trekk: spørsmål og saker på Stortinget, høringer på gang, det siste fra departementet og i mediene, og de store endringene. Detaljene ligger i fanene til høyre.`,
    kalender: 'Her kan du se hva som skjer de neste månedene: høringer, høringsfrister, frister for komiteens innstilling, debatter i salen og viktige datoer i budsjettåret.',
    temaer: `Her kan du utforske ${s.politikken.toLowerCase()} tema for tema. Klikk på et tema for utvikling over tid og alle saker.`,
    endringer: 'Her kan du se saker som kan bety omfattende endringer: nye lover og forskrifter, reformer, nye ordninger og nedleggelser. Sakene flagges automatisk ut fra nøkkelord, og grunnen står under hver sak.',
    sporsmal: `Her kan du lese alle ${s.sp} fra stortingsrepresentantene: skriftlige spørsmål, spørretimen og interpellasjoner. Spørsmål til ${s.ministeren} er alltid med. Grafer og sammenligninger ligger under Statistikk.`,
    spstat: `Her kan du sammenligne ${s.sp} etter parti, representant og tema, og se utviklingen over tid.`,
    sakstat: 'Her kan du se sakene i Stortinget fordelt på dokumenttype, og hvilke partier som står bak representantforslagene.',
    debstat: `Her kan du se hvilke partier og representanter som deltar mest i ${s.debattene} og spørretimen.`,
    saker: `Her kan du følge sakene Stortinget behandler og høringene i ${s.komite.toLowerCase()} og andre komiteer, med status, saksordfører og frister.`,
    innspill: 'Her kan du se hvem som har levert høringsinnspill eller deltatt i komiteens høringer, og hva de har sagt.',
    debatter: `Her kan du lese hva representantene og statsrådene har sagt i ${s.debattene} i Stortinget og i spørretimen.`,
    voteringer: `Her kan du se hvordan partiene har stemt i ${s.saker}, og hvor ofte de stemmer likt med hverandre.`,
    komite: `Sentrale aktører i ${s.politikken.toLowerCase()}: ${s.komite}, regjeringen og departementene, etatene og organisasjonene. Se hvem som har ansvar, hvilke saker de arbeider med og hva de har sagt.`,
    polalle: 'Søk i stortingssaker, høringer, spørsmål, debatter og regjeringsdokumenter. Se hva som er foreslått, diskutert og vedtatt.',
    polstat: 'All politisk statistikk samlet: aktivitet over tid, spørsmål, saker og høringer, debatter og voteringer. Velg stortingsperiode øverst på hver side.',
    regjeringen: `Her kan du følge ${s.dep}: nyheter, dokumenter og høringer, og se den politiske ledelsen.`,
    etater: `Her finner du departementene, direktoratene, tilsynene og etatene som betyr mest for ${s.feltet}, og hvor ofte de nevnes i sakene.`,
    marked: s.id === 'kritisk'
      ? 'Her finner du virksomhetene innen kritisk infrastruktur, fra kraft og nett til vei, bane, havn og vann og avløp. Filtrer på offentlig eide for å se de offentlige aktørene. Klikk på en virksomhet for vinkel, kontakter og notater.'
      : 'Her finner du de største selskapene og organisasjonene i maritim sektor: rederier, offshore, verft, leverandører, havner, havbruk, fiskeri og sjømat. Klikk på et selskap for vinkel, kontakter og notater.',
    anbud: 'Her ser du offentlige anbud på kommunikasjon, rådgivning, beredskap og markedsføring, med frist, oppdragsgiver og hvem som vant. Velg «Kritisk infrastruktur» for anbud fra vei, bane, kraft, vann og avløp, havner og beredskap, eller «Alle offentlige» for resten.',
    pitch: 'Her følger vi opp kunder og prospekter. Se hvem som skal kontaktes, hvilke møter som er avtalt, og hva som er neste steg i salgsarbeidet. Pitchlisten fra Excel kan importeres nederst.',
    moter: 'Oversikt over kommende og avholdte møter med kunder og prospekter. Møtene knyttes automatisk til selskapet og den ansvarlige rådgiveren.',
    kontakter: `Søk blant selskapene i ${s.id === 'kritisk' ? 'kritisk infrastruktur' : 'maritim sektor'}, våre kunder og prospekter. Klikk på et selskap for å se kontaktpersoner, økonomi, aktuelle saker og vår dialog med selskapet.`,
    mitt: 'Dine kunder, prospekter, møter og oppfølginger samlet på ett sted.',
    nyheter: 'Her kan du lese siste nytt fra fagmediene, sortert etter tema. Velg kilder og tidsrom, eller søk i nyhetene.',
    kundeoversikt: `Her ser du hva som skjer med kundene og prospektene: saker i fagmediene, omtale i Stortinget og fra departementet, høringsinnspill${s.id === 'kritisk' ? ' og anbud' : ''}. Øverst står ukens møter. Velg et navn under «Hvem hos WA» for å se bare dine kunder.`,
    salg: `Selskaper vi bør vurdere å kontakte. Her ser du selskaper som ikke er kunder ennå, rangert etter hvor mye som skjer rundt dem: høringsinnspill, omtale i politikken${s.id === 'kritisk' ? ', anbud' : ''}, saker i fagmediene og store endringer i regnskapet.`,
    kundekort: 'Her finner du alt om ett selskap samlet: hva de driver med, regnskap, ledelse og kontaktpersoner, hva som er aktuelt i mediene og politikken, og teamets notater.',
    ...(s.id === 'pa' ? {
      temaer: 'Her kan du utforske norsk politikk område for område. Områdene følger Stortingets fagkomiteer: saker får området til komiteen de ligger i, spørsmål området til statsråden de stilles til. Klikk på et område for utvikling over tid og alle saker.',
      sporsmal: 'Alle spørsmål fra stortingsrepresentantene til regjeringen: skriftlige spørsmål, spørretimen og interpellasjoner. Filtrer på representant, parti, statsråd, område, besvart og tidsrom. Åpne et spørsmål for å lese spørsmål og svar, og finn lignende spørsmål med ett klikk.',
      ssammendrag: 'Det viktigste som skjer på Stortinget nå: hva som kommer opp i salen, saker med frist for innstilling, høringer og innspillsfrister, nye forslag, siste vedtak og hvor aktiviteten øker. Sammensetningen står øverst.',
      representanter: 'Alle stortingsrepresentantene. Søk og filtrer på parti, komité, valgdistrikt og verv, sammenlign aktiviteten på et område, eller åpne en profil med verv, bakgrunn, spørsmål, forslag, saksordførerskap og debattinnlegg. Antall er aktivitet, ikke innflytelse.',
      partier: 'Partiene på Stortinget med seter, ledelse og aktivitet. Sammenlign partiene på et område, også per representant.',
      horinger: 'Høringene i Stortingets komiteer: åpne innspillsfrister, kommende muntlige høringer, gjennomførte høringer og innspillene. Søk på en organisasjon for å se hvor den har deltatt. Regjeringens høringer ligger under Regjeringen.',
      adagsorden: 'Hvilke politikkområder som får oppmerksomhet på Stortinget, nå og over tid fra 2009, i antall og som andel av alt.',
      aaktivitet: 'Hvor mye Stortinget og partiene gjør: saker, forslag, saksordførerskap, spørsmål og behandlingstid, i antall og per representant.',
      avoteringer: 'Hvordan partiene stemmer, hvem de stemmer med og hvor ofte forslag blir vedtatt eller forkastet.',
      ahoringer: 'Hvor mange høringer komiteene holder, på hvilke områder, og hvilke organisasjoner som deltar mest.',
      aregjering: 'Forholdet mellom regjeringen og Stortinget: hvem som spør hvilke statsråder, svartider og utviklingen over tid.',
      spstat: 'Her kan du sammenligne spørsmålene etter parti, representant og område, og se utviklingen over tid.',
      saker: 'Alle sakene Stortinget behandler, med filtre for komité, sakstype, status, saksordfører og dato. Åpne en sak for saksgangen, innstillingen, vedtaket og voteringene. Her finner du også siste vedtak og anmodningsvedtakene.',
      voteringer: 'Her kan du se hvordan partiene har stemt i sakene i Stortinget, og hvor ofte de stemmer likt med hverandre.',
      komiteer: 'Stortingets fagkomiteer. Åpne en komité for sammensetning, saker, frister og aktivitet.',
      regjeringen: 'Her finner du alle statsrådene og alt departementene publiserer: nyheter, pressemeldinger, høringer, NOU-er, proposisjoner og meldinger. Velg departement for å snevre inn.',
      etater: 'Departementene med statsråd, budsjett, vesentlige saker og åpne høringer. Åpne et departement for hele profilen.',
      rsammendrag: 'Følg regjeringens politiske prioriteringer, regulatoriske endringer og kommende beslutninger.',
      rledelse: 'Statsrådene, statssekretærene og de politiske rådgiverne, med profil for hver person.',
      rforvaltning: 'Departementene og de underliggende virksomhetene: organisasjonskart, alle statlige virksomheter og hvem som har ansvar for et fagområde.',
      rhoringer: 'Departementenes høringer, sortert etter frist. Stortingets komitéhøringer ligger under Stortinget.',
      rutredninger: 'Utvalg, NOU-er, utredninger, meldinger, strategier og handlingsplaner, med dokumentert oppfølging.',
      rpubliseringer: 'Alt departementene publiserer på regjeringen.no, med vesentlige saker markert.',
      vsammendrag: 'Velgeratferd, politiske prioriteringer og holdninger over tid. Basert på norsk valgforskning og valgstatistikk.',
      vvandring: 'Hvordan velgerne beveget seg mellom partiene: velgerstrømmer, hvor hvert partis velgere kom fra og gikk, netto vinning og tap siden 1989, lojalitet, mobilisering av hjemmesittere, når velgerne bestemte seg og taktisk stemmegivning. Velg stortingsvalg eller lokalvalg.',
      vprofil: 'Hvem stemmer hva: partivalg etter kjønn, alder, utdanning, inntekt, arbeid, sektor, yrke og innvandringsbakgrunn. Se hva en gruppe stemmer, et partis oppslutning over tid eller sammenlign to valg.',
      vsaker: 'Sakene velgerne stemmer på og partiene som eier dem. Velg et politikkområde for å se viktighet over tid, viktighet etter parti, sakseierskap, medienes dagsorden og hva velgerne mener på området.',
      vholdning: 'Velgernes holdninger og tillit: venstre-høyre, skillelinjer og polarisering, tillit til Stortinget, regjeringen, partiene og politikerne, regjeringspreferanser, politisk interesse og mediebruk.',
      vhistorikk: 'Valgresultater fra 1945: oppslutning, mandater og blokker, valgdeltakelse, resultater per fylke og forskjellen mellom storting, fylke og kommune. Velg valgtype, periode og partier.',
      pastat: 'Her ser du hele Stortinget i tall: spørsmål og saker per komité og parti, hvem som spør hvem, svartider og utviklingen over tid.',
      nyheter: 'Her kan du lese politiske nyheter fra riksmediene, næringslivsavisene, de politiske fagmediene og regionavisene. Bare saker som handler om politikk tas med. Velg kilder og tidsrom, eller søk i nyhetene.',
      kalender: 'Her kan du se hva som skjer på Stortinget de neste ukene: dagsorden i salen, høringer, høringsfrister, frister for komiteenes innstillinger og datoene i budsjettåret.',
      nokkeltall: 'Konjunkturene: prisvekst, styringsrente, BNP, ledighet og kronekurs. SSB og Norges Bank.',
      budsjett: 'Valgt budsjettår og -versjon: hovedtall, utgifter per departement og programområde og de største endringene.',
      osammendrag: 'Utviklingen i norsk økonomi, politiske budsjettprioriteringer og endringer i næringslivets rammevilkår.',
      bendring: 'Sammenlign budsjettår og -versjoner per departement, programområde, kapittel og post, i løpende eller faste priser.',
      bpost: 'Alle kapitler og poster med endring fra året før. Åpne en post for historikk, kilde og dokumenter.',
      bprosess: 'Hvor budsjettet står i behandlingen, kommende milepæler og budsjettsakene i Stortinget.',
      pregjering: 'Regjeringenes budsjettforslag siden 2013: hovedbudskap, satsinger og kutt i egne ord, og de største endringene.',
      finanspolitikk: 'Oljepengebruken mot handlingsregelen, budsjettimpulsen, anslag mot utfall og fondets verdi siden 2006.',
      prioriteringer: 'Fordelingen mellom politikkområdene over tid i kroner, faste priser, realvekst og andel av budsjettet.',
      skatt: 'Skatte- og avgiftsendringer, satser og historikk, og de politiske sakene om skatt og avgift.',
      naering: 'Bransjenes økonomiske utvikling, politiske rammevilkår, offentlige virkemidler og aktuelle saker.',
      noff: 'Offentlig forvaltnings inntekter, utgifter og overskudd og statens petroleumsinntekter.',
      nhus: 'Reallønn, boligpriser, gjeld og konsum.',
      narbeid: 'Ledighet, sysselsetting, ledige stillinger, sykefravær og uføretrygd.',
      nnaering: 'Konkurser, produktivitet og verdiskaping per næring.',
      nlang: 'Forsørgerbrøken, produktivitetsveksten og BNP over tid.',
      nint: 'Norge mot Sverige, Danmark, Finland og EU.',
      nprognose: 'SSBs prognoser, adskilt fra observerte tall.',
      malinger: 'Her ser du alle meningsmålingene fra Poll of polls: stortingsvalg siden 2008, og lokale målinger for fylkesting og kommunestyrer. Nå viser snittet, endringene og mandatene i dag; Over tid viser utviklingen med valg, regjeringsskifter og andre hendelser, blokkene og valgkampene; Byråer viser forskjellene mellom byråene og hvor godt målingene traff valgresultatet. Dataene oppdateres hver dag.',
      msammendrag: '',
      mparti: 'Partienes oppslutning over tid med felles filtre: periode, månedssnitt, glidende snitt eller enkeltmålinger, partier, institutt og oppdragsgiver, og en valgfri politisk tidslinje. Under finner du endringer, ett partis samlede historikk, sammenligning av to partier og forskjellene mellom instituttene.',
      mmandat: 'Mandatfordelingen etter Poll of polls sin siste beregning, en flertallskalkulator for selvvalgte partier, hva sperregrensen betyr for mandatene og utviklingen i mandater per parti og blokk. Etablerte samarbeid er skilt fra kombinasjoner som bare er matematisk mulige.',
      mhistorisk: 'Hele målingshistorikken siden 2008: partiene på samme tidspunkt i hver stortingsperiode, regjeringspartienes utvikling fra tiltredelse, valgkampene med felles tidsakse, målingene mot valgresultatene, instituttenes treffsikkerhet og partienes rekorder.',
      mlokal: 'Kommunestyre- og fylkestingsmålinger i kart: største parti, endring fra lokalvalget 2023 og hvor gammel siste måling er. Klikk en kommune eller et fylke for siste måling, valgresultat, historikk og mulige flertall. Kommuner uten ferske målinger er grå.',
      markiv: 'Alle enkeltmålinger for storting, kommunestyre og fylkesting. Filtrer etter dato, institutt, oppdragsgiver, kommune og fylke, sorter etter parti, lag graf av utvalget eller huk av flere målinger for å sammenligne dem.',
      kommuner: 'Her ser du kommunestyrene etter valget i 2023 i et interaktivt kart: største parti, ordfører og fordelingen av representantene. Klikk på en kommune for detaljene, de valgte representantene og lokale målinger.',
      fylker: 'Her ser du fylkestingene etter valget i 2023: største parti, fylkesordfører og fordelingen av representantene. Klikk på et fylke for detaljene, de valgte representantene og lokale målinger.',
    } : {}),
  };
};

const ALLE_DASHBORD = [{ id: 'helse', navn: 'WA Helse', sti: '/' }, { id: 'maritim', navn: 'WA Maritim', sti: '/maritim' }, { id: 'kritisk', navn: 'WA Kritisk infrastruktur', sti: '/kritisk' }, { id: 'pa', navn: 'WA Public Affairs', sti: '/pa' }];

/** Navnet øverst er en meny med alle tre dashbordene. De man ikke er logget inn på, går via innloggingen. */
function DashbordVelger() {
  const [tilgang, setTilgang] = useState<string[]>([]);
  const [apen, setApen] = useState(false);
  const boks = useRef<HTMLDivElement>(null);
  useEffect(() => { fetch('/api/tilgang').then((r) => r.json()).then((l: { id: string }[]) => setTilgang(l.map((x) => x.id))).catch(() => {}); }, []);
  useEffect(() => {
    const ut = (e: MouseEvent) => { if (boks.current && !boks.current.contains(e.target as Node)) setApen(false); };
    document.addEventListener('mousedown', ut);
    return () => document.removeEventListener('mousedown', ut);
  }, []);
  return (
    <div className="dashbordvelger" ref={boks}>
      <button className="topp-produkt" aria-haspopup="menu" aria-expanded={apen} onClick={() => setApen(!apen)}>{S().navn} <span aria-hidden className="pil">▾</span></button>
      {apen && (
        <div className="dashbordmeny" role="menu">
          {ALLE_DASHBORD.map((d) => {
            const har = tilgang.includes(d.id);
            const href = har ? d.sti : d.id === 'helse' ? '/login' : `/login?til=${d.id}`;
            return (
              <a key={d.id} role="menuitem" href={href} className={d.id === S().id ? 'på' : ''} aria-current={d.id === S().id ? 'page' : undefined}>
                {d.navn}{!har && <span className="dempet liten-tekst"> · logg inn</span>}
              </a>
            );
          })}
        </div>
      )}
    </div>
  );
}

// WA Public Affairs: korte forklaringer for Oversikt og Nyheter
const INTRO_PA: Record<string, string> = {
  temaer: 'Politikkområdene med aktuelle prosesser, nye forslag, høringer og milepæler. Klikk på et område for beslutningstakere og signaler fra Overvåking.',
  endringer: 'Saker som kan gi store endringer, samlet per prosess fra forslag og høring til vedtak. Vurderingen er automatisk og bygger på nøkkelord.',
  nyheter: '',
  // Sammendragene forklarer seg selv
  ssammendrag: '', rsammendrag: '', osammendrag: '', vsammendrag: '', msammendrag: '',
  // Korte, konkrete introer
  representanter: 'Alle stortingsrepresentantene. Klikk på et navn for profil.',
  partier: 'Partiene på Stortinget: seter, ledelse og aktivitet.',
  komiteer: 'Fagkomiteene. Klikk på en komité for sammensetning, saker og frister.',
  saker: 'Alle saker til behandling og siste vedtak.',
  regjeringen: 'Statsrådene og alt departementene publiserer.',
  rforvaltning: 'Departementene og de underliggende virksomhetene.',
  vvandring: 'Hvordan velgerne beveget seg mellom partiene.',
  vprofil: 'Partivalg etter kjønn, alder, utdanning, inntekt, yrke og bakgrunn.',
  vsaker: 'Sakene velgerne stemmer på, og partiene som eier dem.',
  vholdning: 'Holdninger, polarisering og tillit til politiske institusjoner.',
  vhistorikk: 'Valgresultater fra 1945 for storting, fylke og kommune.',
  mparti: 'Partienes oppslutning over tid.',
  mmandat: 'Mandatfordeling, flertallskalkulator og sperregrensen.',
  mhistorisk: 'Målingshistorikken siden 2008 og målingene mot valgresultatene.',
  mlokal: 'Kommunestyremålinger i kart.',
  mfylke: 'Fylkestingsmålinger i kart.',
  markiv: 'Alle enkeltmålinger for storting, kommunestyre og fylkesting.',
  kommuner: 'Kommunestyrene etter valget i 2023, ordførere og lokale målinger.',
  fylker: 'Fylkestingene etter valget i 2023, fylkesordførere og lokale målinger.',
  kalender: 'Kommende behandlinger, høringer og frister.',
};

export default function Dashboard({ sektor = 'helse' }: { sektor?: SektorId }) {
  settSektor(sektor);
  const { faner: FANER_AKTIV, FORELDER, GRUPPE, SIDER } = KART[sektor];

  const INTRO_AKTIV = sektor === 'helse' ? INTRO : sektor === 'pa' ? { ...introSektor(), ...INTRO_PA } : introSektor();
  const [data, setData] = useState<Data | null>(null);
  const [feil, setFeil] = useState('');
  const [hoved, setHoved] = useState<Hoved>('oversikt');
  const [under, setUnder] = useState<Record<string, string>>({ oversikt: 'sammendrag', politikk: sektor !== 'pa' ? 'polsammendrag' : 'sporsmal', marked: 'selskaper', kunder: 'pitch', stortinget: sektor === 'pa' ? 'ssammendrag' : 'komiteer', regjering: sektor === 'pa' ? 'rsammendrag' : 'regjeringen', lokal: 'kommuner', ...(sektor === 'pa' ? { kunder: 'ovsammendrag' } : {}) });
  const [filtre, setF] = useState<Filtre>(FILTRE_START);
  const [person, setPerson] = useState<string | null>(null);
  const [visFiltre, setVisFiltre] = useState(false);
  const [tema, setTema] = useState<string | null>(null);
  const [tredje, setTredje] = useState(''); // undersiden i adressen (en sak, en profil)

  useEffect(() => {
    fetch(sektor === 'helse' ? '/api/data' : `/api/${sektor}/data`)
      .then((r) => { if (r.status === 401) { location.href = sektor === 'helse' ? '/login' : `/login?til=${sektor}`; throw new Error('401'); } return r.json(); })
      .then(setData)
      .catch((e) => e.message !== '401' && setFeil('Kunne ikke laste data.'));
    const lesHash = () => {
      // Gamle adresser til Velgerne (før den tematiske inndelingen) peker til de nye underfanene
      // Gamle adresser til Statistikk i Public Affairs peker til Politisk analyse
      const GAMMEL: Record<string, string> = { vsammendrag: 'msammendrag', velg25: 'msammendrag', velg23: 'vvandring', velgtid: 'vvandring', pastat: 'adagsorden', spstat: 'adagsorden', sakstat: 'aaktivitet', voteringer: 'avoteringer', regjeringen: 'rpubliseringer', kundeoversikt: 'pitch', kundekort: 'kontakter', radar: 'kontakter', pitch: 'pitch', lopet: 'beslutning' };
      const [a0, b0] = location.hash.slice(1).split('/');
      // Målinger og Velgerne er slått sammen til Opinion; gamle lenker (#malinger/…, #velgere/…) virker fortsatt
      // Marked og Overvåking er slått sammen til Kunder og salg; gamle lenker (#kunder/…, #kunder/…) virker fortsatt
      const a = sektor === 'pa' && (a0 === 'malinger' || a0 === 'velgere') ? 'opinion' : sektor === 'pa' && (a0 === 'pamarked' || a0 === 'overvak') ? 'kunder' : a0;
      // WA Helse › Politikk: de gamle undervisningene ligger nå inne i de fem fanene
      const gh = sektor !== 'pa' && b0 && !FORELDER[b0] ? GAMMEL_HELSE[b0] : undefined;
      if (gh) { history.replaceState(null, '', `#politikk/${gh[0]}${gh[1] ? '/' + gh[1] : ''}`); setHoved('politikk'); setUnder((x) => ({ ...x, politikk: gh[0] })); return; }
      const b = b0 && !FORELDER[b0] && GAMMEL[b0] && FORELDER[GAMMEL[b0]] ? GAMMEL[b0] : b0;
      const h = FORELDER[b || a] || FORELDER[a];
      if (h) { setHoved(h); const u = b || (a !== h ? a : ''); if (u && FORELDER[u] === h && u !== h) setUnder((x) => ({ ...x, [h]: u })); }
    };
    lesHash();
    // Interne lenker som «#marked/sammenlign» bytter fane uten ny innlasting
    const vedEndring = () => { lesHash(); setTredje(location.hash.split('/')[2] || ''); window.scrollTo({ top: 0 }); };
    setTredje(location.hash.split('/')[2] || '');
    window.addEventListener('hashchange', vedEndring);
    const vedUnderside = () => setTredje(location.hash.split('/')[2] || '');
    window.addEventListener('underside', vedUnderside);
    window.addEventListener('popstate', vedUnderside);
    return () => { window.removeEventListener('hashchange', vedEndring); window.removeEventListener('underside', vedUnderside); window.removeEventListener('popstate', vedUnderside); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  // Gå til en hovedfane eller en undervisning (f.eks. 'sporsmal' åpner Politikk › Spørsmål)
  const byttFane = useCallback((v: Visning | 'overvaking') => {
    const gh = sektor !== 'pa' && !FORELDER[v] ? GAMMEL_HELSE[v] : undefined;
    if (gh) { location.hash = `#politikk/${gh[0]}${gh[1] ? '/' + gh[1] : ''}`; return; }
    const h = FORELDER[v];
    if (!h) return;
    setHoved(h);
    if (v !== h) setUnder((x) => ({ ...x, [h]: v }));
    window.scrollTo({ top: 0 });
  }, [FORELDER, sektor]);
  // Første gang leses fanen fra adressen; ikke overskriv adressen (med undersiden) før den er lest
  const hashLest = useRef(false);
  useEffect(() => {
    if (!hashLest.current) { hashLest.current = true; if (location.hash.length > 1) return; }
    const u = under[hoved];
    const har = (FANER_AKTIV.find((f) => f.id === hoved)?.under.length || 0) > 0;
    const ny = `#${hoved}${har && u ? '/' + u : ''}`;
    // Behold undersiden (tredje ledd, f.eks. #regjering/etater/fin) når fanen er den samme
    if (location.hash.startsWith(ny + '/')) return;
    history.replaceState(null, '', ny);
  }, [hoved, under]);

  const aktivFane = FANER_AKTIV.find((f) => f.id === hoved) || FANER_AKTIV[0];
  const aktivUnder: string = aktivFane.under.length ? under[hoved] || aktivFane.under[0].id : '';
  // Filterlinjen øverst vises bare på noen faner. Der den er skjult, gjelder standardfiltrene, slik at et filter
  // valgt på én fane aldri skjuler innhold på en annen fane der du ikke ser eller kan endre det.
  // WA Helse › Politikk har ingen felles filterlinje: hver side har sine egne filtre, og ingenting følger med til neste fane.
  const visFilterlinje = MED_FILTER.has(hoved) && hoved !== 'kunder' && !(sektor !== 'pa' && hoved === 'politikk') && !(sektor !== 'pa' && aktivUnder === 'sammendrag') && !(sektor === 'pa' && ['stortinget', 'regjering', 'oversikt', 'nyheter'].includes(hoved));
  const filtreAktive = useMemo(() => (visFilterlinje ? filtre : FILTRE_START), [visFilterlinje, filtre]);

  const filtrert = useMemo(() => {
    const filtre = filtreAktive;
    if (!data) return [];
    let l = data.elementer;
    const ses = new Set(sesjonerI(filtre.sesjon, data));
    l = l.filter((e) => ses.has(e.sesjon));
    if (filtre.kategorier.length) l = l.filter((e) => filtre.kategorier.includes(e.kategori));
    if (filtre.kunStore) l = l.filter((e) => e.storEndring);
    if (filtre.sok) l = sok(l, filtre.sok, data);
    return l;
  }, [data, filtreAktive]);

  const ctx = useMemo(() => {
    if (!data) return null;
    const tm = Object.fromEntries(data.taksonomi.temaer.map((t) => [t.id, t.navn]));
    const um = Object.fromEntries(data.taksonomi.temaer.flatMap((t) => (t.undertemaer || []).map((u) => [u.id, u.navn])));
    const kf = Object.fromEntries(data.taksonomi.kategorier.map((k) => [k.id, k.farge]));
    const kn = Object.fromEntries(data.taksonomi.kategorier.map((k) => [k.id, k.navn]));
    // Temagruppene i Politikk følger dashbordet (helsetemaene i WA Helse, klassifiseringen ellers)
    settTemaer(sektor, data.taksonomi);
    const filtre = filtreAktive;
    const sesjoner = sesjonerI(filtre.sesjon, data);
    settMndStart(sesjoner[0] ? `${sesjoner[0].slice(0, 4)}-10` : '2025-10');
    return {
      data, filtre, filtrert, sesjoner,
      setFiltre: (f: Partial<Filtre>) => setF((g) => ({ ...g, ...f })),
      visPerson: setPerson,
      visTema: (id: string) => { setTema(id); setPerson(null); byttFane('temaer'); },
      temaNavn: (id: string) => tm[id] || id,
      undertemaNavn: (id: string) => um[id] || id,
      katFarge: (id: string) => kf[id] || '#8A877F',
      katNavn: (id: string) => kn[id] || id,
    };
  }, [data, filtreAktive, filtrert, byttFane, sektor]);
  const vis = (id: string) => (aktivFane.under.length ? aktivUnder === id : hoved === id);
  const pa = sektor === 'pa' && hoved === 'stortinget';
  // Mobiltilpasning for WA Public Affairs (CSS under «.pa-app» i globals.css); de andre dashbordene berøres ikke
  useEffect(() => { document.body.classList.toggle('pa-app', sektor === 'pa'); return () => document.body.classList.remove('pa-app'); }, [sektor]);
  // Saker, salgsmuligheter og sammendrag hentes i bakgrunnen med en gang WA Public Affairs åpnes, slik at de er klare
  // når rådgiveren går til Kunder og salg (første utregning på serveren tar noen sekunder)
  useEffect(() => { if (sektor !== 'pa') return; const t = setTimeout(forhandslastRadar, 300); return () => clearTimeout(t); }, [sektor]);
  // Hold aktiv fane synlig i de horisontalt rullbare menyene på mobil
  useEffect(() => {
    if (sektor !== 'pa') return;
    for (const el of document.querySelectorAll<HTMLElement>('.faner-indre button.på, .underfaner-indre button.på')) el.scrollIntoView({ block: 'nearest', inline: 'center' });
  }, [sektor, hoved, aktivUnder]);
  if (feil) return <div className="laster">{feil}</div>;
  if (!data || !ctx) return <div className="laster"><span className="spinner" /> Laster {S().navn} …</div>;

  return (
    <DataCtx.Provider value={ctx}>
      <SamlingProvider>
        <header className="topp">
          <div className="topp-indre">
            <a className="topp-logo" href={S().sti} aria-label={`${S().navn}, til forsiden`}>
              <img src="/wa-logo.svg" alt="Wergeland/Apenes" width={401} height={26} />
            </a>
            <DashbordVelger />
            <GlobalSok sider={SIDER} gaTil={(id) => byttFane(id as Visning)} />
            <div className="topp-hoyre">
              {sektor !== 'pa' && <Snarveier />}
              {sektor === 'pa' ? <>
                <SamlingKnapp kompakt />
                <ProfilMeny />
              </> : <>
                <SamlingKnapp />
                <button className="knapp knapp--naken" onClick={async () => { await fetch('/api/logout', { method: 'POST' }); location.href = '/login'; }}>Logg ut</button>
              </>}
            </div>
          </div>
          <nav className="faner" aria-label="Hovedfaner">
            <div className="faner-indre">
              {FANER_AKTIV.map((f) => (
                <button key={f.id} className={[hoved === f.id ? 'på' : '', sektor === 'pa' && GRUPPESTART.has(f.id) ? 'gruppe-start' : ''].filter(Boolean).join(' ') || undefined} aria-current={hoved === f.id ? 'page' : undefined} onClick={() => byttFane(f.id)}>
                  {f.navn}
                </button>
              ))}
            </div>
          </nav>
          {aktivFane.under.length > 0 && !(hoved === 'oversikt' && aktivFane.under.length === 1) && (
            <nav className="underfaner" aria-label={`Visninger i ${aktivFane.navn}`}>
              <div className="underfaner-indre">
                {aktivFane.under.filter((u) => !u.skjult).map((u) => {
                  const g = GRUPPE[aktivUnder];
                  const aktiv = g === u || (g?.fane === u.id);
                  return (
                  <button key={u.id} className={aktiv ? 'på' : ''} aria-current={aktiv ? 'page' : undefined} onClick={() => byttFane(u.id as Visning)}>
                    {u.navn}
                  </button>
                  );
                })}
              </div>
            </nav>
          )}
        </header>
        {hoved === 'oversikt' && aktivUnder === 'sammendrag' && (
          <div className={`hero${sektor === 'pa' ? ' hero--kompakt' : ''}`}>
            <div className="innhold hero-indre"><div className="hero-tekstdel">
              {sektor !== 'pa' && <p className="eyebrow">{`${S().navn} · Salg og kunder`}</p>}
              <h1>{S().slagord[0]}<em>{S().slagord[1]}</em></h1>
              <p className="hero-tekst">
                {sektor === 'helse' ? <>
                  WA Helse samler kunde- og salgsarbeidet vårt med løpende innsikt i helsemarkedet og helsepolitikken. Her finner du kundene våre, møter, aktuelle salgsmuligheter og utviklingstrekk som er relevante for rådgivningen vår.
                </> : sektor === 'maritim' ? <>
                  WA Maritim samler den maritime politikken og markedet på ett sted: {S().komite.toLowerCase()}, {S().ministeren} og {S().dep}, etatene, og rederiene, verftene, leverandørene, havnene og havbruks- og sjømatselskapene.
                </> : sektor === 'pa' ? <>
                  Her avdekker vi når noe skjer i politikken, slik at vi og kundene våre kan være i forkant: fra de første signalene i utvalg, høringer og budsjettforhandlinger til vedtak, beslutningstakere og nye muligheter for rådgivning.
                </> : <>
                  WA Kritisk infrastruktur samler politikken og markedet for energi, samferdsel, vann og avløp, digital infrastruktur og beredskap på ett sted, med anbud fra offentlige oppdragsgivere.
                </>}
                {(sektor === 'maritim' || sektor === 'kritisk') && ' Øverst ser du møtene fremover og de som er avholdt, hvem som har booket flest møter, og de aktive kundene. Politikken finner du under Politikk.'}
              </p>
              <p className="hero-meta">Oppdatert {datoTid(data.meta.oppdatert)}</p>
            </div>
            <aside className={`hero-team${sektor === 'pa' ? ' hero-team--rutenett' : ''}`} aria-label={`Teamet bak ${S().navn}`}>
              <p className="eyebrow">Teamet bak {S().navn}</p>
              <ul>
                {team().map((p) => (
                  <li key={p.id}>
                    {sektor !== 'pa' ? (
                      <a className="team-lenke" href={`#kunder/mitt/${p.id}`} title={`Min oversikt for ${p.fullt}`}>
                        {p.bilde
                          // eslint-disable-next-line @next/next/no-img-element
                          ? <img src={`/team/${p.id}.jpg`} alt="" width={84} height={84} />
                          : <span className="avatar tom" style={{ width: 84, height: 84, fontSize: 28 }}>{p.navn.slice(0, 2)}</span>}
                        <span>{p.fullt}</span>
                      </a>
                    ) : <>
                    {p.bilde
                      // eslint-disable-next-line @next/next/no-img-element
                      ? <img src={`/team/${p.id}.jpg`} alt="" width={84} height={84} />
                      : <span className="avatar tom" style={{ width: 84, height: 84, fontSize: 28 }}>{p.navn.slice(0, 2)}</span>}
                    <span>{p.fullt}</span>
                    </>}
                  </li>
                ))}
              </ul>
            </aside>
            </div>
          </div>
        )}
        {visFilterlinje && <div className="filterlinje">
          <button className="filterknapp innhold" aria-expanded={visFiltre} onClick={() => setVisFiltre(!visFiltre)}>
            {sektor === 'helse' ? 'Flere filtre' : 'Filtre og søk'}{((filtre.sesjon !== 'p:2025-2029' ? 1 : 0) + filtre.kategorier.length + (filtre.sok ? 1 : 0) + (filtre.kunStore ? 1 : 0)) > 0 ? ` (${(filtre.sesjon !== 'p:2025-2029' ? 1 : 0) + filtre.kategorier.length + (filtre.sok ? 1 : 0) + (filtre.kunStore ? 1 : 0)} aktive)` : ''} <span aria-hidden>{visFiltre ? '▴' : '▾'}</span>
          </button>
          <div className={`innhold filterlinje-indre${visFiltre ? ' åpen' : ''}`}>
            <Segment
              etikett="Sesjon"
              verdi={filtre.sesjon}
              sett={(s) => ctx.setFiltre({ sesjon: s })}
              valg={[
                ...(data.meta.perioder || []).slice().reverse().map((p) => ({ id: `p:${p.id}`, navn: p.id.replace('-', '–') })),
                ...((data.meta.perioder || []).length > 1 ? [{ id: 'alle', navn: 'Begge perioder' }] : []),
              ]}
            />
            <select className="sesjonvelger" aria-label="Velg én sesjon" value={filtre.sesjon.startsWith('p:') || filtre.sesjon === 'alle' ? '' : filtre.sesjon}
              onChange={(e) => ctx.setFiltre({ sesjon: e.target.value || 'p:2025-2029' })}>
              <option value="">Enkeltsesjon …</option>
              {data.meta.sesjoner.slice().reverse().map((s) => <option key={s} value={s}>{sesjonKort(s)}{s === data.meta.innevaerende ? ' (nå)' : ''}</option>)}
            </select>
            <Chips
              valg={data.taksonomi.kategorier.map((k) => ({ id: k.id, navn: k.navn }))}
              valgt={filtre.kategorier}
              sett={(v) => ctx.setFiltre({ kategorier: v })}
              farge={ctx.katFarge}
            />
            <label className="bryter"><input type="checkbox" checked={filtre.kunStore} onChange={(e) => ctx.setFiltre({ kunStore: e.target.checked })} /> Kun store endringer</label>
            <input
              className="sokefelt"
              type="search"
              placeholder={sektor === 'helse' ? 'Søk i alt, for eksempel «kreft», «pollen» eller «Toppe»' : sektor === 'pa' ? 'Søk i alt, for eksempel «formuesskatt», «NATO» eller «Listhaug»' : sektor === 'maritim' ? 'Søk i alt, for eksempel «lakselus», «nettolønn» eller «verft»' : 'Søk i alt, for eksempel «E39», «strømnett» eller «drikkevann»'}
              value={filtre.sok}
              onChange={(e) => ctx.setFiltre({ sok: e.target.value })}
              aria-label="Søk"
            />
          </div>
        </div>}
        <main className={`innhold hoved${sektor !== 'pa' ? ' helse' : ''}${sektor === 'pa' && (hoved === 'oversikt' || hoved === 'kunder' || hoved === 'nyheter' || hoved === 'regjering' || hoved === 'okonomi' || hoved === 'stortinget') ? ' pa-fane' : ''}`}>
          {GRUPPE[aktivUnder]?.deler && (() => {
            const deler = GRUPPE[aktivUnder].deler!;
            const denne = deler.find((d) => d.id === aktivUnder);
            const topp = denne?.i || aktivUnder;
            const indre = deler.filter((d) => d.i === topp);
            const toppDel = deler.find((d) => d.id === topp);
            return (
              <div className="delvelger">
                <Segment etikett={GRUPPE[aktivUnder].navn} verdi={topp} sett={(v) => byttFane(v as Visning)} valg={deler.filter((d) => !d.i).map((d) => ({ id: d.id, navn: d.navn }))} />
                {indre.length > 0 && toppDel && (
                  <Segment etikett={toppDel.navn} verdi={aktivUnder} sett={(v) => byttFane(v as Visning)} valg={[{ id: toppDel.id, navn: toppDel.delNavn || toppDel.navn }, ...indre.map((d) => ({ id: d.id, navn: d.navn }))]} />
                )}
              </div>
            );
          })()}
          {(() => {
            // WA Helse: forklaringen for underfanen. Visninger uten egen fane (profilen) har ingen.
            const t = sektor === 'helse' ? INTRO_GRUPPE[GRUPPE[aktivUnder]?.id || hoved] : INTRO_AKTIV[aktivUnder || hoved];
            // Ingen ingress på enkeltsider (en sak, en profil) i Politikk
            const enkelside = sektor !== 'pa' && hoved === 'politikk' && !!tredje && !tredje.startsWith('type:') && aktivUnder !== 'komite';
            return t && aktivUnder !== 'profil' && !enkelside && !(sektor !== 'pa' && aktivUnder === 'temaer' && tema) ? <p className="visning-intro">{t}</p> : null;
          })()}
          {sektor !== 'pa' && <MoteImport />}
          {vis('sammendrag') && (sektor !== 'pa' ? <Salgsforside /> : <PaSammendrag />)}
          {vis('polsammendrag') && (sektor !== 'pa' ? <PolOversikt /> : <Oversikt gaTil={byttFane} />)}
          {vis('kalender') && (sektor !== 'pa' ? <PolKalender /> : <PaKalender />)}
          {vis('temaer') && (sektor !== 'pa' ? <TemaSider valgt={tema} setValgt={setTema} /> : !tema ? <PaOmrader /> : <Temaer valgt={tema} setValgt={setTema} />)}
          {vis('polstat') && <PolStatistikk />}
          {vis('endringer') && (sektor === 'pa' ? <PaEndringer /> : <StoreEndringer />)}
          {vis('sporsmal') && (pa ? <LokaltFilter id="sporsmal"><Sporsmal /></LokaltFilter> : <Sporsmal />)}
          {vis('spstat') && (sektor !== 'pa' ? <PeriodeRamme><Sporsmal statistikk /></PeriodeRamme> : <Sporsmal statistikk />)}
          {vis('saker') && (pa ? <LokaltFilter id="saker"><SakerVedtak /></LokaltFilter> : <Saker />)}
          {vis('sakstat') && (sektor !== 'pa' ? <PeriodeRamme><Saker statistikk /></PeriodeRamme> : <Saker statistikk />)}
          {vis('innspill') && <Innspill />}
          {vis('debatter') && <Debatter />}
          {vis('debstat') && (sektor !== 'pa' ? <PeriodeRamme><Debatter statistikk /></PeriodeRamme> : <Debatter statistikk />)}
          {vis('voteringer') && (sektor !== 'pa' ? <PeriodeRamme><Voteringer /></PeriodeRamme> : <Voteringer />)}
          {vis('komite') && (sektor !== 'pa' ? <Aktorer /> : <Komite />)}
          {vis('regjeringen') && <Regjeringen />}
          {vis('etater') && (sektor === 'pa' ? <Departementer /> : <Etater />)}
          {vis('rsammendrag') && <RegSammendrag />}
          {vis('rledelse') && <Ledelse />}
          {vis('rforvaltning') && <Statsforvaltning />}
          {vis('rhoringer') && <RegHoringer />}
          {vis('rutredninger') && <Utredninger />}
          {vis('rpubliseringer') && <Publiseringer />}
          {vis('pastat') && <PaStatistikk />}
          {vis('vsammendrag') && <Velgerne fane="sammendrag" />}
          {vis('vvandring') && <Velgerne fane="vandring" />}
          {vis('vprofil') && <Velgerne fane="profil" />}
          {vis('vsaker') && <Velgerne fane="saker" />}
          {vis('vholdning') && <Velgerne fane="holdning" />}
          {vis('vhistorikk') && <Velgerne fane="historikk" />}
          {sektor !== 'helse' && hoved === 'marked' && <MarkedSektor visning={aktivUnder === 'sammenlign' ? 'sammenlign' : 'selskaper'} />}
          {hoved === 'anbud' && <Anbud />}
          {(hoved === 'marked' && ['beslutning', 'bestilling', 'metode', 'ema', 'blaresept'].includes(aktivUnder)) && <Access visning={aktivUnder as AccessVisning} gaTil={byttFane} />}
          {sektor === 'helse' && hoved === 'marked' && ['selskaper', 'sammenlign', 'kommer', 'pipeline'].includes(aktivUnder) && <Marked visning={aktivUnder as 'selskaper' | 'sammenlign' | 'kommer' | 'pipeline'} />}
          {vis('nyheter') && (sektor === 'pa' ? <PaNyheter /> : <Nyheter />)}
          {vis('pmarked') && <PaMarkedsoversikt />}
          {vis('pselskaper') && <PaSelskaper />}
          {vis('psammenlign') && <PaSammenlign />}
          {vis('pprofil') && <PaSelskapsprofil />}
          {vis('pteam') && <PaTeamOversikt />}
          {vis('ovmin') && <MinOvervaking />}
          {vis('ovsaker') && <SakerJegFolger />}
          {vis('ovsok') && <LagredeSok />}
          {vis('ovfelles') && <FellesOvervaking />}
          {vis('ovsammendrag') && <KsSammendrag />}
          {vis('ovsignaler') && <KsSignaler />}
          {vis('ovalle') && <KsSignaler alle />}
          {vis('ovmuligheter') && <KsSalgsmuligheter />}
          {vis('ovkunder') && <KsKundeoppfolging />}
          {vis('ovselskaper') && <Selskapsprofiler />}
          {vis('ovrapporter') && <RadarRapporter />}
          {vis('ovvarsling') && <RadarVarsling />}
          {vis('ovkilder') && <RadarKilder />}
          {vis('ovki') && <KiForbruk />}
          {vis('kundeoversikt') && <SektorAktuelt />}
          {vis('regulatorisk') && <KundeOversikt utenMoter />}
          {vis('moter') && (sektor !== 'pa' ? <Moter /> : <KundeMoter />)}
          {vis('kontakter') && (sektor !== 'pa' ? <Selskaper /> : <Kontaktinfo />)}
          {vis('pitch') && (sektor !== 'pa' ? <Salgsoppfolging /> : <Pitch />)}
          {vis('profil') && <SelskapsProfil />}
          {vis('mitt') && <MinOversikt />}
          {vis('polalle') && (sektor !== 'pa' ? <PolitiskeSaker /> : <AlleSaker />)}
          {vis('salg') && (sektor === 'helse' ? <Salgsmuligheter /> : <SektorSalg />)}
          {vis('kundekort') && (sektor === 'helse' ? <Kundekort /> : <SektorProfil />)}
          {vis('radar') && <Selskapsradar />}
          {vis('lister') && <Overvaking />}
          {vis('komiteer') && (pa ? <LokaltFilter id="komiteer"><Komiteer /></LokaltFilter> : <Komiteer />)}
          {vis('ssammendrag') && <LokaltFilter id="ssammendrag"><StortingSammendrag /></LokaltFilter>}
          {vis('representanter') && <LokaltFilter id="representanter"><Representanter /></LokaltFilter>}
          {vis('partier') && <LokaltFilter id="partier"><Partier /></LokaltFilter>}
          {vis('horinger') && <LokaltFilter id="horinger"><Horinger /></LokaltFilter>}
          {(['adagsorden', 'aaktivitet', 'avoteringer', 'ahoringer', 'aregjering'] as const).map((d) => vis(d) && <LokaltFilter key={d} id="analyse"><PolitiskAnalyse del={d} /></LokaltFilter>)}
          {vis('budsjett') && <Statsbudsjett />}
          {vis('nokkeltall') && <Okonomi />}
          {vis('osammendrag') && <OkSammendrag />}
          {vis('bendring') && <BudsjettEndringer />}
          {vis('bpost') && <BudsjettPoster />}
          {vis('bprosess') && <BudsjettProsess />}
          {vis('prioriteringer') && <Prioriteringer />}
          {vis('pregjering') && <BudsjettRegjeringer />}
          {vis('finanspolitikk') && <Finanspolitikk />}
          {vis('skatt') && <Skatt />}
          {vis('naering') && <Naering />}
          {(['noff', 'nhus', 'narbeid', 'nnaering', 'nlang', 'nint', 'nprognose'] as const).map((t) => vis(t) && <Nokkeltall key={t} tema={t} />)}
          {vis('msammendrag') && <MalingSammendrag />}
          {vis('mparti') && <Partiutvikling />}
          {vis('mmandat') && <Mandater />}
          {vis('mhistorisk') && <Historisk />}
          {vis('mlokal') && <Lokale fast="kommune" />}
          {vis('mfylke') && <Lokale fast="fylke" />}
          {vis('markiv') && <Arkiv />}
          {(vis('kommuner') || vis('fylker')) && <Lokalpolitikk key={aktivUnder} niva={aktivUnder === 'fylker' ? 'fylker' : 'kommuner'} />}
        </main>
        <footer className="bunn">
          <div className="innhold bunn-indre">
            <img src="/wa-logo-hvit.svg" alt="Wergeland/Apenes" width={240} height={16} />
            <span>{S().navn} · Oppdatert {datoTid(data.meta.oppdatert)}</span>
          </div>
        </footer>
        {person && (sektor !== 'pa' ? <PolitikerPanel id={person} lukk={() => setPerson(null)} /> : <PersonPanel id={person} lukk={() => setPerson(null)} />)}
        {sektor !== 'pa' && <Registreringer />}
      </SamlingProvider>
    </DataCtx.Provider>
  );
}
