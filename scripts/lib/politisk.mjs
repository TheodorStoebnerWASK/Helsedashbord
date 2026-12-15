// WA Public Affairs: avgjør om en nyhetssak handler om norsk politikk. Bredere enn et nøkkelordsøk:
// saken må ha et tydelig norsk politisk anker (Stortinget, partiene, politikerne, kommunestyrene osv.).
// Saker om utlandet tas bare med når de også har et slikt anker.
const G = '(?<![\\p{L}\\d])';
const S = '(?![\\p{L}\\d])';
const ord = (liste, flagg = 'iu') => new RegExp(`${G}(?:${liste.join('|')})${S}`, flagg);

// Sterke ankre: gjelder nesten alltid norsk politikk
const STERK = ord([
  'stortinget', 'stortingets', 'storting\\p{L}*', '\\p{L}*stortinget', 'statsråd\\p{L}*', 'statsministe\\p{L}*', 'statsbudsjett\\p{L}*', 'budsjettforlik\\p{L}*',
  'revidert nasjonalbudsjett', 'nasjonalbudsjett\\p{L}*', 'støre-regjeringen', 'regjeringen støre', 'arbeiderpartiregjeringen', 'regjeringa', 'regjeringen', 'regjeringens',
  '\\p{L}*departementet', '\\p{L}*departementets', 'ordfører\\p{L}*', '\\p{L}*ordfører\\p{L}*', 'kommunestyre\\p{L}*', 'fylkesting\\p{L}*', 'bystyre\\p{L}*', 'byråd\\p{L}*',
  'statsforvalter\\p{L}*', 'riksrevisjon\\p{L}*', 'sametinget', 'stortingsvalg\\p{L}*', 'kommunevalg\\p{L}*', 'lokalvalg\\p{L}*', 'fylkestingsvalg\\p{L}*',
  'arbeiderpartiet', 'fremskrittspartiet', 'senterpartiet', 'sosialistisk venstreparti', 'kristelig folkeparti', 'miljøpartiet de grønne', 'industri- og næringspartiet',
  'høyre-\\p{L}+', 'ap-\\p{L}+', 'frp-\\p{L}+', 'sp-\\p{L}+', 'sv-\\p{L}+', 'krf-\\p{L}+', 'mdg-\\p{L}+', 'rødt-\\p{L}+', 'venstre-\\p{L}+',
  'partileder\\p{L}*', 'nestleder i \\p{L}+', 'stortingsrepresentant\\p{L}*', 'stortingspolitiker\\p{L}*', 'lokalpolitiker\\p{L}*', 'norsk politikk', 'rikspolitikk\\p{L}*',
  'lovforslag\\p{L}*', 'høringsnotat\\p{L}*', 'stortingsmelding\\p{L}*', 'nou', 'statsbudsjettet', 'skatteforlik\\p{L}*', 'trygdeoppgjør\\p{L}*', 'jordbruksoppgjør\\p{L}*',
  'nav', 'helseforetak\\p{L}*', 'kommunesektoren', 'kommuneøkonomi\\p{L}*', 'eiendomsskatt\\p{L}*', 'formuesskatt\\p{L}*', 'arbeidsgiveravgift\\p{L}*', 'oljefond\\p{L}*',
  'handlingsregel\\p{L}*', 'totalforsvar\\p{L}*', 'langtidsplan\\p{L}*', 'nasjonal transportplan', 'ntp', 'norges bank', 'politisk rådgiver', 'statssekretær\\p{L}*',
  'regjeringsplattform\\p{L}*', '\\p{L}+ministeren', '\\p{L}+ministerens', 'budsjettavtal\\p{L}*', 'budsjettforhandling\\p{L}*', 'budsjettpart\\p{L}*', 'budsjettenighet\\p{L}*',
  'nei til eu', 'eu-medlemskap\\p{L}*', 'eu-debatt\\p{L}*', 'eøs-\\p{L}+', 'eøs-avtalen', 'folkevalgt\\p{L}*', 'kommunedirektør\\p{L}*', 'fylkesordfører\\p{L}*', 'kommuneplan\\p{L}*', 'regjeringsforhandling\\p{L}*', 'mistillit\\p{L}*', 'kabinettsspørsmål\\p{L}*', 'spørretime\\p{L}*', 'interpellasjon\\p{L}*', 'riksrett\\p{L}*',
]);
// Partiforkortelsene og partinavn som også er vanlige ord, bare med stor forbokstav slik de skrives om partiene
const PARTI = new RegExp(`${G}(?:Ap|Aps|FrP|Frp|FrPs|Frps|KrF|KrFs|MDG|MDGs|SV|SVs|Sp|Sps|INP|Høyre|Høyres|Venstre|Venstres|Rødt(?! kort| lys| flagg)|Rødts|AUF|KrFU|FpU|Unge Høyre|Unge Venstre|Senterungdommen|Grønn Ungdom|Rød Ungdom|Sosialistisk Ungdom|Ap-[\\p{L}]+|H-[\\p{L}]+)${S}`, 'u');
// Svake ord: politikk, men like gjerne i andre land eller i næringslivet
const SVAK = ord(['\\p{L}*minister\\p{L}*', 'regjering\\p{L}*', 'politikk\\p{L}*', 'politiker\\p{L}*', 'politisk\\p{L}*', 'budsjett\\p{L}*', 'skatt\\p{L}*', 'avgift\\p{L}*', 'valg\\p{L}*', 'lov', 'loven', 'lovendring\\p{L}*', 'kommune\\p{L}*', 'fylkeskommune\\p{L}*', 'reform\\p{L}*']);
const NORSK = ord(['norge', 'norges', 'norsk', 'norske', 'nordmenn', 'oslo', 'bergen', 'trondheim', 'stavanger', 'tromsø', 'kristiansand', 'bodø', 'drammen', 'fredrikstad', '\\p{L}+ kommune', '\\p{L}+ fylkeskommune']);
// Samfunn og forvaltning: offentlig politikk også når verken Stortinget eller partiene nevnes (streik, Nato, Norgespris,
// tilsyn, utvinningsrett). Med i norske saker, og i utenlandssaker bare sammen med et internasjonalt politisk ord.
const MIDDELS = ord([
  '\\p{L}*streik\\p{L}*', 'lønnsoppgjør\\p{L}*', 'mekling\\p{L}*', 'tariff\\p{L}*', 'pst', 'forsvaret\\p{L}*', 'forsvarssjef\\p{L}*', 'norgespris\\p{L}*', 'strømstøtte\\p{L}*', 'nettleie\\p{L}*',
  'utvinningsrett\\p{L}*', 'konsesjon\\p{L}*', 'forskningsrådet', '\\p{L}*direktorat\\p{L}*', '\\p{L}+tilsynet', 'ssb', 'staten', 'statens', 'statlig\\p{L}*', 'offentlig\\p{L}*',
  'forvaltning\\p{L}*', 'fredspris\\p{L}*', 'nobelkomite\\p{L}*', 'kommunene', 'kommunal\\p{L}*', 'fylkene', 'sykehus\\p{L}*', 'helsevesen\\p{L}*', 'bistand\\p{L}*', 'sanksjon\\p{L}*',
  'nato', 'eu', 'eøs', 'fn', 'asyl\\p{L}*', 'innvandring\\p{L}*', 'flyktning\\p{L}*', 'tollsats\\p{L}*', 'rentekutt', 'renteheving', 'styringsrente\\p{L}*', 'klimamål\\p{L}*', 'utslippskutt\\p{L}*',
  'regelverk\\p{L}*', 'pfas', 'sjeldne jordarter', 'mineralnæring\\p{L}*', 'atomsikkerhet', 'cyberangrep\\p{L}*', 'beredskap\\p{L}*', 'barnehage\\p{L}*', 'skolen', 'lærer\\p{L}*', 'velferd\\p{L}*', 'pensjon\\p{L}*',
]);
const INTERNASJONAL = ord(['nato', 'eu', 'eu-\\p{L}+', 'fn', 'sanksjon\\p{L}*', 'våpenhvile\\p{L}*', 'fredsavtale\\p{L}*', 'fangeutveksling\\p{L}*', 'toppmøte\\p{L}*', 'g20', 'g7', 'president\\p{L}*',
  'statsminister\\p{L}*', 'parlament\\p{L}*', 'regjering\\p{L}*', 'valg\\p{L}*', 'invasjon\\p{L}*', 'krigen', 'opprør\\p{L}*', 'benåd\\p{L}*']);
