'use client';
// Korte forklaringer av hvordan regjeringen og statsforvaltningen fungerer. Vises der de er relevante i Regjeringen-fanen.
import { Forklaring } from './felles';

export const LedelseOgEmbetsverk = () => (
  <Forklaring tittel="Politisk ledelse og embetsverket">
    <p><strong>Politisk ledelse</strong> er statsråden, statssekretærene og de politiske rådgiverne. De er utnevnt fordi de tilhører regjeringspartiene, og de går av når regjeringen går av eller statsråden byttes ut.</p>
    <p><strong>Embetsverket</strong> er de fast ansatte: departementsråden (øverste embetsperson), ekspedisjonssjefene som leder avdelingene, og saksbehandlerne. De ansettes etter kvalifikasjoner, er partipolitisk nøytrale og blir sittende ved regjeringsskifter.</p>
    <p>Eksempel: Et innspill om et regelverk behandles normalt i en fagavdeling (embetsverket), mens valget mellom alternativene tas av politisk ledelse. Møt gjerne begge: embetsverket kjenner detaljene og prosessen, politisk ledelse eier prioriteringene.</p>
  </Forklaring>
);

export const DepartementetsRolle = () => (
  <Forklaring tittel="Departementenes rolle">
    <p>Et departement er statsrådens sekretariat. Det utformer politikk, forbereder saker til regjeringen og Stortinget (proposisjoner og meldinger), forvalter lover og forskrifter på sitt område og styrer de underliggende virksomhetene.</p>
    <p>Statsråden har det konstitusjonelle og parlamentariske ansvaret overfor Stortinget for alt som skjer på området, også i direktoratene og etatene. Derfor går spørsmål fra Stortinget til statsråden, ikke til direktoratet.</p>
  </Forklaring>
);

export const Virksomhetstyper = () => (
  <Forklaring tittel="Departement, direktorat, tilsyn og foretak">
    <ul>
      <li><strong>Departement:</strong> politisk styrt sekretariat for statsråden. Eksempel: Samferdselsdepartementet.</li>
      <li><strong>Direktorat og etat (ordinært forvaltningsorgan):</strong> en del av staten som departementet kan instruere. Iverksetter politikken, gir faglige råd og forvalter regelverk og tilskudd. Eksempel: Helsedirektoratet, Statens vegvesen.</li>
      <li><strong>Tilsyn:</strong> kontrollerer at regelverket følges. Mange tilsyn har lovfestet faglig uavhengighet i enkeltsaker, slik at departementet ikke kan instruere dem i konkrete vedtak. Eksempel: Luftfartstilsynet, Finanstilsynet.</li>
      <li><strong>Forvaltningsorgan med særskilte fullmakter:</strong> del av staten, men med større frihet i økonomistyringen. Eksempel: universitetene.</li>
      <li><strong>Statsforetak (SF), helseforetak og statsaksjeselskap:</strong> egne rettssubjekter som staten eier. Staten styrer gjennom foretaksmøtet eller generalforsamlingen, ikke gjennom instrukser i enkeltsaker. Eksempel: Statnett SF, Bane NOR SF, Avinor AS og de regionale helseforetakene.</li>
      <li><strong>Særlovsselskap:</strong> selskap opprettet ved egen lov, med styring som lovens regler sier. Eksempel: Innovasjon Norge.</li>
      <li><strong>Nemnder, råd og ombud:</strong> klageorganer og faglige råd, ofte uavhengige i sine avgjørelser.</li>
    </ul>
  </Forklaring>
);

