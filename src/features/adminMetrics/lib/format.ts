import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';

/** Raqamlar ko'rinishi (komponentlar-E §8): guruhlar bo'shliq bilan, manfiy — haqiqiy minus «−» (U+2212). */

export const DASH = '—';

/** «4 250»; yo'q — «—». */
export const num = (value: number | null | undefined) => (typeof value === 'number' && Number.isFinite(value) ? formatMoney(Math.round(value)) : DASH);

/** «88%»; yo'q — «—». */
export const pct = (value: number | null | undefined) => (typeof value === 'number' && Number.isFinite(value) ? `${Math.round(value)}%` : DASH);

/** «−4 000» (U+2212). */
export const signed = (value: number) => (value < 0 ? `−${formatMoney(Math.abs(Math.round(value)))}` : formatMoney(Math.round(value)));

/** Ulush foizda (butun): 72 / 170 → 42; maxraj 0 — null. Faqat server sonlaridan (qator ichida) — jamlanmaydi. */
export const share = (part: number, whole: number): number | null => (whole > 0 ? Math.round((part * 100) / whole) : null);

/** Chiziq kengligi foizda (0–100). */
export const barWidth = (part: number, whole: number) => (whole > 0 ? Math.max(0, Math.min(100, Math.round((part * 100) / whole))) : 0);

/** Soatni «5 soat 7 daq» bo'laklariga: butun soat va daqiqa. */
export function hoursParts(hours: number): { hours: number; minutes: number } {
  const total = Math.round(hours * 60);
  return { hours: Math.floor(total / 60), minutes: total % 60 };
}

/** Ism bosh harflari avatar uchun: «Dilnoza R.» → «DR». */
export function nameInitials(name: string): string {
  const parts = name.replace(/[^\p{L}\s]/gu, ' ').trim().split(/\s+/).filter(Boolean);
  return parts.slice(0, 2).map((part) => part[0]?.toUpperCase() ?? '').join('') || '?';
}
