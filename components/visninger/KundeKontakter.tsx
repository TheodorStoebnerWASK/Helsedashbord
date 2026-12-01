'use client';
// Kunder → Kontaktinfo og Pitch. Lagres privat i Vercel Blob sammen med resten av kundedataene.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Seksjon, Segment, Stat } from '../felles';
import { useLat, oppdaterLat } from './Innspill';
import { useKunder, STATUS_NAVN, iso, IkkeAktivert, Navnefelt, gjelder, mittNavn } from './kunder';
import { SelskapNavn, usePerson, PersonVelger } from './KundeOversikt';
import { datoKort } from '@/lib/analyse';
import { TEAM, finnTeam } from '@/lib/team';
import { lesXlsx, newbizRader, harInnhold, tilEndring, egenNokkel } from '@/lib/newbiz';
import type { KundeData, KundeInfo, KundeKontakt, KundeStatus, MarkedData, PitchFase, Selskap } from '@/lib/types';

const tittel = (t: string) => t.toLowerCase().replace(/(^|[\s-])\p{L}/gu, (m) => m.toUpperCase());

/** Selskapene i Marked-listen pluss egne selskaper teamet har lagt til (organisasjoner o.l.). */
export function useAlleSelskaper(marked?: MarkedData | null, kunder?: KundeData | null) {
  return useMemo(() => {
    const egne: Selskap[] = Object.entries(kunder?.kunder || {}).filter(([n]) => n.startsWith('egen-'))
      .map(([nokkel, k]) => ({ nokkel, navn: k.navn || nokkel.slice(5), sektor: 'egen', egenSektor: k.sektor } as Selskap & { egenSektor?: string }));
    return [...(marked?.selskaper || []), ...egne].sort((a, b) => a.navn.localeCompare(b.navn, 'nb'));
  }, [marked, kunder]);
}

/** Rundt bilde av en i teamet. Ukjente navn får initialer. */
export function Avatar({ navn, str = 26 }: { navn?: string; str?: number }) {
  const p = finnTeam(navn);
  if (p) return <img className="avatar" src={`/team/${p.id}.jpg`} alt={p.navn} title={p.fullt} width={str} height={str} />;
  return <span className="avatar tom" style={{ width: str, height: str, fontSize: str * 0.4 }} title={navn}>{(navn || '?').slice(0, 2)}</span>;
}

/** Velg ansvarlig hos WA: fire hoder, klikk for å velge eller fjerne. */
function TeamVelger({ verdi, sett }: { verdi?: string; sett: (v: string) => void }) {
  const valgt = finnTeam(verdi);
  return (
    <div className="teamvelger" role="radiogroup" aria-label="Ansvarlig hos WA">
      {TEAM.map((p) => (
        <button key={p.id} type="button" role="radio" aria-checked={valgt?.id === p.id} className={valgt?.id === p.id ? 'valgt' : ''} title={p.fullt}
          onClick={() => sett(valgt?.id === p.id ? '' : p.navn)}>
          <img src={`/team/${p.id}.jpg`} alt="" width={28} height={28} />
        </button>
      ))}
      <span className="teamvelger-navn">{valgt?.navn || verdi ? <b>{valgt?.navn || verdi}</b> : <span className="dempet">Ingen</span>}</span>
    </div>
  );
}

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
              {!p.epost && !p.mobil && <span className="dempet">Mangler e-post og mobil</span>}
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
const iPitch = (k?: KundeInfo) => !!(k && (k.status || k.fase || k.ansvarlig || k.sistKontakt || k.avtaltMote || k.kommentar));

