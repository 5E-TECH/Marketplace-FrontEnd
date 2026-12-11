import { addDays, tashkentDate } from '../../../shared/lib/tashkentTime';
import type { ApiKey, DeliveryView, JournalPeriod, JournalRow } from '../model/integrationTypes';

/** Postback va CAPI: 5 urinish, oraliq 1, 2, 4, 8 daqiqa (BE-14 `POSTBACK_RULES`, CAPI ham shu qoida bilan). */
export const MAX_ATTEMPTS = 5;
export const RETRY_MINUTES = [1, 2, 4, 8] as const;

/** Lid API kaliti cheklovi (SOT-6): backend har kalitga `rateLimitPerMinute` beradi, sukut 60. */
export const DEFAULT_RATE_LIMIT = 60;

/** Jurnal sahifasi: «qatorlar: 10 ta» (sotuvchi-yuborish-jurnali). */
export const JOURNAL_PAGE_SIZE = 10;

/**
 * Ekrandagi holat: backend FAILED, lekin birorta urinish bo'lmagan — so'rov umuman yuborilmagan (hodisa paytida
 * sahifada postback manzili yo'q edi; `PostbackService.deliver` qatorni urinishsiz yopadi) → «O‘tkazib yuborildi».
 */
export function deliveryView(row: Pick<JournalRow, 'status' | 'attempts'>): DeliveryView {
  return row.status === 'FAILED' && row.attempts === 0 ? 'SKIPPED' : row.status;
}

/** Davr → Toshkent sanalari (`from`, `to` — YYYY-MM-DD). «Hammasi» — chegarasiz. */
export function periodRange(period: JournalPeriod, now = Date.now()): { from?: string; to?: string } {
  const today = tashkentDate(now);
  if (period === 'today') return { from: today, to: today };
  if (period === '7d') return { from: addDays(today, -6), to: today };
  if (period === '30d') return { from: addDays(today, -29), to: today };
  return {};
}

const SECRET_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
const SECRET_LENGTH = 32;

/**
 * Yangi postback siri: «pbs_» + 32 belgi (crypto). Backend sirni o'zi yaratmaydi — `postbackSecret` maydoniga yoziladi va
 * shifrlab saqlanadi (BE-11); javobda qaytmaydi, shuning uchun sotuvchi uni faqat shu oynada bir marta ko'radi.
 */
export function newPostbackSecret(random: (bytes: Uint8Array) => Uint8Array = (bytes) => crypto.getRandomValues(bytes)): string {
  // 62 ga bo'linadigan eng katta qiymatdan kattasi tashlanadi — har belgi ehtimoli teng.
  const limit = 256 - (256 % SECRET_ALPHABET.length);
  let body = '';
  while (body.length < SECRET_LENGTH) {
    for (const byte of random(new Uint8Array(SECRET_LENGTH))) {
      if (byte < limit && body.length < SECRET_LENGTH) body += SECRET_ALPHABET[byte % SECRET_ALPHABET.length];
    }
  }
  return `pbs_${body}`;
}

/**
 * Postback URL formati (backend `IsUrl({ require_protocol: true })`): http:// yoki https:// va host. Ichki manzil
 * (SSRF) bu yerda tekshirilmaydi — uni BE-14 rad etadi va uning matni maydon ostida chiqadi.
 */
export function isPostbackUrlFormat(value: string): boolean {
  const text = value.trim();
  if (!/^https?:\/\/[^\s/?#]+/i.test(text) || /\s/.test(text)) return false;
  try {
    return Boolean(new URL(text).hostname);
  } catch {
    return false;
  }
}

/** Backend validatsiya matni maydon nomi bilan boshlanadi («postbackUrl Ichki/xususiy …») — nom olib tashlanadi. */
export function withoutFieldName(message: string, field: string): string {
  const text = message.startsWith(`${field} `) ? message.slice(field.length + 1) : message;
  return text ? text[0].toUpperCase() + text.slice(1) : text;
}

/**
 * Niqoblangan kalit: «••••7Q2m» (oxirgi 4 belgi [taklif]) yoki backend beradigan boshi — «elk_7Qm2••••». To'liq kalit
 * bazada yo'q (faqat xeshi), shuning uchun ro'yxatda hech qachon to'liq chiqmaydi.
 */
export function maskedKey(key: Pick<ApiKey, 'prefix' | 'last4'>): string {
  return key.last4 ? `••••${key.last4}` : `${key.prefix}••••`;
}

/** Qidiruv maydonidagi lid raqami: «L-1284», «l1284», «1284» → «1284»; boshqa matn — yo'q. */
export function leadIdFromSearch(text: string): string | undefined {
  const digits = text.trim().replace(/^l-?\s*/i, '');
  return /^\d{1,18}$/.test(digits) ? digits : undefined;
}

/**
 * Hamkor lid API manzili: panel API bazasi + `/partner/leads` (BE-43). Nisbiy baza (`/api/v1`) bo'lsa — joriy domen
 * bilan, hujjatda sotuvchi aynan shu manzilni ko'radi.
 */
export function partnerLeadsUrl(baseUrl: string | undefined, origin: string): string {
  const base = (baseUrl ?? '/api/v1').replace(/\/+$/, '');
  return `${/^https?:\/\//i.test(base) ? base : `${origin}${base.startsWith('/') ? '' : '/'}${base}`}/partner/leads`;
}
