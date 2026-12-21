import { CircleCheck, CircleSlash, CircleX, Clock } from 'lucide-react';
import type { ReceiptStatus } from '../../../features/financeReceipts/model/receiptTypes';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import type { Translate } from './receiptText';

const BADGE: Record<ReceiptStatus, { tone: BadgeTone; icon: typeof Clock }> = {
  ISSUED: { tone: 'success', icon: CircleCheck },
  PENDING: { tone: 'warning', icon: Clock },
  ERROR: { tone: 'danger', icon: CircleX },
  AMOUNT_MISMATCH: { tone: 'danger', icon: CircleX },
  NO_RECEIPT: { tone: 'danger', icon: CircleSlash },
};

/** Holat belgisi (moliya-cheklar): Chiqarildi — yashil, Elchi’dan kutilmoqda — sariq, xato, summa farqi va chek yo'q — qizil. */
export function ReceiptBadge({ status, t }: { status: ReceiptStatus; t: Translate }) {
  return <Badge tone={BADGE[status].tone} icon={BADGE[status].icon}>{t(`fck.status.${status}`)}</Badge>;
}
