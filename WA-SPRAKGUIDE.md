# Språkguide for WA Helse og WA Public Affairs

Fast redaksjonell standard for brukergrensesnitt, regelbaserte tekster, KI-analyser og rapporter. Basert på teksteksporten 15. desember 2026 og WAs bruk av dashbordene som rådgiververktøy.

## 1. Skriv for rådgivere

Leseren kjenner norsk politikk, forvaltning og helsemarkedet. Ikke forklar hva en høring, komité, refusjonssak eller meningsmåling er. Opplys heller om hvilken høring det gjelder, hva som foreslås, hvem som berøres og hva som er nytt. Behold fagterminologi der den er presis.

- Skriv bokmål, aktivt og nøkternt. Bruk vanlig norsk setningsrytme. Unngå reklamespråk, lange tankestreker, overflødige adjektiver og mekaniske treleddsoppramsinger.
- Begynn med saken, ikke med «Dette er en sak som ...», «Her kan du ...» eller «Det er verdt å merke seg at ...».
- Én opplysning skal normalt stå ett sted. Ikke gjenta produkt, dato, status eller hele overskriften i alle feltene.
- Bruk konkrete verb: foreslår, vurderer, anbefaler, vedtar, øker, reduserer, innfører, avvikler. Identifiser avsender. Ikke skriv «vil endre» om en rapport som vurderer alternativer.
- Skriv «kan» når virkningen er usikker, men forklar årsakssammenhengen. Ikke pynt på et svakt kildegrunnlag med selvsikkert språk.
- Ikke fyll ut et felt bare for å fylle det. Skjul tomme, valgfrie analysefelt når det er mulig; vis et kort og presist forbehold når opplysningen mangler. Ikke la manglende data fremstå som at det ikke finnes saker.

## 2. Brukergrensesnitt

Overskrifter er navn på innhold, ikke reklame eller bruksanvisninger. Knapper beskriver handlingen: «Følg saken», «Registrer møte», «Åpne kilden». Statusmerker beskriver tilstanden: «På høring», «Til vurdering», «Vedtatt». Ikke bland status, prioritet og sikkerhet.

| Unngå | Bruk i riktig sammenheng |
|---|---|
| Funnet av systemet | Først registrert |
| Til rådgivervurdering | Til vurdering |
| Nytt vesentlig funn | Ny utvikling |
| Vurdering, sikkerhet og grunnlag | Analysegrunnlag |
| Sannsynlig eksponering | Sannsynlig berørt |
| Kommende relevante frister | Kommende frister |
| Ingen saker i valgt utvalg | Ingen saker i utvalget |
| Ikke funnet i kildene | Ingen kjent frist / Dato ikke kjent / Ikke dokumentert, avhengig av felt |
| Begrenset kildegrunnlag | Behold. Forklar kort hva som faktisk er lest. |

Bruk etablerte navn som Pitchliste, Salgsmuligheter, Politiske signaler, Nye metoder og Access. Ikke endre underliggende ruter, kategorier eller maskinverdier for å endre en visningsetikett. Ved tvetydige begreper: avklar betydningen i en diskret metodeforklaring. Skjul ikke tilgangs-, sikkerhets- eller kildeinformasjon. Graftekster skal fortsatt angi periode, enhet, kilde og relevant sammenligningsgrunnlag.

## 3. Fast struktur for KI-analyser

| Felt | Innhold | Omfang |
|---|---|---|
| overskrift | Den konkrete endringen med korrekt politisk/regulatorisk status. | Helst 5–12 ord, ikke over 12. |
| hvaSkjer | Hva som er nytt sammenlignet med dagens ordning, og hvem som står bak. | 1–2 setninger, normalt 20–45 ord. |
| konsekvenser | Forklar mekanismen: hvilken kostnad, inntekt, tjeneste, markedsadgang eller konkurransesituasjon endres. | 1–2 setninger, normalt 20–45 ord. |
| behov | Hva WA konkret kan levere i akkurat denne saken. | 1 setning, normalt 10–25 ord. |
| hvorforNaa | Dokumentert hendelse, frist eller et konkret tidspunkt for å avklare videre planer. | 1 setning, normalt 10–25 ord. |
| selskaper[].hvorfor | Den enkelte virksomhetens dokumenterte eller sannsynlige kobling. | 1 setning. |
| tidspunkt | Dokumentert dato eller tidsperiode med korrekt fristtype. | Kort, ingen anslått dato. |
| usikkerhet | Hva som ikke er dokumentert og må undersøkes. | Kun nye, nødvendige forbehold. |

