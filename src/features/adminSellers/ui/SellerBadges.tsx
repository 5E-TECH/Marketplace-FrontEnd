import { Ban, CircleCheck, CirclePause, Clock3, Lock, PackageX, TriangleAlert, type LucideIcon } from 'lucide-react';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import type { SellerSelfEmployed, SellerStatus, SellerStream } from '../model/sellerTypes';

export const STATUS_VIEW: Record<SellerStatus, { tone: BadgeTone; icon: LucideIcon; key: TranslationKey; step: TranslationKey; dot: 'success' | 'warning' | 'danger' }> = {
  ACTIVE: { tone: 'success', icon: CircleCheck, key: 'sel.status.ACTIVE', step: 'sel.count.ACTIVE', dot: 'success' },
  WARNING: { tone: 'warning', icon: TriangleAlert, key: 'sel.status.WARNING', step: 'sel.count.WARNING', dot: 'warning' },
  HOLD: { tone: 'warning', icon: Lock, key: 'sel.status.HOLD', step: 'sel.count.HOLD', dot: 'warning' },
  BLOCKED: { tone: 'danger', icon: Ban, key: 'sel.status.BLOCKED', step: 'sel.count.BLOCKED', dot: 'danger' },
};

export function SellerStatusBadge({ status }: { status: SellerStatus }) {
  const { t } = useTranslation();
  const view = STATUS_VIEW[status];
  return <Badge tone={view.tone} icon={view.icon} testId="seller-status">{t(view.key)}</Badge>;
}

/** «kiritilmagan», «tekshiruvda», «rad etilgan» — tasdiqlanmaganlik sababi. */
export const SE_SUB: Record<SellerSelfEmployed['status'], TranslationKey | null> = {
  VERIFIED: null,
  NONE: 'sel.se.NONE',
  PENDING: 'sel.se.PENDING',
  REJECTED: 'sel.se.REJECTED',
  REVOKED: 'sel.se.REVOKED',
};

/** JShShIR: «Tasdiqlangan» yoki «Tasdiqlanmagan»; `full` — sarlavhada «JShShIR tasdiqlangan». `null` — ma'lumot olinmadi. */
export function SelfEmployedBadge({ value, full = false }: { value: SellerSelfEmployed | null; full?: boolean }) {
  const { t } = useTranslation();
  if (!value) return <span aria-label={t('sel.se.unknown')}>—</span>;
  const verified = value.status === 'VERIFIED';
  return (
    <Badge tone={verified ? 'success' : 'warning'} icon={verified ? CircleCheck : Clock3} testId="seller-se">
      {t(full ? (verified ? 'sel.se.fullVerified' : 'sel.se.fullNot') : (verified ? 'sel.se.verified' : 'sel.se.not'))}
    </Badge>
  );
}

/** Sahifa holati: «Faol», «To‘xtatilgan» yoki «Qoldiq 0» (offer qoldig'i tugagan — landing buyurtma olmaydi). */
export function StreamStatusBadge({ stream }: { stream: Pick<SellerStream, 'status' | 'outOfStock'> }) {
  const { t } = useTranslation();
  if (stream.status === 'STOPPED') return <Badge tone="neutral" icon={CirclePause} testId="stream-status">{t('sel.stream.STOPPED')}</Badge>;
  if (stream.outOfStock) return <Badge tone="warning" icon={PackageX} testId="stream-status">{t('sel.stream.NO_STOCK')}</Badge>;
  return <Badge tone="success" icon={CircleCheck} testId="stream-status">{t('sel.stream.ACTIVE')}</Badge>;
}
