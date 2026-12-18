import { Banknote, ChevronRight, CreditCard } from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { clockOf, dayOf, dayTimeOf, durationText, money } from '../../../features/sellerFinance/lib/financeFormat';
import { withdrawalCardLabel, withdrawalStage } from '../../../features/sellerFinance/lib/withdrawalMath';
import type { Withdrawal, WithdrawalPage } from '../../../features/sellerFinance/model/sellerFinanceTypes';
import styles from '../AffiliateBalancePage.module.css';
import { deadlineOf, stageSub } from '../lib/balanceText';
import { StageBadge } from './financeParts';
import { WithdrawalDetailDialog } from './WithdrawalDetailDialog';

export const WITHDRAWALS_PAGE_SIZE = 10;

/** Holat ostidagi izoh qizil: kechikkan, rad etilgan, o'tmagan (sotuvchi-yechish-tarixi 2-bo'lim). */
const subDanger = (withdrawal: Withdrawal, tone?: 'danger') => tone === 'danger' || withdrawal.status === 'REJECTED' || withdrawal.status === 'FAILED';

/**
 * «Pul yechish so‘rovlari» tabi (sotuvchi-yechish-tarixi): jadval (planshetda soliq, kartaga va karta ustunlari
 * yashirin — «kartaga» summa ostida), telefonda kartalar; qator bosilsa — tafsilot oynasi.
 * `highlightId` (bildirishnomadan, `?withdrawal=`) — shu so'rov ajratiladi (moliya-yechish «so‘rov tanlangan» foni,
 * `aria-current`) va bir marta ko'rinadigan joyga suriladi. Yuklangan sahifada bo'lmasa — ro'yxat odatdagidek (sotuvchi
 * uchun so'rovni ID bilan olish endpointi yo'q).
 */