/** Kunder → Kontaktinfo: alle selskapene med kontaktinfo, gruppert etter sektor. */
export function Kontaktinfo() {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: kunder } = useKunder();
  const [sok, setSok] = useState('');
  const [sektor, setSektor] = useState('');
  const [kunMed, setKunMed] = useState(false);
  const alle = useAlleSelskaper(marked, kunder);
  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;
  const k = (s: Selskap) => kunder.kunder[s.nokkel];
  const q = sok.trim().toLowerCase();
  const treff = (s: Selskap) => !q || [s.navn, s.ledelse?.dagligLeder, s.ledelse?.styreleder, ...(k(s)?.kontakter || []).flatMap((p) => [p.navn, p.epost, p.rolle])].some((t) => t?.toLowerCase().includes(q));
  const liste = alle.filter((s) => treff(s) && (!sektor || s.sektor === sektor) && (!kunMed || !!k(s)?.kontakter?.length));
  const sektorer = [...marked.sektorer, ...(alle.some((s) => s.sektor === 'egen') ? [{ id: 'egen', navn: 'Egne selskaper og organisasjoner' }] : [])];
  const grupper = sektorer.map((sek) => ({ sek, liste: liste.filter((s) => s.sektor === sek.id) })).filter((g) => g.liste.length);
  const antallPersoner = Object.values(kunder.kunder).reduce((a, x) => a + (x.kontakter?.length || 0), 0);

  const lastNed = () => {
    const rader = [['Selskap', 'Sektor', 'Status', 'Navn', 'Rolle', 'E-post', 'Mobil'].map(csvCelle).join(';')];
    for (const s of alle) {
      const sek = sektorer.find((x) => x.id === s.sektor)?.navn;
      const st = k(s)?.status ? STATUS_NAVN[k(s)!.status!] : '';
      for (const p of k(s)?.kontakter || []) rader.push([s.navn, sek, st, p.navn, p.rolle, p.epost, p.mobil].map(csvCelle).join(';'));
      if (s.ledelse?.dagligLeder && !(k(s)?.kontakter || []).some((p) => p.navn.toLowerCase() === tittel(s.ledelse!.dagligLeder!).toLowerCase())) rader.push([s.navn, sek, st, tittel(s.ledelse.dagligLeder), 'Daglig leder (Brønnøysund)', '', ''].map(csvCelle).join(';'));
    }
    const url = URL.createObjectURL(new Blob(['\ufeff' + rader.join('\n')], { type: 'text/csv;charset=utf-8' }));
    const a = Object.assign(document.createElement('a'), { href: url, download: `wa-helse-kontakter-${iso(new Date())}.csv` });
    a.click(); URL.revokeObjectURL(url);
  };

  return (
    <>
      <div className="lokale-filtre">
        <input className="sokefelt" type="search" placeholder="Søk etter selskap eller person …" value={sok} onChange={(e) => setSok(e.target.value)} />
        <label className="velger">
          <span className="eyebrow">Sektor</span>
          <select value={sektor} onChange={(e) => setSektor(e.target.value)}>
            <option value="">Alle sektorer</option>
            {sektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}
          </select>
        </label>
        <label className="bryter"><input type="checkbox" checked={kunMed} onChange={(e) => setKunMed(e.target.checked)} /> Bare de med egne kontaktpersoner</label>
        <Navnefelt />
      </div>
      <div className="stats kompakt">
        <Stat tall={alle.length} etikett="selskaper" />
        <Stat tall={alle.filter((s) => s.ledelse?.dagligLeder).length} etikett="med daglig leder fra Brønnøysund" />
        <Stat tall={antallPersoner} etikett="kontaktpersoner lagt inn" />
      </div>
      <Seksjon tittel={`Kontaktinfo per selskap (${liste.length})`} hoyre={<button className="lenkeknapp" onClick={lastNed}>Last ned som CSV</button>}>
        {!liste.length && <p className="tomt">Ingen treff.</p>}
        {grupper.map(({ sek, liste: l }) => (
          <div key={sek.id} className="kontakt-gruppe">
            <h3 className="eyebrow">{sek.navn} ({l.length})</h3>
            <div className="kontaktkort">
              {l.map((s) => (
                <div key={s.nokkel} className="kort">
                  <div className="kort-hode">
                    <SelskapNavn s={s} status={k(s)?.status} />
                    {k(s)?.ansvarlig && <Avatar navn={k(s)!.ansvarlig} str={24} />}
                  </div>
                  <KontaktListe s={s} kompakt />
                </div>
              ))}
            </div>
          </div>
        ))}
        <p className="dempet liten-tekst">Daglig leder og styreleder hentes fra Brønnøysundregistrene. E-post og mobil legger dere inn selv; det lagres privat og vises bare for innloggede.</p>
      </Seksjon>
    </>
  );
}

