'use client';
// WA Public Affairs › Marked: markedsoversikt per hovedsektor, selskapsregister, sammenligning og selskapsprofil.
// Bygger på selskapsuniverset fra Brønnøysundregistrene. Registeret er et markedsregister og ikke en salgsliste:
// ingen selskaper blir prospekter fordi de står her. Kunderelasjon hentes fra de eksisterende CRM-ene (org.nr.).
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { Seksjon, Segment, Stat, useUnderside } from '../../../felles';
import { Graf } from '../../../Graf';
import { Logo } from '../../Marked';
import { Notater } from '../../kunder';
import { dato } from '../overvaking/felles';
import { tilRadar, MULIGHETNAVN, KategoriMerke as KatMerke } from '../overvaking/radar/felles';
import type { Kategori } from '@/lib/radar/kvalitet';
import { TYPENAVN, type MulighetKi, type MulighetStatus, type SignalType } from '@/lib/radar/typer';
import type { GrafSpec } from '@/lib/graf';
import type { Selskap } from '@/lib/types';

const KILDE = 'Kilde: Brønnøysundregistrene (Enhetsregisteret og Regnskapsregisteret). Bearbeidet av Wergeland Apenes.';
const kr = (n?: number | null) => (n == null ? '–' : Math.abs(n) >= 1e9 ? `${(n / 1e9).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} mrd.` : `${Math.round(n / 1e6).toLocaleString('nb-NO')} mill.`);
const tall = (n?: number | null) => (n == null ? '–' : n.toLocaleString('nb-NO'));
const pst = (x?: number | null) => (x == null ? '–' : `${x >= 0 ? '+' : ''}${(x * 100).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} %`);
const REL_NAVN: Record<string, string> = { kunde: 'Kunde', prospekt: 'I salgsoppfølging', tidligere: 'Tidligere kunde', ingen: '' };
const REL_FARGE: Record<string, string> = { kunde: '#2E9E6E', prospekt: '#2F86B8', tidligere: '#8A877F' };
export const profilLenkePa = (orgnr: string) => `#pamarked/pprofil/${orgnr}`;
const tilProfil = (orgnr: string) => { location.hash = profilLenkePa(orgnr).slice(1); window.scrollTo({ top: 0 }); };

function useJson<T>(url: string | null) {
  const [d, setD] = useState<T | null>(null);
  const [feil, setFeil] = useState('');
  const [laster, setLaster] = useState(false);
  useEffect(() => {
    if (!url) return;
    let av = false; setLaster(true); setFeil('');
    fetch(url, { cache: 'no-store' }).then(async (r) => { const j = await r.json(); if (!r.ok) throw new Error(j.feil || `Feil ${r.status}`); if (!av) setD(j); })
      .catch((e) => { if (!av) setFeil((e as Error).message); }).finally(() => { if (!av) setLaster(false); });
    return () => { av = true; };
  }, [url]);
  return { d, feil, laster };
}
const Laster = ({ feil }: { feil?: string }) => (feil ? <p className="advarsel">Kunne ikke hente data: {feil}</p> : <p className="laster"><span className="spinner" /> Laster …</p>);

interface Kontroll { referanseaar: number; eldreRegnskap: number; utenRegnskap: number; utenlandskValuta: number; konserntall: number; iKonsernMedSpiss: number; annetRegnskapsaar: number }
interface Sum { antall: number; omsetning: number; ansatte: number; medRegnskap: number; vekst: number | null; vekstAar?: [number, number]; kontroll?: Kontroll }
const OM_TALLENE = 'For morselskap med konsernregnskap brukes konserntallet, og datterselskapene i registeret telles ikke i tillegg. Konsernregnskapet eliminerer handel innad i hvert konsern, men handel mellom ulike virksomheter i registeret er ikke eliminert. Konserntall kan også omfatte virksomhet i utlandet og i andre sektorer. Hver virksomhet telles i én hovedsektor.';
/** Datakontrollen bak summene: regnskapsår, valuta og konsern */
function Datakontroll({ k }: { k?: Kontroll }) {
  if (!k) return null;
  return (
    <details className="pa-datakontroll liten-tekst">
      <summary>Om tallene og datakontroll</summary>
      <ul>
        <li>Regnskapsår: summene bygger på regnskap for {k.referanseaar} og {k.referanseaar - 1}{k.annetRegnskapsaar ? ` (${tall(k.annetRegnskapsaar)} virksomheter har ${k.referanseaar - 1} eller avvikende regnskapsår som siste regnskap)` : ''}.</li>
        {k.eldreRegnskap > 0 && <li>{tall(k.eldreRegnskap)} virksomheter har bare eldre regnskap og er holdt utenfor omsetningssummen.</li>}
        {k.utenRegnskap > 0 && <li>{tall(k.utenRegnskap)} virksomheter har ikke regnskap med omsetning i Regnskapsregisteret (f.eks. banker, stiftelser og nye selskaper).</li>}
        {k.utenlandskValuta > 0 && <li>{tall(k.utenlandskValuta)} regnskap er ført i utenlandsk valuta og regnet om til kroner med en fast, omtrentlig kurs.</li>}
        <li>{tall(k.konserntall)} virksomheter telles med konserntall{k.iKonsernMedSpiss ? `; ${tall(k.iKonsernMedSpiss)} datterselskaper inngår i et konserntall og telles ikke på nytt` : ''}.</li>
        <li>{OM_TALLENE}</li>
        <li>Organisasjonsnummer er felles nøkkel mot kunderegistrene og Overvåking. Ingen dubletter på organisasjonsnummer.</li>
      </ul>
    </details>
  );
}
interface Rad {
  orgnr: string; navn: string; logo?: string; hoved: string[]; under: string[]; fylke?: string; kommune?: string; ansatte: number | null; omsetning: number | null; aar?: number;
  driftsresultat: number | null; resultat: number | null; vekst?: number | null; valuta?: string; konsern: boolean; medlemAv?: string; medlemAvNavn?: string; medlemmer?: number; signaler: number; dokumentert: number; relasjon: string; kunde?: { sektor: string; status?: string; ansvarlig?: string }[];
}
const SelskapNavn = ({ r }: { r: Pick<Rad, 'orgnr' | 'navn' | 'logo'> }) => (
  <span className="selskap-navn firmanavn liten">
    <Logo s={{ navn: r.navn, logo: r.logo } as Selskap} str={18} />
    <a className="navnlenke" href={profilLenkePa(r.orgnr)} onClick={(e) => e.stopPropagation()}>{r.navn}</a>
  </span>
);
const Relasjon = ({ r }: { r: Pick<Rad, 'relasjon' | 'kunde'> }) => (r.relasjon === 'ingen' ? null
  : <span className="status-merke" style={{ ['--sf' as string]: REL_FARGE[r.relasjon] }} title={r.kunde?.map((k) => `${k.sektor}${k.ansvarlig ? `: ${k.ansvarlig}` : ''}`).join(', ')}>{REL_NAVN[r.relasjon]}</span>);
