import { App } from 'antd';
import { CircleCheck, CircleX, Clock, RotateCcw } from 'lucide-react';
import { useDeliveryDetailQuery, useRetryPostbackMutation } from '../../../features/affiliateIntegrations/api/integrationsQueries';
import type { JournalRow } from '../../../features/affiliateIntegrations/model/integrationTypes';
import { DeliveryDetails } from '../../../features/affiliateIntegrations/ui/DeliveryDetails';
import { deliverySubtitle, eventLabelKey } from '../../../features/affiliateIntegrations/ui/deliveryText';
import { getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';

/**
 * «So‘rov va javob» (sotuvchi-yuborish-jurnali 1, 4): qator tafsiloti. Xato postbackda «Qayta yuborish» [taklif §3] —
 * backend qo'shmaguncha bosilsa tushunarli xabar chiqadi.
 */
export function DeliveryDialog({ row, phone, onClose }: { row: JournalRow; phone: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const detail = useDeliveryDetailQuery(row.kind, row.id);
  const retry = useRetryPostbackMutation();
  const lead = row.event === 'test' ? t('pb.recent.manual') : row.leadId ? leadNumber(row.leadId) : '—';
  const canRetry = row.kind === 'postback' && row.status === 'FAILED' && row.event !== 'test';
  const placement = phone ? 'top' : 'bottomRight';

  const resend = () => retry.mutate(row.id, {
    onSuccess: () => {
      notification.success({ title: t('pb.retryToast.title'), description: t('pb.retryToast.text', { lead, event: t(eventLabelKey(row.event)) }), placement });
      onClose();
    },
    onError: (error) => {
      const status = getApiErrorStatus(error);
      notification.error({ title: t('pb.retryToast.failed'), description: status === 404 || status === 405 ? t('pb.retryToast.unavailable') : getApiErrorMessage(error), placement });
    },
  });

  return (
    <Dialog
      open
      title={`${t(eventLabelKey(row.event))} · ${lead}`}
      description={deliverySubtitle(t, row)}
      icon={row.status === 'SENT' ? <CircleCheck /> : row.status === 'PENDING' ? <Clock /> : <CircleX />}
      tone={row.status === 'SENT' ? 'success' : row.status === 'PENDING' ? 'warning' : 'danger'}
      width={560}
      onClose={onClose}
      testId="delivery-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose}>{t('pb.close')}</DialogCancel>
          {canRetry ? (
            <DialogPrimary shortcut={false} icon={<RotateCcw />} saving={retry.isPending} savingLabel={t('pb.saving')} onClick={resend}>{t('pb.detail.retry')}</DialogPrimary>
          ) : null}
        </>
      )}
    >
      <DeliveryDetails row={row} detail={detail.data ?? null} detailState={detail.isPending ? 'loading' : detail.data ? 'ready' : 'missing'} />
    </Dialog>
  );
}
