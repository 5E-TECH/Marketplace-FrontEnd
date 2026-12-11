import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { fullDayClock } from '../../../features/financeWithdrawals/lib/withdrawalText';
import { rowState } from '../../../features/financeWithdrawals/lib/withdrawalView';
import type { Withdrawal } from '../../../features/financeWithdrawals/model/withdrawalTypes';
import type { SelfEmployedApplication } from '../../../features/selfEmployedReview/model/selfEmployedTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { StateChip } from '../../../features/financeWithdrawals/ui/StateChip';
import type { ReviewEnv } from '../model/reviewEnv';
import { ReviewAvatar, ReviewChip } from './reviewBits';
import styles from '../AdminSelfEmployedPage.module.css';

interface TableProps {
  view: 'VERIFIED' | 'REJECTED';
  items: readonly SelfEmployedApplication[];
  env: ReviewEnv;
  /** Eng yangi pul yechish so'rovlari — «Oxirgi pul yechish» ustuni. */
  withdrawals: readonly Withdrawal[];
}

/**
 * Tasdiqlangan va rad etilgan so'rovlar (admin-jshshir holatlar 2): sotuvchi, holat, qaror vaqti, kim; tasdiqlanganda —
 * oxirgi pul yechish holati, rad etilganda — sabab va izoh (sotuvchiga ko'rinadi).
 */
export function ReviewTable({ view, items, env, withdrawals }: TableProps) {
  const { t } = useTranslation();
  const last = (affiliateId: string) => withdrawals
    .filter((item) => String(item.affiliateId) === affiliateId)
    .sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] ?? null;
  return (
    <div className={ui.tableWrap}>
      <table className={ui.table} data-testid={`review-table-${view}`}>
        <caption>{view === 'VERIFIED' ? t('jsh.verified.table') : t('jsh.rejected.table')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('jsh.col.seller')}</th>
            <th scope="col">{t('jsh.col.status')}</th>
            <th scope="col">{view === 'VERIFIED' ? t('jsh.col.verifiedAt') : t('jsh.col.rejectedAt')}</th>
            <th scope="col">{t('jsh.col.by')}</th>
            <th scope="col">{view === 'VERIFIED' ? t('jsh.col.lastWithdrawal') : t('jsh.col.reason')}</th>
          </tr>
        </thead>
        <tbody>
          {items.map((item) => {
            const withdrawal = view === 'VERIFIED' ? last(String(item.affiliateId)) : null;
            return (
              <tr key={item.id}>
                <td><span className={styles.who}><ReviewAvatar name={item.fullName} />{shortPersonName(item.fullName)}</span></td>
                <td><ReviewChip item={item} now={env.now} /></td>
                <td>{item.checkedAt ? fullDayClock(item.checkedAt) : '—'}</td>
                <td>{item.checkedBy || item.checkedByName ? env.staff(item.checkedBy, item.checkedByName) : '—'}</td>
                {view === 'VERIFIED' ? (
                  <td>{withdrawal ? <StateChip state={rowState(withdrawal)} t={t} /> : <span className={styles.small}>{t('jsh.noWithdrawal')}</span>}</td>
                ) : (
                  <td className={styles.reasonCell}>
                    <strong>{item.reason ? t(`jsh.reason.${item.reason}`) : item.reasonText ?? '—'}</strong>
                    <span>{[item.comment, t('jsh.rejected.notResent')].filter(Boolean).join(' ')}</span>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
