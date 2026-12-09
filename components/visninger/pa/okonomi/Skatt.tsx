'use client';
// Skatt og avgift: vedtatte satser fra Stortingets skatte- og avgiftsvedtak (Lovdata), historikk fra 2013, endringer fra året før,
// berørte bransjer, og forslagene som behandles i Stortinget (regjeringens proposisjoner og andre partiers representantforslag).
import { useMemo, useState } from 'react';
import { useData, Seksjon, Segment, Chips, ElementListe } from '../../../felles';
import { useSkatt, TidsGraf, BegrepLinje, KildeNote, fmt, type SkattAar, type SkattFil, type Kilde } from './felles';

type Felt = { id: string; navn: string; gruppe: string; enhet: 'pst' | 'kr' | 'krl'; hent: (y: SkattAar) => number | undefined; kilde: (y: SkattAar) => Kilde | undefined; bransjer?: string; begrep?: string };
const num = (x: unknown) => (typeof x === 'number' ? x : undefined);
const S = (k: string) => (y: SkattAar) => num(y.skatt?.[k]);
const T = (k: string) => (y: SkattAar) => num(y.folketrygd?.[k]);
const M = (k: string) => (y: SkattAar) => num(y.mva?.[k]);
const C = (k: string) => (y: SkattAar) => num(y.co2?.[k]);
const trinn = (i: number, del: 'sats' | 'fra') => (y: SkattAar) => { const t = y.skatt?.trinnskatt; return Array.isArray(t) ? t[i]?.[del] : undefined; };
const sk = (y: SkattAar) => y.skattKilde; const tk = (y: SkattAar) => y.folketrygdKilde; const mk = (y: SkattAar) => y.mvaKilde; const ck = (y: SkattAar) => y.co2Kilde;

