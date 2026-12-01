'use client';
import { useSendt } from '../GlobalSok';
import { useEffect, useMemo, useState } from 'react';
import { Seksjon } from '../felles';
import { useLat } from './Innspill';
import { useKunder, STATUS_NAVN, STATUS_FARGE, Notater } from './kunder';
import { apneProfil } from './KundeOversikt';
import { KontaktListe } from './KundeKontakter';
import { OmSelskapet } from '../OmSelskapet';
import { datoKort } from '@/lib/analyse';
import { analyserSelskap, mill } from '@/lib/selskapsanalyse';
import { kundeSignaler, BLA_STATUS_FORKLARING } from '@/lib/kundesignal';
import type { AccessData, KundeStatus, MarkedData } from '@/lib/types';

/** Selskapsprofilen: samlet informasjon om ett selskap. Hva de gjør, ledelse, kontakter, hva som er aktuelt og notater. */
export function Kundekort() {
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const { data: acc } = useLat<AccessData>('/api/access');
  const { data: kunder } = useKunder();
  const [valgt, setValgt] = useState('');
  const selskaper = useMemo(() => [...(marked?.selskaper || [])].sort((a, b) => a.navn.localeCompare(b.navn, 'nb')), [marked]);

  useSendt('kunde-valgt', setValgt);
  // Standard: første kunde, ellers Roche
  useEffect(() => {
    if (valgt || !selskaper.length || !kunder) return;
    const kunde = selskaper.find((s) => kunder.kunder[s.nokkel]?.status === 'kunde');
    setValgt((v) => v || (kunde || selskaper.find((x) => /^roche norge/i.test(x.navn)) || selskaper[0]).nokkel);
  }, [selskaper, kunder, valgt]);

  const s = selskaper.find((x) => x.nokkel === valgt);
  const r = useMemo(() => (s && acc && marked ? analyserSelskap(s, acc, { marked }) : null), [s, acc, marked]);

  if (!marked || !acc || !kunder) return <p className="laster"><span className="spinner" /> Laster …</p>;
  const k = s && kunder.aktivert ? kunder.kunder[s.nokkel] : undefined;
  const sig = s ? kundeSignaler(s, acc) : null;
  const gruppe = (st: KundeStatus) => selskaper.filter((x) => kunder.kunder[x.nokkel]?.status === st);
  const sektor = marked.sektorer.find((x) => x.id === s?.sektor)?.navn;
  const rs = s?.regnskap?.[0];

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
            {marked.sektorer.map((sek) => (
              <optgroup key={sek.id} label={sek.navn}>
                {selskaper.filter((x) => x.sektor === sek.id && !kunder.kunder[x.nokkel]?.status).map((x) => <option key={x.nokkel} value={x.nokkel}>{x.navn}</option>)}
              </optgroup>
            ))}
          </select>
        </label>
      </div>
      {s && sig && r && (
        <>
          <div className="kunde-hode">
            {s.logo ? <img className="logo stor" src={s.logo} alt="" /> : <span className="logo stor tom">{s.navn.slice(0, 2)}</span>}
            <div>
              <p className="eyebrow">{[sektor, s.gruppe].filter(Boolean).join(' · ')}</p>
              <h2>{s.navn} {k?.status && <span className="status-merke" style={{ ['--sf' as string]: STATUS_FARGE[k.status] }}>{STATUS_NAVN[k.status]}</span>}</h2>
              <p className="dempet">
                {[s.ansatte != null && `${s.ansatte.toLocaleString('nb-NO')} ansatte i Norge`, rs?.omsetning != null && `omsetning ${mill(rs.omsetning, rs.valuta)?.toLocaleString('nb-NO')} mill. kr (${rs.aar})`].filter(Boolean).join(' · ')}
              </p>
              <p className="kunde-lenker">
                <a className="knapp" href={`/rapport?selskap=${s.nokkel}`} target="_blank" rel="noreferrer">Selskapsrapport (PDF)</a>
                <button className="navnlenke" onClick={() => apneProfil(s.nokkel)}>Se analysen</button>
                {(s.hjemmeside || s.domene) && <a href={`https://${(s.hjemmeside || s.domene)!.replace(/^https?:\/\//, '')}`} target="_blank" rel="noreferrer">Nettsted ↗</a>}
              </p>
            </div>
          </div>

          <div className="rutenett-sidepanel">
            <div>
              <Seksjon tittel="Om selskapet"><OmSelskapet s={s} r={r} sektor={sektor} /></Seksjon>
              <Seksjon tittel="Aktuelt nå">
                {!sig.saksliste.length && !sig.bla.length && !sig.vurdering.length && <p className="tomt">Ingenting på sakslister, hos DMP eller under vurdering akkurat nå.</p>}
                <ul className="kortliste">
                  {sig.saksliste.map((t, i) => <li key={'s' + i} className="signal oransje"><b>{t.forum} {datoKort(t.dato)}</b>: {t.tittel.slice(0, 180)} {t.url && <a href={t.url} target="_blank" rel="noreferrer">Saksliste ↗</a>}</li>)}
                  {sig.bla.map((b, i) => <li key={'b' + i} className="signal bla"><b>Blå resept: {b.preparat}</b> ({b.sykdom?.toLowerCase()}), {b.status?.toLowerCase()}{BLA_STATUS_FORKLARING[b.status || ''] ? `. ${BLA_STATUS_FORKLARING[b.status || '']}` : ''}</li>)}
                  {sig.vurdering.map(([id, m]) => <li key={id}><a href={`https://www.nyemetoder.no/metoder/${id.toLowerCase()}/`} target="_blank" rel="noreferrer"><b>{id}</b></a> {m.tittel.slice(0, 150)}</li>)}
                </ul>
              </Seksjon>
            </div>
            <div>
              <Seksjon tittel="Kontaktpersoner">
                {kunder.aktivert ? <KontaktListe s={s} /> : (
                  <ul className="kortliste">
                    {s.ledelse?.dagligLeder && <li>{s.ledelse.dagligLeder}, daglig leder</li>}
                    {s.ledelse?.styreleder && <li>{s.ledelse.styreleder}, styreleder</li>}
                  </ul>
                )}
              </Seksjon>
              {kunder.aktivert && <Seksjon tittel={`Notater (${k?.notater?.length || 0})`}><Notater nokkel={s.nokkel} /></Seksjon>}
            </div>
          </div>
        </>
      )}
    </>
  );
}
