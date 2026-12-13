'use client';
// WA Public Affairs › Oversikt › Kalender: kommende behandlinger, høringer og frister, til bruk i planleggingen av
// møter, innspill og påvirkningsarbeid. Bekreftede datoer (Stortinget, regjeringen.no) holdes adskilt fra omtrentlige
// milepæler i budsjettprosessen.
import { useEffect, useMemo, useState } from 'react';
import { useData, Stat, Segment } from '../../../felles';
import type { Data } from '@/lib/types';
import { depAvRss } from '../regjering/felles';
import { fristFor, kortTittel, usePaStart, dagerTil } from './felles';
import { useHusk } from '../../../husk';
import { useOvervaking } from '../overvaking/felles';

export type KalType = 'horing' | 'frist' | 'innstilling' | 'salen' | 'budsjett';
export const KAL_NAVN: Record<KalType, string> = { horing: 'Høring', frist: 'Innspillsfrist', innstilling: 'Innstillingsfrist', salen: 'Debatt og votering', budsjett: 'Budsjettprosess' };
const KAL_FORKLARING: Record<KalType, string> = {
  horing: 'Høring i en stortingskomité', frist: 'Siste frist for skriftlige innspill', innstilling: 'Frist for komiteens innstilling. Ikke et møte: komiteen kan avgi innstillingen tidligere',
  salen: 'Behandling i Stortingssalen', budsjett: 'Omtrentlig milepæl i budsjettåret',
};
export interface KalHendelse {
  id: string; dato: string; type: KalType; tittel: string; url?: string; komite?: string; kategori?: string; detalj?: string;
  omtrentlig?: boolean; harTid?: boolean;
  /** Overvåkingens referanse (art:ref) for «Følg sak» */
  ref?: string;
}

const tidFra = (iso: string) => {
  const k = new Date(iso).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' });
  return k !== '00:00' && k !== '23:59' && k !== '00:01';
};

/** Budsjettåret. Datoene er omtrentlige og varierer noe fra år til år. */
function budsjettaret(aar: number): KalHendelse[] {
  const h = (mnd: number, dag: number, tittel: string, detalj: string): KalHendelse =>
    ({ id: `budsjett-${aar}-${mnd}-${dag}`, dato: `${aar}-${String(mnd).padStart(2, '0')}-${String(dag).padStart(2, '0')}T12:00:00Z`, type: 'budsjett', tittel, detalj, omtrentlig: true });
  return [
    h(1, 15, 'Departementene melder inn satsingsforslag til Finansdepartementet', 'Innspill til departementene fra november til mars'),
    h(3, 20, 'Regjeringens budsjettkonferanse: rammene for neste år settes', 'Siste sjanse til å påvirke rammene'),
    h(5, 12, 'Revidert nasjonalbudsjett (RNB) legges fram', ''),
    h(6, 19, 'Revidert nasjonalbudsjett vedtas', ''),
    h(8, 25, 'Augustkonferansen: regjeringen lukker budsjettet', ''),
    h(10, 7, 'Statsbudsjettet (Prop. 1 S) legges fram', 'Arbeidet med neste års budsjett starter allerede på senhøsten'),
    h(10, 25, 'Budsjetthøringer i fagkomiteene', 'Innspill og komitéhøringer'),
    h(11, 20, 'Budsjettforhandlinger og budsjettforlik', ''),
    h(12, 12, 'Finansdebatt og vedtak av statsbudsjettet', ''),
  ];
}

