'use client';
import { useSendt } from '../GlobalSok';
import { useEffect, useMemo, useState } from 'react';
import { Seksjon } from '../felles';
import { useLat } from './Innspill';
import { useKunder, STATUS_NAVN, STATUS_FARGE, iso, MoteDager, NyttMote, KundeFelt, Notater, IkkeAktivert } from './kunder';
import { apneProfil } from './KundeOversikt';
import { datoKort } from '@/lib/analyse';
import { kundeSignaler, BLA_STATUS_FORKLARING } from '@/lib/kundesignal';
import type { AccessData, KundeStatus, MarkedData } from '@/lib/types';

/** Kundekortet: alt teamet vet om ett selskap. Status, ansvarlig, møter, notater og det som er aktuelt nå. */
export function Kundekort() {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: acc } = useLat<AccessData>('/api/access');
  const { data: kunder, lagre } = useKunder();
  const [valgt, setValgt] = useState('');
  const [visTidligere, setVisTidligere] = useState(false);
  const selskaper = useMemo(() => [...(marked?.selskaper || [])].sort((a, b) => a.navn.localeCompare(b.navn, 'nb')), [marked]);

  useSendt('kunde-valgt', setValgt);
  // Standard: første kunde med kommende møte, ellers første kunde, ellers Roche
  useEffect(() => {
    if (valgt || !selskaper.length || !kunder) return;
    const idag = iso(new Date());
    const markerte = selskaper.filter((s) => kunder.kunder[s.nokkel]?.status === 'kunde');
    const medMote = markerte.find((s) => kunder.kunder[s.nokkel].moter?.some((m) => m.dato >= idag));
    setValgt((v) => v || (medMote || markerte[0] || selskaper.find((x) => /^roche norge/i.test(x.navn)) || selskaper[0]).nokkel);
  }, [selskaper, kunder, valgt]);

  if (!marked || !acc || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  if (!kunder.aktivert) return <IkkeAktivert />;
  const s = selskaper.find((x) => x.nokkel === valgt);
  const k = s ? kunder.kunder[s.nokkel] : undefined;
  const idag = iso(new Date());
  const kommende = (k?.moter || []).filter((m) => m.dato >= idag);
  const tidligere = (k?.moter || []).filter((m) => m.dato < idag).reverse();
  const sig = s ? kundeSignaler(s, acc) : null;
  const gruppe = (st: KundeStatus) => selskaper.filter((x) => kunder.kunder[x.nokkel]?.status === st);

  return (
    <>
      <div className="lokale-filtre">
        <label className="velger">
          <span className="eyebrow">Selskap</span>
          <select value={valgt} onChange={(e) => setValgt(e.target.value)}>
            {(['kunde', 'prospekt', 'tidligere'] as KundeStatus[]).map((st) => gruppe(st).length > 0 && (
              <optgroup key={st} label={st === 'tidligere' ? 'Tidligere kunder' : STATUS_NAVN[st] + 'r'}>
                {gruppe(st).map((x) => <option key={x.nokkel} value={x.nokkel}>{x.navn}</option>)}
              </optgroup>
            ))}
            <optgroup label="Alle andre selskaper">
              {selskaper.filter((x) => !kunder.kunder[x.nokkel]?.status).map((x) => <option key={x.nokkel} value={x.nokkel}>{x.navn}</option>)}
            </optgroup>
          </select>
        </label>
      </div>
      {s && sig && (
        <>
          <div className="kunde-hode">
            {s.logo ? <img className="logo stor" src={s.logo} alt="" /> : <span className="logo stor tom">{s.navn.slice(0, 2)}</span>}
            <div>
              <p className="eyebrow">{marked.sektorer.find((x) => x.id === s.sektor)?.navn}</p>
              <h2>{s.navn} {k?.status && <span className="status-merke" style={{ ['--sf' as string]: STATUS_FARGE[k.status] }}>{STATUS_NAVN[k.status]}</span>}</h2>
              <p className="dempet">{k?.endret ? `Sist endret ${datoKort(k.endret)} av ${k.endretAv}` : 'Ikke registrert som kunde ennå'}</p>
              <p className="kunde-lenker">
                <a className="knapp" href={`/rapport?selskap=${s.nokkel}`} target="_blank" rel="noreferrer">Selskapsrapport (PDF)</a>
                <button className="navnlenke" onClick={() => apneProfil(s.nokkel)}>Se analysen i Selskapsradaren</button>
                {(s.hjemmeside || s.domene) && <a href={`https://${(s.hjemmeside || s.domene)!.replace(/^https?:\/\//, '')}`} target="_blank" rel="noreferrer">Nettsted ↗</a>}
              </p>
            </div>
          </div>

          <div className="kundekort"><KundeFelt nokkel={s.nokkel} /></div>

          <div className="rutenett-sidepanel">
            <Seksjon tittel={`Møter (${kommende.length} kommende)`}>
              <NyttMote nokkel={s.nokkel} />
              <MoteDager moter={kommende} slett={(m) => lagre(s.nokkel, { slettMote: m.id })} tomt="Ingen møter planlagt." />
              {tidligere.length > 0 && (
                <>
                  <button className="lenkeknapp" onClick={() => setVisTidligere(!visTidligere)}>{visTidligere ? 'Skjul' : 'Vis'} tidligere møter ({tidligere.length})</button>
                  {visTidligere && <MoteDager moter={tidligere} slett={(m) => lagre(s.nokkel, { slettMote: m.id })} tomt="" />}
                </>
              )}
            </Seksjon>
            <Seksjon tittel="Aktuelt nå">
              {!sig.saksliste.length && !sig.bla.length && !sig.vurdering.length && <p className="tomt">Ingenting på sakslister, hos DMP eller under vurdering akkurat nå.</p>}
              <ul className="kortliste">
                {sig.saksliste.map((t, i) => <li key={'s' + i} className="signal oransje"><b>{t.forum} {datoKort(t.dato)}</b>: {t.tittel.slice(0, 180)} {t.url && <a href={t.url} target="_blank" rel="noreferrer">Saksliste ↗</a>}</li>)}
                {sig.bla.map((b, i) => <li key={'b' + i} className="signal bla"><b>Blå resept: {b.preparat}</b> ({b.sykdom?.toLowerCase()}), {b.status?.toLowerCase()}{BLA_STATUS_FORKLARING[b.status || ''] ? `. ${BLA_STATUS_FORKLARING[b.status || '']}` : ''}</li>)}
                {sig.vurdering.map(([id, m]) => <li key={id}><a href={`https://www.nyemetoder.no/metoder/${id.toLowerCase()}/`} target="_blank" rel="noreferrer"><b>{id}</b></a> {m.tittel.slice(0, 150)}</li>)}
              </ul>
            </Seksjon>
          </div>

          <Seksjon tittel={`Notater (${k?.notater?.length || 0})`}>
            <Notater nokkel={s.nokkel} />
          </Seksjon>
        </>
      )}
    </>
  );
}