export const FASE_NAVN: Record<PitchFase, string> = { aktuell: 'Aktuell', kontaktet: 'I kontakt', mote: 'Møte avtalt', tilbud: 'Tilbud sendt', vunnet: 'Kunde', 'ikke-na': 'Ikke nå / nei' };
export const FASE_FARGE: Record<PitchFase, string> = { aktuell: '#8A877F', kontaktet: '#2F86B8', mote: '#C77D1A', tilbud: '#7A4FB0', vunnet: '#2E9E6E', 'ikke-na': '#B4B0A6' };
const FASER = Object.keys(FASE_NAVN) as PitchFase[];
const dagerSiden = (d?: string) => (d ? Math.floor((Date.now() - new Date(d + 'T12:00').getTime()) / 864e5) : null);

/** Datofelt som lagrer først når datoen er hel (år fra 2000), etter en kort pause eller når man forlater feltet. */
function DatoFelt({ verdi, lagre }: { verdi?: string; lagre: (v: string) => void }) {
  const [lokal, setLokal] = useState(verdi || '');
  const tid = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => { setLokal(verdi || ''); }, [verdi]);
  const gyldig = (v: string) => v === '' || (/^\d{4}-\d{2}-\d{2}$/.test(v) && Number(v.slice(0, 4)) >= 2000 && Number(v.slice(0, 4)) < 2100);
  const send = (v: string) => { clearTimeout(tid.current); if (gyldig(v) && v !== (verdi || '')) lagre(v); };
  return (
    <span className="dato-felt">
      <input type="date" value={lokal} onChange={(e) => { const v = e.target.value; setLokal(v); clearTimeout(tid.current); tid.current = setTimeout(() => send(v), 900); }}
        onBlur={() => send(lokal)} />
      {lokal && <button type="button" className="fjern liten" title="Fjern dato" aria-label="Fjern dato" onClick={() => { setLokal(''); send(''); }}>×</button>}
    </span>
  );
}

function PitchRad({ s, k, neste, tilListen }: { s: Selskap & { egenSektor?: string }; k: KundeInfo; neste?: string; tilListen?: () => void }) {
  const { lagre } = useKunder();
  const [kommentar, setKommentar] = useState('');
  useEffect(() => { setKommentar(k.kommentar || ''); }, [k.kommentar]);
  const sett = (felt: Parameters<typeof lagre>[1]['felt']) => lagre(s.nokkel, { felt });
  const siden = dagerSiden(k.sistKontakt);
  return (
    <tr>
      <td>
        <SelskapNavn s={s} liten />
        {s.egenSektor && <div className="dempet liten-tekst">{s.egenSektor}</div>}
        {tilListen && <button type="button" className="lenkeknapp liten-tekst" onClick={tilListen}>Legg i markedslisten</button>}
      </td>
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
      <td><TeamVelger verdi={k.ansvarlig} sett={(v) => sett({ ansvarlig: v })} /></td>
      <td>
        <DatoFelt verdi={k.sistKontakt} lagre={(v) => sett({ sistKontakt: v })} />
        {siden !== null && siden > 60 && <div className="signal oransje liten-tekst">{siden} dager siden</div>}
      </td>
      <td>
        <DatoFelt verdi={k.avtaltMote} lagre={(v) => sett({ avtaltMote: v })} />
        {!k.avtaltMote && neste && <div className="dempet liten-tekst">I møtekalenderen: {datoKort(neste)}</div>}
      </td>
      <td><textarea rows={1} value={kommentar} placeholder="Neste steg …" onChange={(e) => setKommentar(e.target.value)} onBlur={() => kommentar !== (k.kommentar || '') && sett({ kommentar })} /></td>
      <td>{iPitch(k) && <button className="fjern" title={`Fjern ${s.navn} fra Pitch`} aria-label={`Fjern ${s.navn} fra Pitch`} onClick={() => confirm(`Fjerne ${s.navn} fra Pitch? Status, fase, ansvarlig, datoer og kommentar slettes. Kontaktpersoner, møter og notater beholdes.`) && lagre(s.nokkel, { fjernPitch: true })}>×</button>}</td>
    </tr>
  );
}

