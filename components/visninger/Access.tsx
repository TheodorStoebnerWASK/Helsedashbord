'use client';
import { useSendt } from '../GlobalSok';
import { useEffect, useMemo, useState } from 'react';
import { useData, Seksjon, Stat, Segment, Chips, ElementListe } from '../felles';
import { BLA_STATUS_FORKLARING } from '@/lib/kundesignal';
import { Graf } from '../Graf';
import { useLat } from './Innspill';
import { useNyheter, NyhetRad } from './Nyheter';
import { datoKort } from '@/lib/analyse';
import type { AccessData, AccessKi, BlaResept, BlaReseptSak, EmaHendelse, ForumMote, MarkedData, Metode } from '@/lib/types';
import type { GrafSpec } from '@/lib/graf';

const BSF: Record<string, { navn: string; farge: string }> = {
  innfort: { navn: 'Innført', farge: '#2E9E6E' },
  'ikke-innfort': { navn: 'Ikke innført', farge: '#E5402A' },
  utsatt: { navn: 'Utsatt / ny vurdering', farge: '#DDA21A' },
  annet: { navn: 'Annet', farge: '#8A877F' },
};
const BF: Record<string, { navn: string; farge: string }> = {
  full: { navn: 'Full metodevurdering', farge: '#2F86B8' },
  forenklet: { navn: 'Forenklet metodevurdering', farge: '#8A5AB0' },
  prisnotat: { navn: 'Prisnotat (Sykehusinnkjøp)', farge: '#2E9E6E' },
  'ikke-oppdrag': { navn: 'Ikke oppdrag', farge: '#E5402A' },
  utsatt: { navn: 'Utsatt', farge: '#DDA21A' },
  avsluttet: { navn: 'Avsluttet', farge: '#B5651D' },
  opprettholdt: { navn: 'Oppdrag opprettholdt', farge: '#8A877F' },
  orientering: { navn: 'Orientering', farge: '#8A877F' },
  annet: { navn: 'Annet', farge: '#8A877F' },
};
const EMA: Record<EmaHendelse['type'], { navn: string; farge: string }> = {
  opinion: { navn: 'Positiv CHMP-opinion', farge: '#2F86B8' },
  godkjent: { navn: 'Markedsføringstillatelse', farge: '#2E9E6E' },
  avslag: { navn: 'Avslag', farge: '#E5402A' },
  trukket: { navn: 'Søknad trukket', farge: '#DDA21A' },
};
const BESTILT = ['full', 'forenklet', 'prisnotat'];
const dagerMellom = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86400000);
const ACCESS_ORD = /blå resept|blåresept|refusjon|nye metoder|beslutningsforum|bestillerforum|metodevurder|sykehusinnkjøp|legemiddeltilgang|tilgang til (nye )?(legemidler|medisiner|behandling)|direktoratet for medisinske produkter|\bdmp\b|fullmaktsgrense|prioriteringsmelding|prioriteringskriter|kostnadseffektiv|terskelverdi/i;

function Merke({ m }: { m?: { navn: string; farge: string } }) {
  if (!m) return null;
  return <span className="merke"><i className="prikk" style={{ background: m.farge }} />{m.navn}</span>;
}

