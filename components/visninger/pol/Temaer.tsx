'use client';
// WA Helse › Politikk › Helsepolitiske temaer: temagrupper, fritt søk og en side per tema.
import { useEffect, useMemo, useState } from 'react';
import { useData, Seksjon, Portrett, PartiMerke, useUnderside } from '../../felles';
import { Graf } from '../../Graf';
import { useLat } from '../Innspill';
import { horingsfrist } from '../pa/regjering/felles';
import { NyhetRad, useNyheter, type NyhetMedUrl } from '../Nyheter';
import { S, api } from '@/lib/sektor';
import { dagerSiden, datoKort, datoTid, maneder, mndNavn, mndNokkel } from '@/lib/analyse';
import { PARTIER, PARTI_REKKEFOLGE, partiFarge } from '@/lib/parti';
import {
  TEMADEF, TEMAGRUPPER, treffTema, treffTemaDebatt, erSokebasert, sokTekst, elementTekst, kalenderHendelser, iDag, perioder, maanederI, plussMnd,
  sakStatus, partiI, voteringerFor, gaTil, type TemaDef,
} from '@/lib/politikk';
import type { AccessData, DebattData, Element } from '@/lib/types';
import { SPORSMAL_TYPER } from '@/lib/types';
import type { GrafSpec } from '@/lib/graf';
import { FolgKnapp, FOLG_TEMAER, KildeMerke, KortListe, PolRad, polType, useSelskapsKobling, type PolType } from './felles';
import { DebattRadVis, debattRader, type DebattRad } from './Saker';
import { KalKortListe, TYPE_FARGE, Utvalg } from './Oversikt';
import { apneProfil } from '../ks/felles';

interface Los { id: string; navn: string; def?: TemaDef; treff: (e: Element) => boolean; treffDeb: (d: DebattRad) => boolean; treffNyhet: (n: NyhetMedUrl) => boolean; sok?: string; merknad?: string }

/** Finner temaet bak en id: et tema i listen, et tema eller undertema i klassifiseringen, eller et fritt søk («sok:diabetes»). */
function losTema(id: string, data: ReturnType<typeof useData>['data'], undertemaNavn: (u: string) => string): Los {
  // Et ukjent tema i adressen (f.eks. #politikk/temaer/diabetes) blir et fritt søk i stedet for en tom side.
  const kjent = id.startsWith('sok:') || id.includes('/') || TEMADEF.some((t) => t.id === id) || data.taksonomi.temaer.some((t) => t.id === id);
  if (!kjent) id = `sok:${id}`;
  if (id.startsWith('sok:')) {
    const q = id.slice(4);
    const s = sokTekst(q);
    return { id, navn: `«${q}»`, sok: q, treff: (e) => s(`${elementTekst(e)} ${e.til || ''}`), treffDeb: (d) => s(`${d.del.tittel} ${d.del.innlegg.slice(0, 3).map((i) => i.tekst).join(' ')}`), treffNyhet: (n) => s(`${n.t} ${n.i || ''}`),
      merknad: 'Fritt søk: alle ordene må stå i tittelen, beskrivelsen eller stikkordene. Treffene er ikke kontrollert manuelt.' };
  }
  if (id.includes('/')) {
    const tema = id.split('/')[0];
    return { id, navn: undertemaNavn(id), treff: (e) => !!e.undertemaer?.includes(id), treffDeb: (d) => !!d.del.undertemaer?.includes(id), treffNyhet: (n) => !!n.und?.includes(id), merknad: `Undertema under ${data.taksonomi.temaer.find((t) => t.id === tema)?.navn || tema}.` };
  }
  const def = TEMADEF.find((t) => t.id === id) || (data.taksonomi.temaer.some((t) => t.id === id) ? { id, navn: data.taksonomi.temaer.find((t) => t.id === id)!.navn, grupper: [], tema: id } : undefined);
  if (!def) return { id, navn: id, treff: () => false, treffDeb: () => false, treffNyhet: () => false };
  return {
    id, navn: def.navn, def,
    treff: (e) => treffTema(def, e), treffDeb: (d) => treffTemaDebatt(def, d.del),
    treffNyhet: (n) => (def.tema ? !!n.tem?.includes(def.tema) : false) || (def.under ? !!n.und?.some((u) => def.under!.includes(u)) : false) || (!!def.ord && def.ord.test(`${n.t} ${n.i || ''}`)),
    merknad: erSokebasert(def) ? 'Søkebasert tema: treff på ord i tittelen og beskrivelsen, ikke en egen kategori i klassifiseringen.' : def.under ? 'Undertema i klassifiseringen, i tillegg til treff på ord i tittelen.' : undefined,
  };
}

