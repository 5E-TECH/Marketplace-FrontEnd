/**
 * Operator profili (FE-21, nazoratchi-operator-profili): nazoratchiga ochiq bo'lgan backend — `queue-summary` (holat,
 * bronlar, rejalashtirilgan, faollik) va `GET /calls?operatorId=`. «Bugun» ko'rsatkichlari, tasdiqlarning rad foizi,
 * 7 kunlik jadval, soxta tasdiq hodisasi va bonus — taklif endpointlar: docs/api-taklif/fe-21-operator-profili.md.
 */

export type ProfileWorkspace = 'BROWSER' | 'SIP' | 'APP';

/** «Bugun»: urinishlar (suhbat / javobsiz), tasdiq, yaroqli lidlar, birinchi qo'ng'iroq medianasi; upsell va bonus — keyin. */
export interface OperatorTodayStats {
  attempts: number;
  /** Suhbat bo'lgan urinishlar — «25 suhbat, 13 javobsiz»; yo'q — null. */
  answered: number | null;
  confirmed: number;
  valid: number;
  firstCallMedianMinutes: number | null;
  /** 2-bosqich (qoida TZ'da yo'q) — hozircha null. */
  upsellRate: number | null;
  /** Bugungi bonus summasi (EQ-04) — hozircha null. */
  bonusAmount: number | null;
}

/** Jamoa bugun: «jamoa 42%», «jamoa 5 daq». */
export interface TeamTodayStats {
  confirmed: number;
  valid: number;
  firstCallMedianMinutes: number | null;
}

/** Ochiq firibgarlik hodisasi (BE-35 FAKE_CONFIRM): Firibgarlik markazida ko'rib chiqilmoqda. */
export interface OpenIncident {
  id: string;
  rule: 'FAKE_CONFIRM';
  status: 'OPEN' | 'IN_REVIEW';
  openedAt: string;
  /** Hodisaga tegishli buyurtmalar (bonus so'rovida oldindan tanlanadi). */
  orderIds: string[];
}

/** Admin bonusni qaytarib oldi (REVOKE_BONUS — faqat admin): qachon, kim, qaysi buyurtmalar, summa (EQ-04). */
export interface BonusRevoked {
  at: string | null;
  decidedBy: string;
  rule: 'FAKE_CONFIRM' | null;
  reason: string | null;
  orderIds: string[];
  amount: number | null;
}

/** Nazoratchi yuborgan bonusni qaytarish so'rovi (taklif). */
export interface BonusRequest {
  id: string;
  at: string;
  status: 'PENDING' | 'ACCEPTED' | 'REJECTED';
}

export interface OperatorProfile {
  operatorId: string;
  /** To'liq ism — ko'rsatishda qisqartiriladi («Dilnoza R.»). */
  name: string;
  code: string;
  createdAt: string | null;
  /** null — hali kirmagan («Hali kirmagan» belgisi, «ma’lumot kam»). */
  lastLoginAt: string | null;
  softphone: { account: string; workspace: ProfileWorkspace } | null;
  generatedAt: string | null;
  today: OperatorTodayStats | null;
  team: TeamTodayStats | null;
  openIncident: OpenIncident | null;
  bonus: { revoked: BonusRevoked | null; request: BonusRequest | null };
}

/** Kun: shu kuni tasdiqlangan buyurtmalar va ulardan yakunlanganlari (mijoz oldi / olmadi). */
export interface OperatorDayStats {
  /** Toshkent sanasi, YYYY-MM-DD. */
  date: string;
  /** false — dam olish kuni (ish jadvali). */
  workday: boolean;
  attempts: number;
  confirmed: number;
  valid: number;
  firstCallMedianMinutes: number | null;
  received: number;
  refused: number;
}

export interface OperatorPeriodTotal {
  attempts: number;
  confirmed: number;
  valid: number;
  firstCallMedianMinutes: number | null;
  received: number;
  refused: number;
  /** Hali yakunlanmagan buyurtmalar. */
  open: number;
}

export interface OperatorPeriodStats {
  from: string;
  to: string;
  days: OperatorDayStats[];
  total: OperatorPeriodTotal;
  /** Jamoa shu davrda — rad foizi o'rtachasi («30% (72 / 244)»); yo'q — null. */
  team: { received: number; refused: number } | null;
}

/** Jadval davri: oxirgi 7 kun (bugun bilan) yoki undan oldingi 7 kun. */
export const PROFILE_PERIODS = ['last7', 'prev7'] as const;
export type ProfilePeriod = (typeof PROFILE_PERIODS)[number];

export interface BonusRevokeInput {
  operatorId: string;
  incidentId: string;
  orderIds: string[];
  reason: string;
}
