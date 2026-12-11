import { CircleCheck, CircleMinus, CircleX, Clock } from 'lucide-react';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { deliveryView } from '../lib/integrations';
import type { DeliveryView, JournalRow } from '../model/integrationTypes';

const VIEW: Record<DeliveryView, { tone: BadgeTone; icon: typeof CircleCheck; label: TranslationKey }> = {
  SENT: { tone: 'success', icon: CircleCheck, label: 'pb.status.SENT' },
  PENDING: { tone: 'warning', icon: Clock, label: 'pb.status.PENDING' },
  FAILED: { tone: 'danger', icon: CircleX, label: 'pb.status.FAILED' },
  SKIPPED: { tone: 'neutral', icon: CircleMinus, label: 'pb.status.SKIPPED' },
};

/** Holat belgisi (komponentlar-E §2): Yuborildi, Navbatda, Xato, O‘tkazib yuborildi — postback va CAPI uchun bir xil. */
export function DeliveryBadge({ row, view }: { row?: Pick<JournalRow, 'status' | 'attempts'>; view?: DeliveryView }) {
  const { t } = useTranslation();
  const value = view ?? (row ? deliveryView(row) : 'PENDING');
  const meta = VIEW[value];
  return <Badge tone={meta.tone} icon={meta.icon} testId={`delivery-${value}`}>{t(meta.label)}</Badge>;
}
