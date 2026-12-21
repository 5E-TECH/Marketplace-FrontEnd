import { CircleCheck, CircleDot, Eye, type LucideIcon } from 'lucide-react';
import { relativeDayClock } from '../../adminFraud/lib/fraudTime';
import type { TranslationKey } from '../../../shared/i18n/translations';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import type { BadgeTone } from '../../../shared/ui/Badge/Badge';
import { parseComplaintText } from '../lib/complaintRules';
import type { Complaint, ComplaintStatus } from '../model/complaintTypes';

type T = ReturnType<typeof useTranslation>['t'];

/** Holat belgisi: yangi — sariq, ko'rilmoqda — ko'k, hal qilindi — yashil. */
export const STATUS_META: Record<ComplaintStatus, { tone: BadgeTone; icon: LucideIcon }> = {
  NEW: { tone: 'warning', icon: CircleDot },
  IN_REVIEW: { tone: 'info', icon: Eye },
  CLOSED: { tone: 'success', icon: CircleCheck },
};

const FIRST_LINE_MAX = 80;

/** Ro'yxat sarlavhasi: oynadan yozilgan — sabab nomi; erkin matn — birinchi qator (qisqartirilgan). */
export function complaintTitle(complaint: Pick<Complaint, 'text'>, t: T): string {
  const parsed = parseComplaintText(complaint.text);
  if (parsed.reason) return t(`cmp.reason.${parsed.reason}` as TranslationKey);
  const first = complaint.text.split('\n')[0]?.trim() ?? '';
  return first.length > FIRST_LINE_MAX ? `${first.slice(0, FIRST_LINE_MAX - 1)}…` : first || t('cmp.list.text');
}

/** «bugun, 14:38» yoki «13.01, 18:00» (Toshkent). */
export function complaintTime(value: string | null | undefined, t: T, now = Date.now()): string {
  return relativeDayClock(value, (time) => t('cmp.today', { time }), now);
}
