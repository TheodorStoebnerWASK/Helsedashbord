// Dashbordene: WA Helse, WA Maritim, WA Kritisk infrastruktur og WA Public Affairs.
// Visningene for Stortinget og regjeringen er felles; ordene og adressene som skiller dem står her.
export type SektorId = 'helse' | 'maritim' | 'kritisk' | 'pa';

export interface Sektor {
  id: SektorId;
  navn: string; // «WA Maritim»
  sti: string; // adressen til dashbordet
  /** Fagfeltet i løpende tekst: «helsefeltet», «maritim sektor» */
  feltet: string;
  politikken: string; // «Helsepolitikken»
  sp: string; // «helsespørsmål»
  Sp: string; // «Helsespørsmål»
  saker: string; // «helsesaker»
  Saker: string;
  debattene: string; // «helsedebattene»
  horingene: string; // «helsehøringene»
  relevante: string; // «helserelevante»
  komite: string; // «Helse- og omsorgskomiteen»
  komiteKort: string; // «Helsekomiteen»
  komiteId: string; // Stortingets id for komiteen: «HELSEOMS»
  dep: string; // «Helse- og omsorgsdepartementet»
  depKort: string; // «HOD»
  depUrl: string;
  ministeren: string; // «helse- og omsorgsministeren»
  slagord: [string, string]; // overskriften på forsiden, siste del i kursiv
}

export const SEKTORER: Record<SektorId, Sektor> = {
  helse: {
    id: 'helse', navn: 'WA Helse', sti: '/', feltet: 'helsefeltet', politikken: 'Helsepolitikken',
    sp: 'helsespørsmål', Sp: 'Helsespørsmål', saker: 'helsesaker', Saker: 'Helsesaker', debattene: 'helsedebattene', horingene: 'helsehøringene', relevante: 'helserelevante',
    komite: 'Helse- og omsorgskomiteen', komiteKort: 'Helsekomiteen', komiteId: 'HELSEOMS',
    dep: 'Helse- og omsorgsdepartementet', depKort: 'HOD', depUrl: 'https://www.regjeringen.no/no/dep/hod/id421/',
    ministeren: 'helse- og omsorgsministeren', slagord: ['Bedre kommunikasjon gir ', 'bedre helse'],
  },
  maritim: {
    id: 'maritim', navn: 'WA Maritim', sti: '/maritim', feltet: 'maritim sektor', politikken: 'Den maritime politikken',
    sp: 'maritime spørsmål', Sp: 'Maritime spørsmål', saker: 'maritime saker', Saker: 'Maritime saker', debattene: 'de maritime debattene', horingene: 'de maritime høringene', relevante: 'maritimt relevante',
    komite: 'Næringskomiteen', komiteKort: 'Næringskomiteen', komiteId: 'NÆRING',
    dep: 'Nærings- og fiskeridepartementet', depKort: 'NFD', depUrl: 'https://www.regjeringen.no/no/dep/nfd/id709/',
    ministeren: 'næringsministeren og fiskeri- og havministeren', slagord: ['Bedre kommunikasjon gir ', 'sterkere havnæringer'],
  },
  kritisk: {
    id: 'kritisk', navn: 'WA Kritisk infrastruktur', sti: '/kritisk', feltet: 'kritisk infrastruktur', politikken: 'Infrastrukturpolitikken',
    sp: 'infrastrukturspørsmål', Sp: 'Infrastrukturspørsmål', saker: 'infrastruktursaker', Saker: 'Infrastruktursaker', debattene: 'infrastrukturdebattene', horingene: 'infrastrukturhøringene', relevante: 'infrastrukturrelevante',
    komite: 'Samferdselskomiteen', komiteKort: 'Samferdselskomiteen', komiteId: 'SAM',
    dep: 'Samferdselsdepartementet, Energidepartementet og Justis- og beredskapsdepartementet', depKort: 'Departementet', depUrl: 'https://www.regjeringen.no/no/dep/sd/id791/',
    ministeren: 'samferdselsministeren og energiministeren', slagord: ['Bedre kommunikasjon gir ', 'tryggere infrastruktur'],
  },
  pa: {
    id: 'pa', navn: 'WA Public Affairs', sti: '/pa', feltet: 'norsk politikk', politikken: 'Norsk politikk',
    sp: 'spørsmål', Sp: 'Spørsmål', saker: 'saker', Saker: 'Saker', debattene: 'debattene', horingene: 'høringene', relevante: 'relevante',
    komite: 'Alle komiteer', komiteKort: 'Komiteene', komiteId: '',
    dep: 'Regjeringen og departementene', depKort: 'Regjeringen', depUrl: 'https://www.regjeringen.no/no/dep/id933/',
    ministeren: 'statsrådene', slagord: ['Bedre kommunikasjon gir ', 'gjennomslag'],
  },
};

// Bare ett dashbord vises per side, så det aktive settes én gang når siden lastes.
let aktiv: Sektor = SEKTORER.helse;
export const settSektor = (id: SektorId) => { aktiv = SEKTORER[id]; };
export const S = () => aktiv;
/** API-adressen for dette dashbordet: helse bruker /api/x, de andre /api/<sektor>/x. */
export const api = (sti: string) => (aktiv.id === 'helse' ? `/api/${sti}` : `/api/${aktiv.id}/${sti}`);
