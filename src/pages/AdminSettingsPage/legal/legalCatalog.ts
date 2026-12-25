import type { LegalType } from '../../../features/legalDocuments/model/legalTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';

/**
 * «Hujjatlar» ro'yxati (superadmin-ofertalar). Versiya e'lon qilinadigan uchta tur — backend `LegalDocumentType`;
 * mijoz hujjatlari saytda statik (SF-07), reklama roziligi — 2-bosqich: ro'yxatda bor, lekin bu yerda e'lon qilinmaydi.
 */
export type DocSlug = LegalType | 'customer-offer' | 'customer-consent' | 'privacy' | 'marketing';
export type DocKind = 'backend' | 'site' | 'later';

export interface DocEntry {
  slug: DocSlug;
  kind: DocKind;
  name: TranslationKey;
  sub: TranslationKey;
}

export const DOCS: readonly DocEntry[] = [
  { slug: 'affiliate-offer', kind: 'backend', name: 'lgd.doc.affiliate-offer', sub: 'lgd.doc.affiliate-offer.sub' },
  { slug: 'personal-data-consent', kind: 'backend', name: 'lgd.doc.personal-data-consent', sub: 'lgd.doc.personal-data-consent.sub' },
  { slug: 'customer-offer', kind: 'site', name: 'lgd.doc.customer-offer', sub: 'lgd.doc.customer-offer.sub' },
  { slug: 'customer-consent', kind: 'site', name: 'lgd.doc.customer-consent', sub: 'lgd.doc.customer-consent.sub' },
  { slug: 'privacy', kind: 'site', name: 'lgd.doc.privacy', sub: 'lgd.doc.privacy.sub' },
  { slug: 'wholesaler-contract', kind: 'backend', name: 'lgd.doc.wholesaler-contract', sub: 'lgd.doc.wholesaler-contract.sub' },
  { slug: 'marketing', kind: 'later', name: 'lgd.doc.marketing', sub: 'lgd.doc.marketing.sub' },
];

export const DEFAULT_DOC: DocSlug = 'affiliate-offer';

export const findDoc = (slug: string | null | undefined): DocEntry => DOCS.find((doc) => doc.slug === slug) ?? DOCS[0];

export const legalDocName = (type: LegalType): TranslationKey => findDoc(type).name;

export const DOC_DESC: Record<LegalType, TranslationKey> = {
  'affiliate-offer': 'lgd.desc.affiliate-offer',
  'personal-data-consent': 'lgd.desc.personal-data-consent',
  'wholesaler-contract': 'lgd.desc.wholesaler-contract',
  // BE-80: YaTT operator ofertasi — backend turi; «Hujjatlar» ro'yxatiga hali kiritilmagan (dizaynda yo'q).
  'operator-offer': 'lgd.desc.operator-offer',
};

/** Optovik shartnomasi — qabul o'rniga imzo, «sotuvchi» o'rniga «optovik». */
export const isContract = (type: LegalType) => type === 'wholesaler-contract';

/** Joriy versiya PDF fayl nomi (backend `legalDocumentPdf` bilan bir xil). */
export const pdfName = (type: LegalType, version: string) =>
  `${type === 'affiliate-offer' ? 'sotuvchi-ofertasi' : type === 'wholesaler-contract' ? 'komissiya-shartnomasi' : 'rozilik'}-${version}.pdf`;

/** Sahifa manzili: hujjat `?doc=` da (orqaga tugmasi va havola shu bilan). */
export const docPath = (slug: DocSlug) => (slug === DEFAULT_DOC ? '/admin/settings/offers' : `/admin/settings/offers?doc=${slug}`);
export const editorPath = (type: LegalType) => `/admin/settings/offers/${type}/new`;
