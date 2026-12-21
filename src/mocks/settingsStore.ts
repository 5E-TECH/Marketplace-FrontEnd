import type { ElchiTariff, PricingParams } from './pricingCalculator';

/**
 * Sozlamalar ekrani (FE-14) mock holati: global narx sozlamasi va Elchi tarifi. Narx hisoblari (FE-13 kalkulyatori,
 * operator yetkazish summasi, mahsulot narxi) shu obyektlarni o'qiydi — sozlama o'zgarsa, ular ham o'zgaradi
 * (backenddagidek: yangi hisobga yangi qiymat). Fixture va handlerlar bu yerdan import qiladi, bu modul esa
 * hech narsani import qilmaydi (aylana import bo'lmasin).
 */
type PolicyValues = PricingParams;

/** Boshlang'ich qiymatlar kiritilgan vaqt — 28.11.2026, 09:00 (Toshkent): real va test soatidan ham o'tgan. */
export const SEED_AT = '2026-11-28T04:00:00.000Z';
export const SEED_ACTOR = { id: 'U-0008', name: 'Akmal Sobirov' } as const;
export const SEED_COMMENT = 'boshlang‘ich qiymatlar kiritildi';

export const POLICY_SEED: Readonly<PolicyValues> = {
  kSale70: 29_688, kSale100: 15_232, targetMargin: 9_000, taxRate: 0.04, paymentRate: 0.0185, callCenterFee: 12_000, affiliateCoef: 1.29,
  adCost: 50_420, markupCapPercent: 10, deliveryMode: 'PARTIAL', visibleCenter: 30_000, visibleAddress: 50_000,
};

export const TARIFF_SEED: Readonly<ElchiTariff> = { centerBase: 40_000, baseWeightGrams: 3_000, perExtraKg: 4_000, addressExtra: 20_000 };

/** Amaldagi global sozlama — joyida o'zgaradi (fixture'lar shu havolani saqlaydi). */
export const LIVE_POLICY: PolicyValues = { ...POLICY_SEED };
/** Amaldagi Elchi tarifi — kuchga kirgan eng so'nggi qator. */
export const LIVE_TARIFF: ElchiTariff = { ...TARIFF_SEED };

export interface MockScheduledPolicy {
  values: Partial<PolicyValues>;
  effectiveFrom: string;
  changedBy: string;
  changedByName: string;
  comment: string | null;
  createdAt: string;
}

export interface MockTariffRow {
  id: string;
  centerBase: number;
  baseWeightGrams: number;
  perExtraKg: number;
  addressExtra: number;
  effectiveFrom: string;
  createdBy: string;
  createdAt: string;
  /** Backend `updatedAt`; testlar qo'shgan qatorda yo'q bo'lsa — javobda `createdAt`. */
  updatedAt?: string;
  /** Kelgusi tarif bekor qilingan (BE-25): ro'yxatda va hisobda yo'q, audit qoladi. */
  isDeleted: boolean;
}

interface SettingsState {
  scheduled: MockScheduledPolicy[];
  tariffs: MockTariffRow[];
  updatedAt: string;
  updatedBy: string;
}

const seedState = (): SettingsState => ({
  scheduled: [],
  // FE-19 sverka izohi shu sanani ko'rsatadi (tarif 01.11.2026 dan).
  tariffs: [{ id: '1', ...TARIFF_SEED, effectiveFrom: '2026-11-01T00:00:00.000+05:00', createdBy: SEED_ACTOR.id, createdAt: '2026-10-31T04:00:00.000Z', updatedAt: '2026-10-31T04:00:00.000Z', isDeleted: false }],
  updatedAt: SEED_AT,
  updatedBy: SEED_ACTOR.id,
});

export const settingsState: SettingsState = seedState();

/** E2E server soati (`mockNow` cookie) — sozlama handleri oxirgi so'rovda ko'rgani; yo'q bo'lsa haqiqiy soat. */
let mockClock: number | null = null;

export function resetMockSettings(): void {
  Object.assign(LIVE_POLICY, POLICY_SEED);
  Object.assign(LIVE_TARIFF, TARIFF_SEED);
  Object.assign(settingsState, seedState());
  mockClock = null;
}

/** Eslab qolingan e2e soati (`null` — haqiqiy soat): daraja qatlamlari (FE-48) ham shu vaqtda kuchga kiradi. */
export const currentMockClock = (): number | null => mockClock;

/** Sozlama handleri `mockNow` cookie dagi vaqtni eslab qoladi — boshqa handlerlar (operator, narx) ham shu soatda. */
export function noteMockClock(now: number | null): void {
  mockClock = now;
}

/**
 * Vaqti kelgan rejalashtirilgan sozlamalar kuchga kiradi; tarif — kuchga kirgan eng so'nggi qator. `now` — e2e da
 * `mockNow` cookie (handler beradi yoki eslab qolingan); boshqa joyda — haqiqiy soat.
 */
export function applyDueSettings(now = mockClock ?? Date.now()): void {
  const { scheduled } = settingsState;
  while (scheduled.length > 0 && Date.parse(scheduled[0].effectiveFrom) <= now) {
    const due = scheduled.shift() as MockScheduledPolicy;
    Object.assign(LIVE_POLICY, due.values);
    settingsState.updatedAt = due.effectiveFrom;
    settingsState.updatedBy = due.changedBy;
  }
  const current = settingsState.tariffs
    .filter((row) => !row.isDeleted && Date.parse(row.effectiveFrom) <= now)
    .sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom))[0];
  if (current) {
    Object.assign(LIVE_TARIFF, { centerBase: current.centerBase, baseWeightGrams: current.baseWeightGrams, perExtraKg: current.perExtraKg, addressExtra: current.addressExtra });
  }
}
