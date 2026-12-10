'use client';
// Kunder og salg › Salgsoppfølging (WA Helse, WA Maritim og WA Kritisk infrastruktur): inngangen til kunde- og salgsarbeidet.
// Bygger på de eksisterende kundedataene (status, fase, ansvarlig, siste kontakt, møter, neste steg).
import { S, api } from '@/lib/sektor';
import { useEffect, useMemo, useState } from 'react';
import { Seksjon, Segment, Stat } from '../../felles';
import { useLat } from '../Innspill';
import { useAlleSelskaper } from '../NyttSelskap';
import { DatoFelt, NewbizImport, PitchlisteImport, Avatar } from '../KundeKontakter';
import { Sikkerhetskopi } from '../KunderOgSalg';
import { useKunder, iso, IkkeAktivert, STATUS_NAVN, STATUS_FARGE, KildeMerke } from '../kunder';
import { datoKort } from '@/lib/analyse';
import { team, finnTeam } from '@/lib/team';
import type { KundeInfo, KundeStatus, MarkedData, PitchFase, Selskap } from '@/lib/types';
import {
  useMeg, registrer, apneProfil, iOppfolging, nesteMote, sisteKontakt, oppgave, faseNavn, faseValg, FASE_FARGE, STATUSER,
  OPPGAVE_NAVN, OPPGAVE_FARGE, type Oppgave,
} from './felles';
import { HvemErDu } from './Registrering';

type Hurtig = 'mine' | 'team' | 'oppfolging' | 'kontaktes' | 'tilbud';
type Rad = { s: Selskap & { egenSektor?: string }; k: KundeInfo; o: Oppgave | null };
const aktiv = (k: KundeInfo) => k.status !== 'tidligere' && k.fase !== 'ikke-na';

/** Selskapsnavn med logo som åpner den felles selskapsprofilen. */
export function Firma({ s, liten }: { s: Selskap; liten?: boolean }) {
  return (
    <span className={`selskap-navn firmanavn${liten ? ' liten' : ''}`}>
      {s.logo ? <img className="logo" src={s.logo} alt="" width={liten ? 18 : 28} height={liten ? 18 : 28} /> : <span className="logo tom">{s.navn.slice(0, 2)}</span>}
      <a className="navnlenke" href={`#kunder/profil/${encodeURIComponent(s.nokkel)}`}>{s.navn}</a>
    </span>
  );
}

/** Ansvarlig rådgiver: bilde og navn. Klikk på navnet for å bytte. */
export function AnsvarligVelger({ verdi, sett }: { verdi?: string; sett: (v: string) => void }) {
  const p = finnTeam(verdi);
  return (
    <label className="ansvarlig-velger" title="Klikk for å endre ansvarlig">
      {verdi ? <Avatar navn={verdi} str={24} /> : <span className="avatar tom" style={{ width: 24, height: 24, fontSize: 10 }}>?</span>}
      <select value={p?.navn || verdi || ''} onChange={(e) => sett(e.target.value)} aria-label="Ansvarlig rådgiver">
        <option value="">Ingen ansvarlig</option>
        {team().map((x) => <option key={x.id} value={x.navn}>{x.navn}</option>)}
        {verdi && !p && <option value={verdi}>{verdi}</option>}
      </select>
    </label>
  );
}

/** Neste steg med dato for neste oppfølging. Eldre kommentarer vises under, så ingenting forsvinner. */
export function NesteSteg({ nokkel, k, kompakt }: { nokkel: string; k: KundeInfo; kompakt?: boolean }) {
  const { lagre } = useKunder();
  const [t, setT] = useState(k.nesteSteg || '');
  useEffect(() => { setT(k.nesteSteg || ''); }, [k.nesteSteg]);
  const idag = iso(new Date());
  return (
    <div className={`neste-steg${kompakt ? ' kompakt' : ''}`}>
      <input value={t} placeholder="Neste steg …" onChange={(e) => setT(e.target.value)} onBlur={() => t.trim() !== (k.nesteSteg || '') && lagre(nokkel, { felt: { nesteSteg: t.trim() } })}
        onKeyDown={(e) => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }} aria-label="Neste steg" />
      <span className={`neste-dato${k.nesteDato && k.nesteDato <= idag ? ' forfalt' : ''}`}>
        <DatoFelt verdi={k.nesteDato} lagre={(v) => lagre(nokkel, { felt: { nesteDato: v } })} />
        {!k.nesteDato && [['+1 uke', 7], ['+2 uker', 14]].map(([n, d]) => <button key={n} type="button" className="lenkeknapp liten" onClick={() => lagre(nokkel, { felt: { nesteDato: iso(new Date(Date.now() + (d as number) * 864e5)) } })}>{n}</button>)}
      </span>
      {k.kommentar && k.kommentar !== k.nesteSteg && (
        <div className="tidligere-kommentar">
          <span className="eyebrow">Kommentar{k.kommentarAv ? ` fra ${k.kommentarAv}` : ''}{k.kommentarDato ? ` · ${new Date(k.kommentarDato).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', year: 'numeric' })}` : ''}</span>
          <p>{k.kommentar}</p>
          {!k.kommentarDato && <span className="dempet liten-tekst">Lagret før dato ble registrert</span>}
        </div>
      )}
    </div>
  );
}

