import type { LeadOutcome } from '../../features/operator/model/operatorTypes';

/**
 * Qo'ng'iroqlar (FE-11, nazoratchi-yozuvlar): Shohruh M. bugun 41 ta (dizayndagi birinchi 10 tasi — 14:34 dagi
 * jonli suhbatdan 11:31 gacha), qolgan operatorlar — bir nechtadan. Vaqt — «hozir» dan necha daqiqa oldin.
 */
export interface SupervisorCallSeed {
  leadId: string;
  customerName: string;
  productName: string;
  operatorId: string;
  operatorName: string;
  /** Operator tugmani bosgan vaqt, daqiqa oldin. */
  ago: number;
  /** Natija; jonli suhbatda — null. */
  outcome: LeadOutcome | null;
  /** Suhbat davomiyligi, soniya; javob bo'lmagan — null. */
  seconds: number | null;
  attempt: number;
  /** Suhbat bo'lgan, lekin yozuv serverga kelmagan (TEL-3 — hisobotda xato). */
  missing?: boolean;
  live?: boolean;
  /** Nizoli deb belgilangan (nazoratchi-yozuvlar.holatlar 2, 12): kim, sabab, tur, necha daqiqa oldin. */
  /**
   * BE-52 nizo belgisi: `ADMIN` — admin qo'lda (izoh, kim — audit jurnalida `call.recording.dispute.set`), qolganlari —
   * tizim (izohsiz). `ago` — necha daqiqa oldin belgilangan.
   */
  dispute?: { reason: 'ADMIN' | 'FRAUD' | 'ORDER_DISPUTE' | 'RETURN_REQUESTED' | 'ELCHI_CONFLICT'; note: string | null; by: { id: string; name: string } | null; ago: number };
}

const SHOHRUH = { operatorId: 'U-1059', operatorName: 'Shohruh M.' };

const DESIGN: SupervisorCallSeed[] = [
  { leadId: 'L-1249', customerName: 'Gavhar', productName: 'Oshxona tarozisi', ...SHOHRUH, ago: 3.7, outcome: null, seconds: null, attempt: 1, live: true },
  { leadId: 'L-1247', customerName: 'Jahongir', productName: 'Elektr choynak', ...SHOHRUH, ago: 27.7, outcome: 'CALL_LATER', seconds: 92, attempt: 1 },
  { leadId: 'L-1276', customerName: 'Rustam', productName: 'Simsiz quloqchinlar', ...SHOHRUH, ago: 46.7, outcome: 'CONFIRMED', seconds: 204, attempt: 1 },
  { leadId: 'L-1275', customerName: 'Sarvar', productName: 'Oshxona tarozisi', ...SHOHRUH, ago: 61.7, outcome: 'NO_ANSWER', seconds: null, attempt: 1 },
  { leadId: 'L-1241', customerName: 'Kamila', productName: 'Oshxona tarozisi', ...SHOHRUH, ago: 68.7, outcome: 'CONFIRMED', seconds: 177, attempt: 1 },
  { leadId: 'L-1270', customerName: 'Nilufar', productName: 'Simsiz quloqchinlar', ...SHOHRUH, ago: 97.7, outcome: 'REJECTED', seconds: 106, attempt: 1 },
  { leadId: 'L-1236', customerName: 'Abdulla', productName: 'Elektr choynak', ...SHOHRUH, ago: 113.7, outcome: 'REJECTED', seconds: 125, attempt: 2 },
  { leadId: 'L-1264', customerName: 'Behruz', productName: 'Oshxona tarozisi', ...SHOHRUH, ago: 139.7, outcome: 'CONFIRMED', seconds: 150, attempt: 1, missing: true },
  { leadId: 'L-1229', customerName: 'Saida', productName: 'Simsiz quloqchinlar', ...SHOHRUH, ago: 161.7, outcome: 'CALL_LATER', seconds: 41, attempt: 1 },
  { leadId: 'L-1251', customerName: 'Lobar', productName: 'Elektr choynak', ...SHOHRUH, ago: 186.7, outcome: 'INVALID', seconds: 22, attempt: 1 },
];

const NAMES = ['Dilbar', 'Anvar', 'Gulsanam', 'Rustam', 'Malohat', 'Bahrom', 'Nargiza', 'Elyor', 'Shoira', 'Ikrom', 'Mavjuda'];
const PRODUCTS = ['Simsiz quloqchinlar', 'Oshxona tarozisi', 'Elektr choynak'];
const CYCLE: Array<[LeadOutcome, number | null]> = [
  ['CONFIRMED', 188], ['NO_ANSWER', null], ['CALL_LATER', 64], ['REJECTED', 97], ['CONFIRMED', 231], ['BUSY', null],
  ['THINKING', 112], ['CONFIRMED', 156], ['PHONE_OFF', null], ['REJECTED', 83],
];

