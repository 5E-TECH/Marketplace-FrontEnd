import { App, Button } from 'antd';
import { Banknote, Lock } from 'lucide-react';
import { useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useAppSelector } from '../../app/store/hooks';
import { selectAuthUser } from '../../features/auth/model/authSlice';
import { withdrawalRejectCode } from '../../features/operatorMarket/api/operatorMarketApi';
import {
  useCreateOperatorWithdrawalMutation,
  useIndependentOperatorQuery,
  useOperatorEarningsQuery,
  useOperatorWithdrawalsQuery,
} from '../../features/operatorMarket/api/operatorMarketQueries';
import { isIndependentOperator, operatorWithdrawState } from '../../features/operatorMarket/lib/marketRules';
import type { OperatorEarnings } from '../../features/operatorMarket/model/operatorMarketTypes';
import { dayTimeOf, money } from '../../features/sellerFinance/lib/financeFormat';
import { submitFailure } from '../../features/sellerFinance/lib/withdrawalErrors';
import { withdrawalDeadline, withdrawalNet, withdrawalTax } from '../../features/sellerFinance/lib/withdrawalMath';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { getApiErrorMessage } from '../../shared/api/apiError';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { addDays, tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { useNow } from '../../shared/lib/useNow';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { StatusPanel } from '../../shared/ui/StatusPanel/StatusPanel';
import { NoteBox } from '../AffiliateBalancePage/components/financeParts';
import { WalletCard } from '../AffiliateBalancePage/components/WalletCard';
import bal from '../AffiliateBalancePage/AffiliateBalancePage.module.css';
import { EarningsHistory, type EarningsTab } from './components/EarningsHistory';
import { MissingBlock } from './components/MissingBlock';
import { OperatorWithdrawPanel } from './components/OperatorWithdrawPanel';
import { StatsCard } from './components/StatsCard';
import { StatusCard } from './components/StatusCard';
import styles from './OperatorCabinetPage.module.css';

/** Server rad etish kodi → sabab matni (taklif §9: sotuvchi so'rovi bilan bir xil `WITHDRAWAL_*` kodlari). */
const REJECT_TEXT: Record<string, TranslationKey> = {
  WITHDRAWAL_BELOW_MIN: 'omk.reject.BELOW_MIN',
  WITHDRAWAL_DAILY_LIMIT: 'omk.reject.DAILY_LIMIT',
  WITHDRAWAL_OVER_AVAILABLE: 'omk.reject.OVER_AVAILABLE',
  WITHDRAWAL_NOT_APPROVED: 'omk.reject.NOT_APPROVED',
  OPERATOR_NOT_APPROVED: 'omk.reject.NOT_APPROVED',
};

/**
 * «Kabinetim» — YaTT operator kabineti (FE-57; sahifalar-royxati №117 «faol; daromad · oynalar: shartnoma, pul
 * yechish»): holat va shartnoma, oylik statistika, haq balansi (sotuvchi balansi bilan bir xil ta'riflar va tenglik),
 * pul yechish va tarix. Sotuvchi «Balans» sahifasi (FE-07) bloklari va qoidalari qayta ishlatilgan. Shtatdagi
 * operatorga — 403 (bu kabinet faqat YaTT operatorniki). Server ma'lumot bermasa — blok ichida halol izoh.
 */
export default function OperatorCabinetPage() {
  const independent = isIndependentOperator(useAppSelector(selectAuthUser));
  return independent ? <Cabinet /> : <StaffOperatorForbidden />;
}

/** 403: shtatdagi operatorda YaTT kabineti yo'q (haq va to'lov — mehnat shartnomasi bo'yicha, moliya orqali). */
function StaffOperatorForbidden() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  usePageTitle(t('forbidden.title'));
  return (
    <StatusPanel
      testId="forbidden-page"
      icon={<Lock />}
      code={t('forbidden.code')}
      heading={t('omk.cab.staffTitle')}
      text={t('omk.cab.staffText')}
      actions={<Button type="primary" onClick={() => void navigate('/operator', { replace: true })}>{t('forbidden.home')}</Button>}
    />
  );
}

