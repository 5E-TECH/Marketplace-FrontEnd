import type { LegalDocument } from '../../sellerAuth/api/sellerAuthApi';

/** Shartnoma matni e'lon qilinmagan: hujjat yo'q (404) yoki bo'limlarsiz (yurist tayyorlamoqda, EQ-10). */
export const isContractPublished = (document: LegalDocument | undefined) => Boolean(document?.sections.length);

/** Versiya: e'lon qilingan bo'lsa raqami, aks holda «[versiya — EQ-10]». */
export function contractVersionLabel(document: LegalDocument | undefined, tbd: string): string {
  return document && isContractPublished(document) ? document.version : tbd;
}