/** Shohruh M. ning ertalabki 31 ta qo'ng'irog'i (09:07–11:27). */
const MORNING: SupervisorCallSeed[] = Array.from({ length: 31 }, (_, index) => {
  const [outcome, seconds] = CYCLE[index % CYCLE.length];
  return {
    leadId: `L-${(1200 - index).toString()}`,
    customerName: NAMES[index % NAMES.length],
    productName: PRODUCTS[index % PRODUCTS.length],
    ...SHOHRUH,
    ago: 190 + index * 4.5,
    outcome,
    seconds,
    attempt: 1 + (index % 3 === 2 ? 1 : 0),
  };
});

const OTHERS: Array<[string, string, number, string, string, string, LeadOutcome, number | null, number?]> = [
  ['U-0003', 'Dilnoza R.', 4, 'L-1230', 'Dildora', 'Simsiz quloqchinlar', 'REJECTED', 118, 2],
  ['U-0003', 'Dilnoza R.', 9, 'L-1281', 'Ozoda', 'Simsiz quloqchinlar', 'CONFIRMED', 166],
  ['U-0003', 'Dilnoza R.', 21, 'L-1230', 'Dildora', 'Simsiz quloqchinlar', 'NO_ANSWER', null],
  ['U-0003', 'Dilnoza R.', 58, 'L-1266', 'Sanobar', 'Elektr choynak', 'THINKING', 74],
  ['U-1061', 'Umida S.', 12, 'L-1256', 'Munisa', 'Oshxona tarozisi', 'BUSY', null],
  ['U-1061', 'Umida S.', 61.2, 'L-1271', 'Gulnoza', 'Elektr choynak', 'BUSY', null],
  ['U-1057', 'Sabina X.', 22, 'L-1262', 'Komil', 'Oshxona tarozisi', 'CONFIRMED', 203],
  ['U-1062', 'Temur K.', 16, 'L-1280', 'Sevinch', 'Elektr choynak', 'PHONE_OFF', null],
  ['U-1062', 'Temur K.', 40, 'L-1258', 'Hamid', 'Simsiz quloqchinlar', 'REJECTED', 118],
  ['U-1058', 'Sanjar B.', 50, 'L-1239', 'Rayhona', 'Simsiz quloqchinlar', 'CALL_LATER', 88],
  ['U-1060', 'Zarina H.', 33, 'L-1261', 'Yulduz', 'Elektr choynak', 'CONFIRMED', 145],
  ['U-1066', 'Feruza Y.', 70, 'L-1255', 'Muxlisa', 'Oshxona tarozisi', 'CALL_LATER', 57],
  ['U-1053', 'Jamshid E.', 88, 'L-1259', 'Mavluda', 'Oshxona tarozisi', 'CALL_LATER', 61],
  ['U-1054', 'Lola A.', 95, 'L-1253', 'Hilola', 'Elektr choynak', 'THINKING', 79],
];

const DAY = 24 * 60;

/** «Nizoli» tabi: pilot boshidan 2 ta nizoli yozuv (1 yil saqlanadi): firibgarlik hodisasi (tizim) va admin belgisi. */
const DISPUTED: SupervisorCallSeed[] = [
  {
    leadId: 'L-1118', customerName: 'Ulug‘bek', productName: 'Elektr choynak', operatorId: 'U-1062', operatorName: 'Temur K.', ago: 3 * DAY + 115, outcome: 'CONFIRMED', seconds: 97, attempt: 1,
    dispute: { reason: 'FRAUD', note: null, by: null, ago: 2 * DAY },
  },
  {
    leadId: 'L-1092', customerName: 'Gulchehra', productName: 'Simsiz quloqchinlar', operatorId: 'U-1057', operatorName: 'Sabina X.', ago: 4 * DAY + 205, outcome: 'CONFIRMED', seconds: 130, attempt: 1,
    dispute: {
      reason: 'ADMIN',
      note: 'Mijoz e’tirozi — «buyurtma bermaganman»; 2-marta posilkani olmadi, qora ro‘yxat',
      by: { id: 'U-0007', name: 'Nodira Karimova' },
      ago: 3 * DAY,
    },
  },
];

export const supervisorCallSeeds = (): SupervisorCallSeed[] => [
  ...DISPUTED,
  ...DESIGN,
  ...MORNING,
  ...OTHERS.map(([operatorId, operatorName, ago, leadId, customerName, productName, outcome, seconds, attempt = 1]) => ({
    leadId, customerName, productName, operatorId, operatorName, ago, outcome, seconds, attempt,
  })),
].sort((a, b) => a.ago - b.ago);
