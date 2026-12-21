import { getUzLocalPhone } from '../../../shared/lib/phone';
import { RELEASE_REASON } from '../model/blacklistTypes';

/**
 * Telefon niqobi (kriteriy 3): server faqat oxirgi 4 raqamni beradi (`****4567`) — ekranda «+998 ** *** 45 67». To'liq
 * raqam kelib qolsa ham faqat oxirgi 4 raqam ko'rinadi.
 */
export function maskedPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length < 4) return '+998 ** *** ** **';
  const last = digits.slice(-4);
  return `+998 ** *** ${last.slice(0, 2)} ${last.slice(2)}`;
}

/**
 * Qidiruv: server faqat aniq raqam bo'yicha izlaydi (`phone=+998XXXXXXXXX`). To'liq 9 raqam (yoki `+998…`) bo'lsa —
 * so'rov qiymati, aks holda `null` (so'rov yuborilmaydi, maydon ostida izoh).
 */
export function blacklistPhoneQuery(input: string): string | null {
  const trimmed = input.trim();
  if (!trimmed) return null;
  const local = getUzLocalPhone(trimmed);
  const digits = trimmed.replace(/\D/g, '');
  const complete = local.length === 9 && (digits.length === 9 || (digits.length === 12 && digits.startsWith('998')));
  return complete ? `+998${local}` : null;
}

/** Chiqarish sababi: 3–500 belgi (backend `@MinLength(3)` / `@MaxLength(500)`). */
export function releaseReasonValid(reason: string): boolean {
  const length = reason.trim().length;
  return length >= RELEASE_REASON.min && length <= RELEASE_REASON.max;
}
