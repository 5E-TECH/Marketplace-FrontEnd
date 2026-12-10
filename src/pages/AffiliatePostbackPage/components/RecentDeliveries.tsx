import { ChevronRight } from 'lucide-react';
import { useId } from 'react';
import { Link } from 'react-router-dom';
import { useJournalQuery } from '../../../features/affiliateIntegrations/api/integrationsQueries';
import { DeliveryBadge } from '../../../features/affiliateIntegrations/ui/DeliveryBadge';
import { eventLabelKey } from '../../../features/affiliateIntegrations/ui/deliveryText';
import ui from '../../../features/affiliateIntegrations/ui/integrationUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import styles from '../AffiliatePostbackPage.module.css';

const RECENT = 3;

/** «So‘nggi yuborishlar» (sotuvchi-postback-piksel): tanlangan sahifaning oxirgi 3 ta postback so'rovi (BE-14). */
export function RecentDeliveries({ streamId, code, journalLink }: { streamId: string; code: string; journalLink: string }) {
  const { t } = useTranslation();
  const id = useId();
  const query = useJournalQuery({ kind: 'postback', page: 1, limit: RECENT, streamId, period: 'all' });
  const items = query.data?.items ?? [];
  const today = tashkentDate();

  return (
    <section className={`${ui.card} ${styles.recent}`} aria-labelledby={`${id}-h`} data-testid="recent-deliveries">
      <div className={`${ui.cardHead} ${styles.recentHead}`}>
        <div className={ui.cardTitle}>
          <h2 id={`${id}-h`}>{t('pb.recent.title')}</h2>
          <p>{t('pb.recent.subtitle', { code })}</p>
        </div>
        <Link to={journalLink} className={ui.link}>{t('pb.recent.journal')}<ChevronRight aria-hidden /></Link>
      </div>
      {query.isPending ? (
        <div className={ui.skeleton} aria-busy="true">{[70, 55, 62].map((width) => <span key={width} className={ui.bar} style={{ width: `${width}%` }} />)}</div>
      ) : query.isError ? (
        <p className={styles.recentEmpty}>{t('pb.recent.error')}</p>
      ) : items.length === 0 ? (
        <p className={styles.recentEmpty}>{t('pb.recent.empty')}</p>
      ) : (
        <ul className={styles.recentList}>
          {items.map((row) => {
            const at = Date.parse(row.createdAt);
            return (
              <li key={row.id}>
                <span className={styles.recentTime}>{tashkentDate(at) === today ? tashkentClock(at) : tashkentDay(at).slice(0, 5)}</span>
                <span className={styles.recentWhat}>
                  {t(eventLabelKey(row.event))}
                  <span> · {row.event === 'test' ? t('pb.recent.manual') : row.leadId ? leadNumber(row.leadId) : '—'}</span>
                </span>
                <span className={styles.recentCode}>{row.responseCode ?? '—'}</span>
                <DeliveryBadge row={row} />
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
