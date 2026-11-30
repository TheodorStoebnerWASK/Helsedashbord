// Sykdomsområder: fra selskapets legemidler (Nye metoder, EMA, blå resept, studier) til ordene politikerne bruker.
// Politikere nevner sjelden legemiddelnavnet, men spør om «brystkreft», «migrene» eller «fedmemedisiner».
import { lagOrdRegex } from './ord';
import type { Element } from './types';
import type { SelskapsAnalyse } from './selskapsanalyse';

interface Omrade { navn: string; finn: RegExp; ord: string[] }

/** finn: treffer selskapets indikasjoner (norsk og engelsk). ord: søkeord i politikken (samme regler som taksonomien). */
const OMRADER: Omrade[] = [
  { navn: 'Brystkreft', finn: /brystkreft|breast/i, ord: ['brystkreft', 'mammografi'] },
  { navn: 'Lungekreft', finn: /lungekreft|nsclc|sclc|lung (cancer|neoplasm|carcinom)|ikke-småcellet|småcellet|mesoteliom/i, ord: ['lungekreft', 'lungescreening'] },
  { navn: 'Prostatakreft', finn: /prostat/i, ord: ['prostatakreft', 'psa-test', 'prostata'] },
  { navn: 'Tarmkreft', finn: /kolorekt|colorect|tarmkreft|colon|rektal/i, ord: ['tarmkreft', 'kolorektal', 'tarmscreening'] },
  { navn: 'Blodkreft', finn: /myelom|lymfom|lymphom|leukemi|leukaemi|leukemia|hodgkin|myelodysplast|blodkreft/i, ord: ['blodkreft', 'myelomatose', 'lymfom', 'leukemi', 'beinmargskreft'] },
  { navn: 'Føflekkreft og hudkreft', finn: /melanom|hudkreft|basalcelle|plateepitel.*hud|skin cancer/i, ord: ['føflekkreft', 'hudkreft', 'melanom', 'solarium'] },
  { navn: 'Gynekologisk kreft', finn: /ovari|eggstokk|livmor|endometri.*(kreft|karsinom|cancer)|cervi|uterine/i, ord: ['eggstokkreft', 'livmorhalskreft', 'livmorkreft', 'gynekologisk kreft', 'hpv'] },
  { navn: 'Bukspyttkjertelkreft', finn: /pankrea|bukspytt/i, ord: ['bukspyttkjertelkreft', 'pankreaskreft'] },
  { navn: 'Nyre- og blærekreft', finn: /nyrecelle|renal cell|urotel|blærekreft|bladder/i, ord: ['nyrekreft', 'blærekreft'] },
  { navn: 'Hjernesvulst', finn: /gliom|glioblastom|hjernesvulst|brain tumou?r/i, ord: ['hjernesvulst', 'hjernekreft', 'glioblastom'] },
  { navn: 'Kreftbehandling', finn: /kreft|karsinom|carcinom|cancer|neoplasm|tumou?r|sarkom|sarcom|metasta/i, ord: ['kreftlegemid', 'kreftbehandling', 'kreftpasient', 'persontilpasset', 'presisjonsmedisin', 'immunterapi', 'kreftstrategi'] },
  { navn: 'Diabetes', finn: /diabet|insulin/i, ord: ['diabetes', 'insulin', 'glukosemål', 'insulinpumpe'] },
  { navn: 'Fedme', finn: /fedme|overvekt|obes|weight management/i, ord: ['fedme', 'overvekt', 'slankemedisin', 'fedmemedisin', 'wegovy', 'glp-1'] },
  { navn: 'Hjerte og kar', finn: /hjerte|kardi|cardi|heart|hypertens|blodtrykk|kolesterol|cholesterol|lipid|atrieflimmer|atrial|hjerneslag|stroke|trombo/i, ord: ['hjertesykdom', 'hjertesjukdom', 'hjertepasient', 'hjerteinfarkt', 'hjertesvikt', 'hjerteoperasjon', 'hjerte- og kar', 'hjerneslag', 'kolesterol', 'blodtrykk'] },
  { navn: 'Nyresykdom', finn: /nyresvikt|nyresykdom|kidney|nefropati|nephropath|dialyse/i, ord: ['nyresykdom', 'nyresvikt', 'dialyse', 'nyretransplant'] },
  { navn: 'Migrene', finn: /migren|migrain/i, ord: ['migrene', 'hodepine'] },
  { navn: 'MS', finn: /multippel sklerose|multiple sclerosis|\bms\b/i, ord: ['multippel sklerose', 'ms-pasient', 'ms\\b', 'stamcellebehandling'] },
  { navn: 'Demens og Alzheimer', finn: /alzheimer|demens|dementia/i, ord: ['demens', 'alzheimer'] },
  { navn: 'Parkinson', finn: /parkinson/i, ord: ['parkinson'] },
  { navn: 'Epilepsi', finn: /epilep|dravet|lennox/i, ord: ['epilepsi'] },
  { navn: 'ALS og muskelsykdommer', finn: /amyotrof|amyotroph|\bals\b|spinal muskelatrofi|\bsma\b|duchenne|muskeldystrofi|muscular|myasteni|myasthen/i, ord: ['als\\b', 'muskelsykdom', 'sma\\b', 'duchenne', 'nevromuskulær', 'myasteni'] },
  { navn: 'Psykisk helse', finn: /depresj|depress|schizofren|schizophren|bipolar|adhd|angst|anxiety|psykos/i, ord: ['depresjon', 'psykisk helse', 'psykiske lidelser', 'schizofreni', 'adhd', 'bipolar', 'psykose'] },
  { navn: 'Rus og avhengighet', finn: /opioid|avhengighet|addiction|alkohol|nalokson/i, ord: ['rusbehandling', 'opioid', 'legemiddelassistert', 'nalokson', 'overdose'] },
  { navn: 'Astma og KOLS', finn: /astma|asthma|kols|copd|lungesykdom|pulmonal/i, ord: ['astma', 'kols', 'lungesykdom'] },
  { navn: 'Allergi', finn: /allergi|allerg|anafylak|anaphyla|pollen|rhinitt|rhinit/i, ord: ['allergi', 'anafylaksi', 'adrenalin', 'pollen', 'matallergi'] },
  { navn: 'Hudsykdommer', finn: /psoria|eksem|dermatitt|dermatit|eczem|hidradenit|urtika|urtica|akne|acne|vitiligo/i, ord: ['psoriasis', 'eksem\\b', 'eksemet', 'atopisk eksem', 'hudsykdom', 'hudsjukdom'] },
  { navn: 'Revmatisme og tarmsykdom', finn: /revmat|artritt|arthrit|crohn|kolitt|colitis|ulcerøs|spondyl|lupus|bechterew/i, ord: ['revmati', 'leddgikt', 'crohn', 'ulcerøs kolitt', 'tarmsykdom', 'bechterew'] },
  { navn: 'Øyesykdommer', finn: /makula|macula|retin|øye|ocular|okul|glaukom|glaucom|uveitt|uveit|tørre øyne/i, ord: ['øyesykdom', 'makula', 'glaukom', 'blindhet', 'synshemm', 'øyelege'] },
  { navn: 'Hemofili og blodsykdommer', finn: /hemofili|hemophil|blødersykdom|sigdcelle|sickle|talassemi|thalass|hemoglobinuri|von willebrand|trombocytopeni/i, ord: ['hemofili', 'blødersykdom', 'sigdcelle'] },
  { navn: 'Sjeldne sykdommer', finn: /sjelden|orphan|rare disease|enzymerstatning|lysosom|fabry|gaucher|pompe|hypofosfat/i, ord: ['sjeldne sykdom', 'sjelden sykdom', 'sjeldne sjukdom', 'sjeldan sjukdom', 'sjeldne diagnose', 'sjeldne tilstand', 'genterapi'] },
  { navn: 'Vaksiner', finn: /vaksin|vaccin|immunisering/i, ord: ['vaksin', 'vaksinasjon'] },
  { navn: 'RSV og luftveisinfeksjoner', finn: /\brsv\b|respiratorisk syncytial|respiratory syncytial|influens|pneumokok|pneumococ/i, ord: ['rsv\\b', 'influensa', 'luftveisinfeksjon', 'pneumokokk'] },
  { navn: 'Infeksjoner og antibiotika', finn: /antibiot|bakteri|bacteri|sepsis|hiv\b|hepatitt|hepatit|soppinfeksjon|fungal|antiviral/i, ord: ['antibiotika', 'antibiotikaresistens', 'hiv', 'hepatitt', 'infeksjon'] },
  { navn: 'Osteoporose', finn: /osteopor|benskjør|beinskjør|fraktur/i, ord: ['osteoporose', 'beinskjørhet', 'benskjørhet', 'hoftebrudd'] },
  { navn: 'Kvinnehelse', finn: /endometriose|endometriosis|menopaus|overgangsalder|prevensjon|contracept|fertilitet|fertility|pcos/i, ord: ['endometriose', 'overgangsalder', 'kvinnehelse', 'prevensjon', 'assistert befruktning', 'fertilitet'] },
  { navn: 'Smerte', finn: /smerte|pain|analges/i, ord: ['smertebehandling', 'kroniske smerter', 'smertepasient'] },
];