/** Alle hendelser for WA Public Affairs, uten dubletter. */
export function kalenderPa(data: Data): KalHendelse[] {
  const katAvKomite = Object.fromEntries(data.taksonomi.kategorier.filter((k) => (k as { komite?: string }).komite).map((k) => [(k as { komite?: string }).komite!, k.id]));
  const ut: KalHendelse[] = [];
  const sakerMedHoring = new Set<number>();
  for (const e of data.elementer) if (e.type === 'horing') for (const s of e.saker || []) sakerMedHoring.add(s);
  for (const e of data.elementer) {
    if (e.type === 'horing') {
      for (const t of e.tider || []) {
        if (/skriftlig/i.test(t.sted || '')) continue; // skriftlige høringer har bare en innspillsfrist
        ut.push({ ref: `horing:${e.id.replace('horing-', '')}`, id: `${e.id}-${t.tid}`, dato: t.tid, type: 'horing', tittel: e.tittel, url: e.url, komite: e.komite, kategori: e.kategori, detalj: t.sted, harTid: tidFra(t.tid) });
      }
      if (e.frist) ut.push({ ref: `horing:${e.id.replace('horing-', '')}`, id: `${e.id}-frist`, dato: e.frist, type: 'frist', tittel: e.tittel, url: e.url, komite: e.komite, kategori: e.kategori, detalj: e.skriftlig ? 'Skriftlige innspill til komiteen' : 'Frist for å melde seg på høringen', harTid: tidFra(e.frist) });
    }
    if (e.type === 'sak' && e.frister) {
      if (e.frister.avgivelsesfrist) ut.push({ ref: `sak:${e.id.replace('sak-', '')}`, id: `${e.id}-innst`, dato: e.frister.avgivelsesfrist, type: 'innstilling', tittel: e.tittel, url: e.url, komite: e.komite, kategori: e.kategori, detalj: e.henvisning });
      if (e.frister.horingsfrist && !sakerMedHoring.has(Number(e.id.replace('sak-', '')))) {
        ut.push({ ref: `sak:${e.id.replace('sak-', '')}`, id: `${e.id}-hfrist`, dato: e.frister.horingsfrist, type: 'frist', tittel: e.tittel, url: e.url, komite: e.komite, kategori: e.kategori, detalj: 'Skriftlige innspill til komiteen' });
      }
    }
    if (e.type === 'regjering' && e.dokType === 'Høring') {
      const f = fristFor(e);
      if (f) ut.push({ ref: `regjering:${e.id.replace('regjering-', '')}`, id: `${e.id}-frist`, dato: f, type: 'frist', tittel: kortTittel(e.tittel), url: e.url, kategori: e.kategori, detalj: `Høring fra ${depAvRss(e.dep)?.rent || 'departementet'}` });
    }
  }
  for (const s of data.kalender?.salen || []) {
    if (/^referat$/i.test(s.tekst.trim())) continue; // generiske poster uten innhold
    ut.push({
      ref: s.sakId ? `sak:${s.sakId}` : undefined, id: `salen-${s.dato}-${s.nr}`, dato: s.dato, type: 'salen', tittel: s.tekst, komite: s.komite, kategori: s.komite ? katAvKomite[s.komite] : undefined, detalj: s.henvisning,
      url: s.sakId ? `https://www.stortinget.no/no/Saker-og-publikasjoner/Saker/Sak/?p=${s.sakId}` : undefined, harTid: tidFra(s.dato),
    });
  }
  const aar = new Date().getFullYear();
  ut.push(...budsjettaret(aar), ...budsjettaret(aar + 1));
  // Samme hendelse fra flere kilder (høringen og saken den gjelder) vises bare én gang
  const sett = new Set<string>();
  return ut.filter((h) => {
    const n = `${h.dato.slice(0, 10)}|${h.type}|${h.tittel.toLowerCase().replace(/\s+/g, ' ').trim()}`;
    if (sett.has(n)) return false;
    sett.add(n);
    return true;
  });
}

