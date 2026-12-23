import { App, Button } from 'antd';
import { Banknote } from 'lucide-react';
import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAffiliateStatsQuery } from '../../features/affiliate/api/affiliateApi';
import { statsIncome } from '../../features/affiliate/lib/statsSummary';
import {
  usePaidWithdrawalsQuery,
  useCreateWithdrawalMutation,
  useSellerBalanceQuery,
  useWithdrawalsQuery,
} from '../../features/sellerFinance/api/sellerFinanceQueries';
import { money } from '../../features/sellerFinance/lib/financeFormat';
import { submitFailure, withdrawalRejectReason } from '../../features/sellerFinance/lib/withdrawalErrors';
import { cardLabel, paidTotal } from '../../features/sellerFinance/lib/withdrawalMath';
import { PayoutCardDialog } from '../../features/sellerFinance/ui/PayoutCardFlow';
import { usePayoutCardFlow } from '../../features/sellerFinance/ui/usePayoutCardFlow';
import { useSellerProfileQuery } from '../../features/sellerProfile/api/sellerProfileApi';
import { BalanceTabs } from '../../features/repeatPurchase/ui/BalanceTabs';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDate } from '../../shared/lib/tashkentTime';
import { useNow } from '../../shared/lib/useNow';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { usePhoneActionBar } from '../../shared/ui/PageActionBar/usePhoneActionBar';
import { LockNote, NoteBox } from './components/financeParts';
import { HistoryCard, type HistoryTab } from './components/HistoryCard';
import { RequestStatusCard } from './components/RequestStatusCard';
import { WalletCard } from './components/WalletCard';
import { WithdrawConfirmDialog } from './components/WithdrawConfirmDialog';
import { useWithdrawNoteText, withdrawState } from './lib/withdrawState';
import { WithdrawPanel } from './components/WithdrawPanel';
import styles from './AffiliateBalancePage.module.css';

/**
 * «Jami yozilgan haq» davri boshi: platforma ishga tushgan yil. Backend statistikani sotuvchining birinchi sahifasi kunidan
 * sanaydi (BE-28), shuning uchun bu — «hamma vaqt». «Statistika» (FE-06) bilan bir manba va bir ta'rif (`statsIncome`).
 */
export const INCOME_FROM = '2026-01-01';

/**
 * Sotuvchi «Balans» (FE-07; sotuvchi-balans, sotuvchi-pul-yechish, sotuvchi-yechish-tarixi): hamyon (mavjud, ushlab
 * turilgan, jami — FE-06 daromadi bilan teng), oxirgi so'rov holati, pul yechish bloki (kuniga 1 ta, kamida 50 000 so'm,
 * 1% soliq — UI da ham tekshiriladi), tarix. Telefonda blok — pastki panel tugmasi ochadigan varaq. Yuqorida —
 * «Balans · Takroriy xarid» yorliqlari (FE-83).
 */