/** Kalender for Beslutningsforum: kommende møter og møtene siste tolv måneder. */
function BsfKalender({ acc, velg }: { acc: AccessData; velg: (dato: string) => void }) {
  const idag = new Date().toISOString().slice(0, 10);
  const fra = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
  const arkiv = new Map((acc.beslutningsforum || []).map((m) => [m.dato, m]));
  const plan = acc.moteplan?.beslutningsforum || [];
  const kommende = plan.filter((d) => d >= idag);
  const tidligere = [...new Set([...arkiv.keys(), ...plan])].filter((d) => d >= fra && d < idag).sort().reverse();
  return (
    <div className="bsf-kalender">
      <h3>Kalender</h3>
      <p className="eyebrow">Kommende møter</p>
      {kommende.length === 0 ? <p className="tomt">Møteplanen for neste halvår er ikke publisert ennå.</p> : (
        <ul className="kalender">
          {kommende.map((d, i) => (
            <li key={d}>
              <time>{datoKort(d)}</time>
              {arkiv.get(d)?.sakslisteSaker?.length
                ? <span>Saksliste publisert: {arkiv.get(d)!.sakslisteSaker!.length} metoder · <a href={arkiv.get(d)!.dokumenter.saksliste} target="_blank" rel="noreferrer">PDF</a><br /><span className="dempet liten-tekst">{arkiv.get(d)!.sakslisteSaker!.map((x) => /\(([^)]+)\)/.exec(x.tittel)?.[1] || x.ider[0]).join(', ')}</span></span>
                : <span>{i === 0 ? 'Neste møte. Saksliste publiseres cirka en uke før.' : 'Planlagt møte'}</span>}
            </li>
          ))}
        </ul>
      )}
      <p className="eyebrow">Siste tolv måneder</p>
      <ul className="kalender">
        {tidligere.map((d) => {
          const m = arkiv.get(d);
          const saker = m?.saker || [];
          const telle = (s: string) => saker.filter((x) => x.status === s).length;
          return (
            <li key={d}>
              <time>{datoKort(d)}</time>
              {!m ? <span className="dempet">Protokoll ikke publisert ennå</span>
                : m.skannet ? <span className="dempet">Skannet protokoll{m.dokumenter.protokoll && <> · <a href={m.dokumenter.protokoll} target="_blank" rel="noreferrer">PDF</a></>}</span>
                : (
                  <span>
                    <button className="lenkeknapp liten" onClick={() => velg(d)}>{saker.length} {saker.length === 1 ? 'beslutning' : 'beslutninger'}</button>
                    <span className="dempet liten-tekst"> {telle('innfort')} innført · {telle('ikke-innfort')} ikke innført{telle('utsatt') ? ` · ${telle('utsatt')} utsatt` : ''}</span>
                  </span>
                )}
            </li>
          );
        })}
      </ul>
      <p className="dempet liten-tekst">Møtedatoer fra <a href={acc.moteplan?.kilde || 'https://www.nyemetoder.no/om-systemet/tidsfrister-og-motedatoer/'} target="_blank" rel="noreferrer">nyemetoder.no</a>. Klikk på antall beslutninger for å gå til møtet.</p>
    </div>
  );
}

// Blå resept satt opp som sidene for Beslutningsforum og Bestillerforum: sakene hos DMP gruppert (til behandling nå,
// deretter vedtak per måned), med filter på utfall og en oversikt i sidefeltet.
const BLA: Record<string, { navn: string; farge: string }> = {
  behandling: { navn: 'Under behandling', farge: '#2F86B8' },
  klokkestopp: { navn: 'Klokkestopp', farge: '#DDA21A' },
  innvilget: { navn: 'Innvilget', farge: '#2E9E6E' },
  avslag: { navn: 'Avslag', farge: '#E5402A' },
  annet: { navn: 'Annet utfall', farge: '#7D7A74' },
};
const blaType = (b: BlaReseptSak) => {
  const t = (b.status || '').toLowerCase();
  if (t.includes('klokkestopp')) return 'klokkestopp';
  if (t.includes('avslag')) return 'avslag';
  if (t.includes('refusjon') || t.includes('innvilget')) return 'innvilget';
  if (!b.avsluttet) return 'behandling';
  return 'annet';
};

