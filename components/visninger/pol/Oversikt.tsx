'use client';
// Politikk › Oversikt: politikken akkurat nå (WA Helse, WA Maritim, WA Kritisk infrastruktur).
import { useMemo, useState } from 'react';
import { useData, Seksjon, Stat, Segment } from '../../felles';
import { Graf } from '../../Graf';
import { useLat } from '../Innspill';
import { horingsfrist } from '../pa/regjering/felles';
import { S, api } from '@/lib/sektor';
import { dagerSiden, datoKort, maneder, mndNavn, mndNokkel } from '@/lib/analyse';
import { gaTil, iDag, kalenderHendelser, KAL_NAVN, nesteSteg, sakStatus, TEMADEF, treffTema, type KalHendelse } from '@/lib/politikk';
import type { AccessData, Element } from '@/lib/types';
import { SPORSMAL_TYPER } from '@/lib/types';
import type { GrafSpec } from '@/lib/graf';
import { KildeMerke, MerkKnapp, PolRad, TypeMerke, sakLenke, usePolTeam, KortListe, polType, type PolType } from './felles';

const dag = (x?: string) => (x ? String(x).slice(0, 10) : '');
export const TYPE_FARGE: Record<PolType, string> = { sak: '#2E9E6E', horing: '#DDA21A', sporsmal: '#2F86B8', debatt: '#8A5AB0', regjering: '#E5402A' };

/** Hva som har skjedd i saken, i én setning, ut fra dataene. */
function hvaSkjedde(e: Element) {
  const d = e.dato ? datoKort(dag(e.dato)) : '';
  if (e.type === 'sak') {
    const st = sakStatus(e);
    const hva = e.dokType === 'Representantforslag' ? 'Representantforslaget' : e.dokType === 'Proposisjon' ? 'Proposisjonen' : e.dokType === 'Melding' ? 'Stortingsmeldingen' : 'Saken';
    return st === 'behandlet' ? `${hva} er ferdigbehandlet i Stortinget.` : st === 'trukket' ? `${hva} er trukket eller bortfalt.` : `${hva} er til behandling i ${e.komite === S().komiteId ? S().komite.toLowerCase() : 'Stortinget'}${d ? ` (sist oppdatert ${d})` : ''}.`;
  }
  if (e.type === 'horing') return `Komiteen holder høring${e.frist ? `, frist for innspill ${datoKort(dag(e.frist))}` : ''}.`;
  if (e.type === 'regjering') return `${e.dokType && e.dokType !== 'Nyhet' && e.dokType !== 'Dokument' ? e.dokType : 'Publisert'} fra departementet ${d}.`;
  if (SPORSMAL_TYPER.includes(e.type)) return `Spørsmål til ${e.til || 'statsråden'} ${d}.`;
  return '';
}

