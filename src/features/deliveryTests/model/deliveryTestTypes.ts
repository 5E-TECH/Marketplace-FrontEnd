import type { DeliveryMode } from '../../adminProducts/model/adminProductTypes';

/**
 * Yetkazish rejimi A/B sinovi (FE-79, NRX-11) — backend BE-102 (`admin/delivery-tests`, dev 5d1d54a) DTO lari bilan
 * bir xil (contractAssertions: `DeliveryTestDto`, `DeliveryTestReportDto` …). Alohida faylda: mock (`src/mocks`) ham
 * ishlatadi, u esa `httpClient` ni import qilmasligi kerak.
 */
export type DeliveryTestState = 'SCHEDULED' | 'RUNNING' | 'FINISHED' | 'STOPPED';
/** `SIGNIFICANT` — p < 0.05; `INSUFFICIENT` — «yetarli emas» (farq yo'q degani emas). */
export type DeliveryTestVerdict = 'SIGNIFICANT' | 'INSUFFICIENT';
export type DeliveryTestArmKey = 'A' | 'B';

export interface DeliveryTest {
  id: string;
  productId: string;
  modeA: DeliveryMode;
  modeB: DeliveryMode;
  startsAt: string;
  endsAt: string;
  stoppedAt: string | null;
  state: DeliveryTestState;
  /** Guruhlardagi sahifalar (oqimlar) soni — yaratishda ID tartibida navbat bilan, keyin kam guruhga. */
  pagesA: number;
  pagesB: number;
  createdAt: string;
}

export interface DeliveryTestArm {
  arm: DeliveryTestArmKey;
  mode: DeliveryMode;
  pages: number;
  /** Yaroqli asosiy lidlar (dublikat, yaroqsiz, tekshiruvdagi kirmaydi). */
  leads: number;
  confirmed: number;
  /** Tasdiq %: tasdiqlangan / lidlar (0.1 aniqlikda); lid yo'q — null. */
  confirmRate: number | null;
  delivered: number;
  refused: number;
  /** Sotilish %: yetkazilgan / (yetkazilgan + rad); yakunlangani yo'q — null. */
  saleRate: number | null;
  /** So'm: qaytarilmagan yetkazilgan buyurtmalardagi platforma natijasi. */
  platformResult: number;
  platformResultPerLead: number | null;
}

export interface DeliveryTestDifference {
  /** A − B: ulushda 0..1 kasr, natijada so'm. Kuzatuv yetmasa — null. */
  difference: number | null;
  ciLow: number | null;
  ciHigh: number | null;
  z: number | null;
  pValue: number | null;
  verdict: DeliveryTestVerdict;
}

export interface DeliveryTestComparison {
  confirmRate: DeliveryTestDifference;
  saleRate: DeliveryTestDifference;
  platformResultPerLead: DeliveryTestDifference;
}

export interface DeliveryTestReport {
  test: DeliveryTest;
  arms: DeliveryTestArm[];
  comparison: DeliveryTestComparison;
  /** Guruhlar farqi ko'pi bilan 1 sahifa. */
  balanced: boolean;
  generatedAt: string;
  note?: string;
}

/** `POST /admin/delivery-tests` tanasi (`CreateDeliveryTestDto`, `forbidNonWhitelisted`: ortiqcha maydon — 400). */
export interface CreateDeliveryTestInput {
  productId: string;
  modeA: DeliveryMode;
  modeB: DeliveryMode;
  startsAt: string;
  endsAt: string;
}

export type ComparisonKey = keyof DeliveryTestComparison;
