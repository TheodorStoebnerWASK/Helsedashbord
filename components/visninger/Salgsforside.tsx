'use client';
// Oversikt (WA Helse, Maritim og Kritisk infrastruktur): forsiden er en salgsforside. Møter fremover og avholdte møter, hvem i teamet som har booket
// flest møter, og de aktive kundene med logo. Alt leses fra de samme kundedataene som «Kunder og salg» (ingen kopi).
import { useMemo, useState } from 'react';
import { Seksjon, Segment, Stat } from '../felles';
import { useLat } from './Innspill';
import { useAlleSelskaper } from './NyttSelskap';
import { Logo } from './Marked';
import { apneSelskap as apneCrm, apneKundekort } from './KundeOversikt';
import { S, api } from '@/lib/sektor';
import { registrer } from './ks/felles';

// WA Helse har selskapsprofil under Kunder og salg; de andre dashbordene åpner markedsprofilen
const apneSelskap = (n: string) => (S().id === 'helse' ? apneCrm(n) : apneKundekort(n));
import { useKunder, iso, ukedag, ukenummer, periodeGrenser, oppfolgingsbehov, iAktivProsess, IkkeAktivert, KildeMerke, STATUS_NAVN, STATUS_FARGE } from './kunder';
import { FASE_NAVN } from './KundeKontakter';
import { datoKort } from '@/lib/analyse';
import { team } from '@/lib/team';
import type { KundeMote, MarkedData, Selskap } from '@/lib/types';

type Periode = 'mnd' | 'kvartal' | 'aar' | 'alle';
const PERIODER: { id: Periode; navn: string }[] = [{ id: 'mnd', navn: 'Denne måneden' }, { id: 'kvartal', navn: 'Dette kvartalet' }, { id: 'aar', navn: 'I år' }, { id: 'alle', navn: 'Alle' }];
const periodeStart = (p: Periode, d = new Date()) =>
  p === 'mnd' ? iso(new Date(d.getFullYear(), d.getMonth(), 1)) : p === 'kvartal' ? iso(new Date(d.getFullYear(), Math.floor(d.getMonth() / 3) * 3, 1)) : p === 'aar' ? `${d.getFullYear()}-01-01` : '0000';

type Mote = KundeMote & { nokkel: string };
const ord = (t?: string) => (t || '').toLowerCase();

