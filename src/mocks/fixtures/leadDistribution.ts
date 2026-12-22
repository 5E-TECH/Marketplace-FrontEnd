import type { DistributionMode, OperatorLanguage } from '../../features/leadDistribution/model/distributionTypes';

/**
 * Lid taqsimoti (FE-56, taklif docs/api-taklif/fe-56-lid-taqsimoti.md) — mock namunalari. Operatorlar — FE-57 YaTT
 * operatorlari (`fixtures/operatorMarket.ts`, hisoblar `users.ts` da), shtatdagilar — `MOCK_OPERATORS` (orderStore).
 * - katalog (faol, egasiz): Sardor Aliyev, Ulug‘bek Nazarov, Dildora Yusupova, Nigora Rasulova, Mohira Saidova;
 * - o'z operatorlari: Aziz Rahmonov — Jasur Toshmatov (U-0001) niki, Farrux Islomov — Sherzod Aliyev (U-0101) niki;
 * - katalogda yo'q: Malika va Shahnoza (tekshiruvda), Bekzod (rad etilgan), Javohir (yangi shartnomani qabul qilmagan).
 * Jasur T. ning ikkala sahifasi (331, 332) — umumiy navbatda (sukut); boshqa sotuvchilarning cheklangan sahifalari —
 * nazoratchi «Taqsimot» namunasi.
 */

/** Tanlangan operatorlar shu daqiqada olmasa lid umumiy navbatga o'tadi (ega qarori kutilmoqda; taklif — 15). */
export const MOCK_FALLBACK_MINUTES = 15;

export interface MockOperatorStats {
  /** Sifat baholari o'rtachasi (0–100), baho yo'q — null. */
  rating: number | null;
  confirmRate: number | null;
  calls30d: number;
  languages: OperatorLanguage[];
  online: boolean;
}

export const MOCK_OPERATOR_STATS: Readonly<Record<string, MockOperatorStats>> = {
  'U-5701': { rating: 92, confirmRate: 48, calls30d: 612, languages: ['uz', 'ru'], online: true },
  'U-5706': { rating: 88, confirmRate: 45, calls30d: 540, languages: ['uz'], online: true },
  'U-5707': { rating: 85, confirmRate: 43, calls30d: 488, languages: ['uz', 'ru'], online: false },
  'U-5709': { rating: 79, confirmRate: 39, calls30d: 301, languages: ['uz'], online: false },
  // Yangi operator: baho va tasdiq foizi hali yo'q (lid kam).
  'U-5711': { rating: null, confirmRate: null, calls30d: 14, languages: ['uz', 'ru'], online: true },
  'U-5710': { rating: 90, confirmRate: 51, calls30d: 233, languages: ['uz'], online: true },
  'U-5708': { rating: 83, confirmRate: 44, calls30d: 198, languages: ['uz'], online: false },
  'U-5705': { rating: 74, confirmRate: 36, calls30d: 120, languages: ['uz'], online: false },
};

export const EMPTY_STATS: MockOperatorStats = { rating: null, confirmRate: null, calls30d: 0, languages: ['uz'], online: false };

/** Sotuvchining o'z operatorlari. */
export const OWN_OPERATOR_SEEDS: ReadonlyArray<{ sellerId: string; operatorId: string; addedDaysAgo: number }> = [
  { sellerId: 'U-0001', operatorId: 'U-5710', addedDaysAgo: 30 },
  { sellerId: 'U-0101', operatorId: 'U-5708', addedDaysAgo: 60 },
];

export interface MockDistributionPageSeed {
  streamId: string;
  code: string;
  productName: string;
  sellerId: string;
  sellerName: string;
  mode: Exclude<DistributionMode, 'ALL'>;
  operatorIds: string[];
  /** Operator navbatida bu sahifalarning lidi yo'q — kutayotganlar soni namuna. */
  waitingLeads: number;
  oldestMinutes: number;
  updatedDaysAgo: number;
}

/** Boshqa sotuvchilarning cheklangan sahifalari (nazoratchi «Taqsimot»). Javohir K. — yangi shartnomani qabul qilmagan. */
export const DISTRIBUTION_PAGE_SEEDS: readonly MockDistributionPageSeed[] = [
  { streamId: '3601', code: 'v5d8nq', productName: 'Elektr choynak', sellerId: 'U-0103', sellerName: 'Davron Ergashev', mode: 'SELECTED', operatorIds: ['U-5701', 'U-5706', 'U-5707'], waitingLeads: 3, oldestMinutes: 6, updatedDaysAgo: 5 },
  { streamId: '3602', code: 'm6w3ze', productName: 'Oshxona tarozisi', sellerId: 'U-0101', sellerName: 'Sherzod Aliyev', mode: 'OWN', operatorIds: ['U-5708'], waitingLeads: 1, oldestMinutes: 3, updatedDaysAgo: 12 },
  { streamId: '3603', code: 't8b2pj', productName: 'Simsiz quloqchinlar', sellerId: 'U-0104', sellerName: 'Firdavs Olimov', mode: 'SELECTED', operatorIds: ['U-5709', 'U-5705'], waitingLeads: 4, oldestMinutes: 13, updatedDaysAgo: 2 },
];

/** Nazoratchi guruhlari (namuna): shtatdagi va bozor operatorlari aralash. */
export const OPERATOR_GROUP_SEEDS: ReadonlyArray<{ id: string; name: string; note: string | null; operatorIds: string[]; createdDaysAgo: number; createdBy: string }> = [
  { id: 'G-1', name: 'Rus tilli lidlar', note: 'Rus tilida erkin gaplashadigan operatorlar', operatorIds: ['U-1059', 'U-1061', 'U-5701', 'U-5707'], createdDaysAgo: 9, createdBy: 'Rustam Qodirov' },
  { id: 'G-2', name: 'Kechki smena', note: null, operatorIds: ['U-1058', 'U-1060', 'U-5706'], createdDaysAgo: 3, createdBy: 'Rustam Qodirov' },
];
