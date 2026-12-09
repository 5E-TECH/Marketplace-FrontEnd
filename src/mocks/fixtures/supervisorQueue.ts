import type { LeadOutcome, LeadStatus } from '../../features/operator/model/operatorTypes';

/**
 * Nazoratchi navbati (FE-11, nazoratchi-navbat): namuna lahza 14:37:42 — navbatda 14 ta lid (6 qayta qo'ng'iroq,
 * 8 yangi), bronda 9 ta, bugun rejalashtirilgan 18 ta. Vaqtlar «hozir» ga nisbatan daqiqada: manfiy — o'tgan.
 * Operatorlar — `MOCK_OPERATORS` (orderStore.ts) bilan bir xil ID va ism.
 */
const PRODUCTS = {
  earbuds: { id: '501', name: 'Simsiz quloqchinlar' },
  scale: { id: '502', name: 'Oshxona tarozisi' },
  kettle: { id: '503', name: 'Elektr choynak' },
  thermos: { id: '504', name: 'Bolalar termos shishasi' },
} as const;
type ProductKey = keyof typeof PRODUCTS;

const OPERATORS = {
  dilnoza: { id: 'U-0003', name: 'Dilnoza R.' },
  feruza: { id: 'U-1066', name: 'Feruza Y.' },
  shohruh: { id: 'U-1059', name: 'Shohruh M.' },
  umida: { id: 'U-1061', name: 'Umida S.' },
  lola: { id: 'U-1054', name: 'Lola A.' },
  jamshid: { id: 'U-1053', name: 'Jamshid E.' },
  sabina: { id: 'U-1057', name: 'Sabina X.' },
  temur: { id: 'U-1062', name: 'Temur K.' },
  sanjar: { id: 'U-1058', name: 'Sanjar B.' },
  zarina: { id: 'U-1060', name: 'Zarina H.' },
} as const;
type OperatorKey = keyof typeof OPERATORS;

export interface SupervisorQueueSeed {
  id: string;
  name: string;
  region: string;
  product: ProductKey;
  status: Extract<LeadStatus, 'NEW' | 'BOOKED' | 'CALLBACK'>;
  /** NEW: ariza necha daqiqa oldin; CALLBACK: qo'ng'iroq vaqti (manfiy — o'tgan); BOOKED: bron olingan vaqt. */
  at: number;
  /** Lid egasi: bron yoki rejalashtirilgan qo'ng'iroq operatori. */
  operator?: OperatorKey;
  attempts?: number;
  /** Oxirgi urinish: natija, operator, necha daqiqa oldin. */
  last?: [LeadOutcome, OperatorKey, number];
}

const QUEUE: SupervisorQueueSeed[] = [
  // Vaqti o'tgan rejalashtirilgan qo'ng'iroqlar — operatorda 15 daqiqa turib navbatga qaytgan (4-qoida).
  { id: 'L-1255', name: 'Muxlisa', region: 'Namangan viloyati', product: 'scale', status: 'CALLBACK', at: -16.5, operator: 'feruza', attempts: 1, last: ['CALL_LATER', 'feruza', 70] },
  { id: 'L-1253', name: 'Hilola', region: 'Qashqadaryo viloyati', product: 'kettle', status: 'CALLBACK', at: -15.4, operator: 'lola', attempts: 1, last: ['THINKING', 'lola', 95] },
  { id: 'L-1259', name: 'Mavluda', region: 'Xorazm viloyati', product: 'scale', status: 'CALLBACK', at: -15.3, operator: 'jamshid', attempts: 1, last: ['CALL_LATER', 'jamshid', 88] },
  // Avtomatik qayta urinishlar (javob bermadi, band, o'chiq — 1-qoida).
  { id: 'L-1271', name: 'Gulnoza', region: 'Andijon viloyati', product: 'kettle', status: 'CALLBACK', at: -1.6, attempts: 2, last: ['BUSY', 'umida', 61.6] },
  { id: 'L-1275', name: 'Sarvar', region: 'Toshkent shahri', product: 'scale', status: 'CALLBACK', at: -1.5, attempts: 2, last: ['NO_ANSWER', 'shohruh', 61.5] },
  { id: 'L-1280', name: 'Sevinch', region: 'Surxondaryo viloyati', product: 'kettle', status: 'CALLBACK', at: -1.4, attempts: 1, last: ['PHONE_OFF', 'temur', 16.4] },
  // Yangi lidlar — eng yangisi oldin beriladi.
  { id: 'L-1288', name: 'Asal', region: 'Samarqand viloyati', product: 'scale', status: 'NEW', at: -0.4 },
  { id: 'L-1287', name: 'Shahnoza', region: 'Toshkent shahri', product: 'earbuds', status: 'NEW', at: -1.2 },
  { id: 'L-1286', name: 'Farhod', region: 'Farg‘ona viloyati', product: 'kettle', status: 'NEW', at: -1.3 },
  { id: 'L-1285', name: 'Iroda', region: 'Navoiy viloyati', product: 'scale', status: 'NEW', at: -1.4 },
  { id: 'L-1283', name: 'Ulug‘bek', region: 'Buxoro viloyati', product: 'kettle', status: 'NEW', at: -7.3 },
  { id: 'L-1282', name: 'Zuhra', region: 'Sirdaryo viloyati', product: 'scale', status: 'NEW', at: -12.4 },
  { id: 'L-1278', name: 'Botir', region: 'Jizzax viloyati', product: 'kettle', status: 'NEW', at: -35.5 },
  { id: 'L-1277', name: 'Mohira', region: 'Toshkent viloyati', product: 'scale', status: 'NEW', at: -39.6 },
];