function BlaReseptSaker({ bla, norsk }: { bla: BlaResept; norsk: (n?: string) => string | null }) {
  const [valgt, setValgt] = useState<string[]>([]);
  const saker = bla.status.map((b) => ({ ...b, type: blaType(b) })).filter((b) => !valgt.length || valgt.includes(b.type));
  const apne = saker.filter((b) => !b.avsluttet).sort((a, b) => (b.dager || 0) - (a.dager || 0));
  const perMnd = new Map<string, typeof saker>();
  for (const b of saker.filter((x) => x.avsluttet).sort((x, y) => y.avsluttet!.localeCompare(x.avsluttet!))) {
    const k = b.avsluttet!.slice(0, 7);
    perMnd.set(k, [...(perMnd.get(k) || []), b]);
  }
  const mnd = (k: string) => { const t = new Date(`${k}-15`).toLocaleDateString('nb-NO', { month: 'long', year: 'numeric' }); return t.charAt(0).toUpperCase() + t.slice(1); };
  const alle: string[] = bla.status.map(blaType);
  const telle = (t: string) => alle.filter((x) => x === t).length;
  const aar = new Date().getFullYear();
  const vurderinger = bla.vurderinger.filter((v) => (v.aar || 0) >= aar - 1).sort((a, b) => (b.aar || 0) - (a.aar || 0));
  const rad = (b: (typeof saker)[number], i: number) => (
    <li key={i} className="element">
      <div className="element-meta"><Merke m={BLA[b.type]} />{b.dager ? <span className="dempet liten-tekst">{b.dager} dager hos DMP</span> : null}</div>
      <div className="element-innhold">
        <p className="element-tittel">{b.preparat}{b.sykdom && <span className="dempet"> · {b.sykdom}</span>}</p>
        {b.firma && <p className="liten-tekst">{b.firma}{norsk(b.firma) && norsk(b.firma) !== b.firma ? <span className="dempet"> · i Norge: {norsk(b.firma)}</span> : null}</p>}
        <p className="dempet liten-tekst">
          {b.status}{b.avsluttet ? `, ${datoKort(b.avsluttet)}` : ''}{BLA_STATUS_FORKLARING[b.status || ''] ? `. ${BLA_STATUS_FORKLARING[b.status || '']}` : ''}{b.akseptert ? `. Søknaden ble tatt imot ${datoKort(b.akseptert)}.` : ''}
        </p>
      </div>
    </li>
  );
  return (
    <div className="rutenett-sidepanel">
      <Seksjon tittel={`Søknader om blå resept hos DMP (${bla.status.length})`}>
        <Chips valg={Object.entries(BLA).filter(([id]) => alle.includes(id)).map(([id, x]) => ({ id, navn: x.navn }))} valgt={valgt} sett={setValgt} farge={(id) => BLA[id].farge} />
        {saker.length === 0 && <p className="tomt">Ingen saker i utvalget.</p>}
        {apne.length > 0 && (
          <div className="mote">
            <h4>Til behandling nå</h4>
            <ul className="elementer">{apne.map(rad)}</ul>
          </div>
        )}
        {[...perMnd.entries()].map(([k, l]) => (
          <div key={k} className="mote">
            <h4>Avgjort i {mnd(k).toLowerCase()}</h4>
            <ul className="elementer">{l.map(rad)}</ul>
          </div>
        ))}
        <p className="dempet liten-tekst">Kilde: <a href={bla.kilde} target="_blank" rel="noreferrer">DMP, saksbehandlingsstatus for folketrygden</a>. Klokkestopp betyr at DMP venter på dokumentasjon eller svar fra firmaet, og tiden telles ikke som DMPs saksbehandlingstid.</p>
      </Seksjon>
      <aside>
        <div className="bsf-kalender">
          <h3>Oversikt</h3>
          <ul className="kalender">
            <li><time className="bla-tall">{telle('behandling')}</time><span>under behandling hos DMP</span></li>
            <li><time className="bla-tall">{telle('klokkestopp')}</time><span>i klokkestopp, venter på firmaet</span></li>
            <li><time className="bla-tall">{telle('innvilget')}</time><span>innvilget</span></li>
            <li><time className="bla-tall">{telle('avslag')}</time><span>avslag</span></li>
          </ul>
          <p className="eyebrow">Ferdige vurderinger, siste to år ({vurderinger.length})</p>
          {vurderinger.length === 0 ? <p className="tomt">Ingen ferdige vurderinger registrert.</p> : (
            <ul className="kalender">
              {vurderinger.slice(0, 40).map((v, i) => (
                <li key={i}>
                  <time>{v.aar}</time>
                  <span>{v.lenke ? <a href={v.lenke} target="_blank" rel="noreferrer">{v.produkt}</a> : v.produkt}{v.indikasjon && <span className="dempet liten-tekst"> · {v.indikasjon}</span>}{v.kommentar && <><br /><span className="dempet liten-tekst">{v.kommentar}</span></>}</span>
                </li>
              ))}
            </ul>
          )}
        </div>
      </aside>
    </div>
  );
}