export function Salgsforside() {
  const { data: marked } = useLat<MarkedData>(api('marked'));
  const { data: kunder } = useKunder();
  const alle = useAlleSelskaper(marked, kunder);
  const [periode, setPeriode] = useState<Periode>('kvartal');
  // Alle tre dashbordene med Kunder og salg har snarveiene til registrering, Min oversikt og selskapsregisteret
  const helse = S().id !== 'pa';
  const [visAvholdte, setVisAvholdte] = useState(8);
  const [visKommende, setVisKommende] = useState(8);
  const idag = iso(new Date());

  const moter: Mote[] = useMemo(() => Object.entries(kunder?.kunder || {})
    .flatMap(([nokkel, k]) => (k.moter || []).map((m) => ({ ...m, nokkel })))
    .sort((a, b) => (a.dato + (a.tid || '')).localeCompare(b.dato + (b.tid || ''))), [kunder]);

  // Den som booket møtet er den som står som ansvarlig på møtet (ellers den som la det inn).
  // Deltakelse telles for seg: alle fra WA som var med, også den som booket.
  const t = team();
  const treff = (p: (typeof t)[number], f?: string) => ord(f).includes(p.navn.toLowerCase()) || ord(f).includes(p.fullt.toLowerCase());
  const booketAv = (m: Mote) => t.find((p) => treff(p, m.ansvarlig)) || (!m.ansvarlig ? t.find((p) => treff(p, m.av)) : undefined);
  const deltok = (m: Mote, p: (typeof t)[number]) => treff(p, m.deltakere) || treff(p, m.ansvarlig);

  if (!marked || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;
  const selskapAv = new Map<string, Selskap>(alle.map((s) => [s.nokkel, s]));
  const k = (n: string) => kunder.kunder[n];

  const [ukeFra, ukeTil] = periodeGrenser('uke');
  const kommende = moter.filter((m) => m.dato >= idag);
  const avholdte = moter.filter((m) => m.dato < idag).reverse();
  const denneUken = moter.filter((m) => m.dato >= ukeFra && m.dato <= ukeTil);
  const fra30 = iso(new Date(Date.now() - 30 * 86400000));
  const aktiveKunder = alle.filter((s) => k(s.nokkel)?.status === 'kunde')
    .sort((a, b) => (k(b.nokkel)?.sistKontakt || '').localeCompare(k(a.nokkel)?.sistKontakt || '') || a.navn.localeCompare(b.navn, 'nb'));
  const prospekter = alle.filter((s) => k(s.nokkel)?.status === 'prospekt' && iAktivProsess(k(s.nokkel)));
  const behov = alle.filter((s) => oppfolgingsbehov(k(s.nokkel), idag));
  const nesteMote = (n: string) => k(n)?.moter?.filter((m) => m.dato >= idag).sort((a, b) => a.dato.localeCompare(b.dato))[0];

  // Rangering
  const start = periodeStart(periode);
  const iPerioden = moter.filter((m) => m.dato >= start);
  const rangering = t.map((p) => {
    const booket = iPerioden.filter((m) => booketAv(m)?.id === p.id);
    const deltatt = iPerioden.filter((m) => m.dato < idag && deltok(m, p)).length;
    return { p, totalt: booket.length, kommende: booket.filter((m) => m.dato >= idag).length, avholdt: booket.filter((m) => m.dato < idag).length, deltatt };
  }).sort((a, b) => b.totalt - a.totalt || b.kommende - a.kommende || b.deltatt - a.deltatt || a.p.navn.localeCompare(b.p.navn, 'nb'));
  const topp = Math.max(1, ...rangering.map((r) => r.totalt));

  const MoteListe = ({ liste, tomt }: { liste: Mote[]; tomt: string }) => liste.length === 0 ? <p className="tomt">{tomt}</p> : (
    <ul className="forside-moter">
      {liste.map((m) => {
        const s = selskapAv.get(m.nokkel);
        return (
          <li key={m.nokkel + m.id}>
            <span className="mote-tid">{ukedag(m.dato)} {datoKort(m.dato).replace(/ \d{4}$/, '')}{m.dato.slice(0, 4) !== String(new Date().getFullYear()) ? ` ${m.dato.slice(0, 4)}` : ''}{m.tid ? `, kl. ${m.tid}` : ''}</span>
            {s && <Logo s={s} str={28} />}
            <span className="forside-mote-tekst">
              <button className="navnlenke" onClick={() => apneSelskap(m.nokkel)}><b>{s?.navn || k(m.nokkel)?.navn || m.nokkel}</b></button>
              <span className="dempet liten-tekst">{[m.tema, m.sted, m.deltakere].filter(Boolean).join(' · ')}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );

  return (
    <>
      <div className="stats salg-stats">
        <Stat tall={denneUken.length} etikett="møter denne uken" hint={`uke ${ukenummer(new Date())}, ${denneUken.filter((m) => m.dato >= idag).length} gjenstår`} onClick={() => { location.hash = 'kunder/moter'; }} />
        <Stat tall={kommende.length} etikett="møter booket fremover" onClick={() => { location.hash = 'kunder/moter'; }} />
        <Stat tall={avholdte.filter((m) => m.dato >= fra30).length} etikett="avholdte møter siste 30 dager" onClick={() => { location.hash = 'kunder/moter'; }} />
        <Stat tall={aktiveKunder.length} etikett="aktive kunder" onClick={() => { location.hash = 'kunder/kontakter'; }} />
        <Stat tall={prospekter.length} etikett="prospekter i oppfølging" hint={`${behov.length} selskaper trenger oppfølging`} onClick={() => { location.hash = 'kunder/pitch'; }} />
      </div>

      <div className="rutenett-2 oversikt-rad">
        <Seksjon tittel={`${helse ? 'Kommende møter' : 'Møter fremover'} (${kommende.length})`} hoyre={<span className="seksjon-handlinger">{helse && <button className="knapp liten" onClick={() => registrer('mote')}>+ Nytt møte</button>}<a className="lenkeknapp" href="#kunder/moter">Alle møter →</a></span>}>
          <MoteListe liste={kommende.slice(0, visKommende)} tomt="Ingen møter booket fremover. Legg inn møter under Kunder og salg › Møteoversikt." />
          <FlereFaerre antall={kommende.length} vist={visKommende} sett={setVisKommende} />
        </Seksjon>
        <Seksjon tittel={`Avholdte møter (${avholdte.length})`} hoyre={<span className="dempet liten-tekst">Nyeste først</span>}>
          <MoteListe liste={avholdte.slice(0, visAvholdte)} tomt="Ingen avholdte møter registrert ennå." />
          <FlereFaerre antall={avholdte.length} vist={visAvholdte} sett={setVisAvholdte} />
        </Seksjon>
      </div>

      <Seksjon tittel={helse ? 'Bookede møter per rådgiver' : 'Flest møter booket'} hoyre={<Segment etikett="Periode" verdi={periode} sett={setPeriode} valg={PERIODER} />}>
        <ol className="moterangering">
          {rangering.map((r, i) => (
            <li key={r.p.id} className={i === 0 && r.totalt > 0 ? 'forst' : ''}>
              <span className="plass">{i + 1}</span>
              <img src={`/team/${r.p.id}.jpg`} alt="" width={56} height={56} />
              <span className="rangering-navn"><b>{helse ? <a href={`#kunder/mitt/${r.p.id}`} title={`Min oversikt for ${r.p.fullt}`}>{r.p.fullt}</a> : r.p.fullt}</b><span className="dempet liten-tekst">{r.kommende} fremover · {r.avholdt} avholdt · deltatt i {r.deltatt}</span></span>
              <span className="rangering-stolpe"><span style={{ width: `${(r.totalt / topp) * 100}%` }} /></span>
              <span className="tall">{r.totalt}<small>booket</small></span>
            </li>
          ))}
        </ol>
        <p className="dempet liten-tekst">Tallet er møtene personen har booket, det vil si står som ansvarlig for. «Deltatt i» er avholdte møter personen var med på, også andres.</p>
      </Seksjon>

      <Seksjon tittel={`Aktive kunder (${aktiveKunder.length})`} hoyre={<span className="seksjon-handlinger"><KildeMerke />{helse && <a className="lenkeknapp" href="#kunder/kontakter">Selskapsregisteret →</a>}</span>}>
        {aktiveKunder.length === 0 ? <p className="tomt">Ingen selskaper er markert som kunde ennå. Sett kundestatus i selskapsprofilen.</p> : (
          <div className="kunde-rutenett">
            {aktiveKunder.map((s) => {
              const ki = k(s.nokkel)!;
              const neste = nesteMote(s.nokkel);
              return (
                <button key={s.nokkel} className="kunde-flis" onClick={() => apneSelskap(s.nokkel)}>
                  <Logo s={s} str={48} />
                  <span className="kunde-flis-tekst">
                    <b>{s.navn}</b>
                    <span className="dempet liten-tekst">{ki.ansvarlig ? `Ansvarlig: ${ki.ansvarlig}` : 'Mangler ansvarlig'}</span>
                    <span className="dempet liten-tekst">{neste ? `Neste møte ${datoKort(neste.dato)}` : ki.sistKontakt ? `Sist kontakt ${datoKort(ki.sistKontakt)}` : ki.fase ? FASE_NAVN[ki.fase] : STATUS_NAVN.kunde}</span>
                  </span>
                  <span className="kunde-flis-merke" style={{ background: STATUS_FARGE.kunde }} />
                </button>
              );
            })}
          </div>
        )}
      </Seksjon>
    </>
  );
}

/** «Vis flere» og «Vis færre» under en liste som starter med 8 rader. */
function FlereFaerre({ antall, vist, sett }: { antall: number; vist: number; sett: (n: number) => void }) {
  if (antall <= 8) return null;
  return (
    <div className="flere-faerre">
      {antall > vist && <button className="lenkeknapp" onClick={() => sett(vist + 10)}>Vis flere ({antall - vist} til)</button>}
      {vist > 8 && <button className="lenkeknapp" onClick={() => sett(8)}>Vis færre</button>}
    </div>
  );
}
