import { useQueryClient } from '@tanstack/react-query';
import { App, Button } from 'antd';
import { useState } from 'react';
import { getApiErrorMessage, isSessionEnded } from '../../../../shared/api/apiError';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../../shared/lib/leadNumber';
import { shortOptionalName } from '../../../../shared/lib/personName';
import { tashkentClock } from '../../../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../../../shared/lib/useMediaQuery';
import { statusKey } from '../../../../shared/ui/StatusBadge/statusConfig';
import { getAdminLead } from '../../../adminLeads/api/adminLeadsApi';
import { adminLeadKeys } from '../../../adminLeads/api/adminLeadsQueries';
import { useTransferLeadMutation } from '../../api/supervisorQueries';
import { transferErrorKind, type TransferErrorKind } from '../../lib/redList';
import type { QueueOperator } from '../../model/supervisorTypes';
import type { TransferLeadView } from '../../model/transferView';

/** O'tkazish xatosi — panel/oynadagi qizil ogohlantirish (nazoratchi-qizil.holatlar 4). */
export interface TransferFailure {
  kind: Exclude<TransferErrorKind, 'NETWORK'>;
  leadId: string;
  operatorName: string;
  max: number;
  /** LEAD_NOT_TRANSFERABLE: lid kartasining oxirgi natijasi («14:37, Dilnoza R. — Tasdiqlandi»). */
  detail: { time: string; name: string; status: string } | null;
  message: string;
}

const OPEN_STATUSES: readonly string[] = ['NEW', 'BOOKED', 'CALLBACK'];

/** Xato matni (sarlavha va izoh) — dizayndagi kodga mos matn, operatorga yozilgan apiError matni emas. */
export function useFailureText(failure: TransferFailure | null): { title: string; text: string } | null {
  const { t } = useTranslation();
  if (!failure) return null;
  const name = failure.operatorName;
  switch (failure.kind) {
    case 'OPERATOR_ON_BREAK':
    case 'OPERATOR_OFFLINE':
      return { title: t(`rl.err.${failure.kind}`, { name }), text: t(`rl.err.${failure.kind}Text`) };
    case 'BOOKING_LIMIT_REACHED':
      return { title: t('rl.err.BOOKING_LIMIT_REACHED', { name, max: failure.max }), text: t('rl.err.BOOKING_LIMIT_REACHEDText', { max: failure.max }) };
    case 'LEAD_NOT_TRANSFERABLE':
      return {
        title: t('rl.err.LEAD_NOT_TRANSFERABLE', { id: leadNumber(failure.leadId) }),
        text: failure.detail ? t('rl.err.LEAD_NOT_TRANSFERABLEText', failure.detail) : t('rl.err.LEAD_NOT_TRANSFERABLEPlain'),
      };
    default:
      return { title: t('rl.err.OTHER'), text: failure.message };
  }
}

interface Options {
  /** Navbat sahifasidan: toastda bronlar emas, navbat soni. */
  context: 'page' | 'queue';
  queueSize: number | null;
  /** Server qabul qildi — ro'yxat qayta so'ralishidan oldin. */
  onMoved?: (leadId: string) => void;
  onDone?: (leadId: string) => void;
}

/**
 * Bitta lidni o'tkazish (BE-35): muvaffaqiyat — toast, aloqa uzilsa — «Qayta urinish» toasti, 409 — panelda xato.
 * Har holatda qizil ro'yxat, operatorlar va «Bugun o'tkazilgan» darhol qayta so'raladi (mutation `onSettled`).
 */
export function useLeadTransfer({ context, queueSize, onMoved, onDone }: Options) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const client = useQueryClient();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const mutation = useTransferLeadMutation(onMoved);
  const [failure, setFailure] = useState<TransferFailure | null>(null);
  const placement = phone ? 'top' : 'topRight';

  // Lidga natija kiritilgan: kim va qachon — lid kartasining oxirgi yozuvidan.
  // Kesh so'rovi emas: «o'zgarish» qatori shu kartani kuzatib, yopilganda umumiy so'rovni bekor qiladi.
  const loadDetail = async (leadId: string) => {
    try {
      const card = await getAdminLead(leadId).catch(() => getAdminLead(leadId));
      client.setQueryData(adminLeadKeys.card(leadId), card);
      const entry = [...card.history].reverse().find((item) => !OPEN_STATUSES.includes(item.toStatus));
      if (!entry) return;
      const detail = { time: tashkentClock(Date.parse(entry.at)), name: shortOptionalName(entry.actor) || '—', status: t(statusKey('lead', entry.toStatus)) };
      setFailure((current) => (current?.leadId === leadId && current.kind === 'LEAD_NOT_TRANSFERABLE' ? { ...current, detail } : current));
    } catch {
      // Karta ochilmasa — umumiy matn qoladi.
    }
  };

  const submit = (lead: TransferLeadView, operator: QueueOperator, reason: string) => {
    if (mutation.isPending) return;
    setFailure(null);
    mutation.mutate({ id: lead.id, operatorId: operator.operatorId, reason: reason.trim() || undefined }, {
      onSuccess: () => {
        const bookings = operator.activeBookings + (lead.takesBooking ? 1 : 0);
        const queue = Math.max(0, (queueSize ?? 0) - (lead.queuePosition !== null ? 1 : 0));
        const params = { id: leadNumber(lead.id), name: operator.name, bookings, max: operator.maxBookings, queue };
        notification.success({
          key: `rl-transfer-${lead.id}`,
          title: t('rl.toast.one', params),
          description: t(context === 'queue' ? 'rl.toast.oneTextQueue' : phone ? 'rl.toast.oneTextPhone' : 'rl.toast.oneText', params),
          placement,
          duration: 5,
        });
        onDone?.(lead.id);
      },
      onError: (error) => {
        if (isSessionEnded(error)) return;
        const kind = transferErrorKind(error);
        if (kind === 'NETWORK') {
          const key = `rl-transfer-failed-${lead.id}`;
          notification.error({
            key,
            title: t('rl.toast.network'),
            description: t('rl.toast.networkText'),
            placement,
            duration: 0,
            actions: (
              <Button type="link" size="small" onClick={() => { notification.destroy(key); submit(lead, operator, reason); }}>
                {t('rl.toast.retry')}
              </Button>
            ),
          });
          return;
        }
        setFailure({ kind, leadId: lead.id, operatorName: operator.name, max: operator.maxBookings, detail: null, message: getApiErrorMessage(error) });
        if (kind === 'LEAD_NOT_TRANSFERABLE') void loadDetail(lead.id);
      },
    });
  };

  return { submit, pending: mutation.isPending, failure, clearFailure: () => setFailure(null) };
}