const FELT: Felt[] = [
  { id: 'selskap', navn: 'Selskapsskatt og skatt på alminnelig inntekt', gruppe: 'Selskap og kapital', enhet: 'pst', hent: S('selskap'), kilde: sk, bransjer: 'Alle', begrep: 'skattesystemet' },
  { id: 'finansskattSelskap', navn: 'Selskapsskatt for selskaper med finansskatt', gruppe: 'Selskap og kapital', enhet: 'pst', hent: S('finansskattSelskap'), kilde: sk, bransjer: 'Finans' },
  { id: 'formueStat', navn: 'Formuesskatt til staten', gruppe: 'Formue', enhet: 'pst', hent: S('formueStat'), kilde: sk, bransjer: 'Eiere av familieeide og norskeide bedrifter' },
  { id: 'formueStat2', navn: 'Formuesskatt til staten, øvre trinn', gruppe: 'Formue', enhet: 'pst', hent: S('formueStat2'), kilde: sk },
  { id: 'formueTrinn2', navn: 'Innslagspunkt for øvre trinn', gruppe: 'Formue', enhet: 'kr', hent: S('formueTrinn2'), kilde: sk },
  { id: 'formueKommune', navn: 'Formuesskatt til kommunene (maksimum)', gruppe: 'Formue', enhet: 'pst', hent: S('formueKommune'), kilde: sk },
  { id: 'formueBunnfradrag', navn: 'Bunnfradrag i formuesskatten', gruppe: 'Formue', enhet: 'kr', hent: S('formueBunnfradrag'), kilde: sk },
  ...[0, 1, 2, 3, 4].map((i) => ({ id: `trinn${i + 1}`, navn: `Trinnskatt, trinn ${i + 1}`, gruppe: 'Person', enhet: 'pst' as const, hent: trinn(i, 'sats'), kilde: sk })),
  { id: 'skattoreKommune', navn: 'Kommunal skattøre (maksimum)', gruppe: 'Person', enhet: 'pst', hent: S('skattoreKommune'), kilde: sk, begrep: 'kommuneokonomi' },
  { id: 'skattoreFylke', navn: 'Fylkeskommunal skattøre (maksimum)', gruppe: 'Person', enhet: 'pst', hent: S('skattoreFylke'), kilde: sk },
  { id: 'trygdeavgiftLonn', navn: 'Trygdeavgift av lønn', gruppe: 'Person', enhet: 'pst', hent: T('trygdeavgiftLonn'), kilde: tk },
  { id: 'trygdeavgiftNaering', navn: 'Trygdeavgift av næringsinntekt', gruppe: 'Person', enhet: 'pst', hent: T('trygdeavgiftNaering'), kilde: tk },
  { id: 'minstefradragSats', navn: 'Minstefradrag i lønn, sats', gruppe: 'Fradrag', enhet: 'pst', hent: S('minstefradragSats'), kilde: sk },
  { id: 'minstefradragMaks', navn: 'Minstefradrag i lønn, øvre grense', gruppe: 'Fradrag', enhet: 'kr', hent: S('minstefradragMaks'), kilde: sk },
  { id: 'personfradrag', navn: 'Personfradrag', gruppe: 'Fradrag', enhet: 'kr', hent: S('personfradrag'), kilde: sk },
  { id: 'agaSone1', navn: 'Arbeidsgiveravgift, sone I', gruppe: 'Arbeidsgiveravgift', enhet: 'pst', hent: T('agaSone1'), kilde: tk, bransjer: 'Alle arbeidsgivere, særlig arbeidsintensive', begrep: 'aga' },
  { id: 'agaSone5', navn: 'Arbeidsgiveravgift, sone V (Finnmark og Nord-Troms)', gruppe: 'Arbeidsgiveravgift', enhet: 'pst', hent: T('agaSone5'), kilde: tk },
  { id: 'agaEkstra', navn: 'Ekstra arbeidsgiveravgift på høye lønninger', gruppe: 'Arbeidsgiveravgift', enhet: 'pst', hent: T('agaEkstra'), kilde: tk, bransjer: 'Finans, teknologi, petroleum' },
  { id: 'mvaAlminnelig', navn: 'Merverdiavgift, alminnelig sats', gruppe: 'Merverdiavgift', enhet: 'pst', hent: M('alminnelig'), kilde: mk, bransjer: 'Handel og alle med avgiftspliktig omsetning' },
  { id: 'mvaMat', navn: 'Merverdiavgift, næringsmidler', gruppe: 'Merverdiavgift', enhet: 'pst', hent: M('naeringsmidler'), kilde: mk, bransjer: 'Dagligvare, landbruk og mat' },
  { id: 'mvaLav', navn: 'Merverdiavgift, lav sats (persontransport, overnatting, kultur)', gruppe: 'Merverdiavgift', enhet: 'pst', hent: M('lav'), kilde: mk, bransjer: 'Reiseliv, transport, kultur' },
  { id: 'grunnrenteVannkraft', navn: 'Grunnrenteskatt, vannkraft', gruppe: 'Grunnrente og petroleum', enhet: 'pst', hent: S('grunnrenteVannkraft'), kilde: sk, bransjer: 'Kraft', begrep: 'grunnrente' },
  { id: 'grunnrenteVind', navn: 'Grunnrenteskatt, vindkraft på land', gruppe: 'Grunnrente og petroleum', enhet: 'pst', hent: S('grunnrenteVind'), kilde: sk, bransjer: 'Fornybar energi' },
  { id: 'grunnrenteHavbruk', navn: 'Grunnrenteskatt, havbruk', gruppe: 'Grunnrente og petroleum', enhet: 'pst', hent: S('grunnrenteHavbruk'), kilde: sk, bransjer: 'Sjømat' },
  { id: 'petroleumSaerskatt', navn: 'Særskatt, petroleum', gruppe: 'Grunnrente og petroleum', enhet: 'pst', hent: S('petroleumSaerskatt'), kilde: sk, bransjer: 'Olje og gass' },
  { id: 'co2Mineralolje', navn: 'CO2-avgift, mineralolje (generell sats)', gruppe: 'CO2-avgift', enhet: 'krl', hent: C('mineralolje'), kilde: ck, bransjer: 'Transport, industri, bygg' },
  { id: 'co2Bensin', navn: 'CO2-avgift, bensin', gruppe: 'CO2-avgift', enhet: 'krl', hent: C('bensin'), kilde: ck, bransjer: 'Transport' },
];
const visVerdi = (v: number | undefined, e: Felt['enhet']) => (v == null ? '–' : e === 'pst' ? `${v.toLocaleString('nb-NO', { maximumFractionDigits: 3 })} %` : e === 'krl' ? `${fmt(v, 2)} kr/l` : `${fmt(v, 0)} kr`);

