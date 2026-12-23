const UZ_PHONE_PREFIX = '+998';

export function normalizeUzPhone(value: string): string {
  if (value.startsWith(UZ_PHONE_PREFIX)) return `${UZ_PHONE_PREFIX}${value.slice(UZ_PHONE_PREFIX.length).replace(/\D/g, '').slice(0, 9)}`;
  return `${UZ_PHONE_PREFIX}${value.replace(/\D/g, '').slice(0, 9)}`;
}

/**
 * Mahalliy 9 xonali qism. To'liq raqam joylansa yoki avtomatik to'ldirilsa
 * ("+998 90 123 45 67", "998901234567") `998` prefiksi tashlanadi — aks holda
 * birinchi 9 raqam "998901234" bo'lib qolardi.
 */
export function getUzLocalPhone(value: string): string {
  const digits = value.replace(/\D/g, '');
  if (digits.length > 9 && digits.startsWith('998')) return digits.slice(3, 12);
  // Eski yozuv «8 90 123 45 67» (komponentlar-E §19).
  if (digits.length === 10 && digits.startsWith('8')) return digits.slice(1);
  return digits.slice(0, 9);
}

/** Maydonda ko'rinishi: 2-3-2-2 — «90 123 45 67» (yozish paytida ham, chala raqam ham). */
export function formatLocalPhone(local: string): string {
  const digits = local.replace(/\D/g, '').slice(0, 9);
  return [digits.slice(0, 2), digits.slice(2, 5), digits.slice(5, 7), digits.slice(7, 9)].filter(Boolean).join(' ');
}

/**
 * O'zbekiston mobil operatorlari kodlari (komponentlar-E §19: «Bu raqam O‘zbekiston mobil
 * operatoriga tegishli emas»). TZ'da rasmiy ro'yxat yo'q [taklif]; server ham tekshiradi
 * (BE-12: `LEAD_PHONE_OPERATOR_CODES`). Yangi kod chiqsa — shu yerga qo'shiladi.
 */
export const UZ_MOBILE_OPERATOR_CODES: readonly string[] = ['20', '33', '50', '55', '77', '88', '90', '91', '93', '94', '95', '97', '98', '99'];

/** 9 xonali mahalliy raqam O'zbekiston mobil operatoriga tegishlimi. */
export function isUzMobileNumber(local: string): boolean {
  return /^\d{9}$/.test(local) && UZ_MOBILE_OPERATOR_CODES.includes(local.slice(0, 2));
}

/** «+998 97 315 22 86» — ekranda ko'rsatish uchun. */
export function formatUzPhone(value: string): string {
  const local = getUzLocalPhone(value);
  if (local.length !== 9) return value;
  return `+998 ${local.slice(0, 2)} ${local.slice(2, 5)} ${local.slice(5, 7)} ${local.slice(7)}`;
}

/**
 * E.164 ko'rinishi — `tel:` havolasi va nusxa uchun (FE-106): «+998 90 123 45 67», «998901234567» va «901234567» →
 * «+998901234567»; boshqa davlat raqami «+7 701 123 45 67» → «+77011234567». O'zbekiston raqami 12 raqamdan boshqacha
 * yoki tanib bo'lmaydigan qiymat — null (ekran bunday raqamni ko'rsatmaydi va havola qilmaydi).
 */
export function toE164Phone(value: string | null | undefined): string | null {
  const raw = (value ?? '').trim();
  const digits = raw.replace(/\D/g, '');
  if (!raw || /[^\d\s()+-]/.test(raw)) return null;
  if (raw.startsWith('+')) {
    if (digits.startsWith('998')) return digits.length === 12 ? `+${digits}` : null;
    return /^[1-9]\d{7,14}$/.test(digits) ? `+${digits}` : null;
  }
  if (digits.length === 12 && digits.startsWith('998')) return `+${digits}`;
  return digits.length === 9 ? `+998${digits}` : null;
}

/** Ekranda to'liq raqam: O'zbekiston raqami — «+998 90 123 45 67», boshqasi — E.164 o'zicha; tanilmasa — null. */
export function displayE164Phone(value: string | null | undefined): string | null {
  const e164 = toE164Phone(value);
  if (!e164) return null;
  return e164.startsWith('+998') ? formatUzPhone(e164) : e164;
}
