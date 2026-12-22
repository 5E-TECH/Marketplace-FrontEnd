import type { OperatorApplicationDetails, OperatorApplicationStatus, OperatorRejectReason } from '../../features/operatorMarket/model/operatorMarketTypes';

/**
 * YaTT operatorlar (FE-57, taklif docs/api-taklif/fe-57-yatt-operator.md) — mock namunalari. Hisoblar `users.ts` da
 * (`operatorKind: 'INDEPENDENT'`), ariza, haq va so'rovlar — `handlers/operatorMarket.ts` da. Kirish — SMS kod bilan.
 * - 900005701 Sardor Aliyev — faol (tasdiqlangan), haq balansi bor (pul yechsa bo'ladi);
 * - 900005702 Malika Ergasheva — tekshiruvda (bugun yuborgan);
 * - 900005703 Bekzod Tursunov — rad etilgan (guvohnoma), tuzatib qayta yuboradi;
 * - 900005704 Shahnoza Qodirova — tekshiruvda (3 kundan beri);
 * - 900005705 Javohir Karimov — faol, lekin shartnomaning yangi versiyasini qabul qilmagan.
 */
export interface MockIndependentSeed {
  digits: string;
  id: string;
  firstName: string;
  lastName: string;
  status: OperatorApplicationStatus;
  /** Ariza yuborilganiga necha soat bo'ldi. */
  submittedHoursAgo: number;
  decidedHoursAgo: number | null;
  rejectReason: OperatorRejectReason | null;
  rejectComment: string | null;
  /** Qabul qilingan shartnoma versiyasi (amaldagisi — {@link MOCK_OPERATOR_CONTRACT_VERSION}). */
  contractVersion: string;
  details: Omit<OperatorApplicationDetails, 'lastName' | 'firstName'>;
}

export const MOCK_OPERATOR_CONTRACT_VERSION = '1.0';
/** Bitta yetkazilgan buyurtma uchun operator haqi (mock; real summa — admin sozlamasi). */
export const MOCK_OPERATOR_FEE = 9_000;

