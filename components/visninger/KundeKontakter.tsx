'use client';
// Kunder → Kontakter og Pitchansvar. Lagres privat i Vercel Blob sammen med resten av kundedataene.
import { useEffect, useMemo, useState } from 'react';
import { Seksjon, Segment, Stat } from '../felles';
import { useLat } from './Innspill';
import { useKunder, STATUS_NAVN, iso, IkkeAktivert, Navnefelt, gjelder } from './kunder';
import { SelskapNavn, usePerson, PersonVelger, apneKundekort } from './KundeOversikt';
import { datoKort } from '@/lib/analyse';
import type { KundeInfo, KundeKontakt, KundeStatus, MarkedData, PitchFase, Selskap } from '@/lib/types';

const tittel = (t: string) => t.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());

/** Ledelse fra Brønnøysund og kontaktpersonene teamet har lagt inn, med skjema for å legge til og endre. */
export function KontaktListe({ s, kompakt }: { s: Selskap; kompakt?: boolean }) {
  const { data, lagre, feil } = useKunder();
  const k = data?.kunder[s.nokkel];
  const [redigerer, setRedigerer] = useState<Partial<KundeKontakt> | null>(null);
  const [lagrer, setLagrer] = useState(false);
  const kontakter = k?.kontakter || [];
  const brreg = [
    s.ledelse?.dagligLeder && { navn: tittel(s.ledelse.dagligLeder), rolle: 'Daglig leder' },
    s.ledelse?.styreleder && s.ledelse.styreleder !== s.ledelse.dagligLeder && { navn: tittel(s.ledelse.styreleder), rolle: 'Styreleder' },
  ].filter(Boolean) as { navn: string; rolle: string }[];
  const endre = (f: keyof KundeKontakt) => (e: { target: { value: string } }) => setRedigerer({ ...redigerer, [f]: e.target.value });

  return (
    <div className={`kontaktliste${kompakt ? ' kompakt' : ''}`}>
      <ul>
        {kontakter.map((p) => (
          <li key={p.id}>
            <div><b>{p.navn}</b>{p.rolle && <span className="dempet">, {p.rolle}</span>}</div>
            <div className="kontakt-kanaler">
              {p.epost && <a href={`mailto:${p.epost}`}>{p.epost}</a>}
              {p.mobil && <a href={`tel:${p.mobil.replace(/\s/g, '')}`}>{p.mobil}</a>}
              <button className="lenkeknapp liten" onClick={() => setRedigerer(p)}>Endre</button>
              <button className="lenkeknapp liten" onClick={() => confirm(`Slette ${p.navn}?`) && lagre(s.nokkel, { slettKontakt: p.id })}>Slett</button>
            </div>
          </li>
        ))}
        {brreg.filter((b) => !kontakter.some((p) => p.navn.toLowerCase() === b.navn.toLowerCase())).map((b) => (
          <li key={b.rolle} className="fra-brreg">
            <div><b>{b.navn}</b><span className="dempet">, {b.rolle.toLowerCase()} (Brønnøysund)</span></div>
            <div className="kontakt-kanaler">
              <button className="lenkeknapp liten" onClick={() => setRedigerer({ navn: b.navn, rolle: b.rolle })}>Legg inn e-post og mobil</button>
            </div>
          </li>
        ))}
        {!kontakter.length && !brreg.length && <li className="dempet">Ingen kontaktpersoner ennå.</li>}
      </ul>
      {redigerer ? (
        <form className="kontakt-skjema" onSubmit={async (e) => {
          e.preventDefault();
          if (!redigerer.navn?.trim()) return;
          setLagrer(true);
          if (await lagre(s.nokkel, { kontaktperson: redigerer })) setRedigerer(null);
          setLagrer(false);
        }}>
          <label className="velger liten"><span className="eyebrow">Navn</span><input value={redigerer.navn || ''} onChange={endre('navn')} required autoFocus /></label>
          <label className="velger liten"><span className="eyebrow">Rolle</span><input value={redigerer.rolle || ''} onChange={endre('rolle')} placeholder="Daglig leder, Market Access …" /></label>
          <label className="velger liten"><span className="eyebrow">E-post</span><input type="email" value={redigerer.epost || ''} onChange={endre('epost')} /></label>
          <label className="velger liten"><span className="eyebrow">Mobil</span><input type="tel" value={redigerer.mobil || ''} onChange={endre('mobil')} /></label>
          <button className="knapp" disabled={lagrer || !redigerer.navn?.trim()}>{lagrer ? 'Lagrer …' : 'Lagre'}</button>
          <button type="button" className="lenkeknapp" onClick={() => setRedigerer(null)}>Avbryt</button>
          {feil && <p className="feilmelding">{feil}</p>}
        </form>
      ) : (
        <button className="lenkeknapp" onClick={() => setRedigerer({})}>+ Legg til kontaktperson</button>
      )}
    </div>
  );
}