/** Importerer newbiz-arket (.xlsx). Fyller bare tomme felt, så det som er lagt inn i dashbordet beholdes. */
function NewbizImport({ selskaper }: { selskaper: Selskap[] }) {
  const { importer } = useKunder();
  const fil = useRef<HTMLInputElement>(null);
  const [melding, setMelding] = useState('');
  const [jobber, setJobber] = useState(false);
  return (
    <div className="newbiz-import">
      <input ref={fil} type="file" accept=".xlsx" hidden onChange={async (e) => {
        const f = e.target.files?.[0];
        e.target.value = '';
        if (!f) return;
        setJobber(true); setMelding('');
        try {
          const rader = newbizRader(await lesXlsx(await f.arrayBuffer())).filter(harInnhold);
          const idag = iso(new Date());
          const endringer = rader.map((r) => tilEndring(r, selskaper, idag));
          const koblet = endringer.filter((x) => x.treff).length;
          const antall = await importer(endringer.map(({ treff, ...x }) => x));
          setMelding(`Importerte ${antall} rader fra arket. ${koblet} ble koblet til selskaper i Marked-listen, ${antall - koblet} ble lagt inn som egne selskaper. Felt som allerede var fylt ut er ikke endret.`);
        } catch (err) { setMelding(`Kunne ikke lese arket: ${(err as Error).message}`); }
        setJobber(false);
      }} />
      <button className="knapp knapp--stille" disabled={jobber} onClick={() => fil.current?.click()}>{jobber ? 'Importerer …' : 'Importer newbiz-arket (.xlsx)'}</button>
      {melding && <p className="dempet liten-tekst">{melding}</p>}
    </div>
  );
}

interface BrregTreff { orgnr: string; navn: string; ansatte?: number; bransje?: string; kommune?: string; iListen?: boolean }

