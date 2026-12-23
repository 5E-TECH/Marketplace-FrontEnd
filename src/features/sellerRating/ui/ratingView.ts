import { Ban, CircleCheck, CircleDashed, Lock, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { TranslationKey } from '../../../shared/i18n/translations';
import type { BadgeTone } from '../../../shared/ui/Badge/Badge';
import type { RatingLevel, RatingSanction } from '../model/ratingTypes';

/** Reyting belgisi: «Me’yorda» (yashil), «Past» (qizil), «Hisoblanmagan» (kulrang) — so'z doim yoziladi. */
export const LEVEL_VIEW: Record<RatingLevel, { tone: BadgeTone; icon: LucideIcon; key: TranslationKey }> = {
  OK: { tone: 'success', icon: CircleCheck, key: 'srt.level.OK' },
  LOW: { tone: 'danger', icon: TriangleAlert, key: 'srt.level.LOW' },
  NOT_RATED: { tone: 'neutral', icon: CircleDashed, key: 'srt.level.NOT_RATED' },
};

/** Ta'sir belgisi — admin «Sotuvchilar» holatlari bilan bir xil rang va ikonka. */
export const SANCTION_VIEW: Record<RatingSanction, { tone: BadgeTone; icon: LucideIcon; key: TranslationKey }> = {
  WARNING: { tone: 'warning', icon: TriangleAlert, key: 'srt.sanction.WARNING' },
  HOLD: { tone: 'warning', icon: Lock, key: 'srt.sanction.HOLD' },
  BLOCKED: { tone: 'danger', icon: Ban, key: 'srt.sanction.BLOCKED' },
};