const csvCelle = (v?: string) => `"${(v || '').replace(/"/g, '""')}"`;

/** Kunder → Kontakter: hvem man snakker med i hvert selskap. */
export function Kontakter() {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: kunder } = useKunder();
  const [vis, setVis] = useState<'mine' | 'kontakter' | 'alle'>('mine');
  const [sok, setSok] = useState('');
  const selskaper = useMemo(() => [...(marked?.selskaper || [])].sort((a, b) => a.navn.localeCompare(b.navn, 'nb')), [marked]);
  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;
  const k = (s: Selskap) => kunder.kunder[s.nokkel];
  const q = sok.trim().toLowerCase();
  const treff = (s: Selskap) => !q || [s.navn, s.ledelse?.dagligLeder, ...(k(s)?.kontakter || []).flatMap((p) => [p.navn, p.epost, p.rolle])].some((t) => t?.toLowerCase().includes(q));
  const liste = selskaper.filter((s) => treff(s) && (q || vis === 'alle' || (vis === 'mine' ? !!k(s)?.status && k(s)?.status !== 'tidligere' : !!k(s)?.kontakter?.length)));
  const antallPersoner = Object.values(kunder.kunder).reduce((a, x) => a + (x.kontakter?.length || 0), 0);
  const visListe = liste.slice(0, q ? 60 : vis === 'alle' ? 40 : 200);

  const lastNed = () => {
    const rader = [['Selskap', 'Status', 'Navn', 'Rolle', 'E-post', 'Mobil'].map(csvCelle).join(';')];
    for (const s of selskaper) for (const p of k(s)?.kontakter || []) rader.push([s.navn, k(s)?.status ? STATUS_NAVN[k(s)!.status!] : '', p.navn, p.rolle, p.epost, p.mobil].map(csvCelle).join(';'));
    const url = URL.createObjectURL(new Blob(['﻿' + rader.join('\n')], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `wa-helse-kontakter-${iso(new Date())}.csv` });
    a.click(); URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="lokale-filtre">
        <Segment etikett="Vis" verdi={vis} sett={setVis} valg={[{ id: 'mine', navn: 'Kunder og prospekter' }, { id: 'kontakter', navn: 'Med kontaktpersoner' }, { id: 'alle', navn: 'Alle selskaper' }]} />
        <input className="sokefelt" type="search" placeholder="Søk selskap eller person …" value={sok} onChange={(e) => setSok(e.target.value)} />
        <Navnefelt />
      </div>
      <div className="stats kompakt">
        <Stat tall={antallPersoner} etikett="kontaktpersoner lagt inn" />
        <Stat tall={Object.values(kunder.kunder).filter((x) => x.kontakter?.length).length} etikett="selskaper med kontakter" />
        <Stat tall={selskaper.filter((s) => k(s)?.status === 'kunde' && !k(s)?.kontakter?.length).length} etikett="kunder uten kontaktperson" />
      </div>
      <Seksjon tittel={`Kontakter per selskap (${liste.length})`} hoyre={antallPersoner > 0 && <button className="lenkeknapp" onClick={lastNed}>Last ned som CSV</button>}>
        {!liste.length && <p className="tomt">{vis === 'mine' ? 'Ingen kunder eller prospekter ennå. Marker dem under «Pitchansvar», eller velg «Alle selskaper».' : 'Ingen treff.'}</p>}
        <div className="kontaktkort">
          {visListe.map((s) => (
            <div key={s.nokkel} className="kort">
              <SelskapNavn s={s} status={k(s)?.status} />
              <KontaktListe s={s} kompakt />
            </div>
          ))}
        </div>
        {liste.length > visListe.length && <p className="dempet liten-tekst">Viser {visListe.length} av {liste.length}. Søk for å finne flere.</p>}
        <p className="dempet liten-tekst">Daglig leder og styreleder hentes fra Brønnøysundregistrene. E-post og mobil legger dere inn selv; det lagres privat og vises bare for innloggede.</p>
      </Seksjon>
    </>
  );
}

export const FASE_NAVN: Record<PitchFase, string> = { aktuell: 'Aktuell', kontaktet: 'Kontaktet', mote: 'Møte avtalt', tilbud: 'Tilbud sendt', vunnet: 'Vunnet', 'ikke-na': 'Ikke nå' };
export const FASE_FARGE: Record<PitchFase, string> = { aktuell: '#8A877F', kontaktet: '#2F86B8', mote: '#C77D1A', tilbud: '#7A4FB0', vunnet: '#2E9E6E', 'ikke-na': '#B4B0A6' };
const FASER = Object.keys(FASE_NAVN) as PitchFase[];
const dagerSiden = (d?: string) => (d ? Math.floor((Date.now() - new Date(d + 'T12:00').getTime()) / 864e5) : null);

