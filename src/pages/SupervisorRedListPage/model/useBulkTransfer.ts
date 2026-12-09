import { App } from 'antd';
import { useRef, useState } from 'react';
import { transferLead } from '../../../features/adminLeads/api/adminLeadsApi';
import { useRefreshAfterTransfer } from '../../../features/supervisor/api/supervisorQueries';
import { transferErrorKind, type TransferErrorKind } from '../../../features/supervisor/lib/redList';
import type { QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import type { TransferLeadView } from '../../../features/supervisor/model/transferView';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';

export type BulkItemState = 'pending' | 'sending' | 'done' | 'failed';

export interface BulkItem {
  lead: TransferLeadView;
  state: BulkItemState;
  /** O'tkazilgandan keyingi bronlar («bron 3/5»). */
  bookings: number | null;
  kind: TransferErrorKind | null;
}

export interface BulkRun {
  operator: QueueOperator;
  items: BulkItem[];
  startedAt: number;
  finished: boolean;
  /** Oyna ochiqmi: yopilsa ham yuborish davom etadi, natija toastda. */
  open: boolean;
}

interface Options {
  queueSize: number | null;
  /** Har muvaffaqiyatli o'tkazish (o'zgarish qatorida «ro‘yxatdan chiqdi» deb aytilmaydi). */
  onMoved: (leadId: string) => void;
  /** Tugadi: o'tkazilmaganlar tanlovda qoladi. */
  onFinished: (failed: string[]) => void;
}

/**
 * Bir nechta lidni bitta operatorga birin-ketin o'tkazish (nazoratchi-qizil.holatlar 1): backendda ommaviy endpoint
 * yo'q — har lid alohida `POST /supervisor/leads/{id}/transfer`, xato bo'lsa keyingisiga o'tiladi.
 */
export function useBulkTransfer({ queueSize, onMoved, onFinished }: Options) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const refresh = useRefreshAfterTransfer();
  const [run, setRun] = useState<BulkRun | null>(null);
  const current = useRef<BulkRun | null>(null);

  const publish = (next: BulkRun | null) => {
    current.current = next;
    setRun(next);
  };
  const patchItem = (index: number, patch: Partial<BulkItem>) => {
    const value = current.current;
    if (!value) return;
    publish({ ...value, items: value.items.map((item, at) => (at === index ? { ...item, ...patch } : item)) });
  };

  const start = async (leads: readonly TransferLeadView[], operator: QueueOperator, reason: string) => {
    if (current.current && !current.current.finished) return;
    publish({ operator, items: leads.map((lead) => ({ lead, state: 'pending', bookings: null, kind: null })), startedAt: Date.now(), finished: false, open: true });
    let bookings = operator.activeBookings;
    for (const [index, lead] of leads.entries()) {
      patchItem(index, { state: 'sending' });
      try {
        await transferLead({ id: lead.id, operatorId: operator.operatorId, reason: reason.trim() || undefined });
        bookings += lead.takesBooking ? 1 : 0;
        patchItem(index, { state: 'done', bookings });
        onMoved(lead.id);
      } catch (error) {
        patchItem(index, { state: 'failed', kind: transferErrorKind(error) });
      }
      void refresh();
    }

    const final = current.current;
    if (!final) return;
    const done = final.items.filter((item) => item.state === 'done');
    const failed = final.items.filter((item) => item.state === 'failed');
    const placement = phone ? 'top' : 'topRight';
    onFinished(failed.map((item) => item.lead.id));
    if (!failed.length) {
      const queue = Math.max(0, (queueSize ?? 0) - done.filter((item) => item.lead.queuePosition !== null).length);
      notification.success({
        title: t('rl.toast.many', { count: done.length, name: operator.name }),
        description: t('rl.toast.manyText', { ids: done.map((item) => leadNumber(item.lead.id)).join(', '), bookings, max: operator.maxBookings, queue }),
        placement,
        duration: 5,
      });
      publish(null);
      return;
    }
    if (final.open) {
      publish({ ...final, finished: true });
      return;
    }
    // Oyna yopilgan — natija toastda.
    notification.warning({
      title: t('rl.toast.partial', { ok: done.length, failed: failed.length }),
      description: t('rl.res.left', { ids: failed.map((item) => leadNumber(item.lead.id)).join(', ') }),
      placement,
      duration: 8,
    });
    publish(null);
  };

  const close = () => {
    const value = current.current;
    if (!value) return;
    publish(value.finished ? null : { ...value, open: false });
  };

  return { run, start, close, busy: Boolean(run && !run.finished) };
}