Ordgrensene er redaksjonelle mål, ikke grunnlag for å kutte bort avgjørende fakta. Overordnede sikkerhets- og kilderegler gjelder fortsatt.

### Formuleringer som må bort

- «Kan påvirke rammevilkårene for sektoren» – angi hvilken rammebetingelse og hvordan.
- «Mulighet for tidlig posisjonering» – angi hvilket forslag eller hvilken beslutning posisjoneringen gjelder.
- «Det er fortsatt handlingsrom» – angi neste dokumenterte steg; ellers opplys at videre behandling ikke er kjent.
- «Rådgiver bør kontakte selskapet» – gi faglig grunn til kontakt og hva møtet kan avklare.
- «Følge utviklingen og vurdere behovet» – angi konkret hendelse å følge; ellers ikke opprett et rådgivningsforslag.
- «En naturlig inngang til dialog» – forklar hva vi kan diskutere, ikke bare at en dialog kan finne sted.
- «Styrke posisjonen», «skape gjennomslag», «strategisk forankring», «helhetlig tilnærming», «navigere i landskapet» – erstatt med leveranse, mottaker eller problem når det er grunnlag for det.
- «Leverandøren mister innføring av metoden» – skriv «Metoden innføres ikke for den aktuelle indikasjonen» eller forklar den konkrete følgen for offentlig finansiering.

## 4. Endring av eksisterende KI-instrukser (til Claude)

### KI-0001 – lib/ki/agent.ts (PRINSIPPER)

Erstatt den eksisterende generelle språkregelen og de overlappende fritekstkravene i Format med følgende korte språkblokk. Behold JSON-skjema, enums, kildekontroll, kostnadskontroll, referanseprinsipper og faglige regler. Ikke send hele denne språkguidefilen i hvert kall.

```text
Skriv for erfarne rådgivere i WA. Kort, aktivt bokmål. Ingen lærebokforklaringer, reklamespråk, lange tankestreker eller standardfraser om rammevilkår, handlingsrom og posisjonering. Forklar den konkrete sammenhengen, eller si hva som ikke er kjent.
Overskrift: maks 12 ord, konkret endring, korrekt status. Hva skjer: maks to hele setninger om hva som er nytt. Konsekvenser: én til to setninger om konkret virkning på produkt, inntekt, kostnad, marked eller konkurranse. Behov: én setning om en konkret WA-leveranse i denne saken. Hvorfor nå: én setning om dokumentert hendelse eller hvorfor tidspunktet gir grunnlag for avklaring. Selskapsbegrunnelse: én setning om akkurat denne virksomheten. Ikke gjenta overskrift, fakta eller tjenester i flere felt. Bruk tomme valgfrie felt dersom det ikke finnes en faglig begrunnelse, og behold nødvendige forbehold. Ingen konstruerte datoer, faktapåstander eller rådgivningsbehov. Sitater gjengis ordrett. Skriv hele setninger innenfor feltgrensene.
```

### KI-0002 – config/ki/access-modell.json

Behold P3, tjenestekatalogen og skillet mellom tilgangsløp. Juster setninger om flaskehalser slik at statistikk er historisk erfaring, ikke regel for enhver enkeltbeslutning. Ikke hevde at alle avslag skyldes pris eller at ny pris er besluttet. Ikke bruk «gjøre det enkelt å si ja» som automatisk rådgivningsforslag i den enkelte analysen. Bruk heller «belyse sykdomsbyrde og pasientbehov, og planlegge kommunikasjon i tråd med selskapets tilgangsstrategi». Behold krav til lovlig, åpen og etterrettelig kommunikasjon.

Legg til: «Ved et ferskt avslag kan en avklaringssamtale om avslagsgrunnlag, videre tilgangsplan og kommunikasjonsberedskap være relevant selv uten kjent ny behandlingsdato. Manglende ny prosess er et forbehold, ikke automatisk grunnlag for å avvise saken. Ved fase 3 og EU-godkjenning vurderes norsk relevans og tidspunkt for pre-access. Ikke anta norsk lansering. Skill klart mellom pågående studie, resultat, godkjenning og finansiering.»

