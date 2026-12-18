/**
 * Lid raqami ko'rinishi (dizayn: «L-1272»; backend ombor ro'yxatida ham `orderNumber: "L-1"`). Backend lid `id` sini
 * raqam bilan beradi — oldiga «L-» qo'shiladi; tayyor ko'rinish («L-1272») va bo'sh qiymat o'zgarmaydi.
 */
export function leadNumber(id: string | number | null | undefined): string {
  const value = id === null || id === undefined ? '' : String(id).trim();
  return /^\d+$/.test(value) ? `L-${value}` : value;
}

/**
 * Qidiruv matnidan lid raqami: «L-1276», «l1276», «1276» → «1276» (backend `leadId` — musbat butun son, boshidagi
 * nollarsiz, int64 chegarasida). Ism yoki boshqa matn — null (ism bo'yicha qidiruv alohida).
 */
export function leadIdFromText(text: string | null | undefined): string | null {
  const match = /^\s*(?:L\s*-?\s*)?0*(\d+)\s*$/i.exec(text ?? '');
  const digits = match?.[1] ?? '';
  return /^[1-9]\d{0,17}$/.test(digits) ? digits : null;
}