/** Sykdomsområdene selskapet jobber mest med, sortert etter hvor mange legemidler og studier som treffer. */
export function sykdomsomrader(r: SelskapsAnalyse, maks = 5) {
  const tekster = [
    ...r.metoder.map((x) => x.m.tittel),
    ...r.ema.map((e) => `${e.omrade.join(' ')} ${e.indikasjon || ''}`),
    ...r.bla.saker.map((b) => `${b.sykdom || ''} ${b.indikasjon || ''}`),
    ...r.pipeline.map((x) => `${x.tilstand.join(' ')} ${x.t}`),
  ];
  const tell = new Map<Omrade, number>();
  for (const t of tekster) {
    // Et spesifikt kreftområde slår «Kreftbehandling», men den generelle teller også litt
    let spesifikk = false;
    for (const o of OMRADER) {
      if (o.navn === 'Kreftbehandling') continue;
      if (o.finn.test(t)) { tell.set(o, (tell.get(o) || 0) + 1); spesifikk = true; }
    }
    const kreft = OMRADER.find((o) => o.navn === 'Kreftbehandling')!;
    if (kreft.finn.test(t)) tell.set(kreft, (tell.get(kreft) || 0) + (spesifikk ? 0.3 : 1));
  }
  return [...tell].sort((a, b) => b[1] - a[1]).slice(0, maks).map(([o, n]) => ({ navn: o.navn, ord: o.ord, antall: Math.round(n), rx: lagOrdRegex(o.ord)! }));
}