export const INDEPENDENT_OPERATOR_SEEDS: readonly MockIndependentSeed[] = [
  {
    digits: '900005701', id: 'U-5701', firstName: 'Sardor', lastName: 'Aliyev', status: 'APPROVED', submittedHoursAgo: 24 * 40, decidedHoursAgo: 24 * 39,
    rejectReason: null, rejectComment: null, contractVersion: MOCK_OPERATOR_CONTRACT_VERSION,
    details: { pinfl: '31203956780014', tin: '512345678', certificateNumber: '4567891', certificateDate: '2025-03-14', bankName: 'Kapitalbank', bankMfo: '01158', bankAccount: '20218000900123456701' },
  },
  {
    digits: '900005702', id: 'U-5702', firstName: 'Malika', lastName: 'Ergasheva', status: 'PENDING', submittedHoursAgo: 3, decidedHoursAgo: null,
    rejectReason: null, rejectComment: null, contractVersion: MOCK_OPERATOR_CONTRACT_VERSION,
    details: { pinfl: '42108996540027', tin: '523456789', certificateNumber: '5678902', certificateDate: '2026-06-02', bankName: 'Ipak Yo‘li banki', bankMfo: '00444', bankAccount: '20218000700234567802' },
  },
  {
    digits: '900005703', id: 'U-5703', firstName: 'Bekzod', lastName: 'Tursunov', status: 'REJECTED', submittedHoursAgo: 24 * 5, decidedHoursAgo: 24 * 4,
    rejectReason: 'CERTIFICATE_INVALID', rejectComment: 'Guvohnoma raqami reyestrda topilmadi — guvohnomadagi raqamni tekshirib qayta yuboring.', contractVersion: MOCK_OPERATOR_CONTRACT_VERSION,
    details: { pinfl: '30507987650031', tin: '534567890', certificateNumber: '6789013', certificateDate: '2026-09-21', bankName: 'Hamkorbank', bankMfo: '00083', bankAccount: '20218000500345678903' },
  },
  {
    digits: '900005704', id: 'U-5704', firstName: 'Shahnoza', lastName: 'Qodirova', status: 'PENDING', submittedHoursAgo: 24 * 3 + 5, decidedHoursAgo: null,
    rejectReason: null, rejectComment: null, contractVersion: MOCK_OPERATOR_CONTRACT_VERSION,
    details: { pinfl: '41711997430045', tin: '545678901', certificateNumber: '7890124', certificateDate: '2026-04-30', bankName: 'Agrobank', bankMfo: '00394', bankAccount: '20218000300456789004' },
  },
  {
    digits: '900005705', id: 'U-5705', firstName: 'Javohir', lastName: 'Karimov', status: 'APPROVED', submittedHoursAgo: 24 * 60, decidedHoursAgo: 24 * 59,
    rejectReason: null, rejectComment: null, contractVersion: '0.9',
    details: { pinfl: '30909985210052', tin: '556789012', certificateNumber: '8901235', certificateDate: '2024-11-11', bankName: 'Xalq banki', bankMfo: '00873', bankAccount: '20218000100567890105' },
  },
  // FE-56 (lid taqsimoti): katalogdagi faol bozor operatorlari va sotuvchilarning o'z operatorlari — hammasi tasdiqlangan.
  // Reyting va tasdiq % — `fixtures/leadDistribution.ts`; kimning o'z operatori ekani — shu yerda emas, taqsimot mockida.
  {
    digits: '900005706', id: 'U-5706', firstName: 'Ulug‘bek', lastName: 'Nazarov', status: 'APPROVED', submittedHoursAgo: 24 * 52, decidedHoursAgo: 24 * 51,
    rejectReason: null, rejectComment: null, contractVersion: MOCK_OPERATOR_CONTRACT_VERSION,
    details: { pinfl: '31504985470061', tin: '567890134', certificateNumber: '9012357', certificateDate: '2025-06-02', bankName: 'Kapitalbank', bankMfo: '01158', bankAccount: '20218000900678901206' },
  },
  {
    digits: '900005707', id: 'U-5707', firstName: 'Dildora', lastName: 'Yusupova', status: 'APPROVED', submittedHoursAgo: 24 * 47, decidedHoursAgo: 24 * 46,
    rejectReason: null, rejectComment: null, contractVersion: MOCK_OPERATOR_CONTRACT_VERSION,
    details: { pinfl: '42207995310078', tin: '578901245', certificateNumber: '0123468', certificateDate: '2025-08-19', bankName: 'Hamkorbank', bankMfo: '00083', bankAccount: '20218000500789012307' },
  },
  {
    digits: '900005708', id: 'U-5708', firstName: 'Farrux', lastName: 'Islomov', status: 'APPROVED', submittedHoursAgo: 24 * 75, decidedHoursAgo: 24 * 74,
    rejectReason: null, rejectComment: null, contractVersion: MOCK_OPERATOR_CONTRACT_VERSION,
    details: { pinfl: '30811984420083', tin: '589012356', certificateNumber: '1234579', certificateDate: '2024-09-05', bankName: 'Ipak Yo‘li banki', bankMfo: '00444', bankAccount: '20218000700890123408' },
  },
  {
    digits: '900005709', id: 'U-5709', firstName: 'Nigora', lastName: 'Rasulova', status: 'APPROVED', submittedHoursAgo: 24 * 66, decidedHoursAgo: 24 * 65,
    rejectReason: null, rejectComment: null, contractVersion: MOCK_OPERATOR_CONTRACT_VERSION,
    details: { pinfl: '41902996630094', tin: '590123467', certificateNumber: '2345680', certificateDate: '2025-01-27', bankName: 'Agrobank', bankMfo: '00394', bankAccount: '20218000300901234509' },
  },
  {
    digits: '900005710', id: 'U-5710', firstName: 'Aziz', lastName: 'Rahmonov', status: 'APPROVED', submittedHoursAgo: 24 * 80, decidedHoursAgo: 24 * 79,
    rejectReason: null, rejectComment: null, contractVersion: MOCK_OPERATOR_CONTRACT_VERSION,
    details: { pinfl: '30603987740105', tin: '501234578', certificateNumber: '3456791', certificateDate: '2024-07-12', bankName: 'Xalq banki', bankMfo: '00873', bankAccount: '20218000100012345610' },
  },
  {
    digits: '900005711', id: 'U-5711', firstName: 'Mohira', lastName: 'Saidova', status: 'APPROVED', submittedHoursAgo: 24 * 44, decidedHoursAgo: 24 * 43,
    rejectReason: null, rejectComment: null, contractVersion: MOCK_OPERATOR_CONTRACT_VERSION,
    details: { pinfl: '42509997850116', tin: '512345689', certificateNumber: '4567802', certificateDate: '2026-02-03', bankName: 'Kapitalbank', bankMfo: '01158', bankAccount: '20218000900123456711' },
  },
];