const KategoriMerke = KatMerke;

// ---------- Markedsoversikt ----------
interface Oversikt { oppdatert?: string; totalt: Sum; sektorer: ({ id: string; navn: string } & Sum)[] }
export function PaMarkedsoversikt() {
  const [sektor, settSektor] = useUnderside();
  const { d, feil } = useJson<Oversikt>('/api/pa/marked?del=oversikt');
  if (!d) return <Laster feil={feil} />;
  // Underfaner per hovedsektor, som i WA Helse: «Alle sektorer» viser oversikten, en sektor viser sektorsiden
  const faner = [{ id: '', navn: 'Alle sektorer' }, ...[...d.sektorer].filter((s) => s.antall > 0).sort((a, b) => b.omsetning - a.omsetning).map((s) => ({ id: s.id, navn: s.navn }))];
  return (
    <>
      <div className="lokale-filtre pa-sektorfaner"><Segment etikett="Hovedsektor" verdi={sektor} sett={settSektor} valg={faner} /></div>
      {sektor ? <SektorSide key={sektor} id={sektor} /> : <Inngang d={d} velg={settSektor} />}
    </>
  );
}

function Inngang({ d, velg }: { d: Oversikt; velg: (id: string) => void }) {
  const spec: GrafSpec | null = useMemo(() => {
    const l = [...d.sektorer].sort((a, b) => b.omsetning - a.omsetning);
    return { id: 'pa-marked-sektorer', tittel: 'Omsetning per hovedsektor', undertittel: 'Sum driftsinntekter i siste årsregnskap, milliarder kroner', form: 'liggende', enhet: 'mrd. kr', kilde: KILDE,
      merknad: 'Konserntall for morselskap med konsernregnskap; datterselskapene telles ikke i tillegg. Handel mellom ulike virksomheter er ikke eliminert. Hver virksomhet telles i én hovedsektor.',
      kategorier: l.map((s) => s.navn), serier: [{ navn: 'Omsetning', data: l.map((s) => Math.round(s.omsetning / 1e9)) }] };
  }, [d]);
  if (!d.totalt.antall) return <p className="tomt">Markedsregisteret er ikke bygget ennå. Det lages av <code>scripts/pa-selskaper.mjs</code>.</p>;
  return (
    <div className="pa-marked">
      <div className="stats kompakt">
        <Stat tall={tall(d.totalt.antall)} etikett="virksomheter" hint="virksomheter, organisasjoner og institutter (normalt minst 5 ansatte)" />
        <Stat tall={kr(d.totalt.omsetning)} etikett="samlet omsetning" hint={`${tall(d.totalt.medRegnskap)} med regnskap for ${d.totalt.kontroll ? `${d.totalt.kontroll.referanseaar - 1}–${d.totalt.kontroll.referanseaar}` : 'siste år'}`} />
        <Stat tall={tall(d.totalt.ansatte)} etikett="ansatte" />
        <Stat tall={HOVEDANTALL(d)} etikett="hovedsektorer" />
      </div>
      <Seksjon tittel="Hovedsektorer">
        <div className="pa-sektor-rutenett">
          {[...d.sektorer].sort((a, b) => b.omsetning - a.omsetning).map((s) => (
            <button key={s.id} className="pa-sektor-kort" onClick={() => velg(s.id)}>
              <span className="pa-sektor-navn">{s.navn}</span>
              <span className="pa-sektor-tall"><b>{tall(s.antall)}</b> virksomheter</span>
              <span className="pa-sektor-tall dempet">{kr(s.omsetning)} kr · {tall(s.ansatte)} ansatte</span>
              <i className="pa-sektor-stav" style={{ width: `${Math.max(2, (s.omsetning / Math.max(...d.sektorer.map((x) => x.omsetning), 1)) * 100)}%` }} />
            </button>
          ))}
        </div>
      </Seksjon>
      {spec && <Graf spec={spec} />}
      <Datakontroll k={d.totalt.kontroll} />
    </div>
  );
}
const HOVEDANTALL = (d: Oversikt) => d.sektorer.length;