Dette er en separat justering av faglig prioritering, ikke bare språkvask. Test mot faktiske beslutninger; ikke endre salgsstatus eller kontakt selskaper automatisk.

### KI-0006 – lib/ki/agent.ts (analyserBunke)

Eksporten viser `kutt(r.konsekvenser, 500)`, `kutt(r.hvaSkjer, 360)`, `kutt(r.behov, 400)` og tilsvarende. KI-EX-002 ender derfor med «Interessene» og «monito». Ikke løs problemet ved å øke tegngrensen alene.

1. Bruk hele setninger innenfor dagens feltgrenser. Oppgi tegnrammene i prompten.
2. Behold den komplette analysen når lagringsmodellen tillater det. Kortversjonen i kortet kan vise hele første setning, med «Les mer» til originalanalysen. Hvis et hardt feltkrav krever avkorting, bruk siste sikre setningsgrense. Er ingen slik grense tilgjengelig, vis en kort og tydelig status for ufullstendig tekst fremfor å dikte opp en avslutning. Ta hensyn til forkortelser, desimaltall og datoer; ikke kutt variabler eller sitater i koden.
3. Ikke erstatt en presis, men lang overskrift med en misvisende dokumenttittel. Ved behov vis originaltittel som nettopp originaltittel. Ikke kjør et ekstra KI-kall bare for overskriften.
4. Flytt «Bare tittel og ingress er lest» til egen kildeindikator; ikke gjenta i flere analysefelt. Ikke bruk journalpostens manglende fulltekst som vurdering av hele saken dersom original høring er lest.

**KI-0007 – lib/radar/kiMulighet.ts (SYSTEM):** Bruk samme språkblokk, tilpasset eksisterende felt. Begrunnelsen skal beskrive selskapets avhengighet; ikke omskrive næringskoden. Behold skjema og krav til dokumentasjon. KI-0008 gjelder klassifisering; behold kategorier og ID-er. Begrunnelse på maks 15 ord skal si hvilken endring som utløste klassifiseringen. KI-0003/0005/0009 (tjenestekatalog, skjema og casebank) beholdes; KI-0004 skal ikke innføre motstridende formatkrav.

## 5. Eksempler til bruk i tester og språkredigering

Eksemplene nedenfor bygger på den lagrede analysen, ikke ny kildeverifisering. De er språkforslag og hypoteser om rådgivning, ikke nye bekreftede saksfakta. Dersom en analyse inneholder feil, skal fakta kontrolleres før den endres i produksjon.

### KI-EX-001 – Innfraktordningen for melk

**Overskrift:** Landbruksdirektoratet vurderer endringer i innfraktordningen for melk

**Hva skjer?** Direktoratet vurderer en nasjonal fordelingsnøkkel og lavere avkortning av oppsamlingskostnader. Rapporten er en faglig anbefaling, ikke et vedtak.

**Kommersiell betydning:** Nye satser kan endre transportkostnadene og konkurransevilkårene mellom meieriene. Virkningen avhenger av hvor de henter melk og har produksjonsanlegg.

**Hva kan vi bistå med?** Kartlegge meierienes interesser i modellvalget og utarbeide underlag for dialog med direktoratet og departementet.

**Hvorfor nå?** Rapporten foreligger. Videre behandling og frister er ikke dokumentert.

Faglig kontroll: les også delene om distansekostnader, basismeierier og ku- og geitemelk som omtales i eksportens merknad. Ikke bruk et sitat om ordlyden «tillegg» som eneste bevis for økonomiske modellendringer.

### KI-EX-002 – Gjeldsinformasjon

**Overskrift:** Forslag om strengere regler for markedsføring med gjeldsopplysninger

**Hva skjer?** Departementet foreslår at forbudet mot å bruke gjeldsopplysninger til markedsføring også skal omfatte data hentet fra kundens eget innsyn. Nærmere avgrensning og unntak kan fastsettes i forskrift.

**Kommersiell betydning:** Låneformidlere og refinansieringsapper som bruker slike data til målrettede tilbud, kan få færre muligheter til å nå kunder. Avhengigheten må kartlegges per virksomhet.

**Hva kan vi bistå med?** Utarbeide høringsinnspill om forbrukernytte, konkurranse og avgrensning av forbudet.

**Hvorfor nå?** Høringen er publisert. Kontroller fristen i originalkilden før oppfølging.

