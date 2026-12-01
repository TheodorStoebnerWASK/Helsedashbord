// Medlemskap i bransjeforeninger, koblet til selskapene i markedslisten (org.nr.).
// LMI: medlemslisten på lmi.no, desember 2026. Medlemmer som ikke står i markedslisten er ikke med her.
const LMI = new Set([
  '998085497', // AbbVie
  '928041069', // Agilera
  '982725038', // Amgen
  '968090364', // Astellas
  '918209999', // AstraZeneca
  '911268647', // Bayer
  '980785122', // Biogen
  '932264064', // Boehringer Ingelheim
  '891297262', // Bristol Myers Squibb
  '922884889', // Chiesi
  '815146352', // Curida
  '920777457', // Daiichi Sankyo
  '865684452', // Eli Lilly
  '980250008', // Fresenius Kabi
  '914829674', // GE HealthCare
  '930606308', // GSK
  '931241818', // Halden Pharma
  '975332802', // Johnson & Johnson (Janssen-Cilag)
  '946397369', // LEO Pharma
  '914022940', // Lundbeck
  '933727289', // Merck
  '921386540', // MSD
  '978603769', // MSD Animal Health
  '985012059', // Navamedic
  '965599614', // Novartis
  '918229353', // Novo Nordisk
  '990646066', // Nykode
  '986200584', // Otsuka
  '915213596', // Pfizer
  '886953402', // PHARMAQ
  '967598593', // Photocure
  '935925525', // Roche Norge
  '976335147', // Sanofi
  '980347257', // Takeda
  '986400990', // Thermo Fisher
  '976281918', // UCB
  '914158877', // Viatris
]);

export const medlemAv = (nokkel?: string) => (nokkel && LMI.has(nokkel) ? ['LMI'] : []);
