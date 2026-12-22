import type { DistributionMode } from '../../features/leadDistribution/model/distributionTypes';

/**
 * Lid taqsimoti (FE-56, backend BE-82) — mock namunalari. Operator — har qanday faol `OPERATOR_LEAD` hisobi
 * (`fixtures/users.ts`: Dilnoza R., shtatdagilar U-1053…, YaTT operatorlar U-5701…). Backenddagidek sukut holati:
 * hamma sahifa umumiy navbatda, «O‘z operatorim» rejimi o'chiq, Jasur T. (U-0001) ga o'z operatori biriktirilmagan.
 * Sherzod A. (U-0101) ning o'z operatori — Shahnoza Qodirova (boshqa sotuvchilar ro'yxatida ko'rinmaydi). Boshqa
 * sotuvchilarning cheklangan sahifalari — nazoratchi «Taqsimot» namunasi.
 */

/** `LeadDistributionSettings` sukuti (backend): SELECTED → umumiy navbat muddati va OWN rejimi. */
export const MOCK_FALLBACK_MINUTES = 10;

/** Administrator biriktirgan o'z operatorlari (`lead.seller_operator`). */
export const OWN_OPERATOR_SEEDS: ReadonlyArray<{ sellerId: string; operatorId: string; createdDaysAgo: number }> = [
  { sellerId: 'U-0101', operatorId: 'U-5704', createdDaysAgo: 60 },
];

export interface MockDistributionPageSeed {
  streamId: string;
  code: string;
  productName: string;
  sellerId: string;
  sellerName: string;
  mode: Exclude<DistributionMode, 'ALL'>;
  /** SELECTED operatorlari; OWN da bo'sh (lidni sotuvchining hamma o'z operatori oladi). */
  operatorIds: string[];
  /** Operator navbatida bu sahifalarning lidi yo'q — kutayotganlar soni namuna. */
  waitingLeads: number;
  oldestMinutes: number;
  updatedDaysAgo: number;
}

/** Boshqa sotuvchilarning cheklangan sahifalari (nazoratchi «Taqsimot»). */
export const DISTRIBUTION_PAGE_SEEDS: readonly MockDistributionPageSeed[] = [
  { streamId: '3601', code: 'v5d8nq', productName: 'Elektr choynak', sellerId: 'U-0103', sellerName: 'Davron Ergashev', mode: 'SELECTED', operatorIds: ['U-5701', 'U-1058', 'U-1059'], waitingLeads: 3, oldestMinutes: 6, updatedDaysAgo: 5 },
  { streamId: '3602', code: 'm6w3ze', productName: 'Oshxona tarozisi', sellerId: 'U-0101', sellerName: 'Sherzod Aliyev', mode: 'OWN', operatorIds: [], waitingLeads: 1, oldestMinutes: 3, updatedDaysAgo: 12 },
  { streamId: '3603', code: 't8b2pj', productName: 'Simsiz quloqchinlar', sellerId: 'U-0104', sellerName: 'Firdavs Olimov', mode: 'SELECTED', operatorIds: ['U-1060', 'U-1061'], waitingLeads: 4, oldestMinutes: 13, updatedDaysAgo: 2 },
];

/** Nazoratchi guruhlari (namuna). */
export const OPERATOR_GROUP_SEEDS: ReadonlyArray<{ id: string; name: string; note: string | null; operatorIds: string[]; createdDaysAgo: number; createdBy: string }> = [
  { id: 'G-1', name: 'Rus tilli lidlar', note: 'Rus tilida erkin gaplashadigan operatorlar', operatorIds: ['U-1059', 'U-1061', 'U-5701', 'U-1062'], createdDaysAgo: 9, createdBy: 'Rustam Qodirov' },
  { id: 'G-2', name: 'Kechki smena', note: null, operatorIds: ['U-1058', 'U-1060', 'U-0003'], createdDaysAgo: 3, createdBy: 'Rustam Qodirov' },
];
