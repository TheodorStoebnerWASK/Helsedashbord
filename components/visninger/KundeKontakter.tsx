'use client';
// Kunder → Kontaktinfo og Pitch. Lagres privat i Vercel Blob sammen med resten av kundedataene.
import { S, api } from '@/lib/sektor';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Seksjon, Segment, Stat } from '../felles';
import { useLat } from './Innspill';
import { Avatar, TeamVelger } from './Team';
import { NyttSelskap, useAlleSelskaper } from './NyttSelskap';
export { useAlleSelskaper };
import { finnSelskap } from '@/lib/newbiz';
export { Avatar };
import { useKunder, STATUS_NAVN, iso, IkkeAktivert, Navnefelt, gjelder, oppfolgingsbehov, useStatusFilter, StatusVelger, statusPasser, KildeMerke } from './kunder';
import { SelskapNavn, usePerson, PersonVelger } from './KundeOversikt';
import { datoKort } from '@/lib/analyse';
import { team, finnTeam } from '@/lib/team';
import { lesXlsx, newbizRader, harInnhold, tilEndring, egenNokkel, pitchlisteEndringer } from '@/lib/newbiz';
import type { KundeData, KundeInfo, KundeKontakt, KundeStatus, MarkedData, PitchFase, Selskap } from '@/lib/types';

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
  // «+ Kontaktperson» øverst i selskapsprofilen åpner skjemaet her
  useEffect(() => {
    const f = (e: Event) => { if ((e as CustomEvent<string>).detail === s.nokkel) setRedigerer({}); };
    window.addEventListener('ks-ny-kontakt', f);
    return () => window.removeEventListener('ks-ny-kontakt', f);
  }, [s.nokkel]);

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
  const { data: marked } = useLat<MarkedData>(api('marked'));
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

export const FASE_NAVN: Record<PitchFase, string> = { aktuell: 'Skal kontaktes', kontaktet: 'Kontaktet', mote: 'Møte avtalt', avholdt: 'Møte avholdt', tilbud: 'Tilbud sendt', vunnet: 'Kunde', vent: 'På vent', 'ikke-na': 'Avslag' };
export const FASE_FARGE: Record<PitchFase, string> = { aktuell: '#8A877F', kontaktet: '#2F86B8', mote: '#C77D1A', avholdt: '#B0601A', tilbud: '#7A4FB0', vunnet: '#2E9E6E', vent: '#9A8F5C', 'ikke-na': '#B4B0A6' };
const FASER = Object.keys(FASE_NAVN) as PitchFase[];
const dagerSiden = (d?: string) => (d ? Math.floor((Date.now() - new Date(d + 'T12:00').getTime()) / 864e5) : null);

/** Datofelt som lagrer først når datoen er hel (år fra 2000). Tomt felt vises som en diskret knapp, ikke «dd.mm.åååå». */
export function DatoFelt({ verdi, lagre }: { verdi?: string; lagre: (v: string) => void }) {
  const [lokal, setLokal] = useState(verdi || '');
  const [apen, setApen] = useState(false);
  const tid = useRef<ReturnType<typeof setTimeout>>(undefined);
  const felt = useRef<HTMLInputElement>(null);
  useEffect(() => { setLokal(verdi || ''); }, [verdi]);
  useEffect(() => { if (apen) { felt.current?.focus(); try { felt.current?.showPicker?.(); } catch { /* ikke støttet */ } } }, [apen]);
  const gyldig = (v: string) => v === '' || (/^\d{4}-\d{2}-\d{2}$/.test(v) && Number(v.slice(0, 4)) >= 2000 && Number(v.slice(0, 4)) < 2100);
  const send = (v: string) => { clearTimeout(tid.current); if (gyldig(v) && v !== (verdi || '')) lagre(v); };
  if (!lokal && !apen) return <button type="button" className="dato-tom" title="Legg inn dato" onClick={() => setApen(true)}>+ dato</button>;
  return (
    <span className="dato-felt">
      <input ref={felt} type="date" value={lokal} onChange={(e) => { const v = e.target.value; setLokal(v); clearTimeout(tid.current); tid.current = setTimeout(() => send(v), 900); }}
        onBlur={() => { send(lokal); setApen(false); }} />
      {lokal && <button type="button" className="fjern liten" title="Fjern dato" aria-label="Fjern dato" onClick={() => { setLokal(''); send(''); }}>×</button>}
    </span>
  );
}