/** Operator xizmat shartnomasi (`GET /legal/documents/operator-contract`) — namuna; matn yurist tayyorlaydi. */
const CONTRACT_SECTIONS: ReadonlyArray<readonly [string, string]> = [
  ['Atamalar va taraflar', 'Platforma — buyurtmachi, YaTT operator — ijrochi. Ijrochi mehnat shartnomasi bilan emas, xizmat shartnomasi bilan ishlaydi.'],
  ['Ish tartibi va qo‘ng‘iroq qoidalari', 'Ijrochi navbatdagi lidlarga qo‘ng‘iroq qiladi, skript va qo‘ng‘iroq qoidalariga amal qiladi; suhbatlar yoziladi.'],
  ['Haq va uni hisoblash', 'Haq mijoz olgan har bir buyurtma uchun yoziladi; qaytgan buyurtma haqi teskari yoziladi.'],
  ['Ushlab turish va pul yechish', 'Haq platforma pulni olguncha ushlab turiladi; pul kuniga bir marta, kamida 50 000 so‘m, YaTT hisob raqamiga o‘tkaziladi.'],
  ['Soliq va YaTT majburiyatlari', 'Ijrochi YaTT sifatida soliqni o‘zi to‘laydi; guvohnoma bekor bo‘lsa, darhol xabar beradi.'],
  ['Mijoz ma’lumoti va maxfiylik', 'Mijoz telefoni va manzili faqat buyurtmani tasdiqlash uchun ishlatiladi, nusxa olinmaydi va uchinchi shaxsga berilmaydi.'],
  ['Choralar va bloklash', 'Qoidabuzarlikda ogohlantirish, haqni ushlab turish yoki bloklash qo‘llanadi; sababi ijrochiga yoziladi.'],
  ['O‘zgartirish va yangi versiya', 'Yangi versiya e’lon qilinsa, ijrochi uni qabul qilguncha ish joyi yopiq turadi.'],
];

export const MOCK_OPERATOR_CONTRACT = {
  type: 'operator-contract',
  version: MOCK_OPERATOR_CONTRACT_VERSION,
  effectiveAt: '2026-11-01T04:20:00.000Z',
  summary: [
    { term: 'Ish', text: 'uydan, o‘z vaqtingizda: lidlarga qo‘ng‘iroq qilasiz va buyurtmani tasdiqlaysiz.' },
    { term: 'Haq', text: 'mijoz olgan har bir buyurtma uchun; qaytgan buyurtma haqi teskari yoziladi.' },
    { term: 'Pul yechish', text: 'kuniga 1 marta, kamida 50 000 so‘m, YaTT hisob raqamingizga.' },
    { term: 'Soliq', text: 'YaTT sifatida soliqni o‘zingiz to‘laysiz — platforma ushlab qolmaydi.' },
  ],
  sections: CONTRACT_SECTIONS.map(([title, body], index) => ({ id: `o${index + 1}`, title: `${index + 1}. ${title}`, body })),
};
