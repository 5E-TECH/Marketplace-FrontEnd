/**
 * Elchi quvvat prognozi (FE-79, ELC-7) — taklif API (backendda yo'q, BE-101 kartasi; docs/api-taklif/fe-79-ab-test-elchi-prognoz.md).
 * Alohida faylda: mock (`src/mocks`) ham ishlatadi, u esa `httpClient` ni import qilmasligi kerak.
 */

/** Yuborish holati: `SENT` — Elchi jamoasi qabul qildi; `FAILED` — urinishlar tugadi; `PENDING` — navbatda yoki yuborilmoqda. */
export type ForecastSendStatus = 'SENT' | 'FAILED' | 'PENDING';
/** `SCHEDULE` — kunlik jadval bo'yicha; `MANUAL` — admin «Qayta yuborish» bosgan. */
export type ForecastSendTrigger = 'SCHEDULE' | 'MANUAL';

export interface ForecastSend {
  id: string;
  /** Yuborilgan (yuborilishi kerak bo'lgan) Toshkent kuni, `YYYY-MM-DD`. */
  day: string;
  /** Prognozning birinchi kuni (odatda ertasi), `YYYY-MM-DD`. */
  forecastFrom: string;
  /** Prognoz necha kunga. */
  days: number;
  status: ForecastSendStatus;
  trigger: ForecastSendTrigger;
  createdAt: string;
  sentAt: string | null;
  attempts: number;
  /** Yuborilgan prognozdagi jami posilka va viloyatlar soni. */
  total: number;
  regions: number;
  /** Oxirgi xato matni (Elchi javobi yoki aloqa xatosi); muvaffaqiyatda — null. */
  error: string | null;
  actorName: string | null;
}

export interface ForecastRegion {
  /** SOATO kodi (`/regions` dagi viloyat). */
  regionCode: string;
  name: string;
  /** `dates` bilan bir xil tartibda — har kun kutilayotgan posilka. */
  parcels: number[];
  total: number;
}

export interface ElchiForecast {
  generatedAt: string;
  /** Prognoz kunlari, `YYYY-MM-DD` (Toshkent), ertadan boshlab. */
  dates: string[];
  /** Ko'pidan ozga (7 kun jami bo'yicha). */
  regions: ForecastRegion[];
  /** Har kun jami — `dates` tartibida. */
  totals: number[];
  total: number;
  /** Kunlik yuborish jadvali: Toshkent vaqti («18:00») va qabul qiluvchilar soni. */
  schedule: { time: string; recipients: number };
  lastSend: ForecastSend | null;
}

export interface ForecastSendsPage {
  items: ForecastSend[];
  total: number;
  page: number;
  limit: number;
}

/** Taklif endpointi 404 — backendda hali yo'q: ekran soxta qator ko'rsatmaydi. */
export type Maybe<T> = { available: true; data: T } | { available: false };