function PitchRad({ s, k, neste }: { s: Selskap; k: KundeInfo; neste?: string }) {
  const { lagre } = useKunder();
  const [f, setF] = useState({ ansvarlig: '', kommentar: '' });
  useEffect(() => { setF({ ansvarlig: k.ansvarlig || '', kommentar: k.kommentar || '' }); }, [k.ansvarlig, k.kommentar]);
  const sett = (felt: Parameters<typeof lagre>[1]['felt']) => lagre(s.nokkel, { felt });
  const siden = dagerSiden(k.sistKontakt);
  return (
    <tr>
      <td><SelskapNavn s={s} liten /></td>
      <td>
        <select value={k.status || ''} onChange={(e) => sett({ status: e.target.value as KundeStatus | '' })}>
          <option value="">Ingen</option>
          {(['kunde', 'prospekt', 'tidligere'] as KundeStatus[]).map((x) => <option key={x} value={x}>{STATUS_NAVN[x]}</option>)}
        </select>
      </td>
      <td>
        <select value={k.fase || ''} onChange={(e) => sett({ fase: e.target.value as PitchFase | '' })} style={k.fase ? { borderColor: FASE_FARGE[k.fase], color: FASE_FARGE[k.fase] } : undefined}>
          <option value="">Ikke satt</option>
          {FASER.map((x) => <option key={x} value={x}>{FASE_NAVN[x]}</option>)}
        </select>
      </td>
      <td><input value={f.ansvarlig} placeholder="Hvem hos WA" onChange={(e) => setF({ ...f, ansvarlig: e.target.value })} onBlur={() => f.ansvarlig !== (k.ansvarlig || '') && sett({ ansvarlig: f.ansvarlig })} /></td>
      <td>
        <input type="date" value={k.sistKontakt || ''} onChange={(e) => sett({ sistKontakt: e.target.value })} />
        {siden !== null && siden > 60 && <div className="signal oransje liten-tekst">{siden} dager siden</div>}
      </td>
      <td>
        <input type="date" value={k.avtaltMote || ''} onChange={(e) => sett({ avtaltMote: e.target.value })} />
        {!k.avtaltMote && neste && <div className="dempet liten-tekst">I møtekalenderen: {datoKort(neste)}</div>}
      </td>
      <td><textarea rows={1} value={f.kommentar} placeholder="Neste steg, hva de er opptatt av …" onChange={(e) => setF({ ...f, kommentar: e.target.value })} onBlur={() => f.kommentar !== (k.kommentar || '') && sett({ kommentar: f.kommentar })} /></td>
    </tr>
  );
}