export function Skatt() {
  const d = useSkatt();
  const { filtrert } = useData();
  const aar = useMemo(() => Object.keys(d?.aar || {}).filter((a) => d!.aar[a].skatt).sort(), [d]);
  const [valgtAar, setAar] = useState<string>('');
  const a = valgtAar && aar.includes(valgtAar) ? valgtAar : aar[aar.length - 1];
  const [hist, setHist] = useState<string[]>(['selskap', 'formueStat', 'agaSone1', 'mvaAlminnelig']);
  const saker = useMemo(() => filtrert.filter((e) => (e.type === 'sak' || e.type === 'horing' || e.type === 'regjering') && (e.temaer?.includes('skatt') || /skatt|avgift|toll|merverdi/i.test(e.tittel))), [filtrert]);
  const regjeringens = saker.filter((e) => !/^Representantforslag/i.test(e.tittel));
  const andres = saker.filter((e) => /^Representantforslag/i.test(e.tittel));
  if (d === null) return <p className="dempet"><span className="spinner" /> Laster skattesatsene …</p>;
  if (!d?.aar) return <p className="tomt">Skattesatsene fra Lovdata er ikke hentet ennå. De hentes ved neste dataoppdatering.</p>;
  return <Innhold d={d} aar={aar} a={a} setAar={setAar} hist={hist} setHist={setHist} regjeringens={regjeringens} andres={andres} />;
}

type Kat = 'alle' | 'selskap' | 'formue' | 'person' | 'aga' | 'mva' | 'grunnrente' | 'saer';
const KAT: { id: Kat; navn: string; grupper: string[]; rx?: RegExp }[] = [
  { id: 'alle', navn: 'Alle', grupper: [] },
  { id: 'selskap', navn: 'Selskap og kapital', grupper: ['Selskap og kapital'], rx: /selskapsskatt|kapital|utbytte|finansskatt|aksje/i },
  { id: 'formue', navn: 'Formue', grupper: ['Formue'], rx: /formue|eiendomsskatt|arveavgift/i },
  { id: 'person', navn: 'Person', grupper: ['Person', 'Fradrag'], rx: /inntektsskatt|trinnskatt|trygdeavgift|fradrag|personskatt|skattøre/i },
  { id: 'aga', navn: 'Arbeidsgiveravgift', grupper: ['Arbeidsgiveravgift'], rx: /arbeidsgiveravgift/i },
  { id: 'mva', navn: 'Merverdiavgift', grupper: ['Merverdiavgift'], rx: /merverdiavgift|mva|moms/i },
  { id: 'grunnrente', navn: 'Grunnrente og petroleum', grupper: ['Grunnrente og petroleum'], rx: /grunnrente|petroleum|særskatt|havbruk|vannkraft|vindkraft/i },
  { id: 'saer', navn: 'Særavgifter', grupper: ['CO2-avgift'], rx: /co2|særavgift|drivstoff|veibruk|avgift på (alkohol|tobakk|sukker|elektrisk)|engangsavgift|elavgift|toll/i },
];
const iKat = (f: Felt, k: Kat) => k === 'alle' || KAT.find((x) => x.id === k)!.grupper.includes(f.gruppe);
const endringTekst = (fra: number, til: number, e: Felt['enhet']) => (e === 'pst' ? `${til - fra > 0 ? '+' : ''}${(til - fra).toLocaleString('nb-NO', { maximumFractionDigits: 3 })} pe.` : `${til - fra > 0 ? '+' : ''}${fmt(((til - fra) / Math.abs(fra)) * 100, 1)} %`);
// Beløpsgrenser (kroner) som endres med noen få prosent, er normalt justert for lønns- og prisvekst
const typeEndring = (fra: number, til: number, e: Felt['enhet']) => (e === 'kr' && Math.abs((til - fra) / fra) <= 0.07 ? 'Beløpsjustering' : 'Politisk endring');

