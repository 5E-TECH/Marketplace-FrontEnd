import { useMediaQuery } from './useMediaQuery';

/**
 * Qurilma turi (FE-50, DZ-11): operator ish joyi kompyuterda ochiq, telefon va planshetda — faqat admin ruxsati bilan.
 * - PHONE — tor ekran (< 768 px, karkas-E telefon chegarasi);
 * - TABLET — sensorli ekran (`pointer: coarse`), 1280 px dan tor: haqiqiy planshet;
 * - DESKTOP — qolgani. Tor oyna sichqoncha bilan (kompyuter) planshet hisoblanmaydi — kompyuterdagi ish o'zgarmaydi.
 */
export type ClientDevice = 'PHONE' | 'TABLET' | 'DESKTOP';

export const PHONE_MEDIA = '(max-width: 767.98px)';
export const TOUCH_TABLET_MEDIA = '(max-width: 1279.98px) and (pointer: coarse)';
/** Taklif (docs/api-taklif/fe-50-operator-masofaviy.md §3): operator so'rovlarida qurilma turi. */
export const CLIENT_DEVICE_HEADER = 'X-Client-Device';

export const deviceOf = (phone: boolean, touchTablet: boolean): ClientDevice => (phone ? 'PHONE' : touchTablet ? 'TABLET' : 'DESKTOP');

/** So'rov paytidagi qurilma (axios interceptor) — hook emas. */
export function currentClientDevice(): ClientDevice {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return 'DESKTOP';
  return deviceOf(window.matchMedia(PHONE_MEDIA).matches, window.matchMedia(TOUCH_TABLET_MEDIA).matches);
}

/** Ekran o'zgarsa (aylantirish, oyna) qayta chiziladi. */
export function useClientDevice(): ClientDevice {
  const phone = useMediaQuery(PHONE_MEDIA);
  const touchTablet = useMediaQuery(TOUCH_TABLET_MEDIA);
  return deviceOf(phone, touchTablet);
}