export function TemaSider({ valgt, setValgt }: { valgt: string | null; setValgt: (t: string | null) => void }) {
  // Temaet ligger i adressen (#politikk/temaer/<tema>), slik at det kan lenkes til og tilbakeknappen virker.
  const [under, setUnder] = useUnderside();
  useEffect(() => {
    if (!valgt) return;
    if (valgt !== under) setUnder(valgt);
    setValgt(null);
  }, [valgt]); // eslint-disable-line react-hooks/exhaustive-deps
  const id = valgt || under;
  if (id) return <TemaSide key={id} id={id} tilbake={() => setUnder('')} />;
  return <TemaOversikt apne={setUnder} />;
}

function TemaOversikt({ apne }: { apne: (id: string) => void }) {
  const { data } = useData();
  const [q, setQ] = useState('');
  const stat = useMemo(() => TEMADEF.map((t) => {
    const l = data.elementer.filter((e) => dagerSiden(e.dato) <= 180 && treffTema(t, e));
    const n90 = l.filter((e) => dagerSiden(e.dato) <= 90).length;
    const iPer = data.elementer.filter((e) => e.sesjon >= `${data.meta.periode.slice(0, 4)}-` && treffTema(t, e)).length;
    return { t, n90, forrige: l.length - n90, iPer };
  }), [data]);
  const topp = [...stat].sort((a, b) => b.n90 - a.n90).slice(0, 12);
  const graf: GrafSpec = {
    id: 'temaer-90', tittel: `${S().id === 'helse' ? 'Helsepolitiske temaer' : 'Politiske temaer'} siste 90 dager`, undertittel: 'Saker, høringer, spørsmål og regjeringsdokumenter. Klikk på en stolpe for å åpne temaet.', form: 'liggende', enhet: 'stk',
    kategorier: topp.map((x) => x.t.navn),
    serier: [{ navn: 'Siste 90 dager', data: topp.map((x) => x.n90), farge: '#2F86B8' }, { navn: '90 dager før', data: topp.map((x) => x.forrige), farge: '#B9C7D3' }],
    merknad: 'En sak kan høre til flere temaer, så tallene kan ikke legges sammen.', kilde: 'Stortinget og regjeringen.no',
  };
  return (
    <div className="pol-temaer">
      <form className="tema-sok" onSubmit={(e) => { e.preventDefault(); if (q.trim()) apne(`sok:${q.trim()}`); }}>
        <input className="stort-sok" type="search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="Søk etter et tema, for eksempel diabetes, migrene, MS, fedme eller brystkreft" aria-label="Søk etter et tema" />
        <button className="knapp" type="submit" disabled={!q.trim()}>Søk</button>
      </form>
      {TEMAGRUPPER.map((g) => {
        const l = stat.filter((x) => x.t.grupper.includes(g.id)).sort((a, b) => b.n90 - a.n90);
        return (
          <section key={g.id} className="temagruppe">
            <h3 className="temagruppe-tittel">{g.navn}</h3>
            <div className="temakort-rutenett kompakt">
              {l.map(({ t, n90, forrige, iPer }) => {
                const endr = forrige ? Math.round(((n90 - forrige) / forrige) * 100) : null;
                return (
                  <button key={t.id} className="temakort" onClick={() => apne(t.id)}>
                    <span className="temakort-navn">{t.navn}</span>
                    <span className="temakort-tall">{n90}<span className="dempet liten-tekst"> siste 90 d.</span></span>
                    <span className="dempet liten-tekst">
                      {endr !== null ? <span className={endr > 0 ? 'opp' : endr < 0 ? 'ned' : ''}>{endr > 0 ? '▲' : endr < 0 ? '▼' : '–'} {Math.abs(endr)} % fra forrige 90 d.</span> : 'Ingen å sammenligne med'}
                      {' · '}{iPer} i perioden
                    </span>
                    {erSokebasert(t) && <span className="kilde-merke kilde-auto">Søkebasert</span>}
                  </button>
                );
              })}
            </div>
          </section>
        );
      })}
      <Graf spec={graf} onPunkt={(k) => apne(topp[k].t.id)} />
      <p className="dempet liten-tekst">Et tema kan høre til flere grupper. Temaene bygger på den automatiske sorteringen av sakene (KI fra 2021, nøkkelord før), og noen få er søkebaserte.</p>
    </div>
  );
}