function Cabinet() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useNow();
  const today = tashkentDate(now);
  const monthStart = `${today.slice(0, 8)}01`;
  const [params, setParams] = useSearchParams();
  const tab: EarningsTab = params.get('tab') === 'withdrawals' ? 'withdrawals' : 'movements';
  const [amount, setAmount] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);

  const me = useIndependentOperatorQuery();
  const earnings = useOperatorEarningsQuery();
  const recentQuery = useOperatorWithdrawalsQuery(1, 10);
  const create = useCreateOperatorWithdrawalMutation();
  const data = earnings.data;
  const recent = recentQuery.data?.items ?? [];
  const state = operatorWithdrawState(data, recent, amount, now);
  const placement = phone ? 'top' : 'bottomRight';

  const setTab = (next: EarningsTab) => setParams((current) => {
    const copy = new URLSearchParams(current);
    if (next === 'withdrawals') copy.set('tab', next);
    else copy.delete('tab');
    return copy;
  }, { replace: true });

  const submit = (value: number, balance: OperatorEarnings) => {
    create.mutate(value, {
      onSuccess: (withdrawal) => {
        setConfirm(false);
        setAmount(null);
        setTab('withdrawals');
        notification.success({ key: 'operator-withdrawal', title: t('sfin.toast.sent'), description: t('omk.wd.sentText', { amount: money(withdrawal.amount), net: money(withdrawal.netAmount) }), placement, duration: 6 });
      },
      onError: (error) => {
        setConfirm(false);
        if (submitFailure(error) === 'connection') {
          notification.error({ key: 'operator-withdrawal', title: t('sfin.toast.failed'), description: t('sfin.toast.failedText'), placement, duration: 8 });
          return;
        }
        const code = withdrawalRejectCode(error);
        notification.error({
          key: 'operator-withdrawal',
          title: t('sfin.toast.rejected'),
          description: code && REJECT_TEXT[code] ? t(REJECT_TEXT[code], { min: money(balance.minAmount) }) : getApiErrorMessage(error),
          placement,
          duration: 8,
        });
      },
    });
  };

  const meMissing = httpStatus(me.error) === 404;

  let money_;
  if (earnings.isError && data === undefined) {
    money_ = (
      <section className={bal.card} aria-label={t('sfin.wallet')}>
        <LoadError variant="row" title={t('omk.cab.balanceError')} error={earnings.error} onRetry={() => void earnings.refetch()} />
      </section>
    );
  } else if (data === null) {
    money_ = (
      <section className={bal.card} aria-label={t('sfin.wallet')} data-testid="cabinet-balance-missing">
        <h2 className={bal.h2}>{t('omk.cab.balanceTitle')}</h2>
        <MissingBlock title={t('omk.cab.balanceMissing')} text={t('omk.cab.balanceMissingText')} />
      </section>
    );
  } else {
    money_ = (
      <div className={bal.top}>
        <div className={bal.leftCol}>
          <WalletCard
            balance={data}
            totals={data ? { income: data.accrued, delivered: data.soldOrders } : undefined}
            paid={data?.paid}
            paidLabel={t('omk.cab.paidLabel')}
          />
        </div>
        {data ? <OperatorWithdrawPanel earnings={data} recent={recent} amount={amount} onAmount={setAmount} now={now} onSubmit={() => { if (state.canSubmit) setConfirm(true); }} /> : null}
      </div>
    );
  }

  return (
    <div className={`${bal.page} ${styles.page}`} data-layout={phone ? 'phone' : 'wide'} data-testid="operator-cabinet">
      {data && data.available < 0 ? (
        <NoteBox tone="danger" role="alert" title={t('sfin.negativeTitle', { amount: money(data.available) })}>{t('sfin.negativeText', { amount: money(-data.available) })}</NoteBox>
      ) : null}
      <StatusCard me={me.data} missing={meMissing} />
      <StatsCard from={monthStart} to={today} earnings={data} />
      {money_}
      <EarningsHistory tab={tab} onTab={setTab} />

      {data && amount !== null ? (
        <Dialog
          open={confirm}
          title={t('omk.wd.confirmTitle')}
          icon={<Banknote />}
          tone="success"
          locked={create.isPending}
          onClose={() => setConfirm(false)}
          testId="withdraw-confirm"
          footer={(
            <>
              <DialogCancel onClick={() => setConfirm(false)} disabled={create.isPending}>{t('omk.cancel')}</DialogCancel>
              <DialogPrimary onClick={() => submit(amount, data)} saving={create.isPending} savingLabel={t('omk.sending')} shortcut={false}>{t('sfin.withdraw.submit')}</DialogPrimary>
            </>
          )}
        >
          <div className={bal.calc}>
            <div className={bal.calcRow}><span>{t('sfin.calc.requested')}</span><strong>{t('omk.money', { amount: money(amount) })}</strong></div>
            <div className={bal.calcRow}><span>{t('sfin.calc.tax', { percent: data.taxPercent })}</span><strong>{t('omk.money', { amount: money(withdrawalTax(amount, data.taxPercent)) })}</strong></div>
            <div className={bal.calcDivider} aria-hidden />
            <div className={bal.calcRow}><span>{t('omk.wd.net')}</span><strong data-testid="confirm-net">{t('omk.money', { amount: money(withdrawalNet(amount, data.taxPercent)) })}</strong></div>
            {data.payout ? <div className={bal.calcRow}><span>{t('omk.wd.account')}</span><strong>{data.payout.bankName} ···· {data.payout.accountLast4}</strong></div> : null}
          </div>
          <p className={bal.small}>{t('omk.wd.confirmDeadline', { deadline: dayTimeOf(withdrawalDeadline({ createdAt: new Date(now).toISOString() })), next: addDays(today, 1).split('-').reverse().join('.') })}</p>
        </Dialog>
      ) : null}
    </div>
  );
}
