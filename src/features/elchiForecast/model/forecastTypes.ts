/**
 * Elchi quvvat prognozi (FE-79, ELC-7) — backend BE-101 (`admin/elchi-forecast`, dev 1c296dd) DTO lari bilan bir xil
 * (contractAssertions: `ElchiForecastDto`, `ElchiForecastDispatchDto` …). Qo'lda qayta yuborish — taklif
 * (docs/api-taklif/fe-79-ab-test-elchi-prognoz.md §2.3). Alohida faylda: mock (`src/mocks`) ham ishlatadi, u esa
 * `httpClient` ni import qilmasligi kerak.
 */

/**
 * Kunlik yuborish holati (kunga bitta qator):
 * - `SENT` — kanal qabul qildi; `PENDING` — hali yuborilmagan yoki qayta urinish kutilmoqda (`nextAttemptAt`);
 * - `FAILED` — urinishlar tugadi, adminlarga xabar berildi (`alertedAt`), shu kun qayta yuborilmaydi;
 * - `SKIPPED` — kanal o'chiq: prognoz hisoblanib saqlandi, Elchi'ga yuborilmadi.
 */
export type ForecastDispatchStatus = 'PENDING' | 'SENT' | 'FAILED' | 'SKIPPED';

export interface ForecastRegion {
  /** Viloyat SOATO kodi. */
  regionSoato: string;
  /** Elchi geo keshidan; olinmasa — null (prognoz baribir chiqadi). */
  regionName: string | null;
  /** Tasdiqlangan, hali Elchi'ga topshirilmagan buyurtmalar — faqat ertangi kunda, boshqa kunlarda 0. */
  pending: number;
  /** Oxirgi `weeks` hafta haftaning shu kunidagi yangi buyurtmalar o'rtachasi (2 xona). */
  average: number;
  /** Prognoz: `pending` + o'rtacha (yuqoriga yaxlitlangan). */
  forecast: number;
}

export interface ForecastDay {
  /** `YYYY-MM-DD` (Toshkent). */
  date: string;
  /** Barcha viloyatlar yig'indisi. */
  total: number;
  regions: ForecastRegion[];
}

export interface ElchiForecast {
  /** Idempotent kalit (`elchi-forecast:<kun>`) — ekranda ko'rsatilmaydi. */
  key: string;
  /** Prognoz tuzilgan kun (Toshkent). */
  asOfDate: string;
  generatedAt: string;
  /** Usul nomi (`PENDING_PLUS_WEEKDAY_AVG_4W`) — xizmat qiymati, ekranda ko'rsatilmaydi. */
  method: string;
  /** O'rtacha uchun haftalar soni. */
  weeks: number;
  /** Ertadan boshlab (sukut 3 kun, server sozlamasi). */
  days: ForecastDay[];
}

export interface ForecastDispatch {
  /** Yuborish kuni (Toshkent), `YYYY-MM-DD` — kunga bitta. */
  date: string;
  status: ForecastDispatchStatus;
  /** Kanal adapteri: `off` (o'chiq), `stub` (sinov), keyin — haqiqiy kanal nomi. */
  channel: string;
  attempts: number;
  lastError: string | null;
  lastAttemptAt: string | null;
  /** Keyingi urinish (`PENDING` da). */
  nextAttemptAt: string | null;
  sentAt: string | null;
  /** Kanal javobidagi havola/ID. */
  reference: string | null;
  /** Adminlarga xabar yozilgan vaqt (`FAILED`). */
  alertedAt: string | null;
  /** Ertangi kun jami (yuborilgan nusxadan). */
  nextDayTotal: number;
  /** Yuborilgan (yoki yuboriladigan) — muzlatilgan nusxa. */
  forecast: ElchiForecast;
  createdAt: string;
}

export interface ForecastDispatchPage {
  items: ForecastDispatch[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Endpoint 404 — server hali bermaydi (eski backend): ekran soxta qator ko'rsatmaydi. */
export type Maybe<T> = { available: true; data: T } | { available: false };