function Innhold({ d, aar, a, setAar, hist, setHist, regjeringens, andres }: {
  d: SkattFil; aar: string[]; a: string; setAar: (x: string) => void; hist: string[]; setHist: (x: string[]) => void;
  regjeringens: ReturnType<typeof useData>['filtrert']; andres: ReturnType<typeof useData>['filtrert'];
}) {
  const y = d.aar[a]; const yf = d.aar[String(Number(a) - 1)];
  const felt = FELT.filter((f) => aar.some((x) => f.hent(d.aar[x]) != null));
  const [visning, setVisning] = useState<'endringer' | 'satser' | 'saker'>('endringer');
  const [kat, setKat] = useState<Kat>('alle');
  const [visIndeks, setVisIndeks] = useState(true);
  const endret = felt.filter((f) => iKat(f, kat) && yf && f.hent(y) != null && f.hent(yf) != null && f.hent(y) !== f.hent(yf))
    .map((f) => ({ f, fra: f.hent(yf)!, til: f.hent(y)!, type: typeEndring(f.hent(yf)!, f.hent(y)!, f.enhet) }))
    .filter((x) => visIndeks || x.type !== 'Beløpsjustering');
  const histFelt = felt.filter((f) => hist.includes(f.id));
  const linjer = useMemo(() => histFelt.map((f) => ({ navn: f.navn, serie: aar.map((x) => ({ t: x, v: f.hent(d.aar[x]) as number })).filter((p) => p.v != null) })), [histFelt, aar, d]);
  const rx = KAT.find((x) => x.id === kat)?.rx;
  const regK = rx ? regjeringens.filter((e) => rx.test(`${e.tittel} ${e.fullTittel || ''}`)) : regjeringens;
  const andK = rx ? andres.filter((e) => rx.test(`${e.tittel} ${e.fullTittel || ''}`)) : andres;
  const katValg = KAT.filter((k) => k.id === 'alle' || felt.some((f) => iKat(f, k.id)));
  return (
    <>
      <div className="lokale-filtre">
        <Segment etikett="Visning" verdi={visning} sett={setVisning} valg={[{ id: 'endringer', navn: 'Endringer' }, { id: 'satser', navn: 'Satser og historikk' }, { id: 'saker', navn: 'Politiske saker' }]} />
        <label className="velger-etikett">Inntektsår<select className="sesjonvelger" value={a} onChange={(x) => setAar(x.target.value)}>{[...aar].reverse().map((x) => <option key={x}>{x}</option>)}</select></label>
      </div>
      <div className="lokale-filtre"><Segment etikett="Kategori" verdi={kat} sett={setKat} valg={katValg} /></div>

      {visning === 'endringer' && (
        <Seksjon tittel={`Endringer fra ${Number(a) - 1} til ${a} (${endret.length})`} hoyre={<label className="bryter liten-tekst"><input type="checkbox" checked={visIndeks} onChange={(x) => setVisIndeks(x.target.checked)} /> Vis beløpsjusteringer</label>}>
          {endret.length ? (
            <div className="tabell-rull">
              <table className="pa-tabell">
                <thead><tr><th style={{ textAlign: 'left' }}>Skatt eller avgift</th><th>Tidligere</th><th>Ny</th><th>Endring</th><th style={{ textAlign: 'left' }}>Berørte grupper</th><th style={{ textAlign: 'left' }}>Status</th></tr></thead>
                <tbody>{endret.map(({ f, fra, til, type }) => {
                  const k = f.kilde(y);
                  return (
                    <tr key={f.id}>
                      <td style={{ textAlign: 'left', whiteSpace: 'normal' }}><button className="lenkeknapp" style={{ fontSize: 'inherit', textAlign: 'left' }} onClick={() => { setHist([f.id]); setVisning('satser'); }}>{f.navn}</button></td>
                      <td>{visVerdi(fra, f.enhet)}</td><td style={{ fontWeight: 600 }}>{visVerdi(til, f.enhet)}</td><td>{endringTekst(fra, til, f.enhet)}</td>
                      <td style={{ textAlign: 'left', whiteSpace: 'normal' }} className="dempet">{f.bransjer || f.gruppe}</td>
                      <td style={{ textAlign: 'left', whiteSpace: 'nowrap' }}>{k?.lenke ? <a href={k.lenke} target="_blank" rel="noreferrer">Vedtatt</a> : 'Vedtatt'} <span className={`merke-boks${type === 'Beløpsjustering' ? ' dempet' : ''}`}>{type}</span></td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          ) : <p className="tomt">Ingen endringer i hovedsatsene{kat !== 'alle' ? ' i denne kategorien' : ''}.</p>}
          <p className="dempet liten-tekst">Alle tall er vedtatte satser (Stortingets skatte- og avgiftsvedtak). Regjeringens forslag for neste år (Prop. 1 LS) finnes ikke som åpne data, og står under Politiske saker. «Beløpsjustering»: beløpsgrense endret med inntil 7 prosent, normalt justering for lønns- og prisvekst.</p>
        </Seksjon>
      )}

      {visning === 'satser' && (<>
        {[...new Set(felt.filter((f) => iKat(f, kat)).map((f) => f.gruppe))].map((g) => (
          <Seksjon key={g} tittel={g}>
            <div className="tabell-rull">
              <table className="pa-tabell">
                <thead><tr><th style={{ textAlign: 'left' }}>Sats</th><th>{Number(a) - 1}</th><th>{a}</th><th style={{ textAlign: 'left' }}>Berørte grupper</th><th style={{ textAlign: 'left' }}>Vedtak</th></tr></thead>
                <tbody>{felt.filter((f) => f.gruppe === g).map((f) => {
                  const k = f.kilde(y);
                  return (
                    <tr key={f.id} className={hist.includes(f.id) ? 'valgt' : undefined}>
                      <td style={{ textAlign: 'left', whiteSpace: 'normal' }}><button className="lenkeknapp" style={{ fontSize: 'inherit', textAlign: 'left' }} onClick={() => setHist(hist.includes(f.id) ? hist.filter((x) => x !== f.id) : [...hist, f.id])} title="Vis historikk i grafen">{f.navn}</button></td>
                      <td>{yf ? visVerdi(f.hent(yf), f.enhet) : '–'}</td>
                      <td style={{ fontWeight: yf && f.hent(yf) !== f.hent(y) ? 600 : undefined }}>{visVerdi(f.hent(y), f.enhet)}</td>
                      <td style={{ textAlign: 'left', whiteSpace: 'normal' }} className="dempet">{f.bransjer || ''}</td>
                      <td style={{ textAlign: 'left' }}>{k?.lenke ? <a href={k.lenke} target="_blank" rel="noreferrer">Lovdata</a> : ''}</td>
                    </tr>
                  );
                })}</tbody>
              </table>
            </div>
          </Seksjon>
        ))}
        <Seksjon tittel="Historikk">
          <Chips valg={felt.filter((f) => iKat(f, kat) || hist.includes(f.id)).map((f) => ({ id: f.id, navn: f.navn }))} valgt={hist} sett={setHist} />
          {linjer.length ? <TidsGraf id="pa-skatt-hist" tittel="Vedtatte skatte- og avgiftssatser" undertittel="Satser slik Stortinget vedtok dem for hvert inntektsår" kilde="Stortingets skatte- og avgiftsvedtak, Lovdata (NLOD). Bearbeidet av Wergeland Apenes."
            linjer={linjer} standard="alle" datatype="registerdata" desimaler={2} uten={false}
            merknad="Satser i prosent og beløp i kroner har ulik skala. Velg satser med samme enhet for å sammenligne." /> : <p className="tomt">Klikk på en sats for å se historikken.</p>}
        </Seksjon>
        <details className="kilde-metode"><summary>Alle vedtak for {a} ({y.vedtak.length})</summary>
          <ul className="enkel-liste">{y.vedtak.map((v, i) => <li key={i}>{v.lenke ? <a href={v.lenke} target="_blank" rel="noreferrer">{v.tittel}</a> : v.tittel}{v.dato ? <span className="dempet"> · {v.dato}</span> : ''}{v.endring ? <span className="merke-boks">Endring</span> : null}</li>)}</ul>
        </details>
      </>)}

      {visning === 'saker' && (<>
        {kat !== 'alle' && (
          <p className="liten-tekst"><strong>Gjeldende satser {a}:</strong> {felt.filter((f) => iKat(f, kat) && f.hent(y) != null).map((f) => `${f.navn} ${visVerdi(f.hent(y), f.enhet)}`).join(' · ')}</p>
        )}
        <div className="rutenett-2 tett">
          <Seksjon tittel={`Regjeringens forslag og skattesaker (${regK.length})`}>
            <ElementListe liste={regK} side={8} />
          </Seksjon>
          <Seksjon tittel={`Representantforslag (${andK.length})`}>
            <ElementListe liste={andK} side={8} />
          </Seksjon>
        </div>
        <p className="dempet liten-tekst">Saker fra Stortinget og regjeringen om skatt og avgift. Regjeringens forslag til neste års satser står i Prop. 1 LS. Partienes alternative skatteopplegg står i finansinnstillingen (Innst. 2 S).</p>
      </>)}

      <details className="kilde-metode"><summary>Kilde og metode</summary>
        <BegrepLinje ider={['skattesystemet', 'grunnrente', 'aga']} />
        <KildeNote kilde={`${d.kilde} Utbytteskatt for personer bestemmes av oppjusteringsfaktoren i skatteloven og vises ikke her.`} oppdatert={d.oppdatert} />
        <p className="dempet liten-tekst"><a href="https://www.skatteetaten.no/satser/" target="_blank" rel="noreferrer">Skatteetaten: alle satser</a> · <a href="https://lovdata.no/dokument/NL/lov/1999-03-26-14" target="_blank" rel="noreferrer">Skatteloven</a></p>
      </details>
    </>
  );
}
