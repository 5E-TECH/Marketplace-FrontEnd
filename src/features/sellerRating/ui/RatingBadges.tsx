import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import type { RatingLevel, RatingSanction } from '../model/ratingTypes';
import { LEVEL_VIEW, SANCTION_VIEW } from './ratingView';

export function RatingLevelBadge({ level }: { level: RatingLevel }) {
  const { t } = useTranslation();
  const view = LEVEL_VIEW[level];
  return <Badge tone={view.tone} icon={view.icon} testId="rating-level">{t(view.key)}</Badge>;
}

export function RatingSanctionBadge({ sanction }: { sanction: RatingSanction | null }) {
  const { t } = useTranslation();
  if (!sanction) return <span style={{ color: 'var(--color-text-secondary)' }} data-testid="rating-sanction">{t('srt.sanction.NONE')}</span>;
  const view = SANCTION_VIEW[sanction];
  return <Badge tone={view.tone} icon={view.icon} testId="rating-sanction">{t(view.key)}</Badge>;
}
