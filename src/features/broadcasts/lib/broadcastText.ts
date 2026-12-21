import type { TranslationKey } from '../../../shared/i18n/translations';
import { isoToDots } from '../../../shared/ui/DateInput/dateInput';
import type { Broadcast, BroadcastChannel, SellerSegment } from '../model/broadcastTypes';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/**
 * Segment matni (tarix qatori, tasdiq oynasi, «Kimga»): «oxirgi 7 kunda lidi bor · «Elektronika» kategoriyasi ·
 * sifati: Yaxshi · 01.11.2026–18.12.2026 ro‘yxatdan o‘tgan». Bo'sh segment — «Barcha sotuvchilar».
 * Kategoriya nomi topilmasa — `#id`.
 */
export function segmentParts(segment: SellerSegment, categoryName: (id: string) => string | undefined, t: Translate): string[] {
  const parts: string[] = [];
  if (segment.activeDays !== undefined) parts.push(t('bc.sum.active', { count: segment.activeDays }));
  if (segment.categoryId) parts.push(t('bc.sum.category', { name: categoryName(segment.categoryId) ?? `#${segment.categoryId}` }));
  if (segment.quality) parts.push(t('bc.sum.quality', { quality: t(`bc.quality.${segment.quality}`) }));
  const from = segment.registeredFrom ? isoToDots(segment.registeredFrom) : null;
  const to = segment.registeredTo ? isoToDots(segment.registeredTo) : null;
  if (from && to) parts.push(t('bc.sum.range', { from, to }));
  else if (from) parts.push(t('bc.sum.from', { date: from }));
  else if (to) parts.push(t('bc.sum.to', { date: to }));
  return parts;
}

export function segmentText(segment: SellerSegment, categoryName: (id: string) => string | undefined, t: Translate): string {
  const parts = segmentParts(segment, categoryName, t);
  return parts.length ? parts.join(' · ') : t('bc.sum.all');
}

/** Tarixdagi xabar auditoriyasi: BE-87 segmenti yoki eski (segmentsiz) xabar — «Eski xabar: hamma foydalanuvchilar». */
export function audienceText(broadcast: Pick<Broadcast, 'segment' | 'audience'>, categoryName: (id: string) => string | undefined, t: Translate): string {
  if (broadcast.segment) return segmentText(broadcast.segment, categoryName, t);
  return t(`bc.sum.legacy.${broadcast.audience}`);
}

/** «Kabinet, SMS» — kabinet xabari doim birinchi. */
export function channelsText(channels: readonly BroadcastChannel[], t: Translate): string {
  return [t('bc.channel.cabinet'), ...channels.map((channel) => t(`bc.channel.${channel}`))].join(', ');
}
