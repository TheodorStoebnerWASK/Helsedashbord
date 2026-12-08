'use client';
// WA Helse › Kunder og salg › Møter. Kommende og avholdte møter hver for seg, med filter for rådgiver, sektor og periode.
// Møtene leses fra de samme kundedataene som før; «+ Nytt møte» åpner den felles registreringen.
import { useMemo, useState } from 'react';
import { api } from '@/lib/sektor';
import { Seksjon, Segment, Stat } from '../../felles';
import { useLat } from '../Innspill';
import { useKunder, alleMoter, periodeGrenser, gjelder, iso, MoteDager, IkkeAktivert, SektorVelger, type Periode } from '../kunder';
import { PersonVelger, SelskapNavn } from '../KundeOversikt';
import { registrer } from './felles';
import type { MarkedData, Selskap } from '@/lib/types';

type Tid = 'alle' | 'uke' | 'nesteuke' | 'maned' | 'nestemaned' | 'siste30' | 'siste90';
const TIDER: { id: Tid; navn: string }[] = [
  { id: 'alle', navn: 'Alle' }, { id: 'uke', navn: 'Denne uken' }, { id: 'nesteuke', navn: 'Neste uke' }, { id: 'maned', navn: 'Denne måneden' },
  { id: 'nestemaned', navn: 'Neste måned' }, { id: 'siste30', navn: 'Siste 30 dager' }, { id: 'siste90', navn: 'Siste 90 dager' },
];
const dagerFra = (n: number) => iso(new Date(Date.now() + n * 86400000));
function grenser(t: Tid): [string, string] {
  if (t === 'alle') return ['0000', '9999'];
  if (t === 'siste30') return [dagerFra(-30), dagerFra(-1)];
  if (t === 'siste90') return [dagerFra(-90), dagerFra(-1)];
  return periodeGrenser(t as Periode);
}

export function Moter() {
  const { data: marked } = useLat<MarkedData>(api('marked'));
  const { data: kunder, lagre } = useKunder();
  const [person, setPerson] = useState('');
  const [sektor, setSektor] = useState('');
  const [tid, setTid] = useState<Tid>('alle');
  const [visAlleAvholdt, setVisAlleAvholdt] = useState(false);
  const selskapAv = useMemo(() => new Map([
    ...(marked?.selskaper || []).map((s) => [s.nokkel, s] as const),
    ...Object.entries(kunder?.kunder || {}).filter(([n]) => n.startsWith('egen-')).map(([nokkel, k]) => [nokkel, { nokkel, navn: k.navn || nokkel.slice(5), sektor: 'egen' } as Selskap] as const),
  ]), [marked, kunder]);

  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;
  const idag = iso(new Date());
  const [fra, til] = grenser(tid);
  const alle = alleMoter(kunder).filter((m) => (!sektor || selskapAv.get(m.nokkel)?.sektor === sektor) && gjelder(person, m.deltakere, m.ansvarlig));
  const valgte = alle.filter((m) => m.dato >= fra && m.dato <= til);
  const kommende = valgte.filter((m) => m.dato >= idag);
  const avholdt = valgte.filter((m) => m.dato < idag).reverse();
  const telle = (t: Tid) => { const [f, u] = grenser(t); return alle.filter((m) => m.dato >= f && m.dato <= u).length; };
  const selskap = (m: { nokkel?: string }) => { const s = selskapAv.get(m.nokkel!); return s ? <SelskapNavn s={s} status={kunder.kunder[s.nokkel]?.status} /> : m.nokkel; };
  const slett = (m: { nokkel?: string; id: string }) => lagre(m.nokkel!, { slettMote: m.id });
  const hvem = person ? ` for ${person}` : '';

  return (
    <>
      <div className="handlingsrad">
        <button className="knapp" onClick={() => registrer('mote')}>+ Nytt møte</button>
      </div>
      <div className="stats kompakt">
        <Stat tall={telle('uke')} etikett="møter denne uken" onClick={() => setTid('uke')} />
        <Stat tall={telle('nesteuke')} etikett="møter neste uke" onClick={() => setTid('nesteuke')} />
        <Stat tall={telle('maned')} etikett="møter denne måneden" onClick={() => setTid('maned')} />
        <Stat tall={telle('siste30')} etikett="avholdt siste 30 dager" onClick={() => setTid('siste30')} />
      </div>
      <div className="lokale-filtre filterrad-kompakt">
        <PersonVelger person={person} sett={setPerson} kunder={kunder} />
        <SektorVelger verdi={sektor} sett={setSektor} sektorer={[...marked.sektorer, { id: 'egen', navn: 'Egne selskaper og organisasjoner' }]} />
        <Segment etikett="Periode" verdi={tid} sett={setTid} valg={TIDER} />
      </div>
      <Seksjon tittel={`Kommende møter (${kommende.length})`}>
        <MoteDager moter={kommende} selskap={selskap} slett={slett}
          tomt={tid === 'siste30' || tid === 'siste90' ? 'Perioden du har valgt, ligger bak oss.' : `Ingen kommende møter${hvem} i perioden. Registrer et møte med «+ Nytt møte».`} />
      </Seksjon>
      <Seksjon tittel={`Avholdte møter (${avholdt.length})`}>
        <MoteDager moter={visAlleAvholdt ? avholdt : avholdt.slice(0, 15)} selskap={selskap} slett={slett}
          tomt={`Ingen avholdte møter${hvem} i perioden.`} />
        {avholdt.length > 15 && (
          <button className="knapp knapp-lys vis-flere" onClick={() => setVisAlleAvholdt(!visAlleAvholdt)}>
            {visAlleAvholdt ? 'Vis færre' : `Vis alle ${avholdt.length}`}
          </button>
        )}
      </Seksjon>
      <p className="dempet liten-tekst">
        Et møte hører til ett selskap og vises også i selskapsprofilen. Det registreres bare her i dashbordet; det sendes ingen kalenderinvitasjon.
        Et nytt møte gjør selskapet til prospekt bare hvis det ikke har status fra før, og kundestatusen endres aldri automatisk.
      </p>
    </>
  );
}