/** Bronda: natija muddati 10 daqiqa (5-qoida); L-1256 da 18 soniya qoldi. */
const BOOKED: SupervisorQueueSeed[] = [
  { id: 'L-1256', name: 'Munisa', region: 'Toshkent viloyati', product: 'scale', status: 'BOOKED', at: -9.7, operator: 'umida', attempts: 1 },
  { id: 'L-1263', name: 'Kumush', region: 'Samarqand viloyati', product: 'thermos', status: 'BOOKED', at: -7.7, operator: 'sanjar' },
  { id: 'L-1249', name: 'Gavhar', region: 'Farg‘ona viloyati', product: 'scale', status: 'BOOKED', at: -4.7, operator: 'shohruh', attempts: 1 },
  { id: 'L-1246', name: 'Dilfuza', region: 'Namangan viloyati', product: 'kettle', status: 'BOOKED', at: -2.7, operator: 'temur', attempts: 1 },
  { id: 'L-1252', name: 'Baxtiyor', region: 'Qashqadaryo viloyati', product: 'kettle', status: 'BOOKED', at: -2.69, operator: 'shohruh' },
  { id: 'L-1284', name: 'Aziza', region: 'Farg‘ona viloyati', product: 'earbuds', status: 'BOOKED', at: -1.7, operator: 'dilnoza', attempts: 1 },
  { id: 'L-1257', name: 'Sherali', region: 'Andijon viloyati', product: 'scale', status: 'BOOKED', at: -1.69, operator: 'sanjar', attempts: 1 },
  { id: 'L-1254', name: 'Oybek', region: 'Buxoro viloyati', product: 'earbuds', status: 'BOOKED', at: -1.68, operator: 'sabina', attempts: 1 },
  { id: 'L-1267', name: 'Nozima', region: 'Jizzax viloyati', product: 'kettle', status: 'BOOKED', at: -0.7, operator: 'zarina', attempts: 1 },
];

