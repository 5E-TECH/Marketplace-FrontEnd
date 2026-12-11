/**
 * Ko'rsatkichlar namunasi (FE-22; dizayn admin-panel, admin-hisobot-*, nazoratchi-panel — «Namuna sana: 14.01.2027»).
 * Mock — «server»: foizlar BE-46 qoidalari bilan sanoqlardan hisoblanadi (yaroqli / lidlar, tasdiq / yaroqli,
 * olgan / (olgan + olmagan), EPC = daromad / klik), jami — qatorlar yig'indisi. Bugun — dizayn «Bugun» sonlari,
 * boshqa kun — bugungi × 0,9, davr — 7 kunlik namuna × kunlar / 7.
 */

export interface Counts {
  clicks: number | null;
  leads: number;
  invalid: number;
  duplicates: number;
  validLeads: number;
  noContact: number;
  attempts: number | null;
  confirmed: number;
  delivered: number;
  refused: number;
  goodsTotal: number;
  income: number;
  firstCall: number | null;
  /** Taklif maydonlari. */
  inTransit?: number;
  inReview?: number;
  worked?: number;
}

export interface OperatorCounts {
  attempts: number;
  confirmed: number;
  worked: number;
  delivered: number;
  refused: number;
  firstCall: number | null;
}

const zero: Counts = { clicks: 0, leads: 0, invalid: 0, duplicates: 0, validLeads: 0, noContact: 0, attempts: null, confirmed: 0, delivered: 0, refused: 0, goodsTotal: 0, income: 0, firstCall: null };

/** Sotuvchi qatori: kliklar, lidlar, yaroqli, tasdiq, olgan, olmagan, yo'lda, daromad (yaroqsiz/dublikat — farqdan). */
function lead(clicks: number | null, leads: number, valid: number, confirmed: number, delivered: number, refused: number, inTransit: number, income: number, firstCall = 5): Counts {
  const lost = leads - valid;
  return {
    ...zero, clicks, leads, invalid: Math.round(lost * 0.65), duplicates: lost - Math.round(lost * 0.65), validLeads: valid,
    noContact: Math.round(valid * 0.04), confirmed, delivered, refused, inTransit, income, goodsTotal: delivered * 249_364, firstCall,
  };
}

// ── Bugun (admin-panel «Bugun 193 lidga natija kiritildi — 72 tasi buyurtma bo‘ldi») ──
export const TODAY_TOTALS: Counts = {
  clicks: 562, leads: 193, invalid: 15, duplicates: 8, validLeads: 170, noContact: 7, attempts: 312, confirmed: 72, delivered: 11, refused: 2,
  goodsTotal: 2_743_000, income: 736_250, firstCall: 5, inTransit: 61,
};

/** 7 kunlik jami (admin-hisobot-sotuvchi: 4 250 klik, 404 lid, 322 yaroqli, 151 tasdiq, 84 / 120, 5 545 000 so‘m). */
export const RANGE_TOTALS: Counts = {
  clicks: 4250, leads: 404, invalid: 53, duplicates: 29, validLeads: 322, noContact: 13, attempts: 4153, confirmed: 151, delivered: 84, refused: 36,
  goodsTotal: 21_150_000, income: 5_545_000, firstCall: 5, inTransit: 31,
};

/** Sotuvchilar (ID — `/admin/users?role=AFFILIATE` hisoblari; Firdavs O. — faqat tekshiruvdagi arizalar). */
export const AFFILIATE_ROWS: Record<string, { counts: Counts; product: string; productId: string; streams: number }> = {
  'U-0102': { counts: lead(1000, 80, 68, 34, 22, 9, 3, 1_430_000), product: 'Simsiz quloqchinlar', productId: '501', streams: 1 },
  'U-0107': { counts: lead(0, 64, 34, 7, 0, 0, 0, 0, 6), product: 'Elektr choynak', productId: '503', streams: 1 },
  'U-0001': { counts: lead(700, 60, 51, 25, 14, 6, 5, 995_000), product: 'Simsiz quloqchinlar', productId: '501', streams: 3 },
  'U-0101': { counts: lead(800, 60, 51, 26, 17, 7, 2, 1_105_000), product: 'Simsiz quloqchinlar', productId: '501', streams: 1 },
  'U-0109': { counts: lead(380, 30, 25, 13, 8, 3, 2, 520_000), product: 'Bolalar termos shishasi', productId: '504', streams: 1 },
  'U-0108': { counts: lead(310, 25, 21, 10, 6, 3, 1, 390_000), product: 'Bolalar termos shishasi', productId: '504', streams: 1 },
  'U-0105': { counts: lead(310, 25, 21, 11, 7, 3, 1, 455_000), product: 'Bolalar termos shishasi', productId: '504', streams: 1 },
  'U-0103': { counts: lead(250, 20, 17, 9, 6, 2, 1, 390_000), product: 'Simsiz quloqchinlar', productId: '501', streams: 1 },
  'U-0106': { counts: lead(250, 20, 17, 8, 0, 0, 8, 0), product: 'Bolalar termos shishasi', productId: '504', streams: 1 },
  'U-0010': { counts: lead(150, 12, 10, 5, 2, 2, 1, 130_000), product: 'Simsiz quloqchinlar', productId: '501', streams: 1 },
  'U-0201': { counts: lead(100, 8, 7, 3, 2, 1, 0, 130_000), product: 'Simsiz quloqchinlar', productId: '501', streams: 1 },
  'U-0104': { counts: { ...zero, clicks: null, inReview: 7 }, product: 'Simsiz quloqchinlar', productId: '501', streams: 1 },
};

