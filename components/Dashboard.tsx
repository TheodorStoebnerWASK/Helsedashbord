'use client';
import dynamic from 'next/dynamic';
import { Metode } from './Metode';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { Data } from '@/lib/types';
import { sok, sesjonKort, datoTid, sesjonerI, settMndStart } from '@/lib/analyse';
import { DataCtx, Chips, Segment, type Filtre } from './felles';
import { SamlingProvider, SamlingKnapp } from './Samling';
import { PersonPanel } from './PersonPanel';
import { Oversikt } from './visninger/Oversikt';
import { Access, type AccessVisning } from './visninger/Access';
import { KundeOversikt, KundeMoter } from './visninger/KundeOversikt';
import { Salgsforside } from './visninger/Salgsforside';
import { GlobalSok, type SokSide } from './GlobalSok';
import { team } from '@/lib/team';
import { S, settSektor, type SektorId } from '@/lib/sektor';
import { LokaltFilter } from './visninger/pa/stortinget/felles';
import { PaSammendrag } from './visninger/pa/oversikt/Sammendrag';
import { ProfilMeny } from './visninger/pa/overvaking/felles';
import { forhandslastRadar } from './visninger/pa/overvaking/radar/felles';
import { PeriodeRamme } from './visninger/pol/Periode';
import { PolitikerPanel } from './visninger/pol/Profil';
import { settTemaer } from '@/lib/politikk';