export type Sykdomsomrade = ReturnType<typeof sykdomsomrader>[number];

/** Spørsmål, saker og høringer om de samme sykdomsområdene. Spørsmål og interpellasjoner prioriteres. */
export function politikkOmOmrader(elementer: Element[], omrader: Sykdomsomrade[], fra: string, unntatt = new Set<string>(), maks = 12) {
  const vekt: Record<string, number> = { skriftlig: 3, muntlig: 3, interpellasjon: 4, sak: 2, horing: 2, regjering: 1 };
  const treff: { e: Element; omrade: string }[] = [];
  for (const e of elementer) {
    if ((e.dato || '') < fra || unntatt.has(e.id)) continue;
    const tekst = `${e.tittel} ${e.fullTittel || ''} ${e.beskrivelse || ''}`;
    const o = omrader.find((x) => { x.rx.lastIndex = 0; return x.rx.test(tekst); });
    if (o) treff.push({ e, omrade: o.navn });
  }
  // Spre treffene over områdene, de nyeste og viktigste først
  treff.sort((a, b) => (vekt[b.e.type] || 1) - (vekt[a.e.type] || 1) || (b.e.dato || '').localeCompare(a.e.dato || ''));
  const ut: typeof treff = [];
  const perOmrade = new Map<string, number>();
  const tak = Math.max(3, Math.ceil(maks / Math.max(1, omrader.length)) + 1);
  for (const t of treff) {
    if (ut.length >= maks) break;
    if ((perOmrade.get(t.omrade) || 0) >= tak) continue;
    perOmrade.set(t.omrade, (perOmrade.get(t.omrade) || 0) + 1);
    ut.push(t);
  }
  return { liste: ut.sort((a, b) => (b.e.dato || '').localeCompare(a.e.dato || '')), totalt: treff.length };
}