const dagNr = (iso: string) => new Date(iso).toLocaleDateString('nb-NO', { day: 'numeric', timeZone: 'Europe/Oslo' }).replace('.', '');
const ukedag = (iso: string) => new Date(iso).toLocaleDateString('nb-NO', { weekday: 'short', timeZone: 'Europe/Oslo' }).replace('.', '');
const mndKort = (iso: string) => new Date(iso).toLocaleDateString('nb-NO', { month: 'short', timeZone: 'Europe/Oslo' }).replace('.', '');
const kl = (iso: string) => new Date(iso).toLocaleTimeString('nb-NO', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Oslo' });

/** Dato som tydelig blokk, og «snart» når fristen er innen tre dager. */
function DatoBlokk({ h }: { h: KalHendelse }) {
  const snart = !h.omtrentlig && dagerTil(h.dato) <= 3 && dagerTil(h.dato) >= -0.5;
  return (
    <span className={`kal-blokk${snart ? ' snart' : ''}${h.omtrentlig ? ' omtrentlig' : ''}`}>
      {h.omtrentlig ? <><b>ca.</b><span>{mndKort(h.dato)}</span></> : <><b>{dagNr(h.dato)}</b><span>{ukedag(h.dato)} {mndKort(h.dato)}</span></>}
    </span>
  );
}

export function KalRadKompakt({ h }: { h: KalHendelse }) {
  return (
    <li className={`pa-kal-rad pa-kal-${h.type}`}>
      <DatoBlokk h={h} />
      <span>
        <span className="pa-kal-type">{KAL_NAVN[h.type]}{h.harTid ? ` · kl. ${kl(h.dato)}` : ''}</span>
        {h.url ? <a href={h.url} target="_blank" rel="noreferrer">{h.tittel}</a> : <span>{h.tittel}</span>}
      </span>
    </li>
  );
}

/** Kompakt kalender der hendelser i samme behandling (samme dag, type og tid) slås sammen til én rad som kan åpnes. */
export function KalGrupperKompakt({ liste, maks = 5 }: { liste: KalHendelse[]; maks?: number }) {
  const grupper: KalHendelse[][] = [];
  for (const h of liste) {
    const g = grupper.find((x) => x[0].type === h.type && x[0].dato.slice(0, 16) === h.dato.slice(0, 16) && x[0].type !== 'budsjett');
    if (g) g.push(h); else grupper.push([h]);
  }
  const vist = grupper.slice(0, maks);
  const rest = grupper.slice(maks).reduce((a, g) => a + g.length, 0);
  return <>
    <ul className="pa-kal-kompakt">
      {vist.map((g) => g.length === 1 ? <KalRadKompakt key={g[0].id} h={g[0]} /> : (
        <li key={g[0].id} className={`pa-kal-rad pa-kal-${g[0].type}`}>
          <DatoBlokk h={g[0]} />
          <span>
            <span className="pa-kal-type">{KAL_NAVN[g[0].type]}{g[0].harTid ? ` · kl. ${kl(g[0].dato)}` : ''}</span>
            <details className="pa-kal-gruppe"><summary>{g.length} saker</summary>
              <ul>{g.map((h) => <li key={h.id}>{h.url ? <a href={h.url} target="_blank" rel="noreferrer">{h.tittel}</a> : h.tittel}</li>)}</ul>
            </details>
          </span>
        </li>
      ))}
    </ul>
    {rest > 0 && <p className="dempet liten-tekst">{rest} hendelser til i perioden.</p>}
  </>;
}

function KalRad({ h }: { h: KalHendelse }) {
  const { data } = useData();
  return (
    <li className={`pa-kal-rad stor pa-kal-${h.type}`}>
      <DatoBlokk h={h} />
      <span>
        <span className="pa-kal-type">
          {KAL_NAVN[h.type]}{h.harTid ? ` · kl. ${kl(h.dato)}` : ''}
          <span className={`dato-merke ${h.omtrentlig ? 'omtrentlig' : 'bekreftet'}`}>{h.omtrentlig ? 'Varslet periode' : 'Bekreftet'}</span>
        </span>
        {h.url ? <a href={h.url} target="_blank" rel="noreferrer" className="pa-kal-tittel">{h.tittel}</a> : <span className="pa-kal-tittel">{h.tittel}</span>}
        {(h.detalj || h.komite) && <span className="dempet liten-tekst">{[h.komite ? data.komiteNavn[h.komite] : null, h.detalj].filter(Boolean).join(' · ')}</span>}
      </span>
    </li>
  );
}

type Valg = '' | KalType;

export function PaKalender() {
  const { data } = useData();
  const start = usePaStart('oversikt/kalender');
  const [type, setType] = useHusk<Valg>('oversikt/Kalender:type', '');
  const [komite, setKomite] = useHusk('oversikt/Kalender:komite', '');
  const [kat, setKat] = useHusk('oversikt/Kalender:kat', '');
  const [visning, setVisning] = useHusk<'liste' | 'maned'>('oversikt/Kalender:visning', 'liste');
  const [gruppe, setGruppe] = useHusk<'dato' | 'type' | 'komite'>('oversikt/Kalender:gruppe', 'dato');
  const [kunFulgte, setKunFulgte] = useHusk('oversikt/Kalender:fulgte', false);
  const { t: ov } = useOvervaking();
  const fulgte = useMemo(() => new Set((ov?.saker || []).filter((x) => x.aktiv).map((x) => `${x.art}:${x.ref}`)), [ov]);
  const [passerte, setPasserte] = useState(false);
  const [antall, setAntall] = useState(150);
  const [mnd, setMnd] = useState(new Date().toISOString().slice(0, 7));
  useEffect(() => { if (start?.type) setType(start.type as Valg); }, [start]);

  const alle = useMemo(() => kalenderPa(data), [data]);
  const nå = Date.now();
  const kommende = alle.filter((h) => new Date(h.dato).getTime() >= nå - 864e5 / 2);
  const innen = (d: number) => kommende.filter((h) => !h.omtrentlig && new Date(h.dato).getTime() <= nå + d * 864e5);
  const utvalg = alle.filter((h) => (!type || h.type === type) && (!komite || h.komite === komite) && (!kat || h.kategori === kat) && (!kunFulgte || (!!h.ref && fulgte.has(h.ref))))
    .filter((h) => visning === 'maned' || new Date(h.dato).getTime() >= (passerte ? nå - 30 * 864e5 : nå - 864e5 / 2))
    .filter((h) => visning === 'maned' || new Date(h.dato).getTime() <= nå + 365 * 864e5)
    .sort((a, b) => a.dato.localeCompare(b.dato));
  const komiteer = [...new Set(alle.map((h) => h.komite).filter((k): k is string => !!k && !!data.komiteNavn[k]))].sort((a, b) => data.komiteNavn[a].localeCompare(data.komiteNavn[b], 'nb'));

  const perMnd = new Map<string, KalHendelse[]>();
  for (const h of utvalg.slice(0, antall)) { const k = h.dato.slice(0, 7); (perMnd.get(k) || perMnd.set(k, []).get(k)!).push(h); }
  const mndNavn = (k: string) => new Date(`${k}-15`).toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' });

  return (
    <div className="pa-kalender">
      <div className="stats kompakt">
        <Stat tall={innen(7).length} etikett="hendelser neste 7 dager" onClick={() => { setType(''); setVisning('liste'); }} />
        <Stat tall={innen(30).length} etikett="hendelser neste 30 dager" onClick={() => { setType(''); setVisning('liste'); }} />
        <Stat tall={kommende.filter((h) => h.type === 'frist').length} etikett="åpne innspillsfrister" hint="Stortinget og departementene" onClick={() => setType('frist')} />
        <Stat tall={kommende.filter((h) => h.type === 'innstilling').length} etikett="kommende innstillingsfrister" onClick={() => setType('innstilling')} />
      </div>
      <div className="lokale-filtre pa-kal-filtre">
        <Segment etikett="Type" verdi={type} sett={setType} valg={[{ id: '', navn: 'Alle' }, ...(Object.keys(KAL_NAVN) as KalType[]).map((t) => ({ id: t, navn: KAL_NAVN[t] }))]} />
        <Segment etikett="Visning" verdi={visning} sett={setVisning} valg={[{ id: 'liste', navn: 'Liste' }, { id: 'maned', navn: 'Måned' }]} />
      </div>
      <div className="lokale-filtre pa-kal-filtre">
        <label className="velger liten"><span className="eyebrow">Komité</span>
          <select value={komite} onChange={(e) => setKomite(e.target.value)}><option value="">Alle komiteer</option>{komiteer.map((k) => <option key={k} value={k}>{data.komiteNavn[k]}</option>)}</select>
        </label>
        <label className="velger liten"><span className="eyebrow">Sektor og politikkområde</span>
          <select value={kat} onChange={(e) => setKat(e.target.value)}><option value="">Alle politikkområder</option>{data.taksonomi.kategorier.map((k) => <option key={k.id} value={k.id}>{k.navn}</option>)}</select>
        </label>
        {ov?.meg && <label className="bryter"><input type="checkbox" checked={kunFulgte} onChange={(e) => setKunFulgte(e.target.checked)} /> Bare saker jeg følger ({fulgte.size})</label>}
        {visning === 'liste' && <div className="pa-kal-gruppering"><span className="eyebrow">Grupper etter</span><Segment etikett="Grupper etter" verdi={gruppe} sett={setGruppe} valg={[{ id: 'dato', navn: 'Dato' }, { id: 'type', navn: 'Behandlingstype' }, { id: 'komite', navn: 'Komité' }]} /></div>}
        {visning === 'liste' && <label className="bryter"><input type="checkbox" checked={passerte} onChange={(e) => setPasserte(e.target.checked)} /> Ta med siste 30 dager</label>}
      </div>
      <p className="pa-kal-forklaring liten-tekst">
        {(Object.keys(KAL_NAVN) as KalType[]).map((t) => <span key={t} className={`pa-kal-${t}`} title={KAL_FORKLARING[t]}><i />{KAL_NAVN[t]}</span>)}
        <span className="dempet">«Bekreftet» er datoer fra Stortinget og regjeringen.no. «Varslet periode» er anslag eller perioder som «høsten 2026»; de vises uten konstruert dato. Saker uten kjent dato står nederst.</span>
      </p>
      {visning === 'maned' ? <Maned hendelser={utvalg} mnd={mnd} settMnd={setMnd} /> : (
        <>
          {perMnd.size === 0 && <p className="tomt">Ingen hendelser i valgt utvalg.</p>}
          {[...perMnd.entries()].map(([m, liste]) => (
            <section key={m} className="pa-kal-maned">
              <h3 className="pa-mnd-tittel">{mndNavn(m)} <span className="dempet">({liste.length})</span></h3>
              <KalGruppert liste={liste} gruppe={gruppe} />
            </section>
          ))}
          {utvalg.length > antall && <button className="knapp knapp--stille vis-flere" onClick={() => setAntall(antall + 60)}>Se flere ({utvalg.length - antall} til)</button>}
          {!type && <UkjentDato kat={kat} komite={komite} fulgte={kunFulgte ? fulgte : null} />}
        </>
      )}
    </div>
  );
}

function Maned({ hendelser, mnd, settMnd }: { hendelser: KalHendelse[]; mnd: string; settMnd: (m: string) => void }) {
  const [valgt, setValgt] = useState<string | null>(null);
  const [y, m] = mnd.split('-').map(Number);
  const forste = new Date(Date.UTC(y, m - 1, 1));
  const forskyv = (forste.getUTCDay() + 6) % 7; // mandag først
  const dager = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const naboMnd = (d: number) => { const t = new Date(Date.UTC(y, m - 1 + d, 1)); return t.toISOString().slice(0, 7); };
  const dagKey = (iso: string) => new Date(iso).toLocaleDateString('sv-SE', { timeZone: 'Europe/Oslo' });
  const perDag = new Map<string, KalHendelse[]>();
  for (const h of hendelser) { const k = dagKey(h.dato); (perDag.get(k) || perDag.set(k, []).get(k)!).push(h); }
  const idag = dagKey(new Date().toISOString());
  const celler = [...Array(forskyv).fill(null), ...Array.from({ length: dager }, (_, i) => `${mnd}-${String(i + 1).padStart(2, '0')}`)];
  const vist = valgt ? perDag.get(valgt) || [] : [];
  return (
    <div className="pa-maned">
      <div className="pa-maned-hode">
        <button className="knapp knapp--stille" onClick={() => { settMnd(naboMnd(-1)); setValgt(null); }}>‹ Forrige</button>
        <h3 className="pa-mnd-tittel">{forste.toLocaleDateString('nb-NO', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h3>
        <button className="knapp knapp--stille" onClick={() => { settMnd(naboMnd(1)); setValgt(null); }}>Neste ›</button>
      </div>
      <div className="pa-maned-grid">
        {['man', 'tir', 'ons', 'tor', 'fre', 'lør', 'søn'].map((d) => <span key={d} className="pa-ukedag">{d}</span>)}
        {celler.map((d, i) => d == null ? <span key={i} /> : (
          <button key={d} className={`pa-dag${d === idag ? ' idag' : ''}${valgt === d ? ' valgt' : ''}${perDag.has(d) ? ' har' : ''}`} onClick={() => setValgt(valgt === d ? null : d)} disabled={!perDag.has(d)}>
            <span className="pa-dag-nr">{Number(d.slice(8))}</span>
            <span className="pa-dag-prikker">{(perDag.get(d) || []).slice(0, 6).map((h) => <i key={h.id} className={`pa-kal-${h.type}${h.omtrentlig ? ' omtrentlig' : ''}`} title={`${KAL_NAVN[h.type]}: ${h.tittel}`} />)}{(perDag.get(d) || []).length > 6 && <em>+{(perDag.get(d) || []).length - 6}</em>}</span>
          </button>
        ))}
      </div>
      {valgt && <ul className="pa-kal-liste">{vist.map((h) => <KalRad key={h.id} h={h} />)}</ul>}
      {!valgt && <p className="dempet liten-tekst">Klikk på en dag for å se hendelsene.</p>}
    </div>
  );
}

/** Hendelsene i en måned, gruppert etter dato, behandlingstype eller komité. Grupper med flere hendelser kan åpnes. */
function KalGruppert({ liste, gruppe }: { liste: KalHendelse[]; gruppe: 'dato' | 'type' | 'komite' }) {
  const { data } = useData();
  const nokkel = (h: KalHendelse) => gruppe === 'type' ? KAL_NAVN[h.type] : gruppe === 'komite' ? (h.komite && data.komiteNavn[h.komite]) || 'Uten komité' : h.omtrentlig ? `ca. ${mndKort(h.dato)}` : `${ukedag(h.dato)} ${dagNr(h.dato)}. ${mndKort(h.dato)}`;
  const grupper = new Map<string, KalHendelse[]>();
  for (const h of liste) { const k = nokkel(h); (grupper.get(k) || grupper.set(k, []).get(k)!).push(h); }
  return (
    <div className="pa-kal-grupper">
      {[...grupper.entries()].map(([k, l]) => l.length < 3 ? <ul key={k} className="pa-kal-liste">{l.map((h) => <KalRad key={h.id} h={h} />)}</ul> : (
        <details key={k} className="pa-kal-gruppe-stor" open={gruppe === 'dato' && l.length <= 4}>
          <summary><b>{k}</b> <span className="dempet">{l.length} hendelser{gruppe !== 'type' ? `: ${[...new Set(l.map((h) => KAL_NAVN[h.type].toLowerCase()))].join(', ')}` : ''}</span></summary>
          <ul className="pa-kal-liste">{l.map((h) => <KalRad key={h.id} h={h} />)}</ul>
        </details>
      ))}
    </div>
  );
}

/** Varslede saker uten kjent behandlingsdato. Vises uten konstruert dato. */
function UkjentDato({ kat, komite, fulgte }: { kat: string; komite: string; fulgte: Set<string> | null }) {
  const { data } = useData();
  const saker = data.elementer.filter((e) => e.type === 'sak' && e.status === 'Varslet' && !e.frister?.avgivelsesfrist
    && (!kat || e.kategori === kat) && (!komite || e.komite === komite) && (!fulgte || fulgte.has(`sak:${e.id.replace('sak-', '')}`)));
  if (!saker.length) return null;
  return (
    <section className="pa-kal-maned">
      <h3 className="pa-mnd-tittel">Varslet, dato ikke kjent <span className="dempet">({saker.length})</span></h3>
      <p className="dempet liten-tekst">Saker Stortinget har mottatt eller varslet, uten fastsatt frist for innstilling eller behandling.</p>
      <ul className="pa-kal-liste">{saker.map((e) => (
        <li key={e.id} className="pa-kal-rad stor"><span className="kal-blokk omtrentlig"><b>?</b><span>ukjent</span></span>
          <span><span className="pa-kal-type">Varslet sak <span className="dato-merke omtrentlig">Ukjent dato</span></span>
            {e.url ? <a href={e.url} target="_blank" rel="noreferrer" className="pa-kal-tittel">{e.tittel}</a> : <span className="pa-kal-tittel">{e.tittel}</span>}
            <span className="dempet liten-tekst">{[e.komite ? data.komiteNavn[e.komite] : null, e.henvisning].filter(Boolean).join(' · ')}</span></span></li>
      ))}</ul>
    </section>
  );
}
