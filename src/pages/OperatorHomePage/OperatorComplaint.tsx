import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import type { Complaint } from '../../features/complaints/model/complaintTypes';
import { ComplaintDialog, type ComplaintSummaryRow } from '../../features/complaints/ui/ComplaintDialog';
import { clock } from '../../features/operator/lib/leadFormat';
import type { LeadCard } from '../../features/operator/model/operatorTypes';
import type { LeadCallModel } from '../../features/operator/model/useLeadCall';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { leadNumber } from '../../shared/lib/leadNumber';
import { shortPersonName } from '../../shared/lib/personName';

interface OperatorComplaintProps {
  card: LeadCard;
  /** Joriy qo'ng'iroq (telefoniya yoqilgan bo'lsa) — «Qo'ng'iroq yozuvi» qatori shu urinish. */
  call: LeadCallModel | null;
  onClose: () => void;
  onSent: (complaint: Complaint) => void;
}

/**
 * Operator lid kartasidagi «Mijoz shikoyati» (operator-shikoyat): lid, manba, qo'ng'iroq va yuboruvchi — «Shikoyatga
 * o'zi qo'shiladi» blokida. Backend yozuvni shikoyatga biriktirmaydi: yozuv lid kartasidagi urinishda qoladi (taklif).
 */
export function OperatorComplaint({ card, call, onClose, onSent }: OperatorComplaintProps) {
  const { t } = useTranslation();
  const me = useCurrentUserQuery().data;
  const liveAt = call?.call?.requestedAt ?? null;
  const last = card.attempts.at(-1);
  const attempt = liveAt ? { n: card.attempts.length + 1, at: liveAt } : last ? { n: card.attempts.length, at: last.at } : null;
  const source = card.source;
  const summary: ComplaintSummaryRow[] = [
    { label: t('cmp.sum.lead'), value: t('cmp.sum.leadValue', { lead: leadNumber(card.id), name: card.customerName, time: clock(card.createdAt) }) },
    {
      label: t('cmp.sum.source'),
      value: t(`cmp.sum.${source}`),
      note: source === 'SITE' ? undefined : t(`cmp.sum.${source}.note`),
    },
    attempt
      ? { label: t('cmp.sum.call'), value: t('cmp.sum.callValue', { n: attempt.n, time: clock(attempt.at) }), note: t('cmp.sum.callNote') }
      : { label: t('cmp.sum.call'), value: t('cmp.sum.callNone') },
    { label: t('cmp.sum.by'), value: me ? shortPersonName(me.name) : '—' },
  ];
  return (
    <ComplaintDialog
      target={{ leadId: card.id }}
      subtitle={t('cmp.dlg.subtitle', { name: card.customerName, lead: leadNumber(card.id), product: card.product.name })}
      summary={summary}
      blocked={source === 'SITE' ? t('cmp.dlg.noSeller') : null}
      onClose={onClose}
      onSent={onSent}
    />
  );
}