function PitchRad({ s, k, neste, tilListen, visBehov }: { s: Selskap & { egenSektor?: string }; k: KundeInfo; neste?: string; tilListen?: () => void; visBehov?: boolean }) {
  const { lagre } = useKunder();
  const behov = visBehov ? oppfolgingsbehov(k) : null;
  const [kommentar, setKommentar] = useState('');
  useEffect(() => { setKommentar(k.kommentar || ''); }, [k.kommentar]);
  const sett = (felt: Parameters<typeof lagre>[1]['felt']) => lagre(s.nokkel, { felt });
  const siden = dagerSiden(k.sistKontakt);
  return (
    <tr>
      <td>
        <SelskapNavn s={s} liten />
        {s.egenSektor && <div className="dempet liten-tekst">{s.egenSektor}</div>}
        {behov && <div className={`signal ${behov.prio <= 2 ? 'oransje' : 'bla'} liten-tekst`}>{behov.tekst}</div>}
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
export function NewbizImport({ selskaper }: { selskaper: Selskap[] }) {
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

/** Import av pitchlisten (.xlsx) for WA Maritim og WA Kritisk infrastruktur: vinkel, merknad, status, ansvarlig og kontaktperson. */
export function PitchlisteImport({ selskaper }: { selskaper: Selskap[] }) {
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
          const alle = pitchlisteEndringer(await lesXlsx(await f.arrayBuffer(), /pitchliste/i), selskaper, iso(new Date()));
          // Bare selskaper som står i denne markedslisten. Et selskap skal bare finnes i ett av dashbordene,
          // så rader som ikke står her (for eksempel havner som er flyttet til kritisk infrastruktur), hoppes over.
          const endringer = alle.filter((x) => x.treff);
          const utenfor = alle.filter((x) => !x.treff).map((x) => x.felt.navn).filter(Boolean);
          let antall = 0;
          for (let i = 0; i < endringer.length; i += 400) antall += await importer(endringer.slice(i, i + 400).map(({ treff, ...x }) => x));
          setMelding(`Importerte ${antall} selskaper fra pitchlisten. Felt som allerede var fylt ut er ikke endret.${utenfor.length ? ` ${utenfor.length} rader står ikke i markedslisten her og ble hoppet over: ${utenfor.slice(0, 12).join(', ')}${utenfor.length > 12 ? ' …' : ''}. Legg dem til med «Legg til» om de skal med.` : ''}`);
        } catch (err) { setMelding(`Kunne ikke lese arket: ${(err as Error).message}`); }
        setJobber(false);
      }} />
      <button className="knapp knapp--stille" disabled={jobber} onClick={() => fil.current?.click()}>{jobber ? 'Importerer …' : 'Importer pitchlisten (.xlsx)'}</button>
      {melding && <p className="dempet liten-tekst">{melding}</p>}
    </div>
  );
}