interface SektorData {
  id: string; navn: string; sum: Sum; under: ({ id: string; navn: string } & Sum)[]; storste: Rad[]; flestAnsatte: Rad[]; fylker: [string, number][];
  signaler: { id: string; tittel: string; dato?: string; type: SignalType; avsender: string; kategori: Kategori; prosess?: string; dokTittel?: string; dokUrl?: string; side?: number; tidskritisk?: boolean; milepael?: { dato?: string; tekst?: string } }[]; antallSignaler: number;
  prosesser?: { id: string; tittel: string; milepael?: { dato?: string; tekst?: string } }[];
}
function SektorSide({ id }: { id: string }) {
  const { d, feil } = useJson<SektorData>(`/api/pa/marked?del=sektor&id=${encodeURIComponent(id)}`);
  const [del, setDel] = useState<'oversikt' | 'selskaper' | 'politikk'>('oversikt');
  useEffect(() => { window.scrollTo({ top: 0 }); }, [id]);
  const specUnder: GrafSpec | null = useMemo(() => d && d.under.length > 1 ? ({
    id: `pa-marked-${id}-under`, tittel: `${d.navn}: omsetning per undersektor`, undertittel: 'Milliarder kroner, siste årsregnskap', form: 'liggende', enhet: 'mrd. kr', kilde: KILDE,
    kategorier: d.under.map((u) => u.navn), serier: [{ navn: 'Omsetning', data: d.under.map((u) => Math.round(u.omsetning / 1e8) / 10) }], desimaler: 1,
  }) : null, [d, id]);
  const specStorste: GrafSpec | null = useMemo(() => d && d.storste.length > 1 ? ({
    id: `pa-marked-${id}-storste`, tittel: `Største selskaper: ${d.navn}`, undertittel: 'Driftsinntekter, millioner kroner', form: 'liggende', enhet: 'mill. kr', kilde: KILDE,
    kategorier: d.storste.map((s) => s.navn), serier: [{ navn: 'Omsetning', data: d.storste.map((s) => Math.round((s.omsetning || 0) / 1e6)) }],
  }) : null, [d, id]);
  if (!d) return <Laster feil={feil} />;
  for (const u of d.under) UNDERNAVN[u.id] = u.navn;
  return (
    <div className="pa-marked">
      <h2 className="sidetittel">{d.navn}</h2>
      <div className="lokale-filtre">
        <Segment verdi={del} sett={setDel} valg={[{ id: 'oversikt', navn: 'Markedsoversikt' }, { id: 'selskaper', navn: 'Selskaper' }, { id: 'politikk', navn: 'Politiske rammevilkår' }]} />
      </div>
      {del === 'oversikt' && <>
        <p className="pa-sektor-lenker liten-tekst">
          <button className="lenkeknapp" onClick={() => tilRadar('ovsignaler', { hoved: d.id })}>Politiske prosesser i sektoren ({d.antallSignaler})</button>
          <button className="lenkeknapp" onClick={() => tilRadar('ovmuligheter', { sektor: d.id })}>Salgsmuligheter i sektoren</button>
          <button className="lenkeknapp" onClick={() => setDel('selskaper')}>Alle selskaper</button>
        </p>
        <div className="stats kompakt">
          <Stat tall={tall(d.sum.antall)} etikett="virksomheter" />
          <Stat tall={kr(d.sum.omsetning)} etikett="samlet omsetning" hint={`${tall(d.sum.medRegnskap)} med regnskap`} />
          <Stat tall={tall(d.sum.ansatte)} etikett="ansatte" />
          <Stat tall={pst(d.sum.vekst)} etikett="endring i omsetning" hint={d.sum.vekstAar ? `${d.sum.vekstAar[0]}–${d.sum.vekstAar[1]}, samme selskaper` : undefined} />
        </div>
        <div className="rutenett-sidepanel">
          <Seksjon tittel="Største selskaper">
            <SelskapListe rader={d.storste} />
          </Seksjon>
          <aside>{specStorste && <Graf spec={specStorste} />}</aside>
        </div>
        <div className="rutenett-sidepanel">
          <Seksjon tittel="Undersektorer">
            <table className="tabell bred">
              <thead><tr><th>Undersektor</th><th className="tall-k">Selskaper</th><th className="tall-k">Omsetning</th><th className="tall-k">Ansatte</th><th className="tall-k">Endring</th></tr></thead>
              <tbody>{d.under.map((u) => <tr key={u.id}><td>{u.navn}</td><td className="tall-k">{tall(u.antall)}</td><td className="tall-k">{kr(u.omsetning)}</td><td className="tall-k">{tall(u.ansatte)}</td><td className="tall-k">{pst(u.vekst)}</td></tr>)}</tbody>
            </table>
            {d.fylker.length > 0 && <p className="dempet liten-tekst">Flest selskaper i {d.fylker.slice(0, 5).map(([f, n]) => `${f} (${n})`).join(', ')}.</p>}
          </Seksjon>
          <aside>{specUnder && <Graf spec={specUnder} />}</aside>
        </div>
        <div className="ov-to ov-to-lik">
          <Seksjon tittel="Relevante politiske signaler" hoyre={d.signaler.length > 5 ? <button className="lenkeknapp" onClick={() => setDel('politikk')}>Alle ({d.antallSignaler})</button> : undefined}>
            <SignalListe liste={d.signaler.slice(0, 5)} tom="Ingen kommersielt relevante signaler i sektoren de siste 18 månedene." />
          </Seksjon>
          <Seksjon tittel="Pågående prosesser">
            {!d.prosesser?.length ? <p className="tomt">Ingen prosesser med kjent neste milepæl.</p> : (
              <ul className="ov-frister">{d.prosesser.map((p) => <li key={p.id}><time>{dato(p.milepael?.dato)}</time><span><button className="lenkeknapp" onClick={() => tilRadar('ovsignaler', { id: p.id })}>{p.tittel}</button>{p.milepael?.tekst ? <span className="dempet liten-tekst"> · {p.milepael.tekst}</span> : null}</span></li>)}</ul>
            )}
          </Seksjon>
        </div>
        <Seksjon tittel="Flest ansatte"><SelskapListe rader={d.flestAnsatte} /></Seksjon>
        <Datakontroll k={d.sum.kontroll} />
      </>}
      {del === 'selskaper' && <Selskapsregister fast={{ sektor: d.id }} />}
      {del === 'politikk' && (
        <Seksjon tittel="Politiske rammevilkår" hoyre={<button className="lenkeknapp" onClick={() => tilRadar('ovsignaler', { hoved: d.id })}>Alle {d.antallSignaler} signaler i Overvåking</button>}>
          <SignalListe liste={d.signaler} tom="Ingen kommersielt relevante signaler i sektoren de siste 18 månedene." />
        </Seksjon>
      )}
    </div>
  );
}

function SignalListe({ liste, tom, ekstra }: { liste: SektorData['signaler']; tom: string; ekstra?: (id: string) => ReactNode }) {
  if (!liste.length) return <p className="tomt">{tom}</p>;
  return (
    <ul className="rd-enkel">
      {liste.map((s) => (
        <li key={s.id}>
          <button className="lenkeknapp rd-enkel-tittel" onClick={() => tilRadar('ovsignaler', { id: s.id })}>{s.tittel}</button>
          <span className="liten-tekst rd-rad-meta">
            <KategoriMerke k={s.kategori} tidskritisk={s.tidskritisk} />
            <span>{TYPENAVN[s.type] || s.type}</span>
            <span className="dempet">{s.avsender}</span>
            {s.dato && <span className="dempet">{dato(s.dato)}</span>}
            {s.dokTittel && (s.dokUrl ? <a href={s.dokUrl} target="_blank" rel="noreferrer">{s.dokTittel}{s.side ? `, s. ${s.side}` : ''}</a> : <span className="dempet">{s.dokTittel}</span>)}
          </span>
          {ekstra?.(s.id)}
        </li>
      ))}
    </ul>
  );
}