/** Kunder → Pitchansvar: hvem hos WA følger opp hvilket selskap, og hvor langt det har kommet. */
export function Pitchansvar() {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: kunder, lagre, feil } = useKunder();
  const [person, setPerson] = usePerson();
  const [filter, setFilter] = useState<'alle' | KundeStatus>('alle');
  const [sorter, setSorter] = useState<'fase' | 'kontakt' | 'navn'>('fase');
  const [nytt, setNytt] = useState('');
  const idag = iso(new Date());
  const selskaper = useMemo(() => [...(marked?.selskaper || [])].sort((a, b) => a.navn.localeCompare(b.navn, 'nb')), [marked]);
  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;

  const iListen = (k?: KundeInfo) => !!(k && (k.status || k.fase || k.ansvarlig || k.sistKontakt || k.avtaltMote || k.kommentar));
  const neste = (k: KundeInfo) => (k.moter || []).find((m) => m.dato >= idag)?.dato;
  const alle = selskaper.filter((s) => iListen(kunder.kunder[s.nokkel])).map((s) => ({ s, k: kunder.kunder[s.nokkel] }));
  const rader = alle.filter(({ k }) => (filter === 'alle' || k.status === filter) && gjelder(person, k.ansvarlig))
    .sort((a, b) => sorter === 'navn' ? a.s.navn.localeCompare(b.s.navn, 'nb')
      : sorter === 'kontakt' ? (a.k.sistKontakt || '0').localeCompare(b.k.sistKontakt || '0')
      : (a.k.fase ? FASER.indexOf(a.k.fase) : 99) - (b.k.fase ? FASER.indexOf(b.k.fase) : 99) || a.s.navn.localeCompare(b.s.navn, 'nb'));
  const aktive = rader.filter(({ k }) => k.status !== 'tidligere' && k.fase !== 'ikke-na' && k.fase !== 'vunnet');
  const ansvar = new Map<string, Selskap[]>();
  for (const { s, k } of alle) if (k.status !== 'tidligere') for (const p of (k.ansvarlig || 'Ingen ansvarlig').split(/,|\bog\b|&|\//).map((t) => t.trim()).filter(Boolean)) ansvar.set(p, [...(ansvar.get(p) || []), s]);

  return (
    <>
      <div className="lokale-filtre">
        <PersonVelger person={person} sett={setPerson} kunder={kunder} />
        <Segment etikett="Vis" verdi={filter} sett={setFilter} valg={[{ id: 'alle', navn: 'Alle' }, { id: 'kunde', navn: 'Kunder' }, { id: 'prospekt', navn: 'Prospekter' }, { id: 'tidligere', navn: 'Tidligere' }]} />
        <Segment etikett="Sorter" verdi={sorter} sett={setSorter} valg={[{ id: 'fase', navn: 'Fase' }, { id: 'kontakt', navn: 'Lengst siden kontakt' }, { id: 'navn', navn: 'Selskap' }]} />
        <Navnefelt />
      </div>
      <div className="stats kompakt">
        <Stat tall={aktive.length} etikett="aktive pitcher og kunder" />
        <Stat tall={rader.filter(({ k }) => (k.avtaltMote && k.avtaltMote >= idag) || neste(k)).length} etikett="med avtalt møte" />
        <Stat tall={aktive.filter(({ k }) => !k.sistKontakt || (dagerSiden(k.sistKontakt) ?? 0) > 60).length} etikett="ikke kontaktet siste 60 dager" />
        <Stat tall={aktive.filter(({ k }) => !k.ansvarlig).length} etikett="uten ansvarlig" />
      </div>
      <Seksjon tittel={`Pitchansvar (${rader.length})`}>
        <form className="legg-til-rad" onSubmit={async (e) => { e.preventDefault(); if (!nytt) return; if (await lagre(nytt, { felt: { status: kunder.kunder[nytt]?.status || 'prospekt', fase: kunder.kunder[nytt]?.fase || 'aktuell' } })) setNytt(''); }}>
          <label className="velger liten bred">
            <span className="eyebrow">Legg til selskap</span>
            <select value={nytt} onChange={(e) => setNytt(e.target.value)}>
              <option value="">Velg selskap …</option>
              {selskaper.filter((s) => !iListen(kunder.kunder[s.nokkel])).map((s) => <option key={s.nokkel} value={s.nokkel}>{s.navn}</option>)}
            </select>
          </label>
          <button className="knapp" disabled={!nytt}>Legg til som prospekt</button>
          {feil && <p className="feilmelding">{feil}</p>}
        </form>
        {rader.length === 0 ? <p className="tomt">{alle.length ? 'Ingen treff med dette filteret.' : 'Ingen selskaper ennå. Legg til et selskap over.'}</p> : (
          <div className="pitch-rull">
            <table className="tabell bred pitch">
              <thead><tr><th>Selskap</th><th>Status</th><th>Fase</th><th>Ansvarlig hos WA</th><th>Siste kontakt</th><th>Avtalt møte</th><th>Kommentar</th></tr></thead>
              <tbody>{rader.map(({ s, k }) => <PitchRad key={s.nokkel} s={s} k={k} neste={neste(k)} />)}</tbody>
            </table>
          </div>
        )}
        <p className="dempet liten-tekst">Endringer lagres med en gang og deles med teamet. Møter med tid og sted legges inn under «Møter».</p>
      </Seksjon>
      <Seksjon tittel="Ansvar i teamet">
        {ansvar.size === 0 ? <p className="tomt">Sett «Ansvarlig hos WA» i tabellen, så vises fordelingen her.</p> : (
          <ul className="ansvar">
            {[...ansvar].sort((a, b) => (a[0] === 'Ingen ansvarlig' ? 1 : b[0] === 'Ingen ansvarlig' ? -1 : b[1].length - a[1].length)).map(([p, liste]) => (
              <li key={p}>
                <button className="navnlenke" onClick={() => setPerson(p === 'Ingen ansvarlig' ? '' : p)}><b>{p}</b></button> <span className="dempet">({liste.length})</span>
                <div className="liten-tekst">{liste.map((s, i) => <span key={s.nokkel}>{i > 0 && ', '}<button className="navnlenke" onClick={() => apneKundekort(s.nokkel)}>{s.navn}</button></span>)}</div>
              </li>
            ))}
          </ul>
        )}
      </Seksjon>
    </>
  );
}
