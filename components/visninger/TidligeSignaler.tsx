'use client';
// Tidlige signaler for WA Maritim: postjournaler, utredninger, direktoratenes høringer og regelverk, EU, IMO og internasjonale fagmedier.
// Dataene hentes av GitHub Actions (scripts/lib/tidlige-signaler.mjs). Ingen KI.
import { useMemo } from 'react';
import { Segment, Stat } from '../felles';
import { Metode } from '../Metode';
import { useLat } from './Innspill';
import { useHusk } from '../husk';
import { datoKort } from '@/lib/analyse';
import { helSetning } from '@/lib/tekst';
import { api } from '@/lib/sektor';

interface Signal {
  id: string; kilde: string; kildeNavn: string; nivaa: string; gruppe: string; fase: number; signaltype?: string;
  tittel: string; utdrag?: string; url: string; dato: string; forstSett?: string; frist?: string; euFase?: string; etat?: string; antall?: number;
}
interface Kilde { id: string; navn: string; nivaa: string; antall: number; feil?: string }
interface SignalData { oppdatert: string; kilder: Kilde[]; signaler: Signal[] }

const FASE: Record<number, string> = { 1: 'Før høring', 2: 'Høring og forslag', 3: 'Vedtatt', 4: 'Omtale' };
const NIVAA = ['Norge', 'EU', 'IMO', 'Internasjonalt'] as const;
const idag = () => new Date(Date.now() + 36e5).toISOString().slice(0, 10);
const dagerTil = (d: string) => Math.round((new Date(d.slice(0, 10) + 'T12:00').getTime() - Date.now()) / 864e5);
const nar = (s: Signal) => s.dato || s.forstSett || '';