/** KI-vurdering av en beslutning: konsekvens og mulig rådgivningsbehov. Detaljene ligger bak en utvidbar seksjon. */
function KiVurdering({ a }: { a: AccessKi }) {
  return (
    <details className="ki-vurdering">
      <summary><span className={`ki-prio ki-prio-${a.prioritet}`}>{a.prioritet === 'høy' ? 'Høy' : a.prioritet === 'middels' ? 'Middels' : 'Lav'} prioritet</span> Mulig betydning og rådgivningsbehov</summary>
      <dl className="ki-dl">
        {a.konsekvenser && <><dt>Konsekvenser</dt><dd>{a.konsekvenser}</dd></>}
        {a.behov && <><dt>Rådgivningsbehov</dt><dd>{a.behov}</dd></>}
        {a.tidspunkt && <><dt>Tidspunkt</dt><dd>{a.tidspunkt}</dd></>}
        {a.prioritetGrunn && <><dt>Prioritet</dt><dd>{a.prioritetGrunn}</dd></>}
        <dt>Usikkerhet</dt><dd>{[a.usikkerhet.mulig, a.usikkerhet.vurdering].filter(Boolean).join(' ')}</dd>
      </dl>
      <p className="dempet liten-tekst">KI-vurdering {new Date(a.dato).toLocaleDateString('nb-NO')} basert på beslutningsteksten i protokollen. Ikke en rådgivervurdering.</p>
    </details>
  );
}

