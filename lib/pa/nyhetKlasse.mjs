// WA Public Affairs: retter nyhetsklassifiseringen. «Partier, valg og regjering» settes bare når saken faktisk
// handler om partier, valg, regjering eller Stortinget (ikke som standard), og hver sak får et omfang:
// norsk politikk, internasjonal politikk eller øvrige.

const PARTIER = /\b(arbeiderpartiets?|aps?|høyres?|høgres?|frps?|fremskrittspartiets?|sv|svs|senterpartiets?|sps?|krfs?|kristelig folkeparti|venstres?|mdgs?|miljøpartiets?|rødts?|støre|listhaug|bergstø|vedum|søreide|martinussen|ulstein|melby|hermstad|stoltenberg|brenna|giske|liland|stenseng)\b/i;
const PARTIPOLITIKK = /\b(partileder\w*|partiet|partiene|regjering\w*|statsminister\w*|statsråd\w*|minister\w*|stortinget\w*|storting\w*|stortingsvalg\w*|kommunevalg\w*|valg(et|kamp\w*|resultat\w*)?|måling\w*|meningsmåling\w*|nominasjon\w*|landsmøte\w*|budsjettforhandling\w*|budsjettforlik\w*|forlik\w*|mistillit\w*|opposisjon\w*|støre|listhaug|bergstø|vedum|søreide|martinussen|ulstein|melby|hermstad|stoltenberg|brenna|giske|liland)\b/i;
const NORSK = /\b(eøs\w*|nei til eu|folkeavstemning\w*|budsjett\w*|norsk\w*|norge|stortinget\w*|regjeringen|støre|kommune\w*|fylke\w*|nav|oslo|bergen|trondheim|stavanger|tromsø|statsbudsjett\w*|arbeiderpartiet|høyre|frp|krf|mdg|rødt|senterpartiet)\b/i;
const UTLAND = /\b(usa|trump|biden|harris|kongressen|det hvite hus|eu|eu-?kommisjonen|europaparlamentet|brussel|ukraina\w*|russland|putin|zelenskyj|kina|xi jinping|israel\w*|gaza|hamas|iran|syria|nato|fn|sverige|svensk\w*|danmark|dansk\w*|tyskland|tysk\w*|frankrike|fransk\w*|storbritannia|britisk\w*|venezuela|grønland|g7|g20)\b/i;

/** Riktig politikkområde. «politikk» (det tidligere området «Partier, valg og regjering») finnes ikke lenger: saker om
 *  partier, valg, regjering og Stortinget hører til «kontroll» (Kontroll, konstitusjon og valg). */
export function rettKategori(n, temaKat = {}) {
  if (n.kat !== 'politikk') return n.kat || null;
  const tekst = `${n.t || ''} ${n.i || ''}`;
  const annet0 = (n.tem || []).find((t) => t !== 'partier' && t !== 'annet' && temaKat[t] && temaKat[t] !== 'politikk' && temaKat[t] !== 'kontroll');
  if (annet0) return temaKat[annet0];
  if (PARTIER.test(tekst) || PARTIPOLITIKK.test(tekst)) return 'kontroll';
  // Andre temaer kan finnes (for eksempel partier + finans): bruk det neste temaet
  const annet = (n.tem || []).find((t) => t !== 'partier' && t !== 'annet' && temaKat[t] && temaKat[t] !== 'politikk');
  return annet ? temaKat[annet] : null;
}

/** Omfang: «norsk», «internasjonal» eller «ovrige». */
export function omfang(n, kat) {
  const tekst = `${n.t || ''} ${n.i || ''}`;
  const norsk = NORSK.test(tekst) || PARTIER.test(tekst);
  if (UTLAND.test(tekst) && !norsk) return 'internasjonal';
  if (kat || PARTIER.test(tekst) || PARTIPOLITIKK.test(tekst)) return 'norsk';
  return 'ovrige';
}
