/**
 * Admin «Sayt kontenti» (FE-55; admin-sayt-kontenti №185, SAYT-1, DZ-09 bosh-1/bosh-3): asosiy sayt bannerlari va
 * to‘plamlari. Backend: bannerlar — C6.9 `admin/content/banners` (`banner.dto.ts`), to‘plamlar — BE-136
 * `admin/content/collections` (`collection.dto.ts`, backend dev 013fd77). Maydon nomlari DTO bilan bir xil —
 * `contractAssertions.ts` tekshiradi.
 */

/** `BannerDto` — admin ro‘yxati (nofaol va muddati o‘tganlari ham). `isVisible` — server hisoblagan «hozir saytda». */
export interface SiteBanner {
  id: string;
  title: string;
  imageUrl: string;
  linkUrl: string | null;
  sortOrder: number;
  isActive: boolean;
  startsAt: string | null;
  endsAt: string | null;
  isVisible: boolean;
  createdAt: string;
  updatedAt: string;
}

/** `CreateBannerDto`: rasm `POST /admin/content/banners/image` qaytargan manzil bo‘lishi shart. */
export interface CreateBannerBody {
  title: string;
  imageUrl: string;
  linkUrl?: string | null;
  sortOrder?: number;
  isActive?: boolean;
  startsAt?: string | null;
  endsAt?: string | null;
}

/** `UpdateBannerDto` — faqat o‘zgargan maydonlar; `linkUrl: null` havolani, `startsAt/endsAt: null` muddatni olib tashlaydi. */
export type UpdateBannerBody = Partial<CreateBannerBody>;

/** `ReorderBannerItemDto` (to‘plamlar tartibi ham shu shaklda). */
export interface ReorderItem {
  id: string;
  sortOrder: number;
}

/** `ReorderBannersDto` / `ReorderCollectionsDto` — butun ro‘yxat yangi `sortOrder` bilan. */
export interface ReorderBody {
  items: ReorderItem[];
}

/** `UploadedFileDto` — banner rasmi (MinIO ochiq `banners/` papkasi). */
export interface UploadedImage {
  objectName: string;
  bucket: string;
  url: string;
  mimeType: string;
  size: number;
}

/** `DeleteBannerResultDto` / `DeleteCollectionResultDto`. */
export interface DeletedContent {
  id: string;
  deleted: boolean;
}

/** `CollectionProductDto`: `onSite: false` — to‘plamda saqlanadi, saytda chiqmaydi (sotuvdan olingan yoki narxi tasdiqlanmagan). */
export interface CollectionProduct {
  id: string;
  name: string;
  imageUrl: string | null;
  onSite: boolean;
}

/** `CollectionDto`: `isVisible` — faol va kamida bitta mahsuloti saytda sotuvda. */
export interface SiteCollection {
  id: string;
  title: string;
  sortOrder: number;
  isActive: boolean;
  products: CollectionProduct[];
  isVisible: boolean;
  createdAt: string;
  updatedAt: string;
}

/** `CreateCollectionDto`: `productIds` — ko‘rsatish tartibida. */
export interface CreateCollectionBody {
  title: string;
  productIds?: string[];
  sortOrder?: number;
  isActive?: boolean;
}

/** `UpdateCollectionDto`: `productIds` yuborilsa — ro‘yxat to‘liq almashadi. */
export type UpdateCollectionBody = Partial<CreateCollectionBody>;

/** Server yo‘lni bermaydi (eski backend, 404 «Cannot GET») — ekran soxta ma’lumot ko‘rsatmaydi. */
export type SiteContentMaybe<T> = { available: true; data: T } | { available: false };

/** Banner holati: «Faol», «Rejalashtirilgan», «Muddati o‘tgan», «O‘chirilgan» (admin-sayt-kontenti holatlari). */
export const BANNER_STATUSES = ['ACTIVE', 'SCHEDULED', 'EXPIRED', 'OFF'] as const;
export type BannerStatus = (typeof BANNER_STATUSES)[number];

/** To‘plam holati: saytda / faol, lekin sotuvdagi mahsuloti yo‘q / o‘chirilgan. */
export type CollectionStatus = 'VISIBLE' | 'EMPTY' | 'OFF';

/**
 * Backend chegaralari: `banner.dto.ts` (`MaxLength`, `MAX_BANNERS`, `STOREFRONT_BANNER_LIMIT`, rasm 5 MB —
 * `admin-content.controller.ts`), `collection.dto.ts` (BE-136 [taklif]: 50 to‘plam, 50 mahsulot, saytda 10 × 12).
 */
export const SITE_CONTENT_LIMITS = {
  bannerTitle: 255,
  bannerLink: 1000,
  maxBanners: 100,
  storefrontBanners: 12,
  imageMb: 5,
  collectionTitle: 120,
  maxCollections: 50,
  collectionProducts: 50,
  storefrontCollections: 10,
  storefrontCollectionProducts: 12,
  /** `BANNER_SORT_ORDER_MAX` — `sort_order INTEGER`. */
  sortOrderMax: 2_147_483_647,
} as const;

export const BANNER_IMAGE_TYPES = ['image/jpeg', 'image/png', 'image/webp'] as const;