export function PolOversikt() {
  const { data, visTema } = useData();
  const { data: acc } = useLat<AccessData>(S().id === 'helse' ? '/api/access' : '');
  const { team } = usePolTeam();
  const na = iDag();
  const kal = useMemo(() => kalenderHendelser(data, acc, horingsfrist), [data, acc]);
  const periode = data.meta.periode;
  const iPeriode = useMemo(() => data.elementer.filter((e) => e.sesjon >= `${periode.slice(0, 4)}-`), [data, periode]);

  // ---------- Nøkkeltall ----------
  const tall = useMemo(() => {
    const viktige = data.elementer.filter((e) => e.storEndring && dagerSiden(e.dato) <= 30);
    const horinger = data.elementer.filter((e) => e.type === 'horing' && e.komite === data.komite.id && ((e.frist && dag(e.frist) >= na) || e.tider?.some((t) => dag(t.tid) >= na)));
    const regHoringer = kal.filter((h) => h.type === 'regfrist' && dag(h.dato) >= na);
    const tilBeh = data.elementer.filter((e) => sakStatus(e) === 'til' && e.komite === data.komite.id);
    const om30 = new Date(Date.now() + 30 * 864e5).toISOString().slice(0, 10);
    const frister = kal.filter((h) => ['horingsfrist', 'regfrist', 'innstilling'].includes(h.type) && dag(h.dato) >= na && dag(h.dato) <= om30);
    return { viktige, horinger: horinger.length + regHoringer.length, regHoringer: regHoringer.length, tilBeh, frister };
  }, [data, kal, na]);

  // ---------- Viktige saker nå ----------
  const viktige = useMemo(() => {
    const merket = new Set(Object.keys(team?.merket || {}));
    const kandidat = (e: Element) => merket.has(e.id)
      || (e.storEndring && dagerSiden(e.dato) <= 60 && (e.type !== 'sak' || sakStatus(e) === 'til'))
      || (e.type === 'sak' && sakStatus(e) === 'til' && e.komite === data.komite.id && !!nesteSteg(data, e)?.dato);
    const poeng = (e: Element) => (merket.has(e.id) ? 1000 : 0) + (e.storEndring ? 100 : 0) + (nesteSteg(data, e)?.dato ? 50 : 0) - Math.min(60, dagerSiden(e.dato));
    return data.elementer.filter((e) => !SPORSMAL_TYPER.includes(e.type) && kandidat(e)).sort((a, b) => poeng(b) - poeng(a)).slice(0, 6);
  }, [data, team]);

  // ---------- Temaer siste 90 dager ----------
  const temaer = useMemo(() => TEMADEF.map((t) => {
    const l = data.elementer.filter((e) => dagerSiden(e.dato) <= 180 && treffTema(t, e));
    const n90 = l.filter((e) => dagerSiden(e.dato) <= 90).length;
    return { t, n90, forrige: l.length - n90 };
  }).filter((x) => x.n90 > 0).sort((a, b) => b.n90 - a.n90).slice(0, 8), [data]);

  // ---------- Siste nytt ----------
  const [strom, setStrom] = useState<'alle' | 'storting' | 'regjering' | 'sporsmal' | 'horing'>('alle');
  const siste = useMemo(() => data.elementer
    .filter((e) => e.dato && dag(e.dato) <= na)
    .filter((e) => strom === 'alle' || (strom === 'storting' ? e.type === 'sak' : strom === 'sporsmal' ? SPORSMAL_TYPER.includes(e.type) : e.type === strom))
    .sort((a, b) => String(b.dato).localeCompare(String(a.dato))), [data, strom, na]);

  // ---------- Politisk aktivitet over tid ----------
  const [utvalg, setUtvalg] = useState<{ tittel: string; liste: Element[] } | null>(null);
  const typer: PolType[] = ['sporsmal', 'sak', 'horing', 'regjering'];
  const navn: Record<PolType, string> = { sporsmal: 'Spørsmål', sak: 'Stortingssaker', horing: 'Høringer', regjering: 'Regjeringen', debatt: 'Debatter' };
  const mnd = maneder(`${periode.slice(0, 4)}-10`);
  const aktivitet: GrafSpec = useMemo(() => ({
    id: 'pol-aktivitet', tittel: 'Politisk aktivitet over tid', undertittel: `Per måned i stortingsperioden ${periode.replace('-', '–')}. Klikk på et punkt for å se sakene.`, form: 'linje', enhet: 'stk',
    kategorier: mnd.map(mndNavn),
    serier: typer.map((t) => ({ navn: navn[t], farge: TYPE_FARGE[t], data: mnd.map((m) => iPeriode.filter((e) => e.dato && mndNokkel(e.dato) === m && polType(e) === t).length) })),
    merknad: `Inneværende måned (${mndNavn(mnd[mnd.length - 1])}) er ikke komplett. Saker telles i måneden de sist ble oppdatert. Regjeringens dokumenter er med fra 2024.`,
    kilde: 'Stortinget og regjeringen.no',
  }), [iPeriode, mnd.length, periode]); // eslint-disable-line react-hooks/exhaustive-deps

  const kommende = kal.filter((h) => dag(h.dato) >= na && h.type !== 'budsjett').slice(0, 6);
  const nesteBudsjett = kal.find((h) => h.type === 'budsjett' && dag(h.dato) >= na);

  return (
    <div className="pol-oversikt">
      <h2 className="side-tittel">{S().politikken} akkurat nå</h2>
      <p className="visning-intro">Viktige saker, kommende beslutninger og utviklingen på Stortinget og i regjeringen.</p>

      <div className="stats">
        <Stat tall={tall.viktige.length} etikett="viktige saker siste 30 dager" hint="Automatisk vurdert" onClick={() => gaTil('polalle', { type: 'viktige' })} />
        <Stat tall={tall.horinger} etikett="pågående høringer" hint={tall.regHoringer ? `${tall.horinger - tall.regHoringer} i Stortinget, ${tall.regHoringer} fra departementet` : `I ${S().komite.toLowerCase()}`} onClick={() => gaTil('kalender', { vis: 'horinger' })} />
        <Stat tall={tall.tilBeh.length} etikett="saker til behandling" hint={`I ${S().komite.toLowerCase()}`} onClick={() => gaTil('polalle', { type: 'sak', status: 'til' })} />
        <Stat tall={tall.frister.length} etikett="frister neste 30 dager" hint="Innspill, høringer og innstillinger" onClick={() => gaTil('kalender', { vis: 'frister' })} />
      </div>

      <div className="rutenett-sidepanel">
        <Seksjon tittel="Viktige saker nå">
          {viktige.length === 0 ? <p className="tomt">Ingen saker er markert som viktige akkurat nå.</p> : (
            <ul className="viktig-liste">
              {viktige.map((e) => {
                const n = nesteSteg(data, e);
                const m = team?.merket[e.id];
                const t = e.temaer.find((x) => x !== 'annet');
                return (
                  <li key={e.id} className={`viktig-kort${m ? ' merket' : ''}`}>
                    <div className="viktig-topp"><TypeMerke e={e} />{t && <button className="tema-merke stille" onClick={() => visTema(t)}>{data.taksonomi.temaer.find((x) => x.id === t)?.navn}</button>}</div>
                    <a className="viktig-tittel" href={sakLenke(e.id)}>{e.tittel}</a>
                    <p className="viktig-fakta">{hvaSkjedde(e)}</p>
                    {n && <p className="viktig-neste"><b>Neste steg:</b> {n.tekst}{n.dato ? ` ${datoKort(dag(n.dato))}` : ''} {!n.sikker && <KildeMerke type="auto" tittel="Forventet neste steg i saksgangen, ikke en bekreftet dato" />}</p>}
                    {e.begrunnelse && <p className="viktig-vurdering"><KildeMerke type="auto" tittel="Automatisk vurdering ut fra nøkkelord eller KI, ikke et faktum fra kilden" /> {e.begrunnelse}</p>}
                    <div className="viktig-bunn">
                      <a href={sakLenke(e.id)}>Se saken</a>
                      {e.url && <a className="dempet liten-tekst" href={e.url} target="_blank" rel="noreferrer">{e.type === 'regjering' ? 'regjeringen.no' : 'stortinget.no'} ↗</a>}
                      <MerkKnapp id={e.id} />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </Seksjon>
        <aside>
          <Seksjon tittel="Kommende frister og beslutninger">
            <KalKortListe liste={kommende} />
            {nesteBudsjett && <p className="dempet liten-tekst">Budsjettåret: {nesteBudsjett.tittel}, ca. {new Date(nesteBudsjett.dato).toLocaleDateString('nb-NO', { month: 'long' })} (omtrentlig).</p>}
            <button className="lenkeknapp" onClick={() => gaTil('kalender')}>Se hele kalenderen →</button>
          </Seksjon>
          <Seksjon tittel={`${S().id === 'helse' ? 'Helsepolitiske temaer' : 'Politiske temaer'} siste 90 dager`}>
            <ul className="tema-kompakt">
              {temaer.map(({ t, n90, forrige }) => {
                const endr = forrige ? Math.round(((n90 - forrige) / forrige) * 100) : null;
                return (
                  <li key={t.id}>
                    <button className="lenkeknapp" onClick={() => visTema(t.id)}>{t.navn}</button>
                    <span className="tall">{n90}</span>
                    {endr !== null && <span className={`trend ${endr > 0 ? 'opp' : endr < 0 ? 'ned' : ''}`} title="Endring fra de 90 dagene før">{endr > 0 ? '▲' : endr < 0 ? '▼' : '–'} {Math.abs(endr)} %</span>}
                  </li>
                );
              })}
            </ul>
            <button className="lenkeknapp" onClick={() => gaTil('temaer')}>Alle temaer →</button>
          </Seksjon>
        </aside>
      </div>

      <Seksjon tittel="Siste nytt fra Stortinget og regjeringen" hoyre={
        <Segment etikett="Vis" verdi={strom} sett={setStrom} valg={[{ id: 'alle', navn: 'Alle' }, { id: 'storting', navn: 'Stortingssaker' }, { id: 'horing', navn: 'Høringer' }, { id: 'sporsmal', navn: 'Spørsmål' }, { id: 'regjering', navn: 'Regjeringen' }]} />
      }>
        <KortListe liste={siste} start={8} render={(e) => <PolRad key={e.id} e={e} />} />
      </Seksjon>

      <h2 className="del-overskrift">{S().politikken} i tall</h2>
      <Graf spec={aktivitet} onPunkt={(k, s) => {
        const m = mnd[k], t = typer[s];
        setUtvalg({ tittel: `${navn[t]} i ${mndNavn(m)}`, liste: iPeriode.filter((e) => e.dato && mndNokkel(e.dato) === m && polType(e) === t) });
      }} />
      {utvalg && <Utvalg tittel={utvalg.tittel} liste={utvalg.liste} lukk={() => setUtvalg(null)} />}
      <p><button className="lenkeknapp dempet" onClick={() => gaTil('polstat')}>Se all politisk statistikk →</button></p>
    </div>
  );
}

/** Sakene bak et tall i en graf. */
export function Utvalg({ tittel, liste, lukk }: { tittel: string; liste: Element[]; lukk: () => void }) {
  return (
    <div className="utvalg-panel" role="region" aria-label={tittel}>
      <div className="utvalg-hode"><h3>{tittel} ({liste.length})</h3><button className="lenkeknapp" onClick={lukk}>Lukk</button></div>
      <KortListe liste={liste} start={10} render={(e) => <PolRad key={e.id} e={e} />} />
    </div>
  );
}

/** Kompakt kalenderliste (brukes på Oversikt og temasidene). */
export function KalKortListe({ liste }: { liste: KalHendelse[] }) {
  if (!liste.length) return <p className="tomt">Ingen kommende frister.</p>;
  return (
    <ul className="kal-kort">
      {liste.map((h) => (
        <li key={h.id} className={`kal-kort-rad kal-omrade-${h.omrade}`}>
          <span className="kal-kort-dato">{h.omtrentlig ? 'ca.' : ''} {new Date(h.dato).toLocaleDateString('nb-NO', { day: 'numeric', month: 'short', timeZone: 'Europe/Oslo' })}</span>
          <span>
            <span className="eyebrow">{KAL_NAVN[h.type]}</span>
            {h.element ? <a href={sakLenke(h.element)}>{h.tittel}</a> : h.url ? <a href={h.url} target="_blank" rel="noreferrer">{h.tittel}</a> : h.tittel}
          </span>
        </li>
      ))}
    </ul>
  );
}