/** Kunder → Pitch: hvem hos WA følger opp hvilket selskap, og hvor langt det har kommet. */
type PitchFilter = 'selskaper' | 'aktive' | 'alle' | KundeStatus | 'kontaktes' | 'tilbud' | 'oppfolging';
/** Kunder → Pitch (maritim og kritisk). I WA Helse er dette «Salgsoppfølging» (salg): bare selskapene i aktivt salgsarbeid som standard. */
export function Pitch({ salg = false }: { salg?: boolean } = {}) {
  const { data: marked } = useLat<MarkedData>(api('marked'));
  const { data: kunder, lagre, feil } = useKunder();
  const [person, setPerson] = usePerson();
  const [filter, setFilter] = useState<PitchFilter>(salg ? 'aktive' : 'selskaper');
  const [sektor, setSektor] = useState('');
  const [status, setStatus] = useStatusFilter();
  const [sorter, setSorter] = useState<'fase' | 'kontakt' | 'navn'>('fase');
  const [nytt, setNytt] = useState('');
  const [panel, setPanel] = useState<{ navn: string; fra?: string } | null>(null);
  const idag = iso(new Date());
  const alle = useAlleSelskaper(marked, kunder);
  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;

  const neste = (k: KundeInfo) => (k.moter || []).find((m) => m.dato >= idag)?.dato;
  const iListen = alle.filter((s) => iPitch(kunder.kunder[s.nokkel])).map((s) => ({ s, k: kunder.kunder[s.nokkel] }));
  const erAktiv = (k: KundeInfo) => k.status !== 'tidligere' && k.fase !== 'ikke-na' && k.fase !== 'vent';
  const grunnlag = filter === 'selskaper' ? alle.map((s) => ({ s, k: kunder.kunder[s.nokkel] || ({} as KundeInfo) })) : iListen;
  const sektorer = [...marked.sektorer, { id: 'egen', navn: 'Egne selskaper og organisasjoner' }];
  const behovType = (k: KundeInfo) => oppfolgingsbehov(k, idag)?.type;
  const passerFilter = (k: KundeInfo) => filter === 'selskaper' || filter === 'alle' ? true
    : filter === 'aktive' ? erAktiv(k)
    : filter === 'kontaktes' ? erAktiv(k) && (k.fase === 'aktuell' || behovType(k) === 'ny' || behovType(k) === 'kontakt')
    : filter === 'tilbud' ? k.fase === 'tilbud'
    : filter === 'oppfolging' ? !!oppfolgingsbehov(k, idag)
    : k.status === filter;
  const rader = grunnlag.filter(({ s, k }) => passerFilter(k) && (!salg || statusPasser(status, k))
      && gjelder(person, k.ansvarlig) && (!sektor || s.sektor === sektor))
    .sort((a, b) => sorter === 'navn' ? a.s.navn.localeCompare(b.s.navn, 'nb')
      : sorter === 'kontakt' ? (a.k.sistKontakt || '0').localeCompare(b.k.sistKontakt || '0')
      : (a.k.fase ? FASER.indexOf(a.k.fase) : 99) - (b.k.fase ? FASER.indexOf(b.k.fase) : 99) || a.s.navn.localeCompare(b.s.navn, 'nb'));
  const aktive = iListen.filter(({ k }) => erAktiv(k) && k.fase !== 'vunnet' && gjelder(person, k.ansvarlig));
  const perPerson = team().map((p) => ({ p, antall: iListen.filter(({ k }) => erAktiv(k) && finnTeam(k.ansvarlig)?.id === p.id).length }));
  const leggTil = async (valgtNokkel?: string) => {
    const t = nytt.trim();
    const s = valgtNokkel ? alle.find((x) => x.nokkel === valgtNokkel) : alle.find((x) => x.navn.toLowerCase() === t.toLowerCase()) || finnSelskap(t, alle);
    if (!s && !t) return;
    // Ikke i listen: finn det i Brønnøysund og legg det inn i markedslisten
    // Helse: finn det i Brønnøysund og legg det inn i markedslisten. De andre dashbordene: eget selskap i Pitch.
    if (!s && S().id !== 'helse') { if (await lagre(egenNokkel(t), { felt: { status: 'prospekt', fase: 'aktuell', navn: t } })) setNytt(''); return; }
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
        {salg ? (
          <Segment etikett="Vis" verdi={filter} sett={setFilter} valg={[
            { id: 'aktive', navn: `Aktive (${iListen.filter(({ k }) => erAktiv(k) && gjelder(person, k.ansvarlig)).length})` },
            { id: 'oppfolging', navn: `Trenger oppfølging (${iListen.filter(({ k }) => oppfolgingsbehov(k, idag) && gjelder(person, k.ansvarlig)).length})` },
            { id: 'kontaktes', navn: 'Skal kontaktes' },
            { id: 'tilbud', navn: `Tilbud sendt (${iListen.filter(({ k }) => k.fase === 'tilbud' && gjelder(person, k.ansvarlig)).length})` },
            { id: 'alle', navn: 'Alle i oppfølging' }, { id: 'selskaper', navn: 'Alle selskaper' },
          ]} />
        ) : <Segment etikett="Vis" verdi={filter} sett={setFilter} valg={[{ id: 'selskaper', navn: 'Alle selskaper' }, { id: 'alle', navn: 'I pitch' }, { id: 'aktive', navn: 'Aktive' }, { id: 'kunde', navn: 'Kunder' }, { id: 'prospekt', navn: 'Prospekter' }]} />}
        {salg && <StatusVelger verdi={status} sett={setStatus} />}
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
        <Stat tall={aktive.length} etikett={salg ? 'i aktiv oppfølging' : 'aktive pitcher'} />
        <Stat tall={aktive.filter(({ k }) => k.fase === 'mote' || k.fase === 'avholdt' || k.fase === 'tilbud' || (k.avtaltMote && k.avtaltMote >= idag) || neste(k)).length} etikett="med møte eller tilbud" />
        <Stat tall={aktive.filter(({ k }) => !k.sistKontakt || (dagerSiden(k.sistKontakt) ?? 0) > 60).length} etikett="ikke kontaktet siste 60 dager" />
        <Stat tall={aktive.filter(({ k }) => !k.ansvarlig).length} etikett="uten ansvarlig" />
        {salg && <Stat tall={aktive.filter(({ k }) => k.fase === 'tilbud').length} etikett="tilbud sendt" hint={`${aktive.filter(({ k }) => oppfolgingsbehov(k, idag)?.type === 'tilbud').length} uten kontakt siste 14 dager`} />}
      </div>
      <div className="team-oversikt">
        {perPerson.map(({ p, antall }) => (
          <button key={p.id} className={`team-kort${person === p.navn ? ' valgt' : ''}`} onClick={() => setPerson(person === p.navn ? '' : p.navn)}>
            <img src={`/team/${p.id}.jpg`} alt="" width={44} height={44} />
            <span><b>{p.navn}</b><span className="dempet liten-tekst">{antall} aktive</span></span>
          </button>
        ))}
      </div>
      <Seksjon tittel={`${filter === 'selskaper' ? 'Alle selskaper' : salg ? 'Salgsoppfølging' : 'Pitch'} (${rader.length})`} hoyre={salg ? <KildeMerke /> : undefined}>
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
            {S().id === 'helse' && <button type="button" className="knapp knapp--stille" onClick={() => setPanel({ navn: nytt.trim() })}>+ Nytt selskap (ikke i listen)</button>}
          </div>
          {S().id === 'helse' ? <NewbizImport selskaper={marked.selskaper} /> : <PitchlisteImport selskaper={marked.selskaper} />}
        </div>
        {panel && <NyttSelskap key={panel.navn + (panel.fra || '')} start={panel.navn} fra={panel.fra} sektorer={marked.sektorer} lukk={() => setPanel(null)} />}
        {feil && <p className="feilmelding">{feil}</p>}
        {rader.length === 0 ? <p className="tomt">{iListen.length ? 'Ingen treff med dette filteret.' : `Ingen selskaper ennå. Legg til et selskap eller importer ${S().id === 'helse' ? 'newbiz-arket' : 'pitchlisten'}.`}</p> : (
          <div className="pitch-rull">
            <table className="tabell bred pitch">
              <thead><tr><th>Selskap</th><th>Status</th><th>Fase</th><th>Ansvarlig hos WA</th><th>Siste kontakt</th><th>Avtalt møte</th><th>Kommentar</th><th aria-label="Fjern" /></tr></thead>
              {sektorer.map((sek) => {
                const i = rader.filter(({ s }) => s.sektor === sek.id);
                return i.length > 0 && (
                  <tbody key={sek.id}>
                    <tr className="pitch-gruppe"><th colSpan={8}>{sek.navn} <span className="dempet">({i.length})</span></th></tr>
                    {i.map(({ s, k }) => <PitchRad key={s.nokkel} s={s} k={k} neste={neste(k)} visBehov={salg} tilListen={s.sektor === 'egen' ? () => setPanel({ navn: s.navn, fra: s.nokkel }) : undefined} />)}
                  </tbody>
                );
              })}
            </table>
          </div>
        )}
        <p className="dempet liten-tekst">Endringer lagres med en gang og deles med teamet. {S().id === 'helse' ? 'Selskaper som ikke står i markedslisten finner du i Brønnøysund med «Nytt selskap», og de legges da inn i markedslisten for hele teamet.' : 'Selskaper som ikke står i markedslisten legges inn som egne selskaper når du skriver navnet og trykker «Legg til».'} Møter med tid og sted legges inn under «Møter»{salg ? ', og de vises her og i selskapsprofilen' : ''}.</p>
      </Seksjon>
    </>
  );
}

