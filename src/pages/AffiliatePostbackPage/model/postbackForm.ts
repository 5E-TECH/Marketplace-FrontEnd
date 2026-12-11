import type { AffiliateStream, StreamPatch } from '../../../features/affiliate/api/offersApi';
import { isPostbackUrlFormat } from '../../../features/affiliateIntegrations/lib/integrations';

/**
 * «Postback va piksellar» formasi (sotuvchi-postback-piksel): postback manzili va ikki piksel ID si. Sir va CAPI
 * tokeni formaga kirmaydi — ular alohida, darhol saqlanadi va qayta ko'rsatilmaydi.
 */
export interface PostbackForm {
  postbackUrl: string;
  metaPixelId: string;
  tiktokPixelId: string;
}

export const postbackFormOf = (stream: AffiliateStream): PostbackForm => ({
  postbackUrl: stream.postbackUrl ?? '',
  metaPixelId: stream.metaPixelId ?? '',
  tiktokPixelId: stream.tiktokPixelId ?? '',
});

/** Faqat o'zgargan maydonlar. Manzil o'chirilsa — `null` (bo'sh satrni backend `@IsUrl` rad etadi). */
export function postbackPatch(stream: AffiliateStream, form: PostbackForm): StreamPatch {
  const base = postbackFormOf(stream);
  const patch: StreamPatch = {};
  const url = form.postbackUrl.trim();
  if (url !== base.postbackUrl) patch.postbackUrl = url || null;
  if (form.metaPixelId.trim() !== base.metaPixelId) patch.metaPixelId = form.metaPixelId.trim();
  if (form.tiktokPixelId.trim() !== base.tiktokPixelId) patch.tiktokPixelId = form.tiktokPixelId.trim();
  return patch;
}

export interface PostbackFormErrors {
  /** Manzil formati (http/https). Ichki manzil (SSRF) bu yerda emas — uni backend rad etadi. */
  url: boolean;
  meta: boolean;
  tiktok: boolean;
}

/** Piksel formati backend bilan bir xil: Meta faqat raqam, TikTok lotin harf va raqam. */
export function postbackFormErrors(form: PostbackForm): PostbackFormErrors {
  const url = form.postbackUrl.trim();
  return {
    url: url !== '' && !isPostbackUrlFormat(url),
    meta: !/^\d*$/.test(form.metaPixelId.trim()),
    tiktok: !/^[A-Za-z0-9]*$/.test(form.tiktokPixelId.trim()),
  };
}

/**
 * Birinchi marta manzil saqlanganda sir ham yaratiladi (sotuvchi-postback-piksel 3: «birinchi saqlashda sir
 * yaratiladi»): sahifada siri yo'q va yangi manzil yozilmoqda.
 */
export function needsFirstSecret(stream: Pick<AffiliateStream, 'hasPostbackSecret'>, patch: StreamPatch): boolean {
  return !stream.hasPostbackSecret && typeof patch.postbackUrl === 'string' && patch.postbackUrl !== '';
}

/** Sahifa kartasidagi belgilar: Postback, Meta piksel, CAPI, TikTok — sozlanganmi. */
export function streamIntegrations(stream: AffiliateStream): { postback: boolean; meta: boolean; capi: boolean; tiktok: boolean } {
  return {
    postback: Boolean(stream.postbackUrl),
    meta: Boolean(stream.metaPixelId),
    capi: stream.hasCapiToken,
    tiktok: Boolean(stream.tiktokPixelId),
  };
}
