/**
 * Admin «Sotuvchilar» (FE-35) namunasi: sahifalar (oqimlar) qo'shimchasi, ushlab turilgan haq, oferta va to'lov
 * kartasi. Taklif: docs/api-taklif/fe-35-admin-sotuvchilar.md. Statistika — `metrics.ts` (BE-46 bilan bir manba),
 * mavjud balans — `financeWithdrawals` (BE-22 hisobi), sotuvchi hisoblari — `sellers.ts` / `users.ts`.
 */

/** Ushlab turilgan haq (BE-22 `hold` ustuni): Elchi o'tkazgach «mavjud»ga o'tadi. */
export const SELLER_HOLD: Record<string, number> = {
  'U-0001': 302_500,
  'U-0102': 260_000,
  'U-0101': 145_000,
  'U-0106': 120_000,
  'U-0105': 45_000,
  'U-0109': 30_000,
};

/** Sahifa qo'shimchasi: ustama, offer qoldig'i, integratsiyalar, admin to'xtatgani (namuna). */
export interface StreamSeed {
  markup: number;
  outOfStock: boolean;
  integrations: { postback: boolean; metaPixel: boolean; capi: boolean; tiktokPixel: boolean };
  createdDaysAgo: number;
  /** Klik/lid/sotuvning shu sahifaga tushadigan ulushi (sotuvchi qatoridan). */
  weight: number;
  pause: { daysAgo: number; by: string; reason: string } | null;
  /** Firibgarlik qarori bilan to'xtatilgan (BE-55 `stop.source: FRAUD`): qayta ochish faqat `overrideFraud` bilan. */
  fraud: { daysAgo: number; by: string; reason: string } | null;
}

const NONE = { postback: false, metaPixel: false, capi: false, tiktokPixel: false };

export const STREAM_SEEDS: Record<string, Partial<StreamSeed>> = {
  k7m2qa: { markup: 0, integrations: { postback: true, metaPixel: true, capi: true, tiktokPixel: false }, createdDaysAgo: 7, weight: 34 },
  p3v9tx: { markup: 25_000, integrations: { ...NONE, tiktokPixel: true }, createdDaysAgo: 7, weight: 17 },
  w4n8re: { markup: 0, createdDaysAgo: 0, weight: 0 },
  h2q7vz: { outOfStock: true, createdDaysAgo: 12 },
  y3m9lc: { pause: { daysAgo: 2, by: 'Akmal Sobirov', reason: 'Sifatsiz trafik: yaroqli lid 53%, 64 liddan 30 tasi dublikat' }, createdDaysAgo: 20 },
  r9c4mn: { markup: 15_000, integrations: { ...NONE, postback: true }, createdDaysAgo: 25 },
  d2h6va: { integrations: { ...NONE, metaPixel: true }, createdDaysAgo: 18 },
  v5d8nq: { fraud: { daysAgo: 1, by: 'Akmal Sobirov', reason: 'O‘z-o‘ziga buyurtma: 3 ta lid bir qurilmadan' }, createdDaysAgo: 40 },
};

export const streamSeed = (code: string): StreamSeed => ({
  markup: 0, outOfStock: false, integrations: NONE, createdDaysAgo: 30, weight: 1, pause: null, fraud: null, ...STREAM_SEEDS[code],
});

/** Sotuvchi profili qo'shimchasi: oferta versiyasi va to'lov kartasi (taklif — hozir backend bermaydi). */
export const SELLER_PROFILE: Record<string, { offerVersion: string; card: { mask: string; system: string } | null }> = {
  'U-0001': { offerVersion: '1.2', card: { mask: '8600 **** **** 7731', system: 'UZCARD' } },
  'U-0102': { offerVersion: '1.2', card: { mask: '8600 **** **** 2208', system: 'UZCARD' } },
  'U-0101': { offerVersion: '1.2', card: { mask: '9860 **** **** 4417', system: 'HUMO' } },
  'U-0010': { offerVersion: '1.1', card: { mask: '8600 **** **** 9046', system: 'UZCARD' } },
};