// Visningene lastes først når de åpnes, slik at første sidevisning laster mindre JavaScript.
function Laster() { return <p className="dempet" style={{ padding: '1rem 0' }}>Laster …</p>; }
const Komite = dynamic(() => import('./visninger/Komite').then((m) => m.Komite), { loading: Laster });
const Sporsmal = dynamic(() => import('./visninger/Sporsmal').then((m) => m.Sporsmal), { loading: Laster });
const Saker = dynamic(() => import('./visninger/Saker').then((m) => m.Saker), { loading: Laster });
const Regjeringen = dynamic(() => import('./visninger/Regjeringen').then((m) => m.Regjeringen), { loading: Laster });
const Temaer = dynamic(() => import('./visninger/Temaer').then((m) => m.Temaer), { loading: Laster });
const StoreEndringer = dynamic(() => import('./visninger/StoreEndringer').then((m) => m.StoreEndringer), { loading: Laster });
const Voteringer = dynamic(() => import('./visninger/Voteringer').then((m) => m.Voteringer), { loading: Laster });
const Innspill = dynamic(() => import('./visninger/Innspill').then((m) => m.Innspill), { loading: Laster });
const Debatter = dynamic(() => import('./visninger/Debatter').then((m) => m.Debatter), { loading: Laster });
const Overvaking = dynamic(() => import('./visninger/Overvaking').then((m) => m.Overvaking), { loading: Laster });
const Kalender = dynamic(() => import('./visninger/Kalender').then((m) => m.Kalender), { loading: Laster });
const Nyheter = dynamic(() => import('./visninger/Nyheter').then((m) => m.Nyheter), { loading: Laster });
const Marked = dynamic(() => import('./visninger/Marked').then((m) => m.Marked), { loading: Laster });
const Selskapsradar = dynamic(() => import('./visninger/Selskapsradar').then((m) => m.Selskapsradar), { loading: Laster });
const Kundekort = dynamic(() => import('./visninger/Kundekort').then((m) => m.Kundekort), { loading: Laster });
const Kontaktinfo = dynamic(() => import('./visninger/KundeKontakter').then((m) => m.Kontaktinfo), { loading: Laster });
const Pitch = dynamic(() => import('./visninger/KundeKontakter').then((m) => m.Pitch), { loading: Laster });
const Salgsmuligheter = dynamic(() => import('./visninger/Salgsmuligheter').then((m) => m.Salgsmuligheter), { loading: Laster });
const Salgsoppfolging = dynamic(() => import('./visninger/ks/Salgsoppfolging').then((m) => m.Salgsoppfolging), { loading: Laster });
const Selskaper = dynamic(() => import('./visninger/ks/Selskaper').then((m) => m.Selskaper), { loading: Laster });
const SelskapsProfil = dynamic(() => import('./visninger/ks/Profil').then((m) => m.SelskapsProfil), { loading: Laster });
const MinOversikt = dynamic(() => import('./visninger/ks/MinOversikt').then((m) => m.MinOversikt), { loading: Laster });
const Moter = dynamic(() => import('./visninger/ks/Moter').then((m) => m.Moter), { loading: Laster });
const Registreringer = dynamic(() => import('./visninger/ks/Registrering').then((m) => m.Registreringer), { loading: Laster });
const Snarveier = dynamic(() => import('./visninger/ks/Registrering').then((m) => m.Snarveier), { loading: Laster });
const AlleSaker = dynamic(() => import('./visninger/AlleSaker').then((m) => m.AlleSaker), { loading: Laster });
const MoteImport = dynamic(() => import('./visninger/MoteImport').then((m) => m.MoteImport), { loading: Laster });
const Etater = dynamic(() => import('./visninger/Etater').then((m) => m.Etater), { loading: Laster });
const MarkedSektor = dynamic(() => import('./visninger/MarkedSektor').then((m) => m.MarkedSektor), { loading: Laster });
const TidligeSignaler = dynamic(() => import('./visninger/TidligeSignaler').then((m) => m.TidligeSignaler), { loading: Laster });
const Anbud = dynamic(() => import('./visninger/Anbud').then((m) => m.Anbud), { loading: Laster });
const SektorAktuelt = dynamic(() => import('./visninger/KunderSektor').then((m) => m.SektorAktuelt), { loading: Laster });
const SektorSalg = dynamic(() => import('./visninger/KunderSektor').then((m) => m.SektorSalg), { loading: Laster });
const SektorProfil = dynamic(() => import('./visninger/KunderSektor').then((m) => m.SektorProfil), { loading: Laster });
const Komiteer = dynamic(() => import('./visninger/pa/Komiteer').then((m) => m.Komiteer), { loading: Laster });
const Statsbudsjett = dynamic(() => import('./visninger/pa/Statsbudsjett').then((m) => m.Statsbudsjett), { loading: Laster });
const Okonomi = dynamic(() => import('./visninger/pa/Okonomi').then((m) => m.Okonomi), { loading: Laster });
const OkSammendrag = dynamic(() => import('./visninger/pa/okonomi/Sammendrag').then((m) => m.Sammendrag), { loading: Laster });
const BudsjettEndringer = dynamic(() => import('./visninger/pa/okonomi/Budsjett').then((m) => m.BudsjettEndringer), { loading: Laster });
const BudsjettPoster = dynamic(() => import('./visninger/pa/okonomi/Budsjett').then((m) => m.BudsjettPoster), { loading: Laster });
const BudsjettProsess = dynamic(() => import('./visninger/pa/okonomi/Budsjett').then((m) => m.BudsjettProsess), { loading: Laster });
const Prioriteringer = dynamic(() => import('./visninger/pa/okonomi/Prioriteringer').then((m) => m.Prioriteringer), { loading: Laster });
const BudsjettRegjeringer = dynamic(() => import('./visninger/pa/okonomi/Regjeringer').then((m) => m.Regjeringer), { loading: Laster });
const Finanspolitikk = dynamic(() => import('./visninger/pa/okonomi/Finanspolitikk').then((m) => m.Finanspolitikk), { loading: Laster });
const Skatt = dynamic(() => import('./visninger/pa/okonomi/Skatt').then((m) => m.Skatt), { loading: Laster });
const Naering = dynamic(() => import('./visninger/pa/okonomi/Naering').then((m) => m.Naering), { loading: Laster });
const Nokkeltall = dynamic(() => import('./visninger/pa/okonomi/Nokkeltall').then((m) => m.Nokkeltall), { loading: Laster });
const MalingSammendrag = dynamic(() => import('./visninger/pa/malinger/Sammendrag').then((m) => m.MalingSammendrag), { loading: Laster });
const Partiutvikling = dynamic(() => import('./visninger/pa/malinger/Partiutvikling').then((m) => m.Partiutvikling), { loading: Laster });
const Mandater = dynamic(() => import('./visninger/pa/malinger/Mandater').then((m) => m.Mandater), { loading: Laster });
const Historisk = dynamic(() => import('./visninger/pa/malinger/Historisk').then((m) => m.Historisk), { loading: Laster });
const Lokale = dynamic(() => import('./visninger/pa/malinger/Lokale').then((m) => m.Lokale), { loading: Laster });
const Arkiv = dynamic(() => import('./visninger/pa/malinger/Arkiv').then((m) => m.Arkiv), { loading: Laster });
const Lokalpolitikk = dynamic(() => import('./visninger/pa/Lokalpolitikk').then((m) => m.Lokalpolitikk), { loading: Laster });
const PaStatistikk = dynamic(() => import('./visninger/pa/Statistikk').then((m) => m.PaStatistikk), { loading: Laster });
const Velgerne = dynamic(() => import('./visninger/pa/velgere/Seksjoner').then((m) => m.Velgerne), { loading: Laster });
const Departementer = dynamic(() => import('./visninger/pa/Departementer').then((m) => m.Departementer), { loading: Laster });
const KsSammendrag = dynamic(() => import('./visninger/pa/kunder/KunderSalg').then((m) => m.KsSammendrag), { loading: Laster });
const KsSignaler = dynamic(() => import('./visninger/pa/kunder/KunderSalg').then((m) => m.KsSignaler), { loading: Laster });
const KsSalgsmuligheter = dynamic(() => import('./visninger/pa/kunder/KunderSalg').then((m) => m.KsSalgsmuligheter), { loading: Laster });
const KsKundeoppfolging = dynamic(() => import('./visninger/pa/kunder/KunderSalg').then((m) => m.KsKundeoppfolging), { loading: Laster });
const MinOvervaking = dynamic(() => import('./visninger/pa/overvaking/MinOvervaking').then((m) => m.MinOvervaking), { loading: Laster });
const SakerJegFolger = dynamic(() => import('./visninger/pa/overvaking/Saker').then((m) => m.SakerJegFolger), { loading: Laster });
const LagredeSok = dynamic(() => import('./visninger/pa/overvaking/LagredeSok').then((m) => m.LagredeSok), { loading: Laster });
const FellesOvervaking = dynamic(() => import('./visninger/pa/overvaking/FellesOvervaking').then((m) => m.FellesOvervaking), { loading: Laster });
const PaMarkedsoversikt = dynamic(() => import('./visninger/pa/marked/Marked').then((m) => m.PaMarkedsoversikt), { loading: Laster });
const PaSelskaper = dynamic(() => import('./visninger/pa/marked/Marked').then((m) => m.PaSelskaper), { loading: Laster });
const PaSammenlign = dynamic(() => import('./visninger/pa/marked/Marked').then((m) => m.PaSammenlign), { loading: Laster });
const PaSelskapsprofil = dynamic(() => import('./visninger/pa/marked/Marked').then((m) => m.PaSelskapsprofil), { loading: Laster });
const PaTeamOversikt = dynamic(() => import('./visninger/pa/marked/Marked').then((m) => m.PaTeamOversikt), { loading: Laster });
const Selskapsprofiler = dynamic(() => import('./visninger/pa/overvaking/radar/Muligheter').then((m) => m.Selskapsprofiler), { loading: Laster });
const RadarRapporter = dynamic(() => import('./visninger/pa/overvaking/radar/Rapporter').then((m) => m.RadarRapporter), { loading: Laster });
const RadarVarsling = dynamic(() => import('./visninger/pa/overvaking/radar/Rapporter').then((m) => m.RadarVarsling), { loading: Laster });
const RadarKilder = dynamic(() => import('./visninger/pa/overvaking/radar/Rapporter').then((m) => m.RadarKilder), { loading: Laster });
const KiForbruk = dynamic(() => import('./visninger/pa/overvaking/radar/KiForbruk').then((m) => m.KiForbruk), { loading: Laster });
const PaKalender = dynamic(() => import('./visninger/pa/oversikt/Kalender').then((m) => m.PaKalender), { loading: Laster });
const PaOmrader = dynamic(() => import('./visninger/pa/oversikt/Omrader').then((m) => m.PaOmrader), { loading: Laster });
const PaEndringer = dynamic(() => import('./visninger/pa/oversikt/Endringer').then((m) => m.PaEndringer), { loading: Laster });
const PaNyheter = dynamic(() => import('./visninger/pa/oversikt/Nyheter').then((m) => m.PaNyheter), { loading: Laster });
const StortingSammendrag = dynamic(() => import('./visninger/pa/stortinget/Sammendrag').then((m) => m.StortingSammendrag), { loading: Laster });
const Representanter = dynamic(() => import('./visninger/pa/stortinget/Representanter').then((m) => m.Representanter), { loading: Laster });
const Partier = dynamic(() => import('./visninger/pa/stortinget/Partier').then((m) => m.Partier), { loading: Laster });
const SakerVedtak = dynamic(() => import('./visninger/pa/stortinget/SakerVedtak').then((m) => m.SakerVedtak), { loading: Laster });
const Horinger = dynamic(() => import('./visninger/pa/stortinget/Horinger').then((m) => m.Horinger), { loading: Laster });
const PolitiskAnalyse = dynamic(() => import('./visninger/pa/stortinget/Analyse').then((m) => m.PolitiskAnalyse), { loading: Laster });
const RegSammendrag = dynamic(() => import('./visninger/pa/regjering/Sammendrag').then((m) => m.RegSammendrag), { loading: Laster });
const Ledelse = dynamic(() => import('./visninger/pa/regjering/Ledelse').then((m) => m.Ledelse), { loading: Laster });
const Statsforvaltning = dynamic(() => import('./visninger/pa/regjering/Statsforvaltning').then((m) => m.Statsforvaltning), { loading: Laster });
const RegHoringer = dynamic(() => import('./visninger/pa/regjering/Horinger').then((m) => m.RegHoringer), { loading: Laster });
const Utredninger = dynamic(() => import('./visninger/pa/regjering/Utredninger').then((m) => m.Utredninger), { loading: Laster });
const Publiseringer = dynamic(() => import('./visninger/pa/regjering/Publiseringer').then((m) => m.Publiseringer), { loading: Laster });
const PolOversikt = dynamic(() => import('./visninger/pol/Oversikt').then((m) => m.PolOversikt), { loading: Laster });
const PolKalender = dynamic(() => import('./visninger/pol/Kalender').then((m) => m.PolKalender), { loading: Laster });
const PolitiskeSaker = dynamic(() => import('./visninger/pol/Saker').then((m) => m.PolitiskeSaker), { loading: Laster });
const TemaSider = dynamic(() => import('./visninger/pol/Temaer').then((m) => m.TemaSider), { loading: Laster });
const Aktorer = dynamic(() => import('./visninger/pol/Aktorer').then((m) => m.Aktorer), { loading: Laster });
const PolStatistikk = dynamic(() => import('./visninger/pol/Statistikk').then((m) => m.PolStatistikk), { loading: Laster });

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
  { id: 'signaler', navn: 'Tidlige signaler', under: [] },
  { id: 'anbud', navn: 'Anbud', under: [] },
  { id: 'nyheter', navn: 'Nyheter', under: [] },
  politikk,
] as const;
const FANER_KRITISK = [FANER_MARITIM[0], FANER_MARITIM[1], FANER_MARITIM[2], FANER_MARITIM[4], FANER_MARITIM[5], FANER_MARITIM[6]] as const;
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
    { id: 'ovselskaper', navn: 'Kunde- og selskapsprofiler', skjult: true, fane: 'ovkunder' },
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
type AlleFaner = typeof FANER[number] | typeof FANER_MARITIM[number] | typeof FANER_KRITISK[number] | typeof FANER_PA[number];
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
// Metodeforklaring per visning (eldre kart for WA Helse; vises ikke i løpende tekst)
const INTRO: Record<string, string> = {
  ema: 'EMA-saker de siste to årene.',
  selskaper: 'Ansatte, omsetning og resultat per sektor.',
  kundeoversikt: 'Filtrene gjelder bare fanen du står i.',
  kontakter: 'Kontaktinfo kan lastes ned som CSV.',
  pitch: 'Endringer lagres og deles med teamet.',
  salg: 'Prioritering etter hendelse, tidspunkt og kunderelasjon. Rådgivningsforslag er ikke bekreftede behov.',
  regulatorisk: 'Viser Nye metoder, DMP og EMA for kunder og prospekter. Velg «Alle selskaper» for hele markedet.',
};

