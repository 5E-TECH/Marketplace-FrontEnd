import { App } from 'antd';
import axios from 'axios';
import { useState } from 'react';
import {
  useApproveWithdrawalMutation,
  useBulkApproveMutation,
  useMarkFailedMutation,
  useMarkPaidMutation,
  usePayoutResultMutation,
  useRejectWithdrawalMutation,
} from '../../../features/financeWithdrawals/api/withdrawalQueries';
import { money, needsTwo, payDeadline, sum } from '../../../features/financeWithdrawals/lib/withdrawalView';
import type { PayoutResult, Withdrawal } from '../../../features/financeWithdrawals/model/withdrawalTypes';
import { getApiErrorMessage, isTimeoutError } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import type { WithdrawalEnv } from './useWithdrawalEnv';
import { dayClock } from '../../../features/financeWithdrawals/lib/withdrawalText';

export type DialogState =
  | { kind: 'approve' | 'reject' | 'paid' | 'failed' | 'result'; item: Withdrawal }
  | { kind: 'bulk'; items: Withdrawal[] }
  | null;

/** Aloqa uzilgan yoki server yiqilgan — «so‘rov holati o‘zgarmadi»; 4xx — server matni (409, 400). */
function isNetwork(error: unknown): boolean {
  if (isTimeoutError(error)) return true;
  if (!axios.isAxiosError(error)) return false;
  return !error.response || error.response.status >= 500;
}

/**
 * So'rov qarorlari: tasdiq (bitta, birinchi yoki ikkinchi), ommaviy tasdiq, rad, «To‘landi», «To‘lov o‘tmadi»
 * (taklif) va kartaga yuborilgan so'rov natijasi. Oyna javobdan keyin yopiladi; natija toastda (o'ng pastda,
 * telefonda tepada). Xatolar ham toastda: 409 «siz tasdiqlagansiz», 400 «JShShIR tasdiqlanmagan» — server matni.
 */
export function useWithdrawalDecision(env: WithdrawalEnv, phone: boolean, onBulkDone?: () => void) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const approveMutation = useApproveWithdrawalMutation();
  const bulkMutation = useBulkApproveMutation();
  const rejectMutation = useRejectWithdrawalMutation();
  const paidMutation = useMarkPaidMutation();
  const failedMutation = useMarkFailedMutation();
  const resultMutation = usePayoutResultMutation();
  const [dialog, setDialog] = useState<DialogState>(null);
  const placement = phone ? 'top' as const : 'bottomRight' as const;

  const fail = (title: string, error: unknown) => {
    setDialog(null);
    notification.error({ title, description: isNetwork(error) ? t('mwd.toast.network') : getApiErrorMessage(error), placement, duration: 6 });
  };
  const done = (title: string, description: string) => {
    setDialog(null);
    notification.success({ title, description, placement, duration: 5 });
  };

  const approve = (item: Withdrawal) => {
    const name = env.shortName(item);
    approveMutation.mutate(String(item.id), {
      onSuccess: (result) => {
        const amount = money(item.amount);
        if (result.status !== 'APPROVED') done(t('mwd.toast.first', { name }), t('mwd.toast.firstText', { amount }));
        else if (needsTwo(item)) done(t('mwd.toast.second', { name }), t('mwd.toast.secondText', { amount, deadline: dayClock(payDeadline(item)) }));
        else done(t('mwd.toast.approved', { name }), t('mwd.toast.approvedText', { amount }));
      },
      onError: (error) => fail(t('mwd.toast.approveError'), error),
    });
  };

  const bulk = (items: readonly Withdrawal[]) => {
    bulkMutation.mutate(items.map((item) => String(item.id)), {
      onSuccess: (results) => {
        onBulkDone?.();
        const ok = items.filter((item) => results.some((result) => result.id === String(item.id) && result.ok));
        const failed = results.filter((result) => !result.ok);
        if (!failed.length) {
          done(t('mwd.toast.bulk', { count: ok.length }), t('mwd.toast.bulkText', { amount: money(sum(ok, (item) => item.amount)) }));
          return;
        }
        setDialog(null);
        const names = failed.map((result) => {
          const item = items.find((row) => String(row.id) === result.id);
          return `${item ? env.shortName(item) : result.id}: ${result.ok ? '' : isNetwork(result.error) ? t('mwd.toast.network') : getApiErrorMessage(result.error)}`;
        });
        notification.warning({ title: t('mwd.toast.bulkPartial', { ok: ok.length, failed: failed.length }), description: names.join(' '), placement, duration: 8 });
      },
      onError: (error) => fail(t('mwd.toast.approveError'), error),
    });
  };

  const reject = (item: Withdrawal, reason: string) => {
    rejectMutation.mutate({ id: String(item.id), reason }, {
      onSuccess: () => done(t('mwd.toast.rejected', { name: env.shortName(item) }), t('mwd.toast.rejectedText', { amount: money(item.amount) })),
      onError: (error) => fail(t('mwd.toast.rejectError'), error),
    });
  };

  const paid = (item: Withdrawal) => {
    paidMutation.mutate(String(item.id), {
      onSuccess: () => done(t('mwd.toast.paid', { name: env.shortName(item) }), t('mwd.toast.paidText', { amount: money(item.netAmount) })),
      onError: (error) => fail(t('mwd.toast.paidError'), error),
    });
  };

  const failed = (item: Withdrawal, reason: string) => {
    failedMutation.mutate({ id: String(item.id), reason }, {
      onSuccess: () => done(t('mwd.toast.failed', { name: env.shortName(item) }), t('mwd.toast.failedText', { amount: money(item.amount) })),
      onError: (error) => {
        // Taklif §4 endpointi backendda hali yo'q — vaqtincha yo'l: rad etish (summa balansda qoladi).
        if (axios.isAxiosError(error) && error.response?.status === 404) {
          setDialog(null);
          notification.warning({ title: t('mwd.toast.failedError'), description: t('mwd.toast.failedMissing'), placement, duration: 8 });
          return;
        }
        fail(t('mwd.toast.failedError'), error);
      },
    });
  };

  const result = (item: Withdrawal, value: PayoutResult, note: string) => {
    resultMutation.mutate({ id: String(item.id), result: value, note }, {
      onSuccess: (data) => {
        const name = env.shortName(item);
        if (data.status === 'PAID') done(t('mwd.toast.paid', { name }), t('mwd.toast.paidText', { amount: money(item.netAmount) }));
        else done(t('mwd.toast.failed', { name }), t('mwd.toast.failedText', { amount: money(item.amount) }));
      },
      onError: (error) => fail(t('mwd.toast.resultError'), error),
    });
  };

  return {
    dialog,
    open: (kind: 'approve' | 'reject' | 'paid' | 'failed' | 'result', item: Withdrawal) => setDialog({ kind, item }),
    openBulk: (items: Withdrawal[]) => setDialog({ kind: 'bulk', items }),
    close: () => setDialog(null),
    approve,
    bulk,
    reject,
    paid,
    failed,
    result,
    saving: approveMutation.isPending || bulkMutation.isPending || rejectMutation.isPending || paidMutation.isPending || failedMutation.isPending || resultMutation.isPending,
  };
}

export type WithdrawalDecision = ReturnType<typeof useWithdrawalDecision>;