/** Nytt selskap som ikke står i markedslisten: finn det i Brønnøysund, velg sektor, og legg det inn i markedslisten og Pitch. */
function NyttSelskap({ start, fra, sektorer, lukk }: { start: string; fra?: string; sektorer: MarkedData['sektorer']; lukk: () => void }) {
  const { lagre } = useKunder();
  const [sok, setSok] = useState(start);
  const [treff, setTreff] = useState<BrregTreff[] | null>(null);
  const [valgt, setValgt] = useState<BrregTreff | null>(null);
  const [sektor, setSektor] = useState('');
  const [navn, setNavn] = useState(start);
  const [jobber, setJobber] = useState(false);
  const [melding, setMelding] = useState('');
  useEffect(() => {
    if (sok.trim().length < 2) { setTreff(null); return; }
    const t = setTimeout(() => {
      fetch(`/api/marked/ekstra?sok=${encodeURIComponent(sok.trim())}`).then((r) => r.json()).then((d) => setTreff(d.treff || [])).catch(() => setTreff([]));
    }, 350);
    return () => clearTimeout(t);
  }, [sok]);

  const leggInn = async () => {
    if (!valgt || !sektor) return;
    setJobber(true); setMelding('');
    const r = await fetch('/api/marked/ekstra', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ orgnr: valgt.orgnr, sektor, navn, av: mittNavn() }) });
    const d = await r.json().catch(() => ({}));
    if (!r.ok) { setJobber(false); setMelding(d.feil || 'Kunne ikke legge til.'); return; }
    oppdaterLat('/api/marked');
    if (fra) await lagre(fra, { flyttTil: d.nokkel });
    else await lagre(d.nokkel, { felt: { status: 'prospekt', fase: 'aktuell' } });
    setJobber(false); lukk();
  };
  const utenOrgnr = async () => {
    const t = navn.trim() || sok.trim();
    if (!t) return;
    await lagre(egenNokkel(t), { felt: { status: 'prospekt', fase: 'aktuell', navn: t } });
    lukk();
  };

  return (
    <div className="nytt-selskap">
      <div className="nytt-selskap-hode">
        <h3>{fra ? `Legg ${start} inn i markedslisten` : 'Nytt selskap'}</h3>
        <button type="button" className="fjern" aria-label="Lukk" onClick={lukk}>×</button>
      </div>
      <p className="dempet liten-tekst">Finn selskapet i Brønnøysundregistrene. Det legges inn i markedslisten med ansatte, regnskap og ledelse, og {fra ? 'det som er lagt inn i Pitch flyttes over' : 'legges til i Pitch som prospekt'}.</p>
      <label className="velger liten bred"><span className="eyebrow">Søk på navn eller org.nr.</span><input value={sok} onChange={(e) => { setSok(e.target.value); setValgt(null); }} autoFocus /></label>
      {treff && (treff.length === 0 ? <p className="tomt">Ingen treff i Brønnøysund.</p> : (
        <ul className="brreg-treff">
          {treff.map((t) => (
            <li key={t.orgnr}>
              <button type="button" className={valgt?.orgnr === t.orgnr ? 'valgt' : ''} disabled={t.iListen} onClick={() => { setValgt(t); setNavn(start && !/^\d+$/.test(start) ? start : tittel(t.navn).replace(/\b(As|Asa)$/, (m) => m.toUpperCase())); }}>
                <b>{t.navn}</b>
                <span className="dempet liten-tekst">{[t.orgnr, t.ansatte != null && `${t.ansatte} ansatte`, t.bransje, t.kommune].filter(Boolean).join(' · ')}{t.iListen ? ' · står allerede i listen' : ''}</span>
              </button>
            </li>
          ))}
        </ul>
      ))}
      {valgt && (
        <div className="nytt-selskap-valg">
          <label className="velger liten"><span className="eyebrow">Navn i listen</span><input value={navn} onChange={(e) => setNavn(e.target.value)} /></label>
          <label className="velger liten"><span className="eyebrow">Sektor</span>
            <select value={sektor} onChange={(e) => setSektor(e.target.value)}>
              <option value="">Velg sektor …</option>
              {sektorer.map((x) => <option key={x.id} value={x.id}>{x.navn}</option>)}
            </select>
          </label>
          <button type="button" className="knapp" disabled={!sektor || jobber} onClick={leggInn}>{jobber ? 'Henter fra Brønnøysund …' : 'Legg inn i markedslisten'}</button>
        </div>
      )}
      {melding && <p className="feilmelding">{melding}</p>}
      {!fra && <p className="liten-tekst"><button type="button" className="lenkeknapp" onClick={utenOrgnr}>Har ikke org.nr.? Legg til «{(navn || sok).trim()}» bare i Pitch</button></p>}
    </div>
  );
}

