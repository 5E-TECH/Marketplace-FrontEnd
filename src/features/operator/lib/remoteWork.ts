import type { ClientDevice } from '../../../shared/lib/clientDevice';

/**
 * Masofadan ishlash (FE-50, DZ-11; backend BE-78): admin ruxsat bersa operator ish joyi telefon va planshetda ham ochiladi.
 *
 * Operatorga ruxsat belgisi alohida maydonda kelmaydi — ruxsatni server o'zi tekshiradi: telefon yoki planshetdan
 * (`X-Client-Platform: mobile` yoki telefon User-Agent) kelgan har yopiq so'rov ruxsatsiz operatorga 403
 * `REMOTE_ACCESS_DENIED`. Shuning uchun ish joyi holati `GET /operator/state` javobidan: keldi — ruxsat bor; rad etildi
 * yoki xato — «Ish joyi faqat kompyuterda» (xavfsiz sukut). Ruxsat olinsa server sessiyalarni tugatadi (keyingi so'rov
 * 401) — sahifa «Sessiya tugadi» oynasi bilan yopiladi; telefondan qayta kirish ham 403.
 */

/** Ruxsatsiz operator telefon yoki planshetdan (BE-78) — 403. */
export const REMOTE_ACCESS_DENIED = 'REMOTE_ACCESS_DENIED';
/** Telefon yoki planshetdagi operatorga mobil raqam biriktirilmagan — «Keyingi lid» va qo'ng'iroq 409 (BE-78). */
export const OPERATOR_MOBILE_MISSING = 'OPERATOR_MOBILE_MISSING';

/**
 * Ish joyi qaysi holatda ochiladi:
 * - `desktop` — kompyuter: hech narsa o'zgarmaydi (mezon 6);
 * - `loading` — holat hali kelmagan (32-kadr);
 * - `blocked` — server telefon/planshetdagi so'rovni rad etdi yoki holat so'rovi yiqildi (1, 29-kadrlar, TC1);
 * - `open` — server telefon/planshetdan holatni berdi — ruxsat bor (TC2).
 */
export type RemoteGate = 'desktop' | 'loading' | 'blocked' | 'open';

/** `GET /operator/state` natijasi: javob keldimi, oxirgi so'rov rad etildimi (`errorCode`). */
export interface RemoteStateResult {
  hasData: boolean;
  /** Oxirgi so'rov xatosi (bo'lmasa null): `REMOTE_ACCESS_DENIED` — ruxsat yo'q, boshqasi — tarmoq yoki server. */
  error: { code: string | null } | null;
}

export function remoteGate(device: ClientDevice, state: RemoteStateResult): RemoteGate {
  if (device === 'DESKTOP') return 'desktop';
  // Avval ochilgan bo'lsa ham server endi rad etdi — eski javob bilan ish joyi ochiq qolmaydi.
  if (state.error?.code === REMOTE_ACCESS_DENIED) return 'blocked';
  if (state.hasData) return 'open';
  return state.error ? 'blocked' : 'loading';
}

/** Masofaviy rejim: ish joyi telefon yoki planshetda ochiq (navbat, karta, qo'ng'iroq). */
export const isRemoteOpen = (gate: RemoteGate) => gate === 'open';

/** «Keyingi lid» 409 `OPERATOR_MOBILE_MISSING` dan keyin shuncha vaqt o'chiq — keyin yana bosib tekshirsa bo'ladi. */
export const MOBILE_MISSING_HOLD_MS = 60_000;

/**
 * Mijoz raqami — faqat oxirgi 4 raqam (backend `maskPhone`: `****4567`). Boshqa shakl kelsa ham to'liq raqam
 * ko'rsatilmaydi: oxirgi 4 raqam olinadi.
 */
export function lastFourMasked(phoneMasked: string | null | undefined): string {
  const digits = (phoneMasked ?? '').replace(/\D/g, '');
  return digits.length >= 4 ? `****${digits.slice(-4)}` : '****';
}