/** Jasur T. sahifalari (admin-hisobot-sotuvchi: k7m2qa, p3v9tx, w4n8re — bugun 14:37 ochilgan). */
export const STREAMS: Record<string, Array<{ code: string; price: number; createdDaysAgo: number; counts: Counts }>> = {
  'U-0001': [
    { code: 'k7m2qa', price: 262_000, createdDaysAgo: 7, counts: lead(500, 40, 34, 17, 10, 4, 3, 650_000) },
    { code: 'p3v9tx', price: 287_000, createdDaysAgo: 7, counts: lead(200, 20, 17, 8, 4, 2, 2, 345_000) },
    { code: 'w4n8re', price: 262_000, createdDaysAgo: 0, counts: lead(0, 0, 0, 0, 0, 0, 0, 0) },
  ],
};

/** Offerlar (admin-hisobot-offerlar; Oshxona tarozisi — davrda statistika yo'q). */
export const OFFER_RANGE: Record<string, Counts> = {
  '501': lead(3000, 240, 204, 102, 63, 27, 12, 4_180_000),
  '504': lead(1250, 100, 84, 42, 21, 9, 12, 1_365_000),
  '503': lead(0, 64, 34, 7, 0, 0, 7, 0, 6),
};
export const OFFER_TODAY: Record<string, Counts> = {
  '501': lead(420, 120, 106, 47, 9, 1, 38, 606_250),
  '504': lead(142, 50, 44, 18, 2, 1, 16, 130_000),
  '503': lead(0, 23, 20, 7, 0, 0, 7, 0, 6),
};

/** Operatorlar, 7 kun (admin-hisobot-operatorlar: 4 153 urinish, 941 / 2 207, 172 / 244; Temur K. — 8 / 19). */
export const OPERATORS_RANGE: Record<string, OperatorCounts> = {
  'U-0003': { attempts: 391, confirmed: 94, worked: 216, delivered: 18, refused: 7, firstCall: 5 },
  'U-1059': { attempts: 412, confirmed: 98, worked: 218, delivered: 20, refused: 7, firstCall: 5 },
  'U-1057': { attempts: 356, confirmed: 76, worked: 190, delivered: 14, refused: 6, firstCall: 6 },
  'U-1058': { attempts: 371, confirmed: 85, worked: 198, delivered: 15, refused: 6, firstCall: 5 },
  'U-1061': { attempts: 330, confirmed: 68, worked: 174, delivered: 13, refused: 6, firstCall: 7 },
  'U-1062': { attempts: 362, confirmed: 88, worked: 191, delivered: 11, refused: 8, firstCall: 4 },
  'U-1060': { attempts: 318, confirmed: 64, worked: 173, delivered: 11, refused: 5, firstCall: 8 },
  'U-1066': { attempts: 344, confirmed: 79, worked: 188, delivered: 16, refused: 6, firstCall: 6 },
  'U-1053': { attempts: 351, confirmed: 82, worked: 182, delivered: 13, refused: 5, firstCall: 5 },
  'U-1054': { attempts: 338, confirmed: 80, worked: 174, delivered: 15, refused: 5, firstCall: 5 },
  'U-1056': { attempts: 296, confirmed: 66, worked: 154, delivered: 14, refused: 6, firstCall: 6 },
  'U-1055': { attempts: 284, confirmed: 61, worked: 149, delivered: 12, refused: 5, firstCall: 6 },
};