/** Bugungi rejalashtirilgan qo'ng'iroqlar — lid operatorda, navbatga kirmaydi (L-1239 vaqti o'tgan, 14:45 da qaytadi). */
const SCHEDULED: SupervisorQueueSeed[] = [
  { id: 'L-1239', name: 'Rayhona', region: 'Toshkent shahri', product: 'earbuds', status: 'CALLBACK', at: -7.7, operator: 'sanjar', attempts: 1, last: ['CALL_LATER', 'sanjar', 50] },
  { id: 'L-1238', name: 'Ilhom', region: 'Andijon viloyati', product: 'kettle', status: 'CALLBACK', at: 2.3, operator: 'shohruh', attempts: 1, last: ['THINKING', 'shohruh', 62] },
  { id: 'L-1228', name: 'Mohinur', region: 'Samarqand viloyati', product: 'scale', status: 'CALLBACK', at: 12.3, operator: 'temur', attempts: 1, last: ['CALL_LATER', 'temur', 75] },
  { id: 'L-1219', name: 'Bobur', region: 'Farg‘ona viloyati', product: 'kettle', status: 'CALLBACK', at: 22.3, operator: 'dilnoza', attempts: 1, last: ['THINKING', 'dilnoza', 110] },
  { id: 'L-1227', name: 'Davron', region: 'Buxoro viloyati', product: 'thermos', status: 'CALLBACK', at: 22.31, operator: 'sabina', attempts: 1, last: ['CALL_LATER', 'sabina', 96] },
  { id: 'L-1225', name: 'Nigina', region: 'Namangan viloyati', product: 'scale', status: 'CALLBACK', at: 32.3, operator: 'feruza', attempts: 1, last: ['CALL_LATER', 'feruza', 130] },
  { id: 'L-1279', name: 'Malika', region: 'Toshkent viloyati', product: 'earbuds', status: 'CALLBACK', at: 42.3, operator: 'dilnoza', attempts: 1, last: ['CALL_LATER', 'dilnoza', 40] },
  { id: 'L-1224', name: 'Shuhrat', region: 'Xorazm viloyati', product: 'kettle', status: 'CALLBACK', at: 52.3, operator: 'zarina', attempts: 1, last: ['THINKING', 'zarina', 140] },
  { id: 'L-1223', name: 'Nigora', region: 'Qashqadaryo viloyati', product: 'earbuds', status: 'CALLBACK', at: 67.3, operator: 'shohruh', attempts: 1, last: ['CALL_LATER', 'shohruh', 150] },
  { id: 'L-1221', name: 'Robiya', region: 'Jizzax viloyati', product: 'scale', status: 'CALLBACK', at: 82.3, operator: 'umida', attempts: 1, last: ['THINKING', 'umida', 160] },
  { id: 'L-1218', name: 'Otabek', region: 'Navoiy viloyati', product: 'kettle', status: 'CALLBACK', at: 97.3, operator: 'sanjar', attempts: 1, last: ['CALL_LATER', 'sanjar', 170] },
  { id: 'L-1217', name: 'Barno', region: 'Sirdaryo viloyati', product: 'earbuds', status: 'CALLBACK', at: 112.3, operator: 'temur', attempts: 1, last: ['THINKING', 'temur', 180] },
  { id: 'L-1216', name: 'Sherzod', region: 'Surxondaryo viloyati', product: 'scale', status: 'CALLBACK', at: 127.3, operator: 'zarina', attempts: 1, last: ['CALL_LATER', 'zarina', 185] },
  { id: 'L-1215', name: 'Dildora', region: 'Toshkent shahri', product: 'kettle', status: 'CALLBACK', at: 142.3, operator: 'shohruh', attempts: 1, last: ['CALL_LATER', 'shohruh', 190] },
  { id: 'L-1214', name: 'Akmal', region: 'Andijon viloyati', product: 'scale', status: 'CALLBACK', at: 157.3, operator: 'sabina', attempts: 1, last: ['THINKING', 'sabina', 200] },
  { id: 'L-1213', name: 'Nodira', region: 'Buxoro viloyati', product: 'scale', status: 'CALLBACK', at: 172.3, operator: 'sanjar', attempts: 1, last: ['CALL_LATER', 'sanjar', 210] },
  { id: 'L-1212', name: 'Jasur', region: 'Farg‘ona viloyati', product: 'kettle', status: 'CALLBACK', at: 202.3, operator: 'dilnoza', attempts: 1, last: ['CALL_LATER', 'dilnoza', 220] },
  { id: 'L-1211', name: 'Kamola', region: 'Samarqand viloyati', product: 'scale', status: 'CALLBACK', at: 232.3, operator: 'shohruh', attempts: 1, last: ['THINKING', 'shohruh', 230] },
];

/** TC1: admin tekshiruvdan navbatga qo'ygan ariza (14:39 — navbat 14 → 15). */
export const SUPERVISOR_REVIEW_LEAD: SupervisorQueueSeed = { id: 'L-1289', name: 'Kamron', region: 'Toshkent shahri', product: 'earbuds', status: 'NEW', at: 0 };

export const supervisorQueueSeeds = (): SupervisorQueueSeed[] => [...QUEUE, ...BOOKED, ...SCHEDULED].map((seed) => ({ ...seed }));
export const supervisorProduct = (key: ProductKey) => PRODUCTS[key];
export const supervisorOperator = (key: OperatorKey) => OPERATORS[key];