// Selskapsliste i samme stil som markedsoversikten i WA Helse: rangering, logo, navn og nøkkeltall i kolonner.
// Hele raden åpner selskapsprofilen. «Signaler» står der Helse viser fase 3-studier.
function SelskapListe({ rader, start = 0, valgt, velg, folg }: { rader: Rad[]; start?: number; valgt?: Set<string>; velg?: (orgnr: string) => void; folg?: { fulgt: Set<string>; sett: (r: Rad) => void } }) {
  return (
    <ul className="selskaper pa-selskaper">
      {rader.map((r, i) => {
        const under = r.under.map((u) => UNDERNAVN[u] || '').filter(Boolean)[0];
        const konsern = r.medlemAvNavn ? `del av ${r.medlemAvNavn}` : r.medlemmer ? `konsern, ${r.medlemmer} selskap${r.medlemmer === 1 ? '' : 'er'} til` : '';
        return (
          <li key={r.orgnr}>
            <div className={`selskap-rad pa-sel-rad${velg || folg ? ' med-valg' : ''}`} onClick={() => tilProfil(r.orgnr)}>
              <span className="nr">{start + i + 1}</span>
              <Logo s={{ navn: r.navn, logo: r.logo } as Selskap} />
              <span className="selskap-navn">
                <a className="pa-sel-navn" href={profilLenkePa(r.orgnr)} onClick={(e) => e.stopPropagation()}>{r.navn}</a>
                <span className="pa-sel-sted">{[r.kommune, under, konsern].filter(Boolean).join(' · ')}</span>
                <Relasjon r={r} />
              </span>
              <span className="tall t-ans"><b>{tall(r.ansatte)}</b><span>ansatte</span></span>
              <span className="tall t-oms"><b>{kr(r.omsetning)}</b><span>omsetning {r.aar || ''}{r.vekst != null && <em className={r.vekst >= 0 ? 'opp' : 'ned'}> {pst(r.vekst).replace(/,\d/, '')}</em>}</span></span>
              <span className="tall t-res"><b>{kr(r.driftsresultat)}</b><span>driftsresultat</span></span>
              <span className="tall t-sig" title="Dokumenterte og sannsynlige koblinger til signaler fra myndighetene">{r.signaler ? <><b>{r.signaler}</b><span>politiske signaler</span></> : null}</span>
              {(velg || folg) && (
                <span className="pa-sel-valg" onClick={(e) => e.stopPropagation()}>
                  {velg && <label className="liten-tekst"><input type="checkbox" checked={!!valgt?.has(r.orgnr)} onChange={() => velg(r.orgnr)} /> Sammenlign</label>}
                  {folg && (folg.fulgt.has(r.navn.toLowerCase()) ? <span className="dempet liten-tekst">Følger</span> : <button className="lenkeknapp liten-tekst" onClick={() => folg.sett(r)} title="Opprett et personlig overvåkingssøk på selskapsnavnet">Følg</button>)}
                </span>
              )}
            </div>
          </li>
        );
      })}
    </ul>
  );
}
// Fylles fra API-et (valg.sektorer) første gang registeret lastes
const UNDERNAVN: Record<string, string> = {};

// ---------- Selskapsregister ----------
interface Register {
  totalt: number; skjulteDatter?: number; side: number; per: number; rader: Rad[];
  valg: { sektorer: { id: string; navn: string; antall: number; under: { id: string; navn: string; antall: number }[] }[]; fylker: string[]; ansvarlige: string[]; storrelser: string[]; omsetning: string[]; relasjoner: Record<string, string> };
}
const SAMMENLIGN = 'wa-pa-sammenlign';
const lesValgte = (): string[] => { try { return JSON.parse(sessionStorage.getItem(SAMMENLIGN) || '[]'); } catch { return []; } };
const lagreValgte = (v: string[]) => { try { sessionStorage.setItem(SAMMENLIGN, JSON.stringify(v)); } catch { /* ok */ } };

export function PaSelskaper() { return <Selskapsregister />; }

type RegTilstand = { f: Record<string, string> & { q: string; sektor: string; under: string; sorter: string }; side: number; flere: boolean };
const tilstandNokkel = (sektor?: string) => `wa-pa-register:${sektor || 'alle'}`;
function lesTilstand(sektor?: string): RegTilstand | null { try { return JSON.parse(sessionStorage.getItem(tilstandNokkel(sektor)) || 'null'); } catch { return null; } }
function lagreTilstand(sektor: string | undefined, t: RegTilstand) { try { sessionStorage.setItem(tilstandNokkel(sektor), JSON.stringify(t)); } catch { /* ok */ } }

/** «Følg selskap»: et personlig overvåkingssøk på selskapsnavnet (samme mekanisme som Egne overvåkingssøk) */
function useFolgSelskap() {
  const [fulgt, setFulgt] = useState<Set<string>>(new Set());
  useEffect(() => {
    fetch('/api/pa/overvaking').then((r) => (r.ok ? r.json() : null)).then((t: { sok?: { navn: string }[] } | null) => {
      if (t?.sok) setFulgt(new Set(t.sok.map((x) => x.navn.toLowerCase())));
    }).catch(() => undefined);
  }, []);
  const sett = async (r: Rad) => {
    const navn = r.navn.replace(/\s+(ASA|AS|SA|BA|ANS|DA)$/i, '').trim();
    const svar = await fetch('/api/pa/overvaking', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handling: 'lagreSok', sok: { navn: r.navn, uttrykk: `"${navn.replace(/"/g, '')}"`, filter: {}, tilgang: 'personlig' } }) });
    if (svar.ok) setFulgt((x) => new Set([...x, r.navn.toLowerCase()]));
    else { const j = await svar.json().catch(() => ({})); alert(j.feil || 'Kunne ikke følge selskapet. Logg inn i Overvåking først.'); }
  };
  return { fulgt, sett };
}

