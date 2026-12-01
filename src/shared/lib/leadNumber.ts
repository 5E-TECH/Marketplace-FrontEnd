/**
 * Lid raqami ko'rinishi (dizayn: «L-1272»; backend ombor ro'yxatida ham `orderNumber: "L-1"`). Backend lid `id` sini
 * raqam bilan beradi — oldiga «L-» qo'shiladi; tayyor ko'rinish («L-1272») va bo'sh qiymat o'zgarmaydi.
 */
export function leadNumber(id: string | number | null | undefined): string {
  const value = id === null || id === undefined ? '' : String(id).trim();
  return /^\d+$/.test(value) ? `L-${value}` : value;
}