// WA Helse: metodeforklaring per underfane. Ingen løpende introtekster: fanenavnet sier hva siden er.
const INTRO_GRUPPE: Record<string, string> = {
  polstat: 'Velg stortingsperiode på den aktuelle statistikksiden.',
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

// WA Public Affairs: forklaringer som hører hjemme i metode, ikke i løpende visning
const METODE_PA: Record<string, string> = {
  vhistorikk: 'Valgresultater fra 1945.',
  mhistorisk: 'Målinger fra 2008.',
  kommuner: 'Kommunestyrene etter valget i 2023.',
  fylker: 'Fylkestingene etter valget i 2023.',
  representanter: 'Antall er aktivitet, ikke innflytelse.',
  temaer: 'Områdene følger Stortingets fagkomiteer: saker får området til komiteen de ligger i, spørsmål området til statsråden de stilles til.',
};
// Maritim og Kritisk: bare metode og forbehold. Fanenavnet sier hva siden er.
const METODE_SEKTOR: Record<string, string> = {
  endringer: 'Automatisk utvalg basert på nøkkelord. Grunnen står under hver sak.',
  salg: 'Rangert etter aktivitet rundt selskapet: høringsinnspill, politisk omtale, anbud og saker i fagmediene. Rangeringen er ikke en vurdering av kjøpsvilje.',
  moter: 'Møtene knyttes automatisk til selskapet og ansvarlig rådgiver.',
};

export default function Dashboard({ sektor = 'helse' }: { sektor?: SektorId }) {
  settSektor(sektor);
  const { faner: FANER_AKTIV, FORELDER, GRUPPE, SIDER } = KART[sektor];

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
    const base = sektor === 'helse' ? '/api/data' : `/api/${sektor}/data`;
    fetch(base)
      .then((r) => { if (r.status === 401) { location.href = sektor === 'helse' ? '/login' : `/login?til=${sektor}`; throw new Error('401'); } return r.json(); })
      .then((d: Data) => {
        setData(d);
        // Voteringene hentes i et eget svar etter at siden er vist og legges til i datagrunnlaget
        if (d.meta.voteringer) {
          fetch(`${base}/voteringer`).then((r) => (r.ok ? r.json() : null))
            .then((x: { voteringer: Data['voteringer'] } | null) => { if (x?.voteringer?.length) setData((n) => (n ? { ...n, voteringer: x.voteringer } : n)); })
            .catch(() => {});
        }
        // Saker fra tidligere stortingsperioder hentes etter at siden er vist og legges til i datagrunnlaget.
        // meta.eldre settes til 0 når de er lagt til, så visningene vet at datagrunnlaget er komplett.
        if (d.meta.eldre) {
          const hent = () => fetch(`${base}/eldre`).then((r) => (r.ok ? r.json() : null))
            .then((x: { elementer: Data['elementer'] } | null) => { if (x?.elementer) setData((n) => (n ? { ...n, elementer: [...n.elementer, ...x.elementer], meta: { ...n.meta, eldre: 0 } } : n)); })
            .catch(() => {});
          const w = window as Window & { requestIdleCallback?: (f: () => void, o?: { timeout: number }) => number };
          if (w.requestIdleCallback) w.requestIdleCallback(hent, { timeout: 3000 }); else setTimeout(hent, 1500);
        }
      })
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
                  WA Helse samler kundene, møtene og salgsmulighetene våre med løpende innsikt i helsemarkedet og helsepolitikken.
                </> : sektor === 'maritim' ? <>
                  WA Maritim samler den maritime politikken og markedet på ett sted: {S().komite.toLowerCase()}, {S().ministeren} og {S().dep}, etatene, og rederiene, verftene, leverandørene, havnene og havbruks- og sjømatselskapene.
                </> : sektor === 'pa' ? <>
                  WA Public Affairs fanger opp politiske prosesser tidlig: fra de første signalene i utvalg, høringer og budsjettforhandlinger til vedtak, beslutningstakere og nye rådgivningsoppdrag.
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
            const t = sektor === 'helse' ? INTRO_GRUPPE[GRUPPE[aktivUnder]?.id || hoved] || INTRO[aktivUnder || hoved] : '';
            // Ingen ingress på enkeltsider (en sak, en profil) i Politikk
            const enkelside = sektor !== 'pa' && hoved === 'politikk' && !!tredje && !tredje.startsWith('type:') && aktivUnder !== 'komite';
            if (aktivUnder === 'profil' || enkelside || (sektor !== 'pa' && aktivUnder === 'temaer' && tema)) return null;
            // Forklaringen av metode og forbehold ligger i en lukket metodeboks. Ingen innledende ingress.
            const m = sektor === 'helse' ? t : sektor === 'pa' ? METODE_PA[aktivUnder || hoved] : METODE_SEKTOR[aktivUnder || hoved];
            return m ? <Metode tittel="Om visningen">{m}</Metode> : null;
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
          {hoved === 'signaler' && sektor === 'maritim' && <TidligeSignaler />}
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
