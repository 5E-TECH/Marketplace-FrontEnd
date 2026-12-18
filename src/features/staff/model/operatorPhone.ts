import type { UserRole } from '../../auth/model/authTypes';

/**
 * Operator telefoni (BE-15, TZ 6.4 TEL-1; `GET|PUT|DELETE /admin/operators/{id}/phone`): server qo'ng'iroqni avval shu
 * telefonga, keyin mijozga ulaydi. EXTENSION — ichki raqam (ofisdagi SIP telefon yoki softfon, kanal OFFICE), MOBILE —
 * mobil raqam (masofadan ishlovchi operator, kanal APP_BRIDGE). Telefon biriktirilmagan operatorda `callEnabled: false` —
 * ish joyida «Qo‘ng‘iroq qilish» tugmasi chiqmaydi, natija qo'lda kiritiladi.
 */
export type OperatorPhoneKind = 'EXTENSION' | 'MOBILE';
export const OPERATOR_PHONE_KINDS: readonly OperatorPhoneKind[] = ['EXTENSION', 'MOBILE'];

/** Backend `OperatorPhoneDto`. */
export interface OperatorPhone {
  operatorId: string;
  kind: OperatorPhoneKind;
  /** Backend tozalagan qiymat: ichki raqam («101») yoki «+998XXXXXXXXX». */
  value: string;
  updatedBy: string;
  updatedAt: string;
}

/** Backend `SetOperatorPhoneDto`. */
export interface OperatorPhoneInput {
  kind: OperatorPhoneKind;
  value: string;
}

/** Backend guard (`AdminOperatorPhoneController` — `@Roles(ADMIN, SUPERADMIN)`): o'qish, biriktirish, olib tashlash. */
export const PHONE_MANAGER_ROLES: readonly UserRole[] = ['ADMIN', 'SUPERADMIN'];

export const canManageOperatorPhone = (viewerRole: UserRole | null | undefined): boolean =>
  viewerRole !== null && viewerRole !== undefined && PHONE_MANAGER_ROLES.includes(viewerRole);

/**
 * Telefon kimga kerak: panelda qo'ng'iroq ish joyi faqat operatorda (`/operator`). Backend nazoratchi va superadminga ham
 * biriktiradi (`CALLER_ROLES`), lekin ularning panelida qo'ng'iroq ish joyi yo'q — blok ko'rsatilmaydi.
 */
export const needsCallPhone = (role: UserRole | null): boolean => role === 'OPERATOR_LEAD';

/** Backend `setPhone` dagidek: bo'shliq, qavs va chiziqcha olib tashlanadi. */
export const normalizePhoneValue = (value: string): string => value.replace(/[\s()-]/g, '');

/** Ekranda: ichki raqam — o'zi, mobil — «+998 90 123 45 67». */
export function phoneText(phone: Pick<OperatorPhone, 'kind' | 'value'>): string {
  if (phone.kind !== 'MOBILE') return phone.value;
  const digits = normalizePhoneValue(phone.value);
  const match = /^\+998(\d{2})(\d{3})(\d{2})(\d{2})$/.exec(digits);
  return match ? `+998 ${match[1]} ${match[2]} ${match[3]} ${match[4]}` : phone.value;
}

/** Oyna maydonlari: har tur o'z qiymatini saqlaydi (tur almashsa yozilgani yo'qolmaydi). Mobil — 9 mahalliy raqam. */
export interface PhoneFormValues {
  kind: OperatorPhoneKind;
  extension: string;
  mobile: string;
}

export function phoneFormValues(current: OperatorPhone | null): PhoneFormValues {
  if (!current) return { kind: 'EXTENSION', extension: '', mobile: '' };
  return current.kind === 'MOBILE'
    ? { kind: 'MOBILE', extension: '', mobile: normalizePhoneValue(current.value).replace(/^\+998/, '') }
    : { kind: 'EXTENSION', extension: current.value, mobile: '' };
}

/**
 * Yuboriladigan tana. Raqam qoidasini (ichki raqam 2–10 raqam, mobil +998XXXXXXXXX) frontend takrorlamaydi — backend
 * tekshiradi va xatosi maydon ostida chiqadi; bu yerda faqat bo'sh qiymat ushlanadi (`null`).
 */
export function phonePayload(values: PhoneFormValues): OperatorPhoneInput | null {
  if (values.kind === 'MOBILE') {
    const local = values.mobile.replace(/\D/g, '');
    return local ? { kind: 'MOBILE', value: `+998${local}` } : null;
  }
  const extension = values.extension.trim();
  return extension ? { kind: 'EXTENSION', value: extension } : null;
}

/** Saqlanganidan farqi yo'q — «Saqlash» yopiq. */
export function isSamePhone(current: OperatorPhone | null, payload: OperatorPhoneInput | null): boolean {
  if (!current || !payload) return false;
  return current.kind === payload.kind && normalizePhoneValue(current.value) === normalizePhoneValue(payload.value);
}

export type PhoneField = 'kind' | 'value';

/**
 * Backend xatosi qaysi maydon ostida: `details[].field` (class-validator: `kind`, `value`), aks holda 400 (raqam qoidasi)
 * va 409 (raqam boshqa operatorda) — raqam maydoni. Boshqa xatolar (403, 5xx, tarmoq) — maydonga tegishli emas.
 */
export function phoneErrorField(status: number | null, fields: readonly string[]): PhoneField | null {
  if (fields.includes('kind')) return 'kind';
  if (fields.includes('value')) return 'value';
  return status === 400 || status === 409 ? 'value' : null;
}

/** Qo'ng'iroq qayerdan: ichki raqam — ofis (SIP telefon yoki softfon), mobil — masofadan (backend `CallChannel`). */
export type PhonePlace = 'OFFICE' | 'REMOTE';
export const phonePlace = (kind: OperatorPhoneKind): PhonePlace => (kind === 'MOBILE' ? 'REMOTE' : 'OFFICE');