// Utlandet og næringslivssaker uten norsk politisk vinkel
const UTLAND = ord([
  'usa', 'amerikansk\\p{L}*', 'trump\\p{L}*', 'biden', 'vance', 'washington', 'kongressen', 'senatet', 'det hvite hus', 'kina', 'kinesisk\\p{L}*', 'russland', 'russisk\\p{L}*', 'putin\\p{L}*',
  'ukraina', 'ukrainsk\\p{L}*', 'zelenskyj\\p{L}*', 'iran\\p{L}*', 'israel\\p{L}*', 'gaza', 'netanyahu\\p{L}*', 'europa', 'europeisk\\p{L}*', 'tyskland', 'tysk\\p{L}*', 'frankrike', 'fransk\\p{L}*',
  'sverige', 'svensk\\p{L}*', 'danmark', 'dansk\\p{L}*', 'finland', 'storbritannia', 'britisk\\p{L}*', 'london', 'brussel', 'paris', 'berlin', 'stockholm', 'københavn', 'india', 'japan', 'syria',
  'venezuela', 'argentina', 'brasil', 'tyrkia', 'ungarn', 'polen', 'palantir', 'tesla', 'nvidia', 'apple', 'microsoft', 'google', 'meta', 'amazon', 'openai', 'wall street', 'nasdaq',
]);
// Sport, krim og underholdning fra brede medier slipper igjennom på ord som «valg» og «kommune»
const STOY = ord(['fotball\\p{L}*', 'eliteserien', 'landslaget', 'vm', 'em', 'ol', 'håndball\\p{L}*', 'langrenn', 'skiskyting',
 'konsert\\p{L}*', 'film\\p{L}*', 'serie', 'kjendis\\p{L}*', 'oppskrift\\p{L}*', 'quiz', 'horoskop', 'aksje\\p{L}*', 'børs\\p{L}*', 'kvartalstall\\p{L}*', 'resultat før skatt']);