export function Salgsoppfolging() {
  const { data: marked } = useLat<MarkedData>(api('marked'));
  const { data: kunder, lagre, feil } = useKunder();
  const alle = useAlleSelskaper(marked, kunder);
  const [meg] = useMeg();
  const [hurtig, setHurtig] = useState<Hurtig | ''>('');
  const [sok, setSok] = useState('');
  const [flere, setFlere] = useState(false);
  const [sektor, setSektor] = useState('');
  const [status, setStatus] = useState<KundeStatus | '' | 'alle'>('');
  const [ansvarlig, setAnsvarlig] = useState('');
  const [visAvsluttet, setVisAvsluttet] = useState(false);
  const [sorter, setSorter] = useState<'prio' | 'fase' | 'kontakt' | 'navn'>('prio');
  const [antOppg, setAntOppg] = useState(5);
  const [antall, setAntall] = useState(40);
  const idag = iso(new Date());
  const valgt = hurtig || (meg ? 'mine' : 'team');

  const rader: Rad[] = useMemo(() => alle.filter((s) => iOppfolging(kunder?.kunder[s.nokkel]))
    .map((s) => { const k = kunder!.kunder[s.nokkel]; return { s, k, o: oppgave(k, idag) }; }), [alle, kunder, idag]);
  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;

  const mine = (k: KundeInfo) => !!meg && finnTeam(k.ansvarlig)?.id === meg.id;
  const sektorer = [...marked.sektorer, { id: 'egen', navn: 'Egne selskaper og organisasjoner' }];
  const q = sok.trim().toLowerCase();
  const filtrer = (r: Rad) => (!sektor || r.s.sektor === sektor)
    && (status === 'alle' || (status ? r.k.status === status : visAvsluttet || aktiv(r.k)))
    && (!ansvarlig || (ansvarlig === 'uten' ? !r.k.ansvarlig : finnTeam(r.k.ansvarlig)?.navn === ansvarlig || r.k.ansvarlig === ansvarlig))
    && (!q || [r.s.navn, r.k.nesteSteg, r.k.kommentar].some((t) => t?.toLowerCase().includes(q)));
  const hurtigTest: Record<Hurtig, (r: Rad) => boolean> = {
    mine: (r) => mine(r.k), team: () => true, oppfolging: (r) => !!r.o,
    kontaktes: (r) => r.k.fase === 'aktuell' || r.o?.type === 'kontakt', tilbud: (r) => r.k.fase === 'tilbud',
  };
  const grunn = rader.filter(filtrer);
  const liste = grunn.filter(hurtigTest[valgt])
    .sort((a, b) => sorter === 'navn' ? a.s.navn.localeCompare(b.s.navn, 'nb')
      : sorter === 'kontakt' ? (sisteKontakt(a.k) || '0').localeCompare(sisteKontakt(b.k) || '0')
      : sorter === 'fase' ? faseRang(a.k.fase) - faseRang(b.k.fase) || a.s.navn.localeCompare(b.s.navn, 'nb')
      : (a.o?.prio ?? 9) - (b.o?.prio ?? 9) || faseRang(a.k.fase) - faseRang(b.k.fase) || a.s.navn.localeCompare(b.s.navn, 'nb'));
  // Nøkkeltallene følger «Mine selskaper» / «Hele teamet» og filtrene, men ikke hurtigvalgene for oppgaver
  const grunnlag = grunn.filter((r) => (valgt === 'mine' ? mine(r.k) : true));
  const oppgaver = grunnlag.filter((r) => r.o).sort((a, b) => a.o!.prio - b.o!.prio || (a.k.nesteDato || '9').localeCompare(b.k.nesteDato || '9'));
  const moter = grunnlag.filter((r) => nesteMote(r.k, idag));
  const tilbud = grunnlag.filter((r) => r.k.fase === 'tilbud');
  const hvem = valgt === 'mine' && meg ? `${meg.navn}s selskaper` : 'hele teamet';
  const valg: { id: Hurtig; navn: string }[] = [
    ...(meg ? [{ id: 'mine' as const, navn: `Mine selskaper (${grunn.filter((r) => mine(r.k)).length})` }] : []),
    { id: 'team', navn: `Hele teamet (${grunn.length})` },
    { id: 'oppfolging', navn: `Trenger oppfølging (${grunn.filter((r) => r.o).length})` },
    { id: 'kontaktes', navn: 'Skal kontaktes' },
    { id: 'tilbud', navn: `Tilbud sendt (${grunn.filter((r) => r.k.fase === 'tilbud').length})` },
  ];
  const aktiveFiltre = [sektor, status, ansvarlig, visAvsluttet].filter(Boolean).length;

  return (
    <>
      <div className="handlingsrad">
        <Segment etikett="Vis" verdi={valgt} sett={(v) => { setHurtig(v); setAntall(40); }} valg={valg} />
        <button className="knapp" onClick={() => registrer('prospekt')}>+ Legg til prospekt</button>
      </div>
      {!meg && <div className="hvem-boks"><HvemErDu /><p className="dempet liten-tekst">Velg deg selv for å se «Mine selskaper» og få deg forhåndsvalgt når du registrerer.</p></div>}
      <div className="filterrad-kompakt">
        <input className="sokefelt" type="search" placeholder="Søk i selskap eller neste steg …" value={sok} onChange={(e) => setSok(e.target.value)} />
        <button className={`knapp knapp--stille${flere ? ' aktiv' : ''}`} aria-expanded={flere} onClick={() => setFlere(!flere)}>{flere ? 'Skjul filtre' : `Flere filtre${aktiveFiltre ? ` (${aktiveFiltre})` : ''}`}</button>
        {aktiveFiltre > 0 && <button className="knapp knapp--stille" onClick={() => { setSektor(''); setStatus(''); setAnsvarlig(''); setVisAvsluttet(false); }}>Nullstill</button>}
      </div>
      {flere && (
        <div className="filterrad-kompakt">
          <label className="velger"><span className="eyebrow">Sektor</span>
            <select value={sektor} onChange={(e) => setSektor(e.target.value)}>
              <option value="">Alle sektorer</option>
              {sektorer.map((x) => { const n = rader.filter((r) => r.s.sektor === x.id).length; return n > 0 && <option key={x.id} value={x.id}>{x.navn} ({n})</option>; })}
            </select>
          </label>
          <label className="velger"><span className="eyebrow">Kundestatus</span>
            <select value={status} onChange={(e) => setStatus(e.target.value as KundeStatus | '' | 'alle')}>
              <option value="">Kunder og prospekter i aktivt salg</option>
              <option value="kunde">Kunder</option><option value="prospekt">Prospekter</option><option value="tidligere">Tidligere kunder</option><option value="alle">Alle i oppfølgingen</option>
            </select>
          </label>
          <label className="velger"><span className="eyebrow">Ansvarlig rådgiver</span>
            <select value={ansvarlig} onChange={(e) => setAnsvarlig(e.target.value)}>
              <option value="">Alle</option><option value="uten">Uten ansvarlig</option>
              {team().map((p) => <option key={p.id} value={p.navn}>{p.navn}</option>)}
            </select>
          </label>
          <label className="velger"><span className="eyebrow">Sorter</span>
            <select value={sorter} onChange={(e) => setSorter(e.target.value as typeof sorter)}>
              <option value="prio">Det som haster først</option><option value="fase">Fase</option><option value="kontakt">Lengst siden kontakt</option><option value="navn">Selskap</option>
            </select>
          </label>
          <label className="bryter"><input type="checkbox" checked={visAvsluttet} onChange={(e) => setVisAvsluttet(e.target.checked)} /> Vis avslag og tidligere kunder</label>
        </div>
      )}

      <div className="stats kompakt">
        <Stat tall={grunnlag.length} etikett="selskaper i oppfølging" hint={hvem} onClick={() => setHurtig(meg && valgt === 'mine' ? 'mine' : 'team')} />
        <Stat tall={moter.length} etikett="med avtalt møte" hint="se alle møter" onClick={() => { location.hash = 'kunder/moter'; }} />
        <Stat tall={oppgaver.length} etikett="trenger oppfølging" hint={`${oppgaver.filter((r) => r.o!.prio <= 2).length} haster`} onClick={() => setHurtig('oppfolging')} />
        <Stat tall={tilbud.length} etikett="tilbud sendt" onClick={() => setHurtig('tilbud')} />
      </div>

      {oppgaver.length > 0 && valgt !== 'oppfolging' && (
        <section className="oppgaver" aria-label="Trenger oppfølging">
          <div className="oppgaver-hode"><h3>Trenger oppfølging</h3><span className="dempet liten-tekst">{hvem}</span></div>
          <ul>
            {oppgaver.slice(0, antOppg).map(({ s, k, o }) => (
              <li key={s.nokkel}>
                <span className="besl-merke" style={{ ['--bf' as string]: OPPGAVE_FARGE[o!.type] }}>{OPPGAVE_NAVN[o!.type]}</span>
                <span className="oppgave-tekst"><Firma s={s} liten /> <span className="liten-tekst">{o!.tekst}</span></span>
                <span className="oppgave-handling">
                  {k.ansvarlig && <Avatar navn={k.ansvarlig} str={20} />}
                  {o!.type === 'etter-mote' ? <button className="lenkeknapp" onClick={() => apneProfil(s.nokkel)}>Registrer neste steg</button>
                    : <button className="lenkeknapp" onClick={() => registrer('mote', { nokkel: s.nokkel })}>Registrer kontakt</button>}
                </span>
              </li>
            ))}
          </ul>
          {oppgaver.length > antOppg && <button className="lenkeknapp" onClick={() => setAntOppg(antOppg + 15)}>Vis {Math.min(15, oppgaver.length - antOppg)} til</button>}
        </section>
      )}

      <Seksjon tittel={`${valg.find((v) => v.id === valgt)?.navn.replace(/ \(\d+\)$/, '')} (${liste.length})`} hoyre={<KildeMerke />}>
        {feil && <p className="feilmelding">{feil}</p>}
        {liste.length === 0 ? (
          <div className="tom-handling">
            <p className="tomt">{valgt === 'mine' ? 'Du står ikke som ansvarlig for noen selskaper i aktivt salg ennå.' : 'Ingen selskaper med dette utvalget.'}</p>
            <button className="knapp knapp--stille" onClick={() => registrer('prospekt')}>+ Legg til prospekt</button>
          </div>
        ) : (
          <div className="pitch-rull">
            <table className="tabell bred salgstabell">
              <thead><tr><th>Selskap</th><th>Status</th><th>Fase</th><th>Ansvarlig</th><th>Siste kontakt</th><th>Neste steg</th></tr></thead>
              <tbody>
                {liste.slice(0, antall).map(({ s, k, o }) => {
                  const sist = sisteKontakt(k, idag);
                  const mote = nesteMote(k, idag);
                  return (
                    <tr key={s.nokkel}>
                      <td>
                        <Firma s={s} liten />
                        {o && <div className="liten-tekst" style={{ color: OPPGAVE_FARGE[o.type] }}>{o.tekst}</div>}
                        {mote && <div className="dempet liten-tekst">Møte {datoKort(mote)}</div>}
                      </td>
                      <td>
                        <select className="celle-valg" value={k.status || ''} onChange={(e) => lagre(s.nokkel, { felt: { status: e.target.value as KundeStatus | '' } })} style={k.status ? { color: STATUS_FARGE[k.status] } : undefined} aria-label="Kundestatus">
                          {STATUSER.map((x) => <option key={x.id} value={x.id}>{x.id ? STATUS_NAVN[x.id] : x.navn}</option>)}
                        </select>
                      </td>
                      <td>
                        <select className="celle-valg" value={k.fase || ''} onChange={(e) => lagre(s.nokkel, { felt: { fase: e.target.value as PitchFase | '' } })} style={k.fase ? { color: FASE_FARGE[k.fase] } : undefined} aria-label="Salgsfase">
                          <option value="">Ikke satt</option>
                          {faseValg(k.fase).map((x) => <option key={x} value={x}>{faseNavn(x)}</option>)}
                        </select>
                      </td>
                      <td><AnsvarligVelger verdi={k.ansvarlig} sett={(v) => lagre(s.nokkel, { felt: { ansvarlig: v } })} /></td>
                      <td className="dato-celle">{sist ? datoKort(sist) : <span className="dempet">Ingen</span>}</td>
                      <td><NesteSteg nokkel={s.nokkel} k={k} kompakt /></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        {liste.length > antall && <button className="knapp knapp--stille" onClick={() => setAntall(antall + 60)}>Vis flere ({liste.length - antall} til)</button>}
        <p className="dempet liten-tekst">Endringer lagres med en gang og deles med teamet. Siste kontakt er siste registrerte kontakt eller avholdte møte. Klikk på et selskap for profilen med møter, kontaktpersoner og notater. Kundestatus og salgsfase settes hver for seg, og den ene endrer aldri den andre.</p>
        <details className="sekundaer">
          <summary>{S().id === 'helse' ? 'Import og sikkerhetskopi' : 'Import'}</summary>
          {S().id === 'helse' ? <><NewbizImport selskaper={marked.selskaper} /><Sikkerhetskopi /></> : <PitchlisteImport selskaper={marked.selskaper} />}
        </details>
      </Seksjon>
    </>
  );
}
const RANG: PitchFase[] = ['tilbud', 'avholdt', 'mote', 'kontaktet', 'aktuell', 'vunnet', 'vent', 'ikke-na'];
const faseRang = (f?: PitchFase) => (f ? RANG.indexOf(f) : 99);