function TemaSide({ id, tilbake }: { id: string; tilbake: () => void }) {
  const c = useData();
  const { data, undertemaNavn } = c;
  const los = useMemo(() => losTema(id, data, undertemaNavn), [id, data, undertemaNavn]);
  const { data: deb } = useLat<DebattData>(api('debatter'));
  const { data: acc } = useLat<AccessData>(S().id === 'helse' ? '/api/access' : '');
  const { liste: nyheter } = useNyheter();
  const { finn, kunder } = useSelskapsKobling();
  const [utvalg, setUtvalg] = useState<{ tittel: string; liste: Element[] } | null>(null);

  const alle = useMemo(() => data.elementer.filter(los.treff).sort((a, b) => String(b.dato).localeCompare(String(a.dato))), [data, los]);
  const pers = perioder(data);
  const naa = pers.find((p) => p.pagar)!;
  const iPeriode = alle.filter((e) => e.sesjon >= naa.fra);
  const debatter = useMemo(() => debattRader(deb).filter(los.treffDeb).sort((a, b) => String(b.dato).localeCompare(String(a.dato))), [deb, los]);
  const media = useMemo(() => nyheter.filter(los.treffNyhet), [nyheter, los]);

  const saker = iPeriode.filter((e) => e.type === 'sak' || e.type === 'horing' || e.type === 'regjering');
  const sporsmal = alle.filter((e) => SPORSMAL_TYPER.includes(e.type));
  const frister = useMemo(() => kalenderHendelser(data, acc, horingsfrist).filter((h) => h.dato.slice(0, 10) >= iDag() && h.element && alle.some((e) => e.id === h.element)), [data, acc, alle]);

  // Status og utvikling (sammendrag av dataene)
  const n90 = alle.filter((e) => dagerSiden(e.dato) <= 90).length;
  const f90 = alle.filter((e) => dagerSiden(e.dato) > 90 && dagerSiden(e.dato) <= 180).length;
  const tilBeh = iPeriode.filter((e) => sakStatus(e) === 'til').length;
  const sp90 = sporsmal.filter((e) => dagerSiden(e.dato) <= 365);
  const partiTell = new Map<string, number>();
  for (const e of sp90) { const p = e.fra && partiI(data, e.fra); if (p) partiTell.set(p, (partiTell.get(p) || 0) + 1); }
  const mestParti = [...partiTell.entries()].sort((a, b) => b[1] - a[1])[0];
  const siste = alle.find((e) => e.type !== 'skriftlig' && e.type !== 'muntlig') || alle[0];

  // Politikere: spørsmål, forslag og innlegg om temaet
  const politikere = useMemo(() => {
    const m = new Map<string, { sp: number; fo: number; inn: number }>();
    const add = (id: string | undefined, k: 'sp' | 'fo' | 'inn') => { if (!id || !data.personer[id]) return; const x = m.get(id) || { sp: 0, fo: 0, inn: 0 }; x[k]++; m.set(id, x); };
    for (const e of alle) { if (SPORSMAL_TYPER.includes(e.type)) add(e.fra, 'sp'); for (const f of e.forslagstillere || []) add(f, 'fo'); }
    for (const d of debatter) for (const i of d.del.innlegg) add(i.p, 'inn');
    return [...m.entries()].map(([pid, x]) => ({ pid, ...x, sum: x.sp + x.fo + x.inn })).sort((a, b) => b.sum - a.sum);
  }, [alle, debatter, data]);

  // Hva partiene har sagt: enkeltrepresentantenes aktivitet per parti, holdt adskilt fra voteringene
  const perParti = useMemo(() => {
    const m = new Map<string, { sp: number; fo: number; inn: number; navn: Set<string> }>();
    const per = (e: Element) => data.meta.perioder?.find((p) => e.sesjon >= p.fra && e.sesjon <= p.til)?.id;
    const add = (parti: string | undefined, k: 'sp' | 'fo' | 'inn', navn?: string) => { if (!parti || !PARTIER[parti]) return; const x = m.get(parti) || { sp: 0, fo: 0, inn: 0, navn: new Set() }; x[k]++; if (navn) x.navn.add(navn); m.set(parti, x); };
    for (const e of iPeriode) {
      if (SPORSMAL_TYPER.includes(e.type) && e.fra) add(partiI(data, e.fra, per(e)), 'sp', data.personer[e.fra]?.navn);
      for (const f of e.forslagstillere || []) add(partiI(data, f, per(e)), 'fo', data.personer[f]?.navn);
    }
    for (const d of debatter.filter((x) => x.sesjon >= naa.fra)) for (const i of d.del.innlegg) add(i.parti, 'inn', i.navn);
    return PARTI_REKKEFOLGE.filter((p) => m.has(p)).map((p) => ({ p, ...m.get(p)! }));
  }, [iPeriode, debatter, data, naa]);
  const stemmeSaker = useMemo(() => alle.filter((e) => e.type === 'sak' && voteringerFor(data, Number(e.id.replace('sak-', ''))).length > 0).slice(0, 5), [alle, data]);

  const selskaper = useMemo(() => {
    const m = new Map<string, { navn: string; n: number; manuell: boolean }>();
    for (const e of alle.slice(0, 600)) for (const { s, kilde } of finn(e)) { const x = m.get(s.nokkel) || { navn: s.navn, n: 0, manuell: false }; x.n++; if (kilde === 'manuell') x.manuell = true; m.set(s.nokkel, x); }
    return [...m.entries()].sort((a, b) => b[1].n - a[1].n).slice(0, 12);
  }, [alle, finn]);

  // Utvikling over tid i inneværende periode, per kilde
  const typer: PolType[] = ['sporsmal', 'sak', 'horing', 'regjering'];
  const navn: Record<PolType, string> = { sporsmal: 'Spørsmål', sak: 'Stortingssaker', horing: 'Høringer', regjering: 'Regjeringen', debatt: 'Debatter' };
  const mnd = maneder(naa.start.slice(0, 7));
  const tidSpec: GrafSpec = {
    id: `tema-tid-${id}`, tittel: `${los.navn}: utvikling per måned`, undertittel: `Stortingsperioden ${naa.navn}. Klikk på et punkt for å se sakene.`, form: 'linje', enhet: 'stk',
    kategorier: mnd.map(mndNavn),
    serier: [
      ...typer.map((t) => ({ navn: navn[t], farge: TYPE_FARGE[t], data: mnd.map((m) => iPeriode.filter((e) => e.dato && mndNokkel(e.dato) === m && polType(e) === t).length) })),
      ...(media.length ? [{ navn: 'I mediene', farge: '#7D7A74', data: mnd.map((m) => media.filter((n) => n.d.slice(0, 7) === m).length) }] : []),
    ],
    merknad: `Siste måned er ikke komplett.${media.length ? ' Mediene: bare kildene ${S().navn} henter, og bare tilbake til da innhentingen startet.' : ''}`,
    kilde: `Stortinget, regjeringen.no og ${S().id === 'helse' ? 'helsemediene' : 'fagmediene'}`,
  };
  // Sammenligning av like lange tidsrom: de første N månedene i hver periode
  const nMnd = Math.max(1, maanederI(naa));
  const sammen = pers.map((p) => {
    const slutt = plussMnd(p.start, nMnd);
    const l = alle.filter((e) => e.dato && e.dato.slice(0, 10) >= p.start && e.dato.slice(0, 10) < slutt && (!p.slutt || e.dato.slice(0, 10) < p.slutt));
    const harData = data.elementer.some((e) => e.dato && e.dato.slice(0, 10) >= p.start && e.dato.slice(0, 10) < slutt);
    return { p, l, harData };
  });
  const sammenSpec: GrafSpec = {
    id: `tema-perioder-${id}`, tittel: `${los.navn}: de første ${nMnd} månedene i hver periode`, undertittel: 'Like lange tidsrom fra periodens start. Klikk på en stolpe for å se sakene.', form: 'stolpe', enhet: 'stk',
    kategorier: sammen.map((x) => x.p.navn + (x.harData ? '' : ' (mangler data)')),
    serier: (['sporsmal', 'sak', 'horing'] as PolType[]).map((t) => ({ navn: navn[t], farge: TYPE_FARGE[t], data: sammen.map((x) => (x.harData ? x.l.filter((e) => polType(e) === t).length : null)) })) as GrafSpec['serier'],
    merknad: 'Regjeringens dokumenter er utelatt fordi de bare er med fra 2024. 2017–2021 er sortert med nøkkelord, de senere periodene med KI, så tallene er ikke helt like målt.',
    kilde: 'Stortinget',
  };
  const partiSpec: GrafSpec = {
    id: `tema-parti-${id}`, tittel: `${los.navn}: aktivitet per parti`, undertittel: `Spørsmål, forslag og debattinnlegg i ${naa.navn}`, form: 'liggende', stablet: true, enhet: 'stk',
    kategorier: perParti.map((x) => PARTIER[x.p].navn),
    serier: [
      { navn: 'Spørsmål', data: perParti.map((x) => x.sp), farge: TYPE_FARGE.sporsmal },
      { navn: 'Forslag', data: perParti.map((x) => x.fo), farge: TYPE_FARGE.sak },
      { navn: 'Debattinnlegg', data: perParti.map((x) => x.inn), farge: TYPE_FARGE.debatt },
    ],
    merknad: 'Aktivitet er ikke det samme som innflytelse eller standpunkt.',
  };

  return (
    <div className="tema-side">
      <button className="lenkeknapp" onClick={tilbake}>← Alle temaer</button>
      <div className="sak-hode">
        <h2 className="side-tittel">{los.navn}</h2>
        <div className="handlingsrad">
          {!los.sok && <FolgKnapp id={los.def?.tema && !los.def.under ? los.def.tema : id} navn={FOLG_TEMAER} hva="temaet" />}
          <button className="knapp knapp--stille" onClick={() => gaTil('polalle', los.def && TEMADEF.some((t) => t.id === los.def!.id) ? { tema: los.def.id } : { q: los.sok || los.navn })}>Alle saker om temaet</button>
        </div>
        {los.merknad && <p className="dempet liten-tekst">{los.merknad}</p>}
      </div>

      {alle.length === 0 ? <p className="tomt">Ingen saker, spørsmål eller dokumenter om temaet i dataene.</p> : (
        <>
          <Seksjon tittel="Status og utvikling">
            <ul className="status-punkter">
              <li><b>{n90}</b> saker, spørsmål og dokumenter siste 90 dager{f90 ? <> ({n90 >= f90 ? 'opp' : 'ned'} fra {f90} de 90 dagene før)</> : null}.</li>
              <li>I {naa.navn}: {iPeriode.filter((e) => e.type === 'sak').length} stortingssaker ({tilBeh} til behandling), {iPeriode.filter((e) => e.type === 'horing').length} høringer, {iPeriode.filter((e) => SPORSMAL_TYPER.includes(e.type)).length} spørsmål og {iPeriode.filter((e) => e.type === 'regjering').length} dokumenter fra regjeringen.</li>
              {mestParti && <li>Flest spørsmål siste år: {PARTIER[mestParti[0]]?.navn} ({mestParti[1]}).</li>}
              {siste && <li>Sist: <a href={`#politikk/polalle/${siste.id}`}>{siste.tittel}</a> ({siste.dato ? datoKort(siste.dato.slice(0, 10)) : ''}).</li>}
            </ul>
            <p className="dempet liten-tekst"><KildeMerke type="auto" /> Sammendraget er regnet ut av dataene fra Stortinget og regjeringen.no, oppdatert {datoTid(data.meta.oppdatert)}.</p>
          </Seksjon>

          <div className="rutenett-sidepanel">
            <div>
              {saker.length > 0 && <Seksjon tittel="Aktuelle politiske saker"><KortListe liste={saker} start={6} render={(e) => <PolRad key={e.id} e={e} />} /></Seksjon>}

              {(perParti.length > 0 || stemmeSaker.length > 0) && (
                <Seksjon tittel="Hva har partiene sagt?">
                  {stemmeSaker.length > 0 && (
                    <>
                      <h4 className="eyebrow">Partienes standpunkt i voteringer om temaet</h4>
                      <p className="dempet liten-tekst">Hvordan partiet stemte (flertallet av partiets representanter i salen) i voteringer med navneopprop.</p>
                      <StemmeOversikt saker={stemmeSaker} />
                    </>
                  )}
                  {perParti.length > 0 && (
                    <>
                      <h4 className="eyebrow">Enkeltrepresentanter som har tatt opp temaet ({naa.navn})</h4>
                      <p className="dempet liten-tekst">Spørsmål, forslag og innlegg fra representantene. Det er ikke nødvendigvis partiets standpunkt.</p>
                      <ul className="parti-aktivitet">
                        {perParti.map((x) => <li key={x.p}><PartiMerke parti={x.p} /> <span>{[x.sp && `${x.sp} spørsmål`, x.fo && `${x.fo} forslag`, x.inn && `${x.inn} innlegg`].filter(Boolean).join(', ')}</span> <span className="dempet liten-tekst">{[...x.navn].slice(0, 3).join(', ')}{x.navn.size > 3 ? ' m.fl.' : ''}</span></li>)}
                      </ul>
                    </>
                  )}
                </Seksjon>
              )}

              {(sporsmal.length > 0 || debatter.length > 0) && (
                <Seksjon tittel="Spørsmål og debatter">
                  {sporsmal.length > 0 && <KortListe liste={sporsmal} start={5} render={(e) => <PolRad key={e.id} e={e} visTemaer={false} />} />}
                  {debatter.length > 0 && <><h4 className="eyebrow">Debatter</h4><KortListe liste={debatter} start={4} render={(r) => <DebattRadVis key={r.id} r={r} />} /></>}
                </Seksjon>
              )}

              {media.length > 0 && <Seksjon tittel="I mediene"><KortListe liste={media} start={5} klasse="elementer" render={(n) => <NyhetRad key={n.url} n={n} />} /></Seksjon>}
            </div>
            <aside>
              {frister.length > 0 && <Seksjon tittel="Kommende frister"><KalKortListe liste={frister.slice(0, 6)} /></Seksjon>}
              {politikere.length > 0 && (
                <Seksjon tittel="Politikere som har tatt opp temaet">
                  <ul className="person-kort-liste">
                    {politikere.slice(0, 10).map((x) => (
                      <li key={x.pid}>
                        <button className="person-kort" onClick={() => c.visPerson(x.pid)}>
                          <Portrett id={x.pid} str={36} />
                          <span><b>{data.personer[x.pid].navn}</b> <PartiMerke parti={data.personer[x.pid].parti} /><br /><span className="dempet liten-tekst">{[x.sp && `${x.sp} spørsmål`, x.fo && `${x.fo} forslag`, x.inn && `${x.inn} innlegg`].filter(Boolean).join(', ')}</span></span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </Seksjon>
              )}
              {selskaper.length > 0 && (
                <Seksjon tittel="Relevante selskaper">
                  <ul className="kortliste">{selskaper.map(([n, x]) => <li key={n}><button className="lenkeknapp" onClick={() => apneProfil(n)}>{x.navn}</button>{kunder[n]?.status === 'kunde' ? ' (kunde)' : kunder[n]?.status === 'prospekt' ? ' (prospekt)' : ''} <span className="dempet liten-tekst">{x.n} {x.n === 1 ? 'sak' : 'saker'}</span></li>)}</ul>
                  <p className="dempet liten-tekst"><KildeMerke type="auto" /> Selskaper som nevnes i sakene, pluss koblinger teamet har lagt til.</p>
                </Seksjon>
              )}
            </aside>
          </div>

          <h2 className="del-overskrift">Utvikling over tid</h2>
          <Graf spec={tidSpec} onPunkt={(k, s) => { if (s < typer.length) setUtvalg({ tittel: `${navn[typer[s]]} i ${mndNavn(mnd[k])}`, liste: iPeriode.filter((e) => e.dato && mndNokkel(e.dato) === mnd[k] && polType(e) === typer[s]) }); }} />
          {utvalg && <Utvalg tittel={utvalg.tittel} liste={utvalg.liste} lukk={() => setUtvalg(null)} />}
          <div className="rutenett-2">
            {pers.length > 1 && <Graf spec={sammenSpec} onPunkt={(k, s) => { const t = (['sporsmal', 'sak', 'horing'] as PolType[])[s]; setUtvalg({ tittel: `${navn[t]}, ${sammen[k].p.navn} (første ${nMnd} måneder)`, liste: sammen[k].l.filter((e) => polType(e) === t) }); }} />}
            {perParti.length > 0 && <Graf spec={partiSpec} />}
          </div>
        </>
      )}
    </div>
  );
}

/** Partienes stemmer i de siste sakene om temaet med personlige voteringer (innstillingen eller første votering). */
function StemmeOversikt({ saker }: { saker: Element[] }) {
  const { data } = useData();
  const rader = saker.map((e) => {
    const v = voteringerFor(data, Number(e.id.replace('sak-', '')));
    return { e, v: v.find((x) => x.ty === 'innstilling') || v[0] };
  }).filter((x) => x.v);
  const partier = PARTI_REKKEFOLGE.filter((p) => rader.some((r) => r.v!.p[p] !== undefined));
  return (
    <div className="tabell-wrap">
      <table className="tabell stemmer">
        <thead><tr><th>Sak</th>{partier.map((p) => <th key={p}><PartiMerke parti={p} /></th>)}</tr></thead>
        <tbody>
          {rader.map(({ e, v }) => (
            <tr key={e.id}>
              <td><a href={`#politikk/polalle/${e.id}`}>{e.tittel}</a><br /><span className="dempet liten-tekst">{v!.tema || 'Votering'} · {v!.v === 1 ? 'vedtatt' : v!.v === 0 ? 'forkastet' : ''}</span></td>
              {partier.map((p) => <td key={p} className={v!.p[p] === 1 ? 'for' : v!.p[p] === -1 ? 'mot' : ''} style={{ ['--pf' as string]: partiFarge(p) }}>{v!.p[p] === 1 ? 'For' : v!.p[p] === -1 ? 'Mot' : ''}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