const SPORT_URL = /^https?:\/\/[^/]+\/(?:[a-z-]+\/)?sport(?:en)?(?:\/|$)/i;
// Vanlige etternavn som også tilhører andre enn politikerne; de krever fullt navn
const VANLIGE = new Set(['solberg', 'eide', 'hansen', 'johansen', 'olsen', 'larsen', 'andersen', 'pedersen', 'nilsen', 'berg', 'haugen', 'johnsen', 'karlsen', 'jensen', 'lie', 'moe', 'dahl', 'lund', 'strand', 'bakke', 'holm', 'aas', 'vik', 'myhre', 'sæther', 'tveit']);
// Medier som bare skriver om politikk og forvaltning; der holder det at saken ikke er støy
const POLITISKE_KILDER = new Set(['kommunalrapport', 'altinget']);
const rx = (n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// Sportsord som avslører en sportssak også når de bare står i ingressen
const SPORT = ord(['fotball\\p{L}*', 'eliteserien', 'landslaget', 'håndball\\p{L}*', 'langrenn', 'skiskyting',
  'mesterliga\\p{L}*', 'champions league', 'europaliga\\p{L}*', 'conference league', 'premier league', 'la liga', 'bundesliga', 'obos-ligaen', 'toppserien', 'landslagstrener\\p{L}*',
  'bodø/glimt', 'glimt', 'rosenborg', 'molde fk', 'sk brann', 'vålerenga', 'real madrid', 'arsenal', 'barcelona', 'manchester \\p{L}+', 'liverpool', 'chelsea', 'tottenham',
  'scoret', 'scoring\\p{L}*', 'målvakt\\p{L}*', 'rødt kort', 'gult kort', 'straffespark\\p{L}*', 'var-\\p{L}+', 'tabelltoer\\p{L}*', 'tabelltopp\\p{L}*', 'cupfinale\\p{L}*',
  'friidrett\\p{L}*', 'løperstjerne\\p{L}*', 'skiløper\\p{L}*', 'alpint', 'hopprenn\\p{L}*', 'skiskytter\\p{L}*', 'sjakk\\p{L}*', 'tennis\\p{L}*', 'golf\\p{L}*', 'sykkelritt\\p{L}*', 'doping\\p{L}*', 'toppidrett\\p{L}*', 'idrettslag\\p{L}*', 'sandnes il', 'sprint il',
]);

/** Lager filteret. «navn» er politikernes fulle navn, «etternavn» de som også gjenkjennes på etternavnet alene (regjeringen og partilederne). */
export function lagPolitiskFilter(navn = [], etternavn = []) {
  const unike = [...new Set(navn.filter((n) => n && n.split(' ').length >= 2))].map(rx);
  const enkle = [...new Set(etternavn.map((n) => n.split(' ').pop()).filter((n) => n && n.length >= 4 && !VANLIGE.has(n.toLowerCase())))].map(rx);
  const NAVN = unike.length || enkle.length ? new RegExp(`${G}(?:${[...unike, ...enkle].join("|")})s?${S}`, "iu") : null;
  return (tittel, ingress = '', kilde = '', url = '') => {
    // Sportsseksjonene i de brede mediene (nrk.no/sport, vg.no/sport osv.) er aldri med
    if (SPORT_URL.test(url)) return false;
    if (POLITISKE_KILDER.has(kilde)) return !STOY.test(tittel);
    const tekst = `${tittel} ${ingress}`;
    const sterk = STERK.test(tekst) || PARTI.test(tekst) || (NAVN?.test(tekst) ?? false);
    const svake = (tekst.match(new RegExp(SVAK.source, 'giu')) || []).length;
    const utland = UTLAND.test(tekst);
    const norsk = NORSK.test(tekst);
    // Sport, kultur og børs: bare med når saken har et sterkt politisk anker (ikke bare et partinavn eller et etternavn)
    if (STOY.test(tittel) && !sterk) return false;
    const politikerITittel = PARTI.test(tittel) || (NAVN?.test(tittel) ?? false);
    if ((SPORT.test(tittel) || (SPORT.test(ingress) && !politikerITittel)) && !STERK.test(tekst)) return false;
    if (sterk) {
      // «regjeringen» og «departementet» alene i en utenlandssak handler om et annet lands regjering
      if (utland && !norsk && !PARTI.test(tekst) && !(NAVN?.test(tekst)) && !/stortinget|statsbudsjett|ordfører|kommunestyre|fylkesting|nav\b|norges bank/iu.test(tekst)) return false;
      return true;
    }
    // Samfunn og forvaltning: med når saken er norsk, og internasjonal politikk når utenlandssaken har et politisk ord
    if (MIDDELS.test(tekst) && (!utland || norsk)) return true;
    if (utland && INTERNASJONAL.test(tekst)) return true;
    // Uten sterkt anker: minst to politiske ord og en tydelig norsk vinkel, og ikke utenriks
    return svake >= 2 && norsk && !utland;
  };
}