export const Utvalg = () => (
  <Forklaring tittel="Offentlige utvalg og NOU-er">
    <p>Regjeringen eller et departement oppnevner et <strong>offentlig utvalg</strong> (ved kongelig resolusjon eller departementsvedtak) for å utrede et spørsmål. Utvalget får et <strong>mandat</strong> som sier hva det skal se på, og en frist. Medlemmene er ofte fagfolk, partene i arbeidslivet og representanter for berørte interesser. Ekspertgrupper er mindre og mer faglig sammensatt.</p>
    <p>Utvalget leverer ofte en <strong>NOU</strong> (Norges offentlige utredninger). En NOU er utvalgets forslag, ikke regjeringens politikk. Den sendes normalt på høring, og først etterpå tar regjeringen stilling, for eksempel i en proposisjon eller melding til Stortinget. Mange forslag blir aldri gjennomført.</p>
    <p>For rådgivning: Utvalgsperioden og høringen av NOU-en er de beste tidspunktene for å påvirke.</p>
  </Forklaring>
);

export const Horinger = () => (
  <Forklaring tittel="Offentlige høringer">
    <p>Før regjeringen legger fram lover, forskrifter og andre viktige tiltak, skal forslaget sendes på <strong>offentlig høring</strong> etter utredningsinstruksen. Alle kan sende inn høringssvar, ikke bare dem som står på høringslisten. Fristen er normalt tre måneder og som hovedregel ikke kortere enn seks uker. Høringssvarene publiseres normalt på regjeringen.no.</p>
    <p>Etter høringen vurderer departementet innspillene og legger eventuelt fram en proposisjon for Stortinget eller fastsetter forskriften selv.</p>
    <p><strong>Ikke det samme som Stortingets høringer:</strong> når Stortinget har fått saken, holder fagkomiteen sin egen komitéhøring med muntlige eller skriftlige innspill. Disse finner du under <a href="#stortinget/horinger">Stortinget › Høringer</a>.</p>
  </Forklaring>
);

export const PropOgMelding = () => (
  <Forklaring tittel="Proposisjon eller stortingsmelding?">
    <ul>
      <li><strong>Proposisjon (Prop.):</strong> regjeringens forslag til vedtak i Stortinget. <em>L</em> gjelder lovvedtak, <em>S</em> andre vedtak (budsjett, samtykke), <em>LS</em> begge deler. Eksempel: Prop. 1 S er statsbudsjettet.</li>
      <li><strong>Stortingsmelding (Meld. St.):</strong> regjeringen redegjør for politikken på et område eller for framtidige planer. Stortinget vedtar ikke meldingen, men kan gi føringer og anmodningsvedtak når den behandles.</li>
    </ul>
    <p>Begge behandles i en fagkomité før vedtak i salen. Følg dem videre under <a href="#stortinget/saker">Stortinget › Saker og vedtak</a>.</p>
  </Forklaring>
);

export const Etatsstyring = () => (
  <Forklaring tittel="Tildelingsbrev og etatsstyring">
    <p>Når Stortinget har vedtatt budsjettet, sender departementet et <strong>tildelingsbrev</strong> til hver underliggende virksomhet. Brevet sier hvor mye penger virksomheten får, hvilke mål og prioriteringer som gjelder og hva som skal rapporteres. Virksomheten svarer med en <strong>årsrapport</strong>, og departementet følger opp i etatsstyringsmøter gjennom året.</p>
    <p>Tildelingsbrevet er et av de beste dokumentene for å forstå hva en etat faktisk skal prioritere det kommende året. For statsforetak og helseforetak brukes i stedet foretaksmøtet og oppdragsdokumentet.</p>
  </Forklaring>
);

export const Gjennomforing = () => (
  <Forklaring tittel="Fra politisk vedtak til gjennomføring">
    <ol>
      <li>Stortinget vedtar en lov eller et budsjett.</li>
      <li>Loven sanksjoneres av Kongen i statsråd, og regjeringen bestemmer når den trer i kraft.</li>
      <li>Departementet fastsetter forskrifter og gir føringer, ofte etter en ny høring.</li>
      <li>Pengene fordeles gjennom tildelingsbrev og tilskuddsordninger.</li>
      <li>Direktorater og etater iverksetter, gir veiledning og behandler søknader. Tilsynene kontrollerer etterlevelsen.</li>
      <li>Ordningen evalueres, og resultatene brukes i neste runde med politikkutvikling.</li>
    </ol>
  </Forklaring>
);
