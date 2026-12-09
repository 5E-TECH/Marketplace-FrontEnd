import { App } from 'antd';
import axios from 'axios';
import { useState } from 'react';
import { useCancelHoldMutation, useDecideMutation } from '../../../features/adminFraud/api/fraudQueries';
import type { FeeHold } from '../../../features/adminFraud/model/fraudTypes';
import { getApiErrorCode, getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { holdLead, sellerName } from './feeText';

export type FeeDialogKind = 'release' | 'cancel';

export interface FeeAlert {
  leadId: string;
  text: string;
}

/**
 * Qo'yib yuborish — mavjud `POST /admin/fraud/incidents/{incidentId}/decision {action: RELEASE_FEE}` (haqni ushlagan
 * hodisa); bekor qilish — taklif `POST /admin/fraud/fee-holds/{leadId}/cancel`. Xato tafsilot kartasida (`role=alert`).
 */
export function useFeeDecision(phone: boolean, fromActions: boolean) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const decide = useDecideMutation();
  const cancelMutation = useCancelHoldMutation();
  const [dialog, setDialog] = useState<{ kind: FeeDialogKind; hold: FeeHold } | null>(null);
  const [alert, setAlert] = useState<FeeAlert | null>(null);
  const placement = phone ? 'top' as const : 'bottomRight' as const;

  const open = (kind: FeeDialogKind, hold: FeeHold) => {
    setAlert(null);
    setDialog({ kind, hold });
  };

  const release = (hold: FeeHold, reason: string) => {
    if (!hold.incidentId) return;
    decide.mutate({ id: hold.incidentId, action: 'RELEASE_FEE', reason }, {
      onSuccess: (result) => {
        setDialog(null);
        const closed = result.status !== 'OPEN';
        notification.success({
          title: t('fh.toast.released', { lead: holdLead(hold) }),
          description: closed ? t('fh.toast.releasedText', { name: sellerName(hold) }) : t('fh.toast.releasedOpen'),
          placement,
          duration: 5,
        });
      },
      onError: (error) => {
        setDialog(null);
        const code = getApiErrorCode(error);
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        const text = code === 'FRAUD_INCIDENT_CLOSED' || status === 409
          ? t('fh.error.closed')
          : code === 'FRAUD_ACTION_NOT_APPLICABLE' ? t('fh.error.notApplicable') : `${t('fh.error.failed')} ${getApiErrorMessage(error)}`;
        setAlert({ leadId: hold.leadId, text });
      },
    });
  };

  const cancel = (hold: FeeHold, reason: string) => {
    cancelMutation.mutate({ leadId: hold.leadId, reason }, {
      onSuccess: () => {
        setDialog(null);
        notification.success({ title: t('fh.toast.cancelled', { lead: holdLead(hold) }), description: t('fh.toast.cancelledText'), placement, duration: 5 });
      },
      onError: (error) => {
        setDialog(null);
        const status = axios.isAxiosError(error) ? error.response?.status : undefined;
        // Taklif endpointi hali yo'q (ro'yxat ham choralardan yig'ilgan) — haq faqat bloklash bilan bekor bo'ladi.
        const text = status === 404 && fromActions ? t('fh.error.cancelMissing') : `${t('fh.error.failed')} ${getApiErrorMessage(error)}`;
        setAlert({ leadId: hold.leadId, text });
      },
    });
  };

  return {
    dialog,
    open,
    close: () => setDialog(null),
    release,
    cancel,
    saving: decide.isPending || cancelMutation.isPending,
    alert,
  };
}

export type FeeDecision = ReturnType<typeof useFeeDecision>;