/** Operatorlar, bugun (holatlar «Davr: Bugun — 10 operator ishladi»; Ravshan T. va Marjona I. kirmagan). */
export const OPERATORS_TODAY: Record<string, OperatorCounts> = {
  'U-0003': { attempts: 38, confirmed: 9, worked: 22, delivered: 0, refused: 0, firstCall: 4 },
  'U-1059': { attempts: 41, confirmed: 11, worked: 24, delivered: 0, refused: 0, firstCall: 5 },
  'U-1057': { attempts: 33, confirmed: 7, worked: 18, delivered: 0, refused: 0, firstCall: 6 },
  'U-1058': { attempts: 36, confirmed: 8, worked: 19, delivered: 0, refused: 0, firstCall: 5 },
  'U-1061': { attempts: 29, confirmed: 6, worked: 16, delivered: 0, refused: 0, firstCall: 7 },
  'U-1062': { attempts: 31, confirmed: 8, worked: 17, delivered: 0, refused: 0, firstCall: 4 },
  'U-1060': { attempts: 27, confirmed: 5, worked: 14, delivered: 0, refused: 0, firstCall: 8 },
  'U-1066': { attempts: 22, confirmed: 5, worked: 12, delivered: 0, refused: 0, firstCall: 6 },
  'U-1053': { attempts: 25, confirmed: 6, worked: 13, delivered: 0, refused: 0, firstCall: 5 },
  'U-1054': { attempts: 30, confirmed: 7, worked: 15, delivered: 0, refused: 0, firstCall: 5 },
};

/** Moliya qismi (admin-panel 12 ko'rsatkich): hissa — [summa], sverka −4 000, yechish 5 soat 7 daq (3 ta to'langan so'rov). */
export const FINANCE = { contributionPerSale: null, platformShare: 736_250, reconciliationDiff: -4000, withdrawalMedianHours: 5.12, withdrawalsPaid: 3 };

/** Rad sabablari — Simsiz quloqchinlar, 7 kun (204 yaroqli, 90 yakunlangan). */
export const REFUSALS_501 = {
  validLeads: 204, finished: 90,
  outcomes: { confirmed: 102, refused: 58, noContact: 14, inProgress: 30 },
  reasons: [{ reason: 'TOO_EXPENSIVE', count: 27 }, { reason: 'NOT_NEEDED', count: 17 }, { reason: 'BOUGHT_ELSEWHERE', count: 9 }, { reason: 'OTHER', count: 5 }],
  notTaken: 27,
};

/** Viloyatlar — Simsiz quloqchinlar, 7 kun. */
export const REGIONS_501 = [
  { regionId: '1726', name: 'Toshkent shahri', leads: 46, validLeads: 39, confirmed: 21, delivered: 14, refused: 4 },
  { regionId: '1727', name: 'Toshkent viloyati', leads: 28, validLeads: 24, confirmed: 12, delivered: 8, refused: 3 },
  { regionId: '1730', name: 'Farg‘ona viloyati', leads: 26, validLeads: 22, confirmed: 11, delivered: 7, refused: 3 },
  { regionId: '1718', name: 'Samarqand viloyati', leads: 24, validLeads: 20, confirmed: 10, delivered: 6, refused: 3 },
  { regionId: '1703', name: 'Andijon viloyati', leads: 22, validLeads: 19, confirmed: 9, delivered: 6, refused: 2 },
  { regionId: '1714', name: 'Namangan viloyati', leads: 20, validLeads: 17, confirmed: 9, delivered: 5, refused: 3 },
  { regionId: '1706', name: 'Buxoro viloyati', leads: 16, validLeads: 14, confirmed: 7, delivered: 4, refused: 2 },
  { regionId: '1710', name: 'Qashqadaryo viloyati', leads: 15, validLeads: 13, confirmed: 6, delivered: 3, refused: 2 },
  { regionId: null, name: 'Boshqa 6 hudud', leads: 43, validLeads: 36, confirmed: 17, delivered: 10, refused: 5 },
];

/** S1 va S3 sinovi (BE-39) — Simsiz quloqchinlar. */
export const VARIANTS = [
  { variant: 's1', visits: 1520, applications: 126, duplicates: 8, duplicateRate: 6, valid: 107, confirmed: 54, shipped: 54, accepted: 33, returned: 1, amount: 8_434_000, amountPer1000Visits: 5_548_684 },
  { variant: 's3', visits: 1480, applications: 114, duplicates: 7, duplicateRate: 6, valid: 97, confirmed: 48, shipped: 48, accepted: 30, returned: 0, amount: 7_910_000, amountPer1000Visits: 5_344_595 },
] as const;

/** «Sotuvchilarda 10 030 000 so‘m»: ushlab turilgan 1 277 500 (19 buyurtma), mavjud 8 752 500, so'ralgan 6 520 000 (3). */
export const BALANCES = { held: 1_277_500, heldOrders: 19, available: 8_752_500, requested: 6_520_000, requestedCount: 3 };
