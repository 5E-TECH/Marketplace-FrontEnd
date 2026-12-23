/**
 * Qurilma identifikatori (FE-69, TEL-10 «bitta hisob — bitta qurilma»; taklif docs/api-taklif/fe-69-qurilma-boglash.md).
 * Brauzer birinchi ochilganda tasodifiy UUID yaratiladi va `localStorage` da qoladi — shu brauzerning hamma tablari bitta
 * qurilma. Shaxsiy ma'lumot emas: barmoq izi (fingerprint) yig'ilmaydi, faqat tasodifiy son. Server (BE-94) uni kirish va
 * refreshda sessiyaga yozadi: operatorning boshqa qurilmadagi sessiyasi tugaydi va u yerda «Hisobingizga boshqa
 * qurilmadan kirildi» chiqadi. Sarlavhani bilmagan server uni e'tiborsiz qoldiradi.
 */
export const DEVICE_ID_HEADER = 'X-Device-Id';

const STORAGE_KEY = 'elchi_device_id';
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

/** Xotira yopiq bo'lsa (maxfiy oyna, taqiq) — shu sahifa davomida bitta qiymat. */
let memory: string | null = null;

/** UUID v4: `crypto.randomUUID` bo'lmasa (eski brauzer) — `getRandomValues` dan. */
function randomUuid(): string {
  if (typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

export const isDeviceId = (value: unknown): value is string => typeof value === 'string' && UUID.test(value);

/** Shu brauzerning qurilma ID si (bir marta yaratiladi). */
export function currentDeviceId(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (isDeviceId(stored)) return stored;
    const next = memory ?? randomUuid();
    localStorage.setItem(STORAGE_KEY, next);
    memory = next;
    return next;
  } catch {
    memory ??= randomUuid();
    return memory;
  }
}