export function WithdrawalsTab({ query, highlightId, page, onPage, phone, now, taxPercent, twoApprovalAbove, minAmount, onWithdraw }: {
  query: { data: WithdrawalPage | undefined; isError: boolean; error: unknown; refetch: () => unknown };
  highlightId: string | null;
  page: number;
  onPage: (page: number) => void;
  phone: boolean;
  now: number;
  taxPercent: number;
  twoApprovalAbove: number;
  minAmount: number;
  onWithdraw: () => void;
}) {
  const { t } = useTranslation();
  const [openId, setOpenId] = useState<string | null>(null);
  const items = query.data?.items ?? [];
  const total = query.data?.total ?? 0;
  const opened = items.find((item) => item.id === openId) ?? null;
  const som = (value: number) => t('sfin.money', { amount: money(value) });
  const targetId = highlightId && items.some((item) => String(item.id) === highlightId) ? highlightId : null;

  // Ajratilgan qator: bir marta (shu ID uchun) markazga suriladi, fokus — qatordagi tugmaga (klaviatura va ekran o'quvchi
  // shu yerdan davom etadi). Ma'lumot yangilansa qayta surilmaydi — sahifa sakramaydi.
  const targetRef = useRef<HTMLElement | null>(null);
  const setTarget = useCallback((node: HTMLElement | null) => { targetRef.current = node; }, []);
  const scrolledFor = useRef<string | null>(null);
  useEffect(() => {
    if (!highlightId) scrolledFor.current = null;
    const node = targetRef.current;
    if (!targetId || !node || scrolledFor.current === targetId) return;
    scrolledFor.current = targetId;
    node.scrollIntoView({ block: 'center', behavior: 'smooth' });
    node.querySelector<HTMLElement>('button')?.focus({ preventScroll: true });
  }, [highlightId, targetId]);

  if (query.isError && !query.data) {
    return <LoadError variant="row" title={t('sfin.movements.error')} error={query.error} onRetry={() => void query.refetch()} />;
  }

  if (query.data && total === 0) {
    return (
      <div className={styles.emptyState} data-testid="withdrawals-empty">
        <span className={styles.emptyIcon} aria-hidden><Banknote /></span>
        <div className={styles.emptyText}>
          <p className={styles.emptyTitle}>{t('sfin.withdrawals.emptyTitle')}</p>
          <p>{t('sfin.withdrawals.emptyText', { min: money(minAmount) })}</p>
        </div>
        {phone ? null : <button type="button" className={styles.btnPrimary} onClick={onWithdraw}>{t('sfin.withdraw.title')}</button>}
      </div>
    );
  }

  const loading = !query.data;
  const detail = opened ? (
    <WithdrawalDetailDialog withdrawal={opened} now={now} taxPercent={taxPercent} twoApprovalAbove={twoApprovalAbove} onClose={() => setOpenId(null)} />
  ) : null;

  const footer = (
    <div className={styles.historyFoot}>
      <p className={styles.small}>{t('sfin.withdrawals.note')}</p>
      {total > WITHDRAWALS_PAGE_SIZE ? (
        <Pager page={page} pageSize={WITHDRAWALS_PAGE_SIZE} total={total} onPage={onPage} totalLabel={t('sfin.withdrawals.totalLabel', { total })} compact={phone} />
      ) : query.data ? <span className={styles.count}>{t('sfin.withdrawals.count', { count: total })}</span> : null}
    </div>
  );

  if (phone) {
    return (
      <>
        <ul className={styles.cardList} aria-label={t('sfin.tab.withdrawals')} aria-busy={loading || undefined} data-testid="withdrawals-list">
          {loading ? [0, 1, 2].map((key) => <li key={key} className={styles.skeletonCard}><span className={styles.skeleton} /><span className={styles.skeleton} /><span className={styles.skeleton} /></li>) : items.map((item) => {
            const sub = stageSub(item, now, t);
            const deadline = deadlineOf(item, now, t);
            const card = withdrawalCardLabel(item);
            const selected = String(item.id) === targetId;
            return (
              <li key={item.id} ref={selected ? setTarget : undefined} data-selected={selected || undefined}>
                <button type="button" className={styles.mobileCard} onClick={() => setOpenId(item.id)} data-testid="withdrawal-row" data-id={item.id} aria-current={selected ? 'true' : undefined}>
                  <span className={styles.mobileTop}><strong>{som(item.amount)}</strong><StageBadge withdrawal={item} /></span>
                  <span className={styles.mobileLine}><strong>{t('sfin.mobile.net', { net: money(item.netAmount) })}</strong>{card ? ` · ${card}` : ''}</span>
                  <span className={styles.mobileMeta}>{t('sfin.mobile.requested', { time: dayTimeOf(item.createdAt) })}</span>
                  {sub ? <span className={styles.mobileSub} data-danger={subDanger(item, sub.tone) || undefined}>{sub.text}</span> : null}
                  {deadline ? (
                    <span className={styles.mobileMeta}>
                      {item.status === 'PAID' && item.paidAt
                        ? t('sfin.mobile.paid', { time: dayTimeOf(item.paidAt), duration: durationText(t, Date.parse(item.createdAt), Date.parse(item.paidAt)) })
                        : t('sfin.mobile.deadline', { main: deadline.main, sub: deadline.sub })}
                    </span>
                  ) : null}
                </button>
              </li>
            );
          })}
        </ul>
        {footer}
        {detail}
      </>
    );
  }

  return (
    <>
      <div className={styles.tableWrap}>
        <table className={`${styles.table} ${styles.withdrawalsTable}`} aria-busy={loading || undefined} data-testid="withdrawals-table">
          <caption className={styles.srOnly}>{t('sfin.tab.withdrawals')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('sfin.col.requested')}</th>
              <th scope="col" data-num>{t('sfin.col.amount')}</th>
              <th scope="col" data-num data-wide>{t('sfin.col.tax', { percent: taxPercent })}</th>
              <th scope="col" data-num data-wide>{t('sfin.col.net')}</th>
              <th scope="col" data-wide>{t('sfin.col.card')}</th>
              <th scope="col">{t('sfin.col.state')}</th>
              <th scope="col">{t('sfin.col.deadline')}</th>
              <th scope="col" className={styles.chevCol}><span className={styles.srOnly}>{t('sfin.col.detail')}</span></th>
            </tr>
          </thead>
          <tbody>
            {loading ? [0, 1, 2].map((key) => (
              <tr key={key} aria-hidden>{Array.from({ length: 8 }, (_, cell) => <td key={cell} data-wide={cell >= 2 && cell <= 4 ? true : undefined}><span className={styles.skeleton} /></td>)}</tr>
            )) : items.map((item) => {
              const sub = stageSub(item, now, t);
              const deadline = deadlineOf(item, now, t);
              const card = withdrawalCardLabel(item);
              const label = t('sfin.withdrawals.rowLabel', { time: dayTimeOf(item.createdAt) });
              const selected = String(item.id) === targetId;
              return (
                <tr
                  key={item.id}
                  ref={selected ? setTarget : undefined}
                  className={styles.clickRow}
                  onClick={() => setOpenId(item.id)}
                  data-testid="withdrawal-row"
                  data-id={item.id}
                  data-stage={withdrawalStage(item)}
                  data-selected={selected || undefined}
                  aria-current={selected ? 'true' : undefined}
                >
                  <td><span className={styles.cellStack}><strong>{dayOf(item.createdAt)}</strong><span>{clockOf(item.createdAt)}</span></span></td>
                  <td data-num>
                    <span className={styles.cellStack} data-end>
                      <strong>{som(item.amount)}</strong>
                      <span className={styles.tabletOnly}>{t('sfin.withdrawals.netShort', { net: money(item.netAmount) })}</span>
                    </span>
                  </td>
                  <td data-num data-wide>{'−'}{som(item.taxAmount)}</td>
                  <td data-num data-wide>{som(item.netAmount)}</td>
                  <td data-wide>{card ? <span className={styles.cardCell}><CreditCard aria-hidden />{card}</span> : '—'}</td>
                  <td className={styles.stateCell}>
                    <span className={styles.stateStack}>
                      <StageBadge withdrawal={item} />
                      {sub ? <span className={styles.stateSub} data-danger={subDanger(item, sub.tone) || undefined}>{sub.text}</span> : null}
                    </span>
                  </td>
                  <td>
                    {deadline ? (
                      <span className={styles.cellStack}>
                        <span className={styles.deadlineMain}>{deadline.main}</span>
                        <span>{deadline.sub}</span>
                      </span>
                    ) : '—'}
                  </td>
                  <td className={styles.chevCol}>
                    <button type="button" className={styles.chevButton} aria-label={label} title={label} onClick={(event) => { event.stopPropagation(); setOpenId(item.id); }}>
                      <ChevronRight aria-hidden />
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      {footer}
      {detail}
    </>
  );
}
