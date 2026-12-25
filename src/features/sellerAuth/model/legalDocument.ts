/**
 * Huquqiy hujjat (`GET /legal/documents/{type}`, backend `LegalDocumentDto`). Alohida model fayli — mock va e2e
 * (`tsconfig.e2e`) API mijozini (`import.meta.env`) tortmasin.
 */
export interface LegalDocument {
  /** `wholesaler-contract` — optovik komissiya shartnomasi (FE-23); `effectiveAt` null — kuchga kirmagan. */
  type: 'affiliate-offer' | 'personal-data-consent' | 'wholesaler-contract' | 'operator-offer';
  version: string;
  effectiveAt: string | null;
  /** «Asosiy shartlar»: atama va izoh («Haq» — «faqat mijoz to‘lagan buyurtma uchun…»). */
  summary: Array<{ term: string; text: string }>;
  sections: Array<{ id: string; title: string; body: string }>;
}