Faglig kontroll: eksporten oppgir 15. januar 2027 i merknaden. Hent fristen fra høringssiden, ikke fra eksempelfilen. Skill eksisterende forbud fra innskjerping, forslag fra drøfting om monitorering, og høringsinstanser fra kommersielt berørte selskaper. Ikke påstå at alle låneformidlere benytter den aktuelle datakanalen.

### KI-EX-003 – RME

**Overskrift:** Forslag om ny sektoravgift for omsetningskonsesjonærer

**Hva skjer?** Energidepartementet foreslår en avgift som skal finansiere RMEs digitale infrastruktur og rapporteringsløsninger.

**Kommersiell betydning:** Omsetningskonsesjonærer kan få økte kostnader. Avgiftens størrelse og fordeling er uavklart i analysen.

**Hva kan vi bistå med?** Kartlegge selskapenes interesser i avgiftsmodellen og forberede innspill om fordeling og avgrensning.

**Hvorfor nå?** Forslaget er sendt på høring. Kontroller aktuell frist og om det er varslet en egen høring om avgiftsmodellen.

Faglig kontroll: eksporten oppgir høringsfrist 6. januar 2027 og publisering 18. november 2026. Bekreft mot originalkilden og koble relevante selskaper til konsesjonsregisteret. Ikke bruk fjernvarmesaker som saksgang for denne avgiften uten dokumentert sammenheng.

### KI-EX-033 – Sobi, Altuvoct

**Overskrift:** Altuvoct ikke innført for alle aldersgrupper ved hemofili A

**Hva skjer?** Beslutningsforum besluttet 7. desember 2026 ikke å innføre Altuvoct til behandling og profylakse av blødning ved hemofili A i alle aldersgrupper.

**Hvorfor kontakte nå?** Et ferskt avslag gir grunnlag for å avklare Sobis videre tilgangsplan og eventuelle kommunikasjonsbehov.

**Hva kan vi tilby?** Analyse av avslagsgrunnlaget og en kommunikasjonsplan for eventuell videre oppfølging.

**Forbehold:** Ny behandling er ikke dokumentert. Ikke påstå at alle indikasjoner eller aldersgrupper er avvist utover beslutningens ordlyd.

### KI-EX-034 – MSD, Welireg

**Overskrift:** Welireg ikke innført ved von Hippel-Lindaus sykdom

**Hva skjer?** Beslutningsforum vedtok 7. desember 2026 ikke å innføre Welireg for den angitte pasientgruppen med von Hippel-Lindaus sykdom. Behold full indikasjon i detaljfeltet.

**Hvorfor kontakte nå?** Avklar hvordan MSD vil følge opp beslutningen, og om det er behov for en ny kommunikasjonsstrategi.

**Hva kan vi tilby?** Avslagsanalyse, kartlegging av fagmiljø og beredskap for eventuell videre behandling.

**Forbehold:** Ingen ny behandlingsdato eller nytt pristilbud dokumentert i analysen.

### RS-001–008 – Regelbaserte tekster

Ikke la kategori- eller næringskodetreff bli en ferdig kommersiell vurdering. Vis «Kommersiell betydning ikke vurdert» dersom originaldokumentet ikke er analysert. Et standardforslag til høringssvar må ikke vises dersom høringsfrist er passert eller ukjent. Hold sitater ordrette, og skill ingress fra egen oppsummering. Vis saker som interessante signaler til vurdering også når de ennå ikke kan begrunnes per selskap. For RS-005 er det ikke grunnlag i utdraget alene for å kalle Riksrevisjonens funn en varslet regelverksendring.

## 6. Drift og kontroll

Språkvasken skal gjennomføres av Claude i kodebasen, ikke av produksjonsagenten. Behold 0,50 USD per kjøring og 20 USD per måned totalt. Gjenbruk eksisterende analyser, oppdater promptene ved neste ordinære analysekjøring, og bruk små, utvalgte testcaser dersom modelltesting er nødvendig innenfor budsjettet. Ingen endring av råkilder eller automatiske kontaktbeslutninger.

Kontroller at ingen felt slutter midt i en setning, ingen kildereferanser forsvinner, og at faste tekster ikke dupliserer informasjonen fra KI. Kontroller både desktop, mobil og PDF-rapport. Ikke la en språkforbedring gjøre en usikker antakelse til et faktum.