function MoteListe({ moter, kart, status, metoder, norsk, fokus, ki }: { moter: ForumMote[]; kart: Record<string, { navn: string; farge: string }>; status: string[]; metoder: Record<string, Metode>; norsk: (n?: string) => string | null; fokus?: { dato: string; n: number }; ki?: Record<string, AccessKi> }) {
  const [antall, setAntall] = useState(6);
  const vis = moter.map((m) => ({ ...m, saker: (m.saker || []).filter((s) => !status.length || status.includes(s.status)) })).filter((m) => m.saker.length || (m.skannet && !status.length));
  useEffect(() => {
    if (!fokus) return;
    const i = vis.findIndex((m) => m.dato === fokus.dato);
    if (i >= antall) setAntall(i + 1);
    requestAnimationFrame(() => document.getElementById(`mote-${fokus.dato}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }, [fokus]); // eslint-disable-line react-hooks/exhaustive-deps
  if (!vis.length) return <p className="tomt">Ingen saker i utvalget.</p>;
  return (
    <>
      {vis.slice(0, antall).map((m) => (
        <div key={m.dato} id={`mote-${m.dato}`} className="mote">
          <h4>
            {datoKort(m.dato)}
            {m.dokumenter.protokoll && <a className="lenkeknapp liten" href={m.dokumenter.protokoll} target="_blank" rel="noreferrer">Protokoll (PDF)</a>}
            {m.dokumenter.saksliste && <a className="lenkeknapp liten" href={m.dokumenter.saksliste} target="_blank" rel="noreferrer">Saksliste</a>}
            {m.dokumenter.sakspapirer && <a className="lenkeknapp liten" href={m.dokumenter.sakspapirer} target="_blank" rel="noreferrer">Sakspapirer</a>}
          </h4>
          {m.skannet && <p className="dempet liten-tekst">Protokollen er en skannet PDF og kan ikke leses automatisk. Åpne den for å se beslutningene.</p>}
          <ul className="elementer">
            {m.saker.map((s, i) => (
              <li key={i} className="element">
                <div className="element-meta"><span className="type">{s.ider.join(', ')}</span><Merke m={kart[s.status]} /></div>
                <div className="element-innhold">
                  <p className="element-tittel">{s.tittel}</p>
                  <Produsent m={metoder[s.ider[0]]} norsk={norsk} />
                  <p className="dempet liten-tekst">{s.beslutning}</p>
                  {ki?.[`bf-${(s as { sak?: string }).sak}`] && !ki[`bf-${(s as { sak?: string }).sak}`].ingenFunn && <KiVurdering a={ki[`bf-${(s as { sak?: string }).sak}`]} />}
                </div>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {antall < vis.length && <button className="knapp knapp-lys vis-flere" onClick={() => setAntall(antall + 10)}>Vis flere møter ({vis.length - antall} igjen)</button>}{antall > 6 && <button className="knapp knapp-lys vis-flere" onClick={() => setAntall(6)}>Vis færre</button>}
    </>
  );
}

function Produsent({ m, norsk }: { m?: Metode; norsk: (n?: string) => string | null }) {
  if (!m?.selskap) return null;
  const no = norsk(m.selskap);
  return <p className="produsent">Selskap: <b>{m.selskap}</b>{no && <span className="dempet"> · i Norge: {no}</span>}</p>;
}

function MetodeKort({ id, m, ema, norsk }: { id: string; m: Metode; ema?: EmaHendelse[]; norsk: (n?: string) => string | null }) {
  const bf = m.h.find((h) => h.f === 'bf' && BESTILT.includes(h.s));
  const bsf = [...m.h].reverse().find((h) => h.f === 'bsf');
  return (
    <li className="element">
      <div className="element-meta">
        <span className="type">{id}</span>
        {bsf ? <Merke m={BSF[bsf.s]} /> : bf ? <span className="merke"><i className="prikk" style={{ background: '#2F86B8' }} />Bestilt, ikke besluttet ennå</span> : null}
        {bf && bsf && <span className="dempet liten-tekst">{dagerMellom(bf.d, bsf.d)} dager fra bestilling til beslutning</span>}
      </div>
      <div className="element-innhold">
        <p className="element-tittel">{m.tittel}</p>
        <Produsent m={m} norsk={norsk} />
        <ol className="tidslinje">
          {ema?.map((e, i) => <li key={`e${i}`}><time>{datoKort(e.dato)}</time> EMA: {EMA[e.type].navn} ({e.navn})</li>)}
          {m.h.map((h, i) => (
            <li key={i}>
              <time>{datoKort(h.d)}</time> {h.f === 'bf' ? 'Bestillerforum' : 'Beslutningsforum'}: <b>{(h.f === 'bf' ? BF : BSF)[h.s]?.navn || h.s}</b>
              {h.u && <> · <a href={h.u} target="_blank" rel="noreferrer">protokoll</a></>}
              <span className="dempet liten-tekst"> · {h.b.slice(0, 220)}{h.b.length > 220 ? ' …' : ''}</span>
            </li>
          ))}
        </ol>
      </div>
    </li>
  );
}

export type AccessVisning = 'beslutning' | 'bestilling' | 'ema' | 'metode' | 'blaresept';

export function Access({ visning, gaTil }: { visning: AccessVisning; gaTil: (v: AccessVisning) => void }) {
  const { data: acc, feil } = useLat<AccessData>('/api/access');
  const { data, filtrert } = useData();
  const { liste: nyheter } = useNyheter();
  const { data: marked } = useLat<MarkedData>('/api/marked');
  const norsk = useMemo(() => {
    const l = (marked?.selskaper || []).filter((x) => x.orgnr && x.match).map((x) => ({ rx: (() => { try { return new RegExp(x.match!, 'i'); } catch { return null; } })(), navn: x.navn }));
    return (n?: string) => (n ? l.find((x) => x.rx?.test(n))?.navn || null : null);
  }, [marked]);
  const [bsfStatus, setBsfStatus] = useState<string[]>([]);
  const [bsfFokus, setBsfFokus] = useState<{ dato: string; n: number }>();
  const [bfStatus, setBfStatus] = useState<string[]>([]);
  const [emaType, setEmaType] = useState<EmaHendelse['type'][]>([]);
  const [emaFlagg, setEmaFlagg] = useState<string[]>([]);
  const [sok, setSok] = useState('');
  useSendt('metode-sok', setSok);
  const [emaAntall, setEmaAntall] = useState(40);

  const kvartalSpec: GrafSpec | null = useMemo(() => {
    if (!acc?.beslutningsforum) return null;
    const kv = (d: string) => `${d.slice(0, 4)} K${Math.floor((Number(d.slice(5, 7)) - 1) / 3) + 1}`;
    const kvartaler = [...new Set(acc.beslutningsforum.map((m) => kv(m.dato)))].sort();
    return {
      id: 'access-bsf-kvartal', tittel: 'Beslutninger i Beslutningsforum', undertittel: 'Antall metoder per kvartal', form: 'stolpe', stablet: true, enhet: 'metoder',
      kilde: 'Kilde: Protokoller fra Beslutningsforum for nye metoder (nyemetoder.no). Bearbeidet av Wergeland Apenes.',
      kategorier: kvartaler,
      serier: (['innfort', 'ikke-innfort', 'utsatt'] as const).map((s) => ({
        navn: BSF[s].navn, farge: BSF[s].farge,
        data: kvartaler.map((k) => acc.beslutningsforum!.filter((m) => kv(m.dato) === k).flatMap((m) => m.saker || []).filter((x) => x.status === s).length),
      })),
    };
  }, [acc]);

  const bfSpec: GrafSpec | null = useMemo(() => {
    if (!acc?.bestillerforum) return null;
    const aar = new Date(Date.now() - 365 * 86400000).toISOString().slice(0, 10);
    const saker = acc.bestillerforum.filter((m) => m.dato >= aar).flatMap((m) => m.saker || []);
    const typer = Object.keys(BF).filter((s) => saker.some((x) => x.status === s)).sort((a, b) => saker.filter((x) => x.status === b).length - saker.filter((x) => x.status === a).length);
    return {
      id: 'access-bf-typer', tittel: 'Hva bestiller Bestillerforum?', undertittel: 'Beslutninger om metoder siste 12 måneder', form: 'liggende', enhet: 'metoder',
      kilde: 'Kilde: Protokoller fra Bestillerforum for nye metoder (nyemetoder.no). Bearbeidet av Wergeland Apenes.',
      kategorier: typer.map((s) => BF[s].navn),
      serier: [{ navn: 'Metoder', data: typer.map((s) => saker.filter((x) => x.status === s).length), fargerPerPunkt: typer.map((s) => BF[s].farge) }],
    };
  }, [acc]);

  const emaVis = useMemo(() => (acc?.ema || []).filter((e) =>
    (!emaType.length || emaType.includes(e.type)) &&
    emaFlagg.every((f) => (e as unknown as Record<string, unknown>)[f]) &&
    (!sok || `${e.navn} ${e.virkestoff} ${e.omrade.join(' ')} ${e.innehaver}`.toLowerCase().includes(sok.toLowerCase()))), [acc, emaType, emaFlagg, sok]);

  const metodeTreff = useMemo(() => {
    if (!acc?.metoder) return [];
    const q = sok.trim().toLowerCase();
    const l = Object.entries(acc.metoder).filter(([id, m]) => !q || `${id} ${m.tittel} ${m.selskap || ''} ${m.legemiddel || ''}`.toLowerCase().includes(q));
    return l.sort((a, b) => (b[1].h.at(-1)?.d || '').localeCompare(a[1].h.at(-1)?.d || '')).slice(0, 60);
  }, [acc, sok]);

  const emaPerMetode = useMemo(() => {
    const m = new Map<string, EmaHendelse[]>();
    for (const e of acc?.ema || []) for (const id of e.nm || []) m.set(id, [...(m.get(id) || []), e]);
    return m;
  }, [acc]);

  const politisk = useMemo(() => filtrert.filter((e) => ACCESS_ORD.test(`${e.tittel} ${e.fullTittel || ''} ${e.beskrivelse || ''}`)), [filtrert]);
  const etatNyheter = nyheter.filter((n) => ['dmp', 'sykehusinnkjop', 'nyemetoder', 'ema'].includes(n.k));

  if (feil) return <p className="tomt">Kunne ikke laste Access-data.</p>;
  if (!acc) return <p className="laster"><span className="spinner" /> Laster Access-data …</p>;

  return (
    <>
      {(visning === 'ema' || visning === 'metode') && (
        <div className="lokale-filtre">
          <input className="sokefelt" type="search" placeholder={visning === 'ema' ? 'Søk legemiddel, virkestoff, område, selskap …' : 'Søk ID, legemiddel, selskap eller indikasjon …'} value={sok} onChange={(e) => setSok(e.target.value)} />
        </div>
      )}

      {visning === 'beslutning' && (
        <div className="rutenett-sidepanel">
          <Seksjon tittel="Møter i Beslutningsforum">
            <Chips valg={Object.entries(BSF).map(([id, x]) => ({ id, navn: x.navn }))} valgt={bsfStatus} sett={setBsfStatus} farge={(id) => BSF[id].farge} />
            <MoteListe moter={acc.beslutningsforum || []} kart={BSF} status={bsfStatus} metoder={acc.metoder || {}} norsk={norsk} fokus={bsfFokus} ki={acc.ki} />
          </Seksjon>
          <aside>
            <BsfKalender acc={acc} velg={(dato) => { setBsfStatus([]); setBsfFokus({ dato, n: Date.now() }); }} />
            {kvartalSpec && <Graf spec={kvartalSpec} />}
          </aside>
        </div>
      )}
      {visning === 'bestilling' && (
        <div className="rutenett-sidepanel">
          <Seksjon tittel="Møter i Bestillerforum">
            <Chips valg={Object.entries(BF).filter(([id]) => id !== 'annet').map(([id, x]) => ({ id, navn: x.navn }))} valgt={bfStatus} sett={setBfStatus} farge={(id) => BF[id].farge} />
            <MoteListe moter={acc.bestillerforum || []} kart={BF} status={bfStatus} metoder={acc.metoder || {}} norsk={norsk} />
          </Seksjon>
          <aside>{bfSpec && <Graf spec={bfSpec} />}</aside>
        </div>
      )}
      {visning === 'ema' && (
        <Seksjon tittel={`Alle EMA-vedtak siste to år (${emaVis.length})`}>
          <p className="dempet liten-tekst">Alt EMA har behandlet, også avslag, trukne søknader, generika og biotilsvarende. «Anbefalt eller godkjent i EU» viser bare de nye legemidlene som ennå ikke er i Nye metoder, med selskap og vei til Norge.</p>
          <div className="lokale-filtre">
            <Chips valg={(Object.keys(EMA) as EmaHendelse['type'][]).map((id) => ({ id, navn: EMA[id].navn }))} valgt={emaType} sett={setEmaType} farge={(id) => EMA[id].farge} />
            <Chips valg={[{ id: 'orphan', navn: 'Sjeldne (orphan)' }, { id: 'prime', navn: 'PRIME' }, { id: 'atmp', navn: 'Avansert terapi (ATMP)' }, { id: 'betinget', navn: 'Betinget godkjenning' }]} valgt={emaFlagg} sett={setEmaFlagg} />
          </div>
          <ul className="elementer">
            {emaVis.slice(0, emaAntall).map((e, i) => (
              <li key={i} className="element">
                <div className="element-meta"><Merke m={EMA[e.type]} /><time>{datoKort(e.dato)}</time></div>
                <div className="element-innhold">
                  <p className="element-tittel"><a href={e.url} target="_blank" rel="noreferrer">{e.navn}</a> <span className="dempet">({e.virkestoff})</span></p>
                  {e.indikasjon && <p className="dempet liten-tekst">{e.indikasjon.slice(0, 260)}{e.indikasjon.length > 260 ? ' …' : ''}</p>}
                  <div className="element-merker">
                    {e.omrade.map((o) => <span key={o} className="stikkord">{o}</span>)}
                    {e.orphan && <span className="stikkord">Orphan</span>}{e.prime && <span className="stikkord">PRIME</span>}{e.atmp && <span className="stikkord">ATMP</span>}
                    {e.betinget && <span className="stikkord">Betinget</span>}{e.biotilsvarende && <span className="stikkord">Biotilsvarende</span>}{e.generisk && <span className="stikkord">Generisk</span>}
                    {e.innehaver && <span className="dempet liten-tekst">{e.innehaver}{norsk(e.innehaver) ? ` · i Norge: ${norsk(e.innehaver)}` : ''}</span>}
                    {e.nm?.map((id) => <button key={id} className="tema-merke" onClick={() => { setSok(id); gaTil('metode'); }}>Nye metoder {id}</button>)}
                  </div>
                </div>
              </li>
            ))}
          </ul>
          {emaAntall < emaVis.length && <button className="knapp knapp-lys vis-flere" onClick={() => setEmaAntall(emaAntall + 80)}>Vis flere ({emaVis.length - emaAntall} igjen)</button>}{emaAntall > 40 && <button className="knapp knapp-lys vis-flere" onClick={() => setEmaAntall(40)}>Vis færre</button>}
          <p className="dempet liten-tekst">Kilde: EMAs åpne legemiddeldata. Etter positiv opinion fra CHMP fatter EU-kommisjonen vedtak om markedsføringstillatelse, normalt innen 67 dager. Deretter kan legemidlet bestilles inn i Nye metoder.</p>
        </Seksjon>
      )}
      {visning === 'metode' && (
        <Seksjon tittel={sok ? `Metoder som matcher «${sok}»` : 'Sist behandlede metoder'}>
          {metodeTreff.length === 0 && <p className="tomt">Ingen metoder funnet. Søk på ID (f.eks. ID2025_052), virkestoff eller merkenavn.</p>}
          <ul className="elementer">{metodeTreff.map(([id, m]) => <MetodeKort key={id} id={id} m={m} ema={emaPerMetode.get(id)} norsk={norsk} />)}</ul>
        </Seksjon>
      )}
      {visning === 'blaresept' && (
        <>
          {acc.blaresept && <BlaReseptSaker bla={acc.blaresept} norsk={norsk} />}
          <div className="rutenett-2">
            <Seksjon tittel={`Siste fra DMP, Sykehusinnkjøp og EMA (${etatNyheter.length})`}>
              {etatNyheter.length === 0 ? <p className="tomt">Ingen saker ennå.</p> : <ul className="elementer">{etatNyheter.slice(0, 25).map((n) => <NyhetRad key={n.url} n={n} />)}</ul>}
            </Seksjon>
            <Seksjon tittel={`På Stortinget og i regjeringen (${politisk.length})`}>
              <p className="dempet liten-tekst">Spørsmål, saker og høringer om blå resept, refusjon, Nye metoder, DMP og prioritering i valgt periode.</p>
              <ElementListe liste={politisk} side={15} />
            </Seksjon>
          </div>
        </>
      )}
      {data.nyhetskilder?.some((k) => k.id === 'sykehusinnkjop' && k.status && !k.status.funnet) && (
        <p className="dempet liten-tekst">Sykehusinnkjøp var ikke tilgjengelig ved siste oppdatering.</p>
      )}
    </>
  );
}
