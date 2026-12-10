'use client';
// WA Helse › Kunder og salg › Selskaper: selskapsregisteret. Den sentrale inngangen til alle selskaper og vår relasjon til dem.
// Markedslisten (Brønnøysund) og selskapene teamet har lagt inn selv, med status, ansvarlig og kontaktpersoner.
import { S, api } from '@/lib/sektor';
import { Fragment, useState } from 'react';
import { Seksjon, Segment } from '../../felles';
import { useLat } from '../Innspill';
import { useAlleSelskaper } from '../NyttSelskap';
import { Kontaktinfo, KontaktListe } from '../KundeKontakter';
import { useKunder, iso, IkkeAktivert, STATUS_NAVN, STATUS_FARGE } from '../kunder';
import { datoKort } from '@/lib/analyse';
import { team, finnTeam } from '@/lib/team';
import type { KundeStatus, MarkedData } from '@/lib/types';
import { registrer, apneProfil, nesteMote, sisteKontakt, faseNavn, FASE_FARGE } from './felles';
import { AnsvarligVelger } from './Salgsoppfolging';

type StatusValg = 'alle' | KundeStatus | 'ovrig';

export function Selskaper() {
  const { data: marked } = useLat<MarkedData>(api('marked'));
  const { data: kunder, lagre } = useKunder();
  const alle = useAlleSelskaper(marked, kunder);
  const [status, setStatus] = useState<StatusValg>('alle');
  const [sok, setSok] = useState('');
  const [sektor, setSektor] = useState('');
  const [ansvarlig, setAnsvarlig] = useState('');
  const [flere, setFlere] = useState(false);
  const [visning, setVisning] = useState<'register' | 'kontakter'>('register');
  const [antall, setAntall] = useState(60);
  const [apen, setApen] = useState<string | null>(null); // selskapet der kontaktpersonene er åpnet i tabellen
  const idag = iso(new Date());
  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;

  const k = (n: string) => kunder.kunder[n];
  const sektorer = [...marked.sektorer, { id: 'egen', navn: 'Egne selskaper og organisasjoner' }];
  const q = sok.trim().toLowerCase();
  const statusTest = (st: StatusValg, n: string) => st === 'alle' || (st === 'ovrig' ? !k(n)?.status : k(n)?.status === st);
  const passer = (x: (typeof alle)[number]) => (!sektor || x.sektor === sektor)
    && (!ansvarlig || (ansvarlig === 'uten' ? !k(x.nokkel)?.ansvarlig : finnTeam(k(x.nokkel)?.ansvarlig)?.navn === ansvarlig))
    && (!q || [x.navn, x.orgnr, x.ledelse?.dagligLeder, ...(k(x.nokkel)?.kontakter || []).flatMap((p) => [p.navn, p.epost])].some((t) => t?.toLowerCase().includes(q)));
  const grunn = alle.filter(passer);
  const rang: Record<string, number> = { kunde: 0, prospekt: 1, tidligere: 2 };
  const liste = grunn.filter((x) => statusTest(status, x.nokkel))
    .sort((a, b) => (rang[k(a.nokkel)?.status || ''] ?? 3) - (rang[k(b.nokkel)?.status || ''] ?? 3) || a.navn.localeCompare(b.navn, 'nb'));
  const tell = (st: StatusValg) => grunn.filter((x) => statusTest(st, x.nokkel)).length;
  const valg: { id: StatusValg; navn: string }[] = [
    { id: 'alle', navn: `Alle selskaper (${tell('alle')})` }, { id: 'kunde', navn: `Kunder (${tell('kunde')})` }, { id: 'prospekt', navn: `Prospekter (${tell('prospekt')})` },
    { id: 'tidligere', navn: `Tidligere kunder (${tell('tidligere')})` }, { id: 'ovrig', navn: `Øvrige selskaper (${tell('ovrig')})` },
  ];

  return (
    <>
      <div className="handlingsrad">
        <Segment etikett="Vis" verdi={status} sett={(v) => { setStatus(v); setAntall(60); }} valg={valg} />
        <button className="knapp" onClick={() => registrer('selskap')}>+ Legg til selskap</button>
      </div>
      <div className="filterrad-kompakt">
        <input className="sokefelt" type="search" placeholder="Søk etter selskap, org.nr., person eller e-post …" value={sok} onChange={(e) => setSok(e.target.value)} />
        <label className="velger"><span className="eyebrow">Sektor</span>
          <select value={sektor} onChange={(e) => setSektor(e.target.value)}>
            <option value="">Alle sektorer</option>
            {sektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}
          </select>
        </label>
        <button className={`knapp knapp--stille${flere ? ' aktiv' : ''}`} aria-expanded={flere} onClick={() => setFlere(!flere)}>{flere ? 'Skjul filtre' : `Flere filtre${ansvarlig ? ' (1)' : ''}`}</button>
      </div>
      {flere && (
        <div className="filterrad-kompakt">
          <label className="velger"><span className="eyebrow">Ansvarlig rådgiver</span>
            <select value={ansvarlig} onChange={(e) => setAnsvarlig(e.target.value)}>
              <option value="">Alle</option><option value="uten">Uten ansvarlig</option>
              {team().map((p) => <option key={p.id} value={p.navn}>{p.navn}</option>)}
            </select>
          </label>
          <div className="segment" role="group" aria-label="Visning">
            <button className={visning === 'register' ? 'på' : ''} onClick={() => setVisning('register')}>Selskaper</button>
            <button className={visning === 'kontakter' ? 'på' : ''} onClick={() => setVisning('kontakter')}>Kontaktregister og eksport</button>
          </div>
        </div>
      )}
      {visning === 'kontakter' ? <Kontaktinfo /> : (
        <Seksjon tittel={`${valg.find((v) => v.id === status)!.navn.replace(/ \(\d+\)$/, '')} (${liste.length})`} hoyre={<button className="lenkeknapp" onClick={() => { setFlere(true); setVisning('kontakter'); }}>Kontaktregister og eksport</button>}>
          {liste.length === 0 ? (
            <div className="tom-handling">
              <p className="tomt">Ingen selskaper med dette utvalget.</p>
              <button className="knapp knapp--stille" onClick={() => registrer('selskap', { navn: sok.trim() })}>+ Legg til {sok.trim() ? `«${sok.trim()}»` : 'selskap'}</button>
            </div>
          ) : (
            <div className="pitch-rull">
              <table className="tabell bred register">
                <thead><tr><th>Selskap</th><th>Sektor</th><th>Status</th><th>Ansvarlig</th><th>Kontaktperson</th><th>Fase</th><th>Siste kontakt</th><th>Neste møte</th></tr></thead>
                <tbody>
                  {liste.slice(0, antall).map((x) => {
                    const ki = k(x.nokkel);
                    const neste = nesteMote(ki, idag);
                    const sist = sisteKontakt(ki, idag);
                    const kontakter = ki?.kontakter || [];
                    const erApen = apen === x.nokkel;
                    return (
                      <Fragment key={x.nokkel}>
                      <tr className={`klikkbar${erApen ? ' apen' : ''}`} onClick={() => apneProfil(x.nokkel)}>
                        <td>
                          <span className="selskap-navn firmanavn liten">
                            {x.logo ? <img className="logo" src={x.logo} alt="" width={18} height={18} /> : <span className="logo tom">{x.navn.slice(0, 2)}</span>}
                            <a className="navnlenke" href={`#kunder/profil/${encodeURIComponent(x.nokkel)}`} onClick={(e) => e.stopPropagation()}>{x.navn}</a>
                          </span>
                        </td>
                        <td className="dempet">{x.sektor === 'egen' ? (x as { egenSektor?: string }).egenSektor || 'Lagt inn av teamet' : sektorer.find((y) => y.id === x.sektor)?.navn}</td>
                        <td>{ki?.status ? <span className="status-merke" style={{ ['--sf' as string]: STATUS_FARGE[ki.status] }}>{STATUS_NAVN[ki.status]}</span> : <span className="dempet">Øvrig</span>}</td>
                        {/* Ansvarlig og kontaktperson kan settes rett i tabellen, uten å åpne profilen (f.eks. før en pitch-runde på telefon) */}
                        <td onClick={(e) => e.stopPropagation()}><AnsvarligVelger verdi={ki?.ansvarlig} sett={(v) => lagre(x.nokkel, { felt: { ansvarlig: v } })} /></td>
                        <td onClick={(e) => e.stopPropagation()} className="kontakt-celle">
                          {kontakter.length > 0 && <span>{kontakter[0].navn}{kontakter.length > 1 && <span className="dempet"> +{kontakter.length - 1}</span>}</span>}
                          <button className="lenkeknapp liten" aria-expanded={erApen} onClick={() => setApen(erApen ? null : x.nokkel)}>{erApen ? 'Lukk' : kontakter.length ? 'Endre' : '+ Kontakt'}</button>
                        </td>
                        <td>{ki?.fase && <span style={{ color: FASE_FARGE[ki.fase] }}>{faseNavn(ki.fase)}</span>}</td>
                        <td>{sist ? datoKort(sist) : ''}</td>
                        <td>{neste ? datoKort(neste) : ''}</td>
                      </tr>
                      {erApen && (
                        <tr className="kontakt-utvidet"><td colSpan={8}><KontaktListe s={x} kompakt /></td></tr>
                      )}
                      </Fragment>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
          {liste.length > antall && <button className="knapp knapp--stille" onClick={() => setAntall(antall + 100)}>Vis flere ({liste.length - antall} til)</button>}
          <p className="dempet liten-tekst">Selskapene kommer fra markedslisten (Brønnøysund) og fra det teamet har lagt inn selv. Markedsposisjon, regnskap og sammenligninger finner du under <a href="#marked/selskaper">Marked › Markedsoversikt</a>. Begge steder lenker til den samme selskapsprofilen.</p>
        </Seksjon>
      )}
    </>
  );
}