/** Kunder → Pitch: hvem hos WA følger opp hvilket selskap, og hvor langt det har kommet. */
export function Pitch() {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: kunder, lagre, feil } = useKunder();
  const [person, setPerson] = usePerson();
  const [filter, setFilter] = useState<'selskaper' | 'aktive' | 'alle' | KundeStatus>('selskaper');
  const [sektor, setSektor] = useState('');
  const [sorter, setSorter] = useState<'fase' | 'kontakt' | 'navn'>('fase');
  const [nytt, setNytt] = useState('');
  const [panel, setPanel] = useState<{ navn: string; fra?: string } | null>(null);
  const idag = iso(new Date());
  const alle = useAlleSelskaper(marked, kunder);
  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;

  const neste = (k: KundeInfo) => (k.moter || []).find((m) => m.dato >= idag)?.dato;
  const iListen = alle.filter((s) => iPitch(kunder.kunder[s.nokkel])).map((s) => ({ s, k: kunder.kunder[s.nokkel] }));
  const erAktiv = (k: KundeInfo) => k.status !== 'tidligere' && k.fase !== 'ikke-na';
  const grunnlag = filter === 'selskaper' ? alle.map((s) => ({ s, k: kunder.kunder[s.nokkel] || ({} as KundeInfo) })) : iListen;
  const sektorer = [...marked.sektorer, { id: 'egen', navn: 'Egne selskaper og organisasjoner' }];
  const rader = grunnlag.filter(({ s, k }) => (filter === 'selskaper' || filter === 'alle' || (filter === 'aktive' ? erAktiv(k) : k.status === filter))
      && gjelder(person, k.ansvarlig) && (!sektor || s.sektor === sektor))
    .sort((a, b) => sorter === 'navn' ? a.s.navn.localeCompare(b.s.navn, 'nb')
      : sorter === 'kontakt' ? (a.k.sistKontakt || '0').localeCompare(b.k.sistKontakt || '0')
      : (a.k.fase ? FASER.indexOf(a.k.fase) : 99) - (b.k.fase ? FASER.indexOf(b.k.fase) : 99) || a.s.navn.localeCompare(b.s.navn, 'nb'));
  const aktive = iListen.filter(({ k }) => erAktiv(k) && k.fase !== 'vunnet' && gjelder(person, k.ansvarlig));
  const perPerson = TEAM.map((p) => ({ p, antall: iListen.filter(({ k }) => erAktiv(k) && finnTeam(k.ansvarlig)?.id === p.id).length }));
  const leggTil = async (valgtNokkel?: string) => {
    const t = nytt.trim();
    const s = valgtNokkel ? alle.find((x) => x.nokkel === valgtNokkel) : alle.find((x) => x.navn.toLowerCase() === t.toLowerCase());
    if (!s && !t) return;
    // Ikke i listen: finn det i Brønnøysund og legg det inn i markedslisten
    if (!s) { setPanel({ navn: t }); setNytt(''); return; }
    const nokkel = s.nokkel;
    const k = kunder.kunder[nokkel];
    if (await lagre(nokkel, { felt: { status: k?.status || 'prospekt', fase: k?.fase || 'aktuell', ...(s ? {} : { navn: t }) } }) && !valgtNokkel) setNytt('');
  };
  const ledige = alle.filter((s) => !iPitch(kunder.kunder[s.nokkel]));

  return (
    <>
      <div className="lokale-filtre">
        <PersonVelger person={person} sett={setPerson} kunder={kunder} />
        <Segment etikett="Vis" verdi={filter} sett={setFilter} valg={[{ id: 'selskaper', navn: 'Alle selskaper' }, { id: 'alle', navn: 'I pitch' }, { id: 'aktive', navn: 'Aktive' }, { id: 'kunde', navn: 'Kunder' }, { id: 'prospekt', navn: 'Prospekter' }]} />
        <label className="velger">
          <span className="eyebrow">Sektor</span>
          <select value={sektor} onChange={(e) => setSektor(e.target.value)}>
            <option value="">Alle sektorer</option>
            {sektorer.map((x) => { const n = grunnlag.filter(({ s }) => s.sektor === x.id).length; return n > 0 && <option key={x.id} value={x.id}>{x.navn} ({n})</option>; })}
          </select>
        </label>
        <Segment etikett="Sorter" verdi={sorter} sett={setSorter} valg={[{ id: 'fase', navn: 'Fase' }, { id: 'kontakt', navn: 'Lengst siden kontakt' }, { id: 'navn', navn: 'Selskap' }]} />
      </div>
      <div className="stats kompakt">
        <Stat tall={aktive.length} etikett="aktive pitcher" />
        <Stat tall={aktive.filter(({ k }) => k.fase === 'mote' || k.fase === 'tilbud' || (k.avtaltMote && k.avtaltMote >= idag) || neste(k)).length} etikett="med møte eller tilbud" />
        <Stat tall={aktive.filter(({ k }) => !k.sistKontakt || (dagerSiden(k.sistKontakt) ?? 0) > 60).length} etikett="ikke kontaktet siste 60 dager" />
        <Stat tall={aktive.filter(({ k }) => !k.ansvarlig).length} etikett="uten ansvarlig" />
      </div>
      <div className="team-oversikt">
        {perPerson.map(({ p, antall }) => (
          <button key={p.id} className={`team-kort${person === p.navn ? ' valgt' : ''}`} onClick={() => setPerson(person === p.navn ? '' : p.navn)}>
            <img src={`/team/${p.id}.jpg`} alt="" width={44} height={44} />
            <span><b>{p.navn}</b><span className="dempet liten-tekst">{antall} aktive</span></span>
          </button>
        ))}
      </div>
      <Seksjon tittel={`${filter === 'selskaper' ? 'Alle selskaper' : 'Pitch'} (${rader.length})`}>
        <div className="pitch-verktoy">
          <div className="pitch-legg-til">
            <form className="legg-til-rad" onSubmit={(e) => { e.preventDefault(); leggTil(); }}>
              <label className="velger liten bred">
                <span className="eyebrow">Legg til selskap</span>
                <input list="pitch-selskaper" value={nytt} onChange={(e) => setNytt(e.target.value)} placeholder="Søk eller skriv inn et nytt navn" />
                <datalist id="pitch-selskaper">{ledige.map((s) => <option key={s.nokkel} value={s.navn} />)}</datalist>
              </label>
              <button className="knapp" disabled={!nytt.trim()}>Legg til</button>
            </form>
            <label className="velger liten">
              <span className="eyebrow">Eller velg fra listen</span>
              <select value="" onChange={(e) => e.target.value && leggTil(e.target.value)}>
                <option value="">Velg selskap …</option>
                {[...marked.sektorer, { id: 'egen', navn: 'Egne selskaper og organisasjoner' }].map((sek) => {
                  const i = ledige.filter((s) => s.sektor === sek.id).sort((a, b) => a.navn.localeCompare(b.navn, 'nb'));
                  return i.length > 0 && <optgroup key={sek.id} label={sek.navn}>{i.map((s) => <option key={s.nokkel} value={s.nokkel}>{s.navn}</option>)}</optgroup>;
                })}
              </select>
            </label>
            <button type="button" className="knapp knapp--stille" onClick={() => setPanel({ navn: nytt.trim() })}>+ Nytt selskap (ikke i listen)</button>
          </div>
          <NewbizImport selskaper={marked.selskaper} />
        </div>
        {panel && <NyttSelskap key={panel.navn + (panel.fra || '')} start={panel.navn} fra={panel.fra} sektorer={marked.sektorer} lukk={() => setPanel(null)} />}
        {feil && <p className="feilmelding">{feil}</p>}
        {rader.length === 0 ? <p className="tomt">{iListen.length ? 'Ingen treff med dette filteret.' : 'Ingen selskaper ennå. Legg til et selskap eller importer newbiz-arket.'}</p> : (
          <div className="pitch-rull">
            <table className="tabell bred pitch">
              <thead><tr><th>Selskap</th><th>Status</th><th>Fase</th><th>Ansvarlig hos WA</th><th>Siste kontakt</th><th>Avtalt møte</th><th>Kommentar</th><th aria-label="Fjern" /></tr></thead>
              {sektorer.map((sek) => {
                const i = rader.filter(({ s }) => s.sektor === sek.id);
                return i.length > 0 && (
                  <tbody key={sek.id}>
                    <tr className="pitch-gruppe"><th colSpan={8}>{sek.navn} <span className="dempet">({i.length})</span></th></tr>
                    {i.map(({ s, k }) => <PitchRad key={s.nokkel} s={s} k={k} neste={neste(k)} tilListen={s.sektor === 'egen' ? () => setPanel({ navn: s.navn, fra: s.nokkel }) : undefined} />)}
                  </tbody>
                );
              })}
            </table>
          </div>
        )}
        <p className="dempet liten-tekst">Endringer lagres med en gang og deles med teamet. Selskaper som ikke står i markedslisten finner du i Brønnøysund med «Nytt selskap», og de legges da inn i markedslisten for hele teamet. Møter med tid og sted legges inn under «Møter».</p>
      </Seksjon>
    </>
  );
}

