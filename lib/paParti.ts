// Partikodene fra Poll of polls («Ap», «Høyre», «Rødt») og valgresultat.no («A», «FRP», «RØDT») til dashbordets partier.
import { PARTIER, partiFarge } from './parti';

const KODER: Record<string, string> = {
  ap: 'A', a: 'A', arbeiderpartiet: 'A', høyre: 'H', h: 'H', frp: 'FrP', fremskrittspartiet: 'FrP', sv: 'SV', sp: 'Sp', senterpartiet: 'Sp',
  krf: 'KrF', 'kristelig folkeparti': 'KrF', 'sv - sosialistisk venstreparti': 'SV', 'sosialistisk venstreparti': 'SV', 'miljøpartiet de grønne': 'MDG', venstre: 'V', v: 'V', mdg: 'MDG', rødt: 'R', r: 'R', pf: 'PF', pasientfokus: 'PF',
};
/** Dashbordets parti-id, eller undefined for lokale lister og «Andre». */
export const partiId = (kode?: string) => (kode ? KODER[kode.trim().toLowerCase()] : undefined);
export const partiNavn = (kode: string, reserve?: string) => { const id = partiId(kode); return id ? PARTIER[id].navn : reserve || kode; };
export const partiKortNavn = (kode: string) => { const id = partiId(kode); return id ? (PARTIER[id].kort === 'A' ? 'Ap' : PARTIER[id].kort) : kode; };
export const farge = (kode?: string) => (partiId(kode) ? partiFarge(partiId(kode)) : '#8A877F');