export function TidligeSignaler() {
  const { data, feil } = useLat<SignalData>(api('signaler'));
  const [nivaa, setNivaa] = useHusk<string>('signaler.nivaa', 'alle');
  const [fase, setFase] = useHusk<string>('signaler.fase', 'tidlig');
  const [gruppe, setGruppe] = useHusk('signaler.gruppe', '');
  const [periode, setPeriode] = useHusk<string>('signaler.periode', '30');
  const [q, setQ] = useHusk('signaler.q', '');

  const alle = data?.signaler || [];
  const d0 = idag();
  const grupper = useMemo(() => [...new Set(alle.map((s) => s.gruppe))].sort(), [alle]);
  const apneHoringer = useMemo(() => alle.filter((s) => s.frist && s.frist >= d0).sort((a, b) => a.frist!.localeCompare(b.frist!)), [alle, d0]);
  const fra = periode === 'alle' ? '' : new Date(Date.now() - Number(periode) * 864e5).toISOString().slice(0, 10);
  const liste = alle.filter((s) => (nivaa === 'alle' || s.nivaa === nivaa)
    && (fase === 'alle' || (fase === 'tidlig' ? s.fase <= 2 : String(s.fase) === fase))
    && (!gruppe || s.gruppe === gruppe)
    && (!fra || !nar(s) || nar(s).slice(0, 10) >= fra)
    && (!q || `${s.tittel} ${s.utdrag || ''} ${s.kildeNavn} ${s.etat || ''}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => nar(b).localeCompare(nar(a)));

  if (feil) return <p className="feilmelding">Kunne ikke laste signalene.</p>;
  if (!data) return <p className="laster"><span className="spinner" /> Laster …</p>;
  const siste7 = new Date(Date.now() - 7 * 864e5).toISOString().slice(0, 10);
  const nye = alle.filter((s) => nar(s).slice(0, 10) >= siste7);
  const feilKilder = data.kilder.filter((k) => k.feil);

  return (
    <>
      <div className="stats kompakt">
        <Stat tall={nye.filter((s) => s.fase <= 2).length} etikett="tidlige signaler siste 7 dager" hint="før høring, høringer og forslag" onClick={() => { setFase('tidlig'); setPeriode('7'); }} />
        <Stat tall={apneHoringer.length} etikett="åpne EU-høringer" />
        <Stat tall={nye.filter((s) => s.nivaa !== 'Norge').length} etikett="internasjonale saker siste 7 dager" onClick={() => { setNivaa('EU'); setFase('alle'); setPeriode('7'); }} />
      </div>

      {apneHoringer.length > 0 && (
        <section className="utvalg-panel">
          <div className="utvalg-hode"><h3>Åpne høringer med frist</h3></div>
          <ul className="elementer">
            {apneHoringer.slice(0, 8).map((s) => (
              <li key={s.id} className="element">
                <div className="element-meta">
                  <span className="type">{s.nivaa}</span>
                  <span className={`anbud-frist${dagerTil(s.frist!) <= 14 ? ' snart' : ''}`}>Frist {datoKort(s.frist!)} (om {dagerTil(s.frist!)} d.)</span>
                </div>
                <div>
                  <h3 className="element-tittel"><a href={s.url} target="_blank" rel="noreferrer">{s.tittel} ↗</a></h3>
                  <p className="liten-tekst dempet">{s.kildeNavn}{s.euFase ? ` · ${s.euFase}` : ''}</p>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <div className="lokale-filtre">
        <Segment etikett="Nivå" verdi={nivaa} sett={setNivaa} valg={[{ id: 'alle', navn: 'Alle' }, ...NIVAA.map((n) => ({ id: n, navn: n }))]} />
        <Segment etikett="Fase" verdi={fase} sett={setFase} valg={[{ id: 'tidlig', navn: 'Tidlig' }, { id: '3', navn: 'Vedtatt' }, { id: '4', navn: 'Omtale' }, { id: 'alle', navn: 'Alle' }]} />
        <Segment etikett="Periode" verdi={periode} sett={setPeriode} valg={[{ id: '7', navn: '7 dager' }, { id: '30', navn: '30 dager' }, { id: '90', navn: '90 dager' }, { id: 'alle', navn: 'Alt' }]} />
        <label className="velger">
          <span className="eyebrow">Kilde</span>
          <select value={gruppe} onChange={(e) => setGruppe(e.target.value)}>
            <option value="">Alle kilder</option>
            {grupper.map((g) => <option key={g} value={g}>{g}</option>)}
          </select>
        </label>
        <input className="sokefelt" type="search" placeholder="Søk i tittel, kilde eller etat" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Søk i signalene" />
      </div>

      {liste.length === 0 ? <p className="tomt">Ingen signaler med dette utvalget.</p> : (
        <ul className="elementer">
          {liste.slice(0, 200).map((s) => (
            <li key={s.id} className="element">
              <div className="element-meta">
                <span className="type">{s.signaltype || s.gruppe}</span>
                {s.dato ? <span>{datoKort(s.dato)}</span> : s.forstSett ? <span title="Kilden oppgir ikke dato">Sett første gang {datoKort(s.forstSett)}</span> : null}
                {s.frist && <span className={`anbud-frist${s.frist >= d0 && dagerTil(s.frist) <= 14 ? ' snart' : ''}`}>Frist {datoKort(s.frist)}</span>}
              </div>
              <div>
                <h3 className="element-tittel"><a href={s.url} target="_blank" rel="noreferrer">{s.tittel} ↗</a></h3>
                <p className="liten-tekst"><b>{s.etat || s.kildeNavn}</b>{s.etat ? ` · ${s.kildeNavn}` : ''}{s.antall && s.antall > 1 ? ` · ${s.antall} journalposter` : ''}</p>
                {s.utdrag && <p className="liten-tekst dempet">{helSetning(s.utdrag, 260)}</p>}
                <div className="element-merker">
                  <span className="stikkord">{s.nivaa}</span>
                  <span className="stikkord">{FASE[s.fase]}</span>
                  {s.euFase && <span className="stikkord">{s.euFase}</span>}
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
      {liste.length > 200 && <p className="dempet liten-tekst">Viser de 200 nyeste av {liste.length}. Snevre inn med filtrene.</p>}

      <Metode tittel="Kilder og metode">
        <p>Oppdatert {datoKort(data.oppdatert)}. Hentes to ganger i døgnet uten KI. Fasen sier hvor tidlig i prosessen kilden normalt ligger: postjournaler, utredninger, planlagte EU-initiativer og forskningsråd kommer før høring; høringer og forslag deretter; Lovdata og EUR-Lex viser vedtatt regelverk; fagmediene viser omtale.</p>
        <p>eInnsyn søkes etter maritime ord i dokumenttitler hos statlige virksomheter, med kommuner og svar på stortingsspørsmål holdt utenfor. Lovdata, EUR-Lex og KUDOS for brede aktører filtreres på maritime ord. Kilder uten dato (IMO, Sjøfartsdirektoratets nyheter) får datoen da saken ble sett første gang.</p>
        <table className="tabell liten-tekst">
          <thead><tr><th>Kilde</th><th>Nivå</th><th>Saker</th></tr></thead>
          <tbody>{data.kilder.map((k) => <tr key={k.id}><td>{k.navn}</td><td>{k.nivaa}</td><td>{k.feil ? <span className="feilmelding">Feilet ved siste henting</span> : k.antall}</td></tr>)}</tbody>
        </table>
        {feilKilder.length > 0 && <p>{feilKilder.length} kilde{feilKilder.length > 1 ? 'r' : ''} feilet ved siste henting. Tidligere saker fra dem beholdes.</p>}
      </Metode>
    </>
  );
}
