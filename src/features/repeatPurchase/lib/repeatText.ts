import type { TranslationKey } from '../../../shared/i18n/translations';
import { isoDay } from '../../sellerFinance/lib/financeFormat';
import type { RepeatCampaignSegment, RepeatChannel } from '../model/repeatPurchaseTypes';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** Foiz soni: 3 → «3», 2.5 → «2,5» (uz/ru — vergul, en — nuqta), ko'pi bilan 2 xona. */
export function percentNumber(value: number, language: string): string {
  const text = Number.isInteger(value) ? String(value) : String(Number(value.toFixed(2)));
  return language === 'en' ? text : text.replace('.', ',');
}

export const percentText = (value: number, language: string) => `${percentNumber(value, language)}%`;

/** Segment qismlari: «Shu tovarni olganlar», «yetkazilgan 01.10.2026 — 31.12.2026», «14 kun buyurtmasiz». */
export function segmentParts(segment: RepeatCampaignSegment, categoryName: (id: string) => string | undefined, t: Translate): string[] {
  const parts: string[] = [];
  if (segment.source === 'CATEGORY' && segment.categoryId) {
    parts.push(t('rp.seg.category', { name: categoryName(segment.categoryId) ?? `#${segment.categoryId}` }));
  } else parts.push(t(`rp.seg.${segment.source}`));
  if (segment.deliveredFrom && segment.deliveredTo) parts.push(t('rp.seg.range', { from: isoDay(segment.deliveredFrom), to: isoDay(segment.deliveredTo) }));
  else if (segment.deliveredFrom) parts.push(t('rp.seg.from', { from: isoDay(segment.deliveredFrom) }));
  else if (segment.deliveredTo) parts.push(t('rp.seg.to', { to: isoDay(segment.deliveredTo) }));
  if (segment.idleDays) parts.push(t('rp.seg.idle', { days: segment.idleDays }));
  return parts;
}

export const segmentText = (segment: RepeatCampaignSegment, categoryName: (id: string) => string | undefined, t: Translate) =>
  segmentParts(segment, categoryName, t).join(' · ');

export const channelsText = (channels: readonly RepeatChannel[], t: Translate) => channels.map((channel) => t(`rp.channel.${channel}`)).join(', ');
