import type { components } from '../../../generated/api-types';

type Schemas = components['schemas'];

/**
 * Ommaviy xabar (BE-87, ADM-7): backend DTO lari to'g'ridan-to'g'ri — maydon nomlari kontrakt bilan bir xil
 * (`admin-notification.dto.ts`). Segment: faollik, kategoriya, sifat, ro'yxatdan o'tgan sana — VA bilan.
 */
export type SellerSegment = Schemas['SellerSegmentDto'];
export type SellerQuality = NonNullable<SellerSegment['quality']>;
export type BroadcastChannel = NonNullable<Schemas['BroadcastPreviewDto']['channels']>[number];
export type BroadcastInput = Schemas['BroadcastPreviewDto'];
export type BroadcastSendInput = Schemas['BroadcastSendDto'];
export type BroadcastPreview = Schemas['BroadcastPreviewResultDto'];
export type Broadcast = Schemas['BroadcastDto'];
export type BroadcastStatus = Broadcast['status'];
export type BroadcastsPage = Schemas['BroadcastsPageDto'];

/** Segment oynasidagi qiymatlar (matn ko'rinishida; bo'sh — shart yo'q). */
export interface SegmentForm {
  activeDays: string;
  categoryId: string;
  quality: SellerQuality | '';
  registeredFrom: string;
  registeredTo: string;
}

/** Yangi xabar qoralamasi — shu brauzerda saqlanadi (backendda qoralama yo'q). */
export interface BroadcastDraft {
  segment: SegmentForm;
  offerId: string;
  channels: BroadcastChannel[];
  title: string;
  body: string;
}