function Selskapsregister({ fast }: { fast?: { sektor?: string } }) {
  // Søk, filtre, sektor og side huskes i økten, slik at de er der når man går tilbake fra en selskapsprofil
  const lagret = useMemo(() => lesTilstand(fast?.sektor), [fast?.sektor]);
  const [f, setF] = useState(lagret?.f || { q: '', sektor: fast?.sektor || '', under: '', fylke: '', storrelse: '', omsetning: '', okonomi: '', relasjon: '', ansvarlig: '', eksponering: '', konsern: '', sorter: 'omsetning' });
  const folg = useFolgSelskap();
  const [side, setSide] = useState(lagret?.side || 1);
  const [q, setQ] = useState(lagret?.f.q || '');
  const [flere, setFlere] = useState(!!lagret?.flere);
  useEffect(() => { lagreTilstand(fast?.sektor, { f, side, flere }); }, [f, side, flere, fast?.sektor]);
  const [valgte, setValgte] = useState<string[]>([]);
  useEffect(() => { setValgte(lesValgte()); }, []);
  useEffect(() => { if (q === f.q) return; const t = setTimeout(() => { setF((x) => ({ ...x, q })); setSide(1); }, 300); return () => clearTimeout(t); }, [q]); // eslint-disable-line react-hooks/exhaustive-deps
  const url = `/api/pa/marked?del=selskaper&${new URLSearchParams({ ...Object.fromEntries(Object.entries(f).filter(([, v]) => v)), side: String(side), per: '50' })}`;
  const { d, feil, laster } = useJson<Register>(url);
  if (d) for (const s of d.valg.sektorer) for (const u of s.under) UNDERNAVN[u.id] = u.navn;
  const sett = (n: keyof typeof f, v: string) => { setF((x) => ({ ...x, [n]: v, ...(n === 'sektor' ? { under: '' } : {}) })); setSide(1); };
  const velg = (o: string) => { const ny = valgte.includes(o) ? valgte.filter((x) => x !== o) : [...valgte, o].slice(-6); setValgte(ny); lagreValgte(ny); };
  const aktivSektor = d?.valg.sektorer.find((s) => s.id === f.sektor);
  const antallFiltre = ['fylke', 'storrelse', 'omsetning', 'okonomi', 'relasjon', 'ansvarlig', 'eksponering', 'konsern'].filter((n) => f[n as keyof typeof f]).length;
  const sider = d ? Math.ceil(d.totalt / d.per) : 1;
  return (
    <div className="pa-marked">
      {d && (
        <div className="lokale-filtre">
          {!fast?.sektor && <Velger etikett="Hovedsektor" verdi={f.sektor} sett={(v) => sett('sektor', v)} valg={[['', `Alle hovedsektorer (${tall(d.valg.sektorer.reduce((a, x) => a + x.antall, 0))})`], ...d.valg.sektorer.filter((x) => x.antall > 0).map((x) => [x.id, `${x.navn} (${x.antall})`] as [string, string])]} />}
          {fast?.sektor && (aktivSektor?.under.filter((u) => u.antall > 0).length || 0) > 1 && <Segment etikett="Undersektor" verdi={f.under} sett={(v) => sett('under', v)} valg={[{ id: '', navn: 'Alle' }, ...aktivSektor!.under.filter((u) => u.antall > 0).map((u) => ({ id: u.id, navn: u.navn }))]} />}
          {!fast?.sektor && (aktivSektor?.under.filter((u) => u.antall > 0).length || 0) > 1 && <Velger etikett="Undersektor" verdi={f.under} sett={(v) => sett('under', v)} valg={[['', `Hele ${aktivSektor!.navn.toLowerCase()}`], ...aktivSektor!.under.filter((u) => u.antall > 0).map((u) => [u.id, `${u.navn} (${u.antall})`] as [string, string])]} />}
        </div>
      )}
      <div className="lokale-filtre">
        <input className="sokefelt" type="search" placeholder="Søk på navn eller org.nr." value={q} onChange={(e) => setQ(e.target.value)} aria-label="Søk i selskapsregisteret" />
        {fast?.sektor ? <Segment etikett="Sorter" verdi={f.sorter} sett={(v) => sett('sorter', v)} valg={[{ id: 'omsetning', navn: 'Omsetning' }, { id: 'ansatte', navn: 'Ansatte' }, { id: 'resultat', navn: 'Resultat' }, { id: 'signaler', navn: 'Signaler' }]} />
          : <Velger etikett="Sorter" verdi={f.sorter} sett={(v) => sett('sorter', v)} valg={[['omsetning', 'Omsetning'], ['ansatte', 'Ansatte'], ['resultat', 'Driftsresultat'], ['signaler', 'Politiske signaler'], ['navn', 'Navn']]} />}
        <button className={`knapp knapp--stille${flere ? ' aktiv' : ''}`} aria-expanded={flere} onClick={() => setFlere(!flere)}>{flere ? 'Skjul filtre' : `Flere filtre${antallFiltre ? ` (${antallFiltre})` : ''}`}</button>
      </div>
      {flere && d && (
        <div className="filterrad-kompakt">
          <Velger etikett="Størrelse (ansatte)" verdi={f.storrelse} sett={(v) => sett('storrelse', v)} valg={[['', 'Alle'], ...d.valg.storrelser.map((x) => [x, x] as [string, string])]} />
          <Velger etikett="Omsetning" verdi={f.omsetning} sett={(v) => sett('omsetning', v)} valg={[['', 'Alle'], ...d.valg.omsetning.map((x) => [x, x] as [string, string])]} />
          <Velger etikett="Økonomi" verdi={f.okonomi} sett={(v) => sett('okonomi', v)} valg={[['', 'Alle'], ['overskudd', 'Driftsoverskudd'], ['underskudd', 'Driftsunderskudd'], ['uten', 'Uten omsetning i regnskapet']]} />
          <Velger etikett="Geografi" verdi={f.fylke} sett={(v) => sett('fylke', v)} valg={[['', 'Hele landet'], ...d.valg.fylker.map((x) => [x, x] as [string, string])]} />
          <Velger etikett="Kunderelasjon" verdi={f.relasjon} sett={(v) => sett('relasjon', v)} valg={[['', 'Alle'], ['relasjon', 'Har relasjon til WA'], ['kunde', 'Kunder'], ['prospekt', 'I salgsoppfølging'], ['tidligere', 'Tidligere kunder'], ['ingen', 'Ingen relasjon']]} />
          <Velger etikett="Ansvarlig rådgiver" verdi={f.ansvarlig} sett={(v) => sett('ansvarlig', v)} valg={[['', 'Alle'], ...d.valg.ansvarlige.map((x) => [x, x] as [string, string])]} />
          <Velger etikett="Politiske signaler" verdi={f.eksponering} sett={(v) => sett('eksponering', v)} valg={[['', 'Alle'], ['signaler', 'Koblet til signaler'], ['dokumentert', 'Nevnt i myndighetsdokumenter']]} />
          <Velger etikett="Konsern" verdi={f.konsern} sett={(v) => sett('konsern', v)} valg={[['', 'Slå sammen konsern'], ['alle', 'Vis alle selskaper i konsern']]} />
        </div>
      )}
      <Seksjon tittel={d ? `${tall(d.totalt)} virksomheter${d.skjulteDatter ? ` (${tall(d.skjulteDatter)} datterselskaper i konsern ikke vist)` : ''}` : 'Selskaper'} hoyre={valgte.length > 0 ? <a className="lenkeknapp" href="#pamarked/psammenlign">Sammenlign {valgte.length} valgte</a> : undefined}>
        {!d ? <Laster feil={feil} /> : d.rader.length === 0 ? <p className="tomt">Ingen virksomheter med dette utvalget.</p> : <>
          <div style={{ opacity: laster ? 0.6 : 1 }}><SelskapListe rader={d.rader} start={(d.side - 1) * d.per} valgt={new Set(valgte)} velg={velg} folg={folg} /></div>
          {sider > 1 && (
            <div className="sidevelger">
              <button className="knapp knapp--stille" disabled={side <= 1} onClick={() => setSide(side - 1)}>Forrige</button>
              <span className="dempet liten-tekst">Side {side} av {sider}</span>
              <button className="knapp knapp--stille" disabled={side >= sider} onClick={() => setSide(side + 1)}>Neste</button>
            </div>
          )}
        </>}
        <p className="dempet liten-tekst">Markedsregisteret er ikke en salgsliste: et selskap blir aldri prospekt fordi det står her. «Signaler» teller bare dokumenterte og begrunnede koblinger, ikke bransjetilhørighet alene. Datterselskaper vises under morselskapet når begge er i utvalget. «Følg» lager et personlig overvåkingssøk på navnet (krever innlogging i Overvåking). Huk av for å sammenligne (inntil 6).</p>
      </Seksjon>
    </div>
  );
}
function Velger({ etikett, verdi, sett, valg }: { etikett: string; verdi: string; sett: (v: string) => void; valg: [string, string][] }) {
  return <label className="velger"><span className="eyebrow">{etikett}</span><select value={verdi} onChange={(e) => sett(e.target.value)}>{valg.map(([id, n]) => <option key={id} value={id}>{n}</option>)}</select></label>;
}