export default function AffiliateBalancePage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = usePhoneActionBar();
  const now = useNow();
  const noteText = useWithdrawNoteText();
  const [params, setParams] = useSearchParams();
  // Bildirishnoma («Pul o‘tkazildi», «To‘lov o‘tmadi»): `?tab=withdrawals&withdrawal=<id>` — shu so'rov ajratiladi.
  // `withdrawal` yolg'iz kelsa ham (eski havola) — so'rovlar tabi.
  const focusWithdrawal = params.get('withdrawal')?.trim() || null;
  const tab: HistoryTab = params.get('tab') === 'withdrawals' || focusWithdrawal ? 'withdrawals' : 'movements';
  const [today] = useState(() => tashkentDate());
  const [withdrawalsPage, setWithdrawalsPage] = useState(1);
  // Sahifa ochiq turganda boshqa pul xabari bosilsa — so'rovlar birinchi sahifadan (yangi so'rov odatda shu yerda).
  const [focusSeen, setFocusSeen] = useState(focusWithdrawal);
  if (focusSeen !== focusWithdrawal) {
    setFocusSeen(focusWithdrawal);
    if (focusWithdrawal) setWithdrawalsPage(1);
  }
  const [amount, setAmount] = useState<number | null>(null);
  const [confirm, setConfirm] = useState(false);
  const [sheet, setSheet] = useState(false);

  const balance = useSellerBalanceQuery();
  const cardFlow = usePayoutCardFlow();
  const profile = useSellerProfileQuery();
  const recentQuery = useWithdrawalsQuery({ page: 1, limit: 10 });
  const pageQuery = useWithdrawalsQuery({ page: withdrawalsPage, limit: 10 }, withdrawalsPage > 1);
  const withdrawals = withdrawalsPage > 1 ? pageQuery : recentQuery;
  const paid = usePaidWithdrawalsQuery();
  const stats = useAffiliateStatsQuery(INCOME_FROM, today, 'DAY');
  const create = useCreateWithdrawalMutation();

  const data = balance.data;
  const recent = recentQuery.data?.items ?? [];
  const latest = recent[0] ?? null;
  const totals = stats.data?.totals;
  // Pilotda (`enabled: false`) so'rov kartaga emas, moliya orqali — tasdiq oynasida karta ko'rsatilmaydi.
  const card = cardFlow.info?.enabled === false ? null : cardFlow.card;
  const state = withdrawState({ balance: data, cardInfo: cardFlow.info, profile: profile.data, amount, recent, now });
  const placement = phone ? 'top' : 'bottomRight';

  const setTab = (next: HistoryTab) =>
    setParams((current) => {
      const copy = new URLSearchParams(current);
      if (next === 'withdrawals') copy.set('tab', next);
      else {
        copy.delete('tab');
        // Ajratilgan so'rov faqat o'z tabida — harakatlarga o'tilsa olib tashlanadi.
        copy.delete('withdrawal');
      }
      return copy;
    }, { replace: true });

  // «Hamma so‘rovlar», toastdagi «So‘rovni ko‘rish»: tarixdagi so'rovlar tabi.
  const showWithdrawals = () => {
    setTab('withdrawals');
    setWithdrawalsPage(1);
    window.requestAnimationFrame(() => {
      const section = document.getElementById('tarix');
      section?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      section?.focus({ preventScroll: true });
    });
  };
  const openWithdraw = () => {
    if (phone) setSheet(true);
    else document.getElementById('pul-yechish')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const submit = (value: number) => {
    if (!data) return;
    create.mutate(value, {
      onSuccess: (withdrawal) => {
        setConfirm(false);
        setSheet(false);
        setAmount(null);
        notification.success({
          key: 'withdrawal',
          title: t('sfin.toast.sent'),
          description: t('sfin.toast.sentText', { amount: money(withdrawal.amount), net: money(withdrawal.netAmount) }),
          placement,
          duration: 6,
          actions: <Button size="small" type="link" onClick={() => { notification.destroy('withdrawal'); showWithdrawals(); }}>{t('sfin.toast.view')}</Button>,
        });
      },
      onError: (error) => {
        setConfirm(false);
        const failure = submitFailure(error);
        if (failure === 'connection') {
          // Summa saqlanadi — «Qayta yuborish» shu summani qayta yuboradi (kuniga 1 ta qoidasi takrorni server rad etadi).
          notification.error({
            key: 'withdrawal',
            title: t('sfin.toast.failed'),
            description: t('sfin.toast.failedText'),
            placement,
            duration: 0,
            actions: <Button size="small" type="link" onClick={() => { notification.destroy('withdrawal'); submit(value); }}>{t('sfin.toast.retry')}</Button>,
          });
          return;
        }
        const reason = withdrawalRejectReason(error);
        notification.error({
          key: 'withdrawal',
          title: t('sfin.toast.rejected'),
          description: reason ? t(`sfin.reject.${reason}`, { min: money(data.minAmount) }) : getApiErrorMessage(error),
          placement,
          duration: 8,
        });
      },
    });
  };

  const onSubmit = () => {
    if (state.canSubmit) setConfirm(true);
  };

  const panelProps = {
    balance: data,
    balanceFailed: balance.isError,
    cardInfo: cardFlow.info,
    profile: profile.data,
    recent,
    amount,
    onAmount: setAmount,
    now,
    onSubmit,
    onAddCard: cardFlow.openDialog,
    onTrack: showWithdrawals,
  };

  const negative = data && data.available < 0 ? (
    <NoteBox tone="danger" role="alert" title={t('sfin.negativeTitle', { amount: money(data.available) })}>
      {t('sfin.negativeText', { amount: money(-data.available) })}
    </NoteBox>
  ) : null;

  let top;
  if (balance.isError && !data) {
    top = (
      <section className={styles.card} aria-label={t('sfin.wallet')}>
        <LoadError variant="row" title={t('sfin.loadErrorTitle')} note={t('sfin.loadErrorNote')} error={balance.error} onRetry={() => void balance.refetch()} />
      </section>
    );
  } else {
    top = (
      <div className={styles.top}>
        <div className={styles.leftCol}>
          <WalletCard
            balance={data}
            totals={totals ? { income: statsIncome(totals), delivered: totals.delivered } : undefined}
            paid={paid.data ? paidTotal(paid.data) : undefined}
          />
          <RequestStatusCard
            latest={latest}
            loading={recentQuery.isPending}
            cardLabel={card ? cardLabel(card) : null}
            now={now}
            taxPercent={data?.taxPercent ?? 1}
            twoApprovalAbove={data?.twoApprovalAbove ?? 5_000_000}
            onShowAll={showWithdrawals}
          />
        </div>
        {phone ? null : <WithdrawPanel {...panelProps} />}
      </div>
    );
  }

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : 'wide'}>
      {/* «Balans · Takroriy xarid» (FE-83, karkas-E: «Balans» ichidagi tab). */}
      <BalanceTabs current="balance" />
      {negative}
      {top}
      <HistoryCard
        tab={tab}
        onTab={(next) => { setTab(next); setWithdrawalsPage(1); }}
        withdrawals={withdrawals}
        highlightWithdrawal={focusWithdrawal}
        withdrawalsPage={withdrawalsPage}
        onWithdrawalsPage={setWithdrawalsPage}
        phone={phone}
        now={now}
        taxPercent={data?.taxPercent ?? 1}
        twoApprovalAbove={data?.twoApprovalAbove ?? 5_000_000}
        minAmount={data?.minAmount ?? 50_000}
        available={data?.available ?? null}
        delivered={totals?.delivered ?? 0}
        confirmed={totals?.confirmed ?? 0}
        onWithdraw={openWithdraw}
      />

      {phone ? (
        <PageActionBar>
          <div className={styles.phoneBar}>
            <button
              type="button"
              className={state.locked ? styles.btnOutlineLg : styles.btnPrimaryLg}
              onClick={() => setSheet(true)}
              disabled={!data}
              data-testid="withdraw-open"
            >
              {t('sfin.withdraw.title')}
            </button>
            {state.locked && data ? <LockNote tone="warning">{noteText(state.note, data, state.nextDay)}</LockNote> : null}
          </div>
        </PageActionBar>
      ) : null}

      {phone ? (
        <Dialog
          open={sheet}
          title={t('sfin.withdraw.title')}
          icon={<Banknote />}
          tone="success"
          onClose={() => setSheet(false)}
          testId="withdraw-sheet"
          footer={(
            <>
              <DialogCancel onClick={() => setSheet(false)}>{t('sfin.close')}</DialogCancel>
              <DialogPrimary onClick={onSubmit} disabled={!state.canSubmit} shortcut={false}>{t('sfin.withdraw.submit')}</DialogPrimary>
            </>
          )}
        >
          <WithdrawPanel {...panelProps} variant="sheet" />
        </Dialog>
      ) : null}

      {data && amount !== null ? (
        <WithdrawConfirmDialog
          open={confirm}
          amount={amount}
          balance={data}
          card={card}
          now={now}
          saving={create.isPending}
          onCancel={() => setConfirm(false)}
          onConfirm={() => submit(amount)}
        />
      ) : null}
      <PayoutCardDialog flow={cardFlow} privacy={t('sellerProfile.cardPrivacy')} />
    </div>
  );
}