// ---------- Sammenlign ----------
interface Aar { aar: number; valuta: string; omsetning: number | null; driftsresultat: number | null; resultat: number | null }
export function PaSammenlign() {
  const [valgte, setValgte] = useState<string[]>([]);
  const [q, setQ] = useState('');
  useEffect(() => { setValgte(lesValgte()); }, []);
  const { d: sok } = useJson<Register>(q.trim().length >= 2 ? `/api/pa/marked?del=selskaper&per=10&q=${encodeURIComponent(q.trim())}` : null);
  const { d, feil } = useJson<{ selskaper: (Rad & { regnskap: Aar[]; konsernRegnskap: Aar[] })[] }>(valgte.length ? `/api/pa/marked?del=sammenlign&orgnr=${valgte.join(',')}` : null);
  const oppdater = (v: string[]) => { setValgte(v); lagreValgte(v); };
  const spec: GrafSpec | null = useMemo(() => {
    if (!d?.selskaper.length) return null;
    const aar = [...new Set(d.selskaper.flatMap((s) => s.regnskap.map((r) => r.aar)))].sort();
    return { id: 'pa-sammenlign', tittel: 'Omsetning over tid', undertittel: 'Driftsinntekter, millioner kroner', form: 'linje', enhet: 'mill. kr', kilde: KILDE, kobleHull: true,
      kategorier: aar.map(String), serier: d.selskaper.map((s) => ({ navn: s.navn, data: aar.map((a) => { const r = s.regnskap.find((x) => x.aar === a); return r?.omsetning != null ? Math.round(r.omsetning / 1e6) : null; }) })) };
  }, [d]);
  return (
    <div className="pa-marked">
      <Seksjon tittel="Sammenlign selskaper">
        <div className="lokale-filtre">
          <input className="sokefelt" type="search" placeholder="Legg til selskap: søk på navn eller org.nr." value={q} onChange={(e) => setQ(e.target.value)} aria-label="Legg til selskap" />
        </div>
        {sok && q.trim().length >= 2 && (
          <ul className="sok-forslag">
            {sok.rader.map((r) => <li key={r.orgnr}><button className="lenkeknapp" disabled={valgte.includes(r.orgnr)} onClick={() => { oppdater([...valgte, r.orgnr].slice(-6)); setQ(''); }}>{r.navn}</button> <span className="dempet liten-tekst">{r.kommune} · {kr(r.omsetning)}</span></li>)}
          </ul>
        )}
        {!valgte.length ? <p className="tomt">Velg selskaper i registeret (huk av) eller søk over.</p> : !d ? <Laster feil={feil} /> : (
          <div className="pitch-rull">
            <table className="tabell bred">
              <thead><tr><th /><th className="tall-k">Omsetning</th><th className="tall-k">Driftsresultat</th><th className="tall-k">Årsresultat</th><th className="tall-k">Driftsmargin</th><th className="tall-k">Ansatte</th><th className="tall-k">Signaler</th><th>Kunderelasjon</th><th /></tr></thead>
              <tbody>
                {d.selskaper.map((s) => (
                  <tr key={s.orgnr}>
                    <td><SelskapNavn r={s} /></td>
                    <td className="tall-k">{kr(s.omsetning)}{s.aar ? <span className="dempet liten-tekst"> ({s.aar})</span> : null}</td>
                    <td className="tall-k">{kr(s.driftsresultat)}</td><td className="tall-k">{kr(s.resultat)}</td>
                    <td className="tall-k">{s.omsetning && s.driftsresultat != null ? `${((s.driftsresultat / s.omsetning) * 100).toLocaleString('nb-NO', { maximumFractionDigits: 1 })} %` : '–'}</td>
                    <td className="tall-k">{tall(s.ansatte)}</td><td className="tall-k">{s.signaler || ''}</td><td><Relasjon r={s} /></td>
                    <td><button className="lenkeknapp liten" onClick={() => oppdater(valgte.filter((x) => x !== s.orgnr))}>Fjern</button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Seksjon>
      {spec && <Graf spec={spec} />}
    </div>
  );
}

// ---------- Selskapsprofil ----------
interface ProfilData {
  selskap: Rad & { form?: string; nace?: string; naceTekst?: string; instsektor?: string; hjemmeside?: string; stiftet?: string; formaal?: string; hovedNavn: string[]; underNavn: string[]; regnskap?: Aar[]; konsernRegnskap?: Aar[]; omsetningNok: number | null };
  rad: Rad; registre: string[];
  signaler: { id: string; niva: string; grunn: string[]; tittel: string; dato?: string; type: SignalType; avsender: string; kategori: Kategori; prosess?: string; dokTittel?: string; dokUrl?: string; side?: number; hist: boolean; prioritet: number }[];
  muligheter: { id: string; status: MulighetStatus; ansvarlig?: string; dato: string; ki?: MulighetKi }[];
  grunnprofil: { kilder: string[]; forretningsmodell?: string; lover: string[]; ordninger: string[]; begreper: string[]; myndigheter: string[] } | null;
  lisenser: string[];
  profil: { utelat?: string[]; produkter?: string; lover?: string[]; ordninger?: string[]; konsesjoner?: string[]; myndigheter?: string[]; begreper?: string[]; finanstilsynet?: { lisenser: string[] } } | null;
}
const FANER = [['oversikt', 'Oversikt'], ['okonomi', 'Økonomi'], ['politikk', 'Politisk eksponering'], ['saker', 'Aktuelle saker'], ['dialog', 'Vår dialog']] as const;
type ProfilFane = typeof FANER[number][0];

export function PaSelskapsprofil() {
  const [orgnr] = useUnderside();
  const { d, feil } = useJson<ProfilData>(orgnr ? `/api/pa/marked?del=profil&orgnr=${orgnr}` : null);
  const [fane, setFane] = useState<ProfilFane>('oversikt');
  useEffect(() => { setFane('oversikt'); window.scrollTo({ top: 0 }); }, [orgnr]);
  if (!orgnr) return <p className="tomt">Velg et selskap i <a href="#pamarked/pselskaper">selskapsregisteret</a>.</p>;
  if (!d) return <Laster feil={feil} />;
  const s = d.selskap;
  return (
    <div className="pa-marked pa-profil">
      <p className="tilbake"><a className="lenkeknapp" href="#pamarked/pselskaper">← Selskapsregisteret</a></p>
      <div className="profil-topp">
        <Logo s={{ navn: s.navn, logo: s.logo } as Selskap} str={48} />
        <div>
          <h2 className="sidetittel">{s.navn}</h2>
          <p className="dempet">{[s.hovedNavn.join(', '), s.kommune, `org.nr. ${s.orgnr}`].filter(Boolean).join(' · ')} <Relasjon r={d.rad} /></p>
        </div>
      </div>
      <div className="lokale-filtre"><Segment verdi={fane} sett={setFane} valg={FANER.map(([id, navn]) => ({ id, navn: id === 'saker' && d.signaler.length ? `${navn} (${d.signaler.length})` : navn }))} /></div>

      {fane === 'oversikt' && <>
        <div className="stats kompakt">
          <Stat tall={kr(s.omsetning)} etikett={`omsetning${s.aar ? ` ${s.aar}` : ''}`} />
          <Stat tall={kr(s.driftsresultat)} etikett="driftsresultat" />
          <Stat tall={tall(s.ansatte)} etikett="ansatte" />
          <Stat tall={d.signaler.filter((x) => !x.hist).length} etikett="koblede signaler" hint="dokumenterte og sannsynlige" />
        </div>
        <Seksjon tittel="Om virksomheten">
          <dl className="fakta">
            <dt>Sektor</dt><dd>{s.hovedNavn.join(', ')}{s.underNavn.length ? <span className="dempet"> ({s.underNavn.join(', ')})</span> : null}</dd>
            <dt>Næring</dt><dd>{s.nace} {s.naceTekst}</dd>
            <dt>Organisasjonsform</dt><dd>{s.form}{s.konsern ? ', del av konsern' : ''}</dd>
            {s.stiftet && <><dt>Stiftet</dt><dd>{dato(s.stiftet)}</dd></>}
            <dt>Geografi</dt><dd>{[s.kommune, s.fylke].filter(Boolean).join(', ')}</dd>
            {s.hjemmeside && <><dt>Nettside</dt><dd><a href={/^https?:/.test(s.hjemmeside) ? s.hjemmeside : `https://${s.hjemmeside}`} target="_blank" rel="noreferrer">{s.hjemmeside}</a></dd></>}
            {s.formaal && <><dt>Formål</dt><dd>{s.formaal}</dd></>}
            <dt>Finnes i</dt><dd>{d.registre.join(', ') || 'Markedsregisteret'}</dd>
          </dl>
          <p className="dempet liten-tekst">Grunnprofilen bygges automatisk fra Brønnøysundregistrene. Ledelse og styre vises på <a href={`https://virksomhet.brreg.no/nb/oppslag/enheter/${s.orgnr}`} target="_blank" rel="noreferrer">brreg.no</a>. Dypere analyse kjøres ved treff i radaren eller på forespørsel.</p>
        </Seksjon>
      </>}

      {fane === 'okonomi' && <Okonomi s={s} />}

      {fane === 'politikk' && <>
        <Eksponering d={d} />
        <Seksjon tittel="Hvorfor selskapet er koblet til signaler">
          {d.signaler.length === 0 ? <p className="tomt">Ingen dokumenterte eller sannsynlige koblinger de siste 18 månedene.</p> : (
            <ul className="rd-enkel">
              {d.signaler.slice(0, 15).map((x) => (
                <li key={x.id}>
                  <button className="lenkeknapp rd-enkel-tittel" onClick={() => tilRadar('ovsignaler', { id: x.id })}>{x.tittel}</button>
                  <span className="liten-tekst rd-rad-meta"><span className={`rd-niva rd-niva-${x.niva}`}>{x.niva === 'dokumentert' ? 'Dokumentert' : 'Begrunnet'}</span>{x.hist && <span className="rd-flagg">historisk referanse</span>}<span className="dempet">{x.grunn.join('; ')}</span></span>
                </li>
              ))}
            </ul>
          )}
        </Seksjon>
      </>}

      {fane === 'saker' && (
        <Seksjon tittel="Aktuelle saker">
          <SignalListe liste={d.signaler.filter((x) => !x.hist)} tom="Ingen aktuelle saker koblet til selskapet." />
        </Seksjon>
      )}

      {fane === 'dialog' && <>
        <Seksjon tittel="Relasjon til WA">
          {d.rad.kunde?.length ? (
            <ul className="enkel-liste">{d.rad.kunde.map((k, i) => <li key={i}>{k.sektor}: {k.status === 'kunde' ? 'kunde' : k.status === 'tidligere' ? 'tidligere kunde' : 'i salgsoppfølging'}{k.ansvarlig ? `, ansvarlig ${k.ansvarlig}` : ''}</li>)}</ul>
          ) : <p className="tomt">Ingen relasjon registrert. Selskapet er bare med i markedsregisteret.</p>}
          {d.muligheter.length > 0 && <>
            <p className="eyebrow">Salgsmuligheter fra radaren</p>
            <ul className="enkel-liste">{d.muligheter.map((m) => <li key={m.id}><button className="lenkeknapp" onClick={() => tilRadar('ovmuligheter', { id: m.id })}>{MULIGHETNAVN[m.status]}</button>{m.ansvarlig ? ` · ${m.ansvarlig}` : ''} <span className="dempet liten-tekst">{dato(m.dato)}</span></li>)}</ul>
          </>}
        </Seksjon>
        <Seksjon tittel="Interne notater"><Notater nokkel={s.orgnr} /></Seksjon>
      </>}
    </div>
  );
}

/** Politisk eksponering: automatisk grunnprofil (næringskode og konsesjoner) pluss rådgivernes egen profil.
 *  Begreper i grunnprofilen kan tas ut («Utelat») når de gir feil koblinger; det lagres i radarprofilen. */
function Eksponering({ d }: { d: ProfilData }) {
  const s = d.selskap;
  const [utelat, setUtelat] = useState<string[]>(d.profil?.utelat || []);
  const [feil, setFeil] = useState('');
  const lagre = async (ny: string[]) => {
    setFeil('');
    const r = await fetch('/api/pa/radar', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ handling: 'profil', orgnr: s.orgnr, felt: { utelat: ny, navn: s.navn } }) });
    if (r.ok) setUtelat(ny); else { const j = await r.json().catch(() => ({})); setFeil(j.feil || 'Kunne ikke lagre. Logg inn i Overvåking først.'); }
  };
  const g = d.grunnprofil;
  const p = d.profil;
  const Liste = ({ l }: { l: string[] }) => (
    <ul className="eks-liste">{l.map((t) => { const ute = utelat.includes(t.toLowerCase()); return (
      <li key={t} className={ute ? 'ute' : ''}>{t.replace(/\*$/, '…')} <button className="lenkeknapp liten-tekst" onClick={() => lagre(ute ? utelat.filter((x) => x !== t.toLowerCase()) : [...utelat, t.toLowerCase()])}>{ute ? 'Ta med' : 'Utelat'}</button></li>); })}</ul>
  );
  return <>
    <Seksjon tittel="Regulatoriske avhengigheter" hoyre={<button className="lenkeknapp" onClick={() => tilRadar('ovselskaper', { orgnr: s.orgnr })}>{p ? 'Rediger profilen' : 'Supplér profilen'}</button>}>
      {!g && !p && !d.lisenser.length ? <p className="tomt">Ingen grunnprofil for næringskoden {s.nace}. Selskapet kobles bare til signaler der det nevnes ved navn, til noen supplerer profilen.</p> : (
        <dl className="fakta">
          {g?.forretningsmodell && <><dt>Forretningsmodell</dt><dd>{g.forretningsmodell}</dd></>}
          {p?.produkter && <><dt>Produkter og tjenester</dt><dd>{p.produkter}</dd></>}
          {!!(g?.lover.length || p?.lover?.length) && <><dt>Lover og regelverk</dt><dd><Liste l={[...new Set([...(p?.lover || []), ...(g?.lover || [])])]} /></dd></>}
          {!!(g?.ordninger.length || p?.ordninger?.length) && <><dt>Ordninger, tilskudd og finansiering</dt><dd><Liste l={[...new Set([...(p?.ordninger || []), ...(g?.ordninger || [])])]} /></dd></>}
          {(d.lisenser.length > 0 || !!p?.konsesjoner?.length) && <><dt>Konsesjoner</dt><dd>{[...new Set([...(p?.konsesjoner || []), ...d.lisenser])].join(', ')}</dd></>}
          {!!g?.begreper.length && <><dt>Begreper radaren ser etter</dt><dd><Liste l={g.begreper} /></dd></>}
          {!!(g?.myndigheter.length || p?.myndigheter?.length) && <><dt>Departementer og myndigheter</dt><dd>{[...new Set([...(p?.myndigheter || []), ...(g?.myndigheter || [])])].join(', ')}</dd></>}
        </dl>
      )}
      {feil && <p className="feil liten-tekst">{feil}</p>}
      <p className="dempet liten-tekst">{g ? `Grunnprofilen er laget automatisk ut fra ${g.kilder.join(', ').replace(/, ([^,]*)$/, ' og $1')}${d.lisenser.length ? ' (Finanstilsynets register)' : ''}. ` : ''}Treff på disse gir «begrunnet mulig eksponering». Bransjetilhørighet alene gir aldri salgsmuligheter.</p>
    </Seksjon>
  </>;
}

function Okonomi({ s }: { s: ProfilData['selskap'] }) {
  const r = s.regnskap || [], k = s.konsernRegnskap || [];
  const spec: GrafSpec | null = r.length > 1 ? {
    id: `pa-okonomi-${s.orgnr}`, tittel: `${s.navn}: omsetning og resultat`, undertittel: 'Millioner kroner', form: 'stolpe', enhet: 'mill. kr', kilde: KILDE,
    kategorier: [...r].reverse().map((x) => String(x.aar)),
    serier: [{ navn: 'Omsetning', data: [...r].reverse().map((x) => (x.omsetning == null ? null : Math.round(x.omsetning / 1e6))) }, { navn: 'Driftsresultat', data: [...r].reverse().map((x) => (x.driftsresultat == null ? null : Math.round(x.driftsresultat / 1e6))) }],
  } : null;
  const Tab = ({ l }: { l: Aar[] }) => (
    <table className="tabell bred">
      <thead><tr><th>År</th><th className="tall-k">Omsetning</th><th className="tall-k">Driftsresultat</th><th className="tall-k">Årsresultat</th></tr></thead>
      <tbody>{l.map((x) => <tr key={x.aar}><td>{x.aar}{x.valuta !== 'NOK' ? ` (${x.valuta})` : ''}</td><td className="tall-k">{kr(x.omsetning)}</td><td className="tall-k">{kr(x.driftsresultat)}</td><td className="tall-k">{kr(x.resultat)}</td></tr>)}</tbody>
    </table>
  );
  return <>
    <div className="rutenett-sidepanel">
      <Seksjon tittel="Selskapsregnskap">{r.length ? <Tab l={r} /> : <p className="tomt">Ingen regnskap i Regnskapsregisteret (gjelder ofte organisasjoner og stiftelser).</p>}</Seksjon>
      <aside>{spec && <Graf spec={spec} />}</aside>
    </div>
    {k.length > 0 && <Seksjon tittel="Konsernregnskap"><Tab l={k} /><p className="dempet liten-tekst">Konserntall brukes ikke i sektorsummene, for å unngå at datterselskaper telles to ganger.</p></Seksjon>}
    <p className="dempet liten-tekst">Banker og forsikringsselskaper rapporterer renteinntekter og premier i stedet for driftsinntekter; omsetning vises derfor ofte som «–».</p>
  </>;
}
