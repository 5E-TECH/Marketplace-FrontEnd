import { Skeleton } from 'antd';
import { Info } from 'lucide-react';
import { useNotificationsQuery } from '../../../features/notifications/api/notificationQueries';
import { describeNotification } from '../../../features/notifications/lib/notificationView';
import type { AppNotification } from '../../../features/notifications/model/notificationTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import styles from '../AffiliateHomePage.module.css';

interface NewsTodayProps {
  today: string;
  /** «Bugun» raqamlari qaysi vaqt holatiga — statistika soatda bir yangilanadi. */
  asOf: string | null;
}

const MAX_ITEMS = 5;

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

/**
 * Xabar qatori — qo'ng'iroqcha paneli bilan bir xil turlar va matnlar (FE-30 `describeNotification`): yetkazildi —
 * yashil, yangi sotuv — ko'k, rad — qizil, qolgani — kulrang.
 */
function NewsItem({ item }: { item: AppNotification }) {
  const { t } = useTranslation();
  const view = describeNotification(item, 'AFFILIATE', t);
  const Icon = view.kind?.icon;
  const product = text(item.data.productName);
  const stream = text(item.data.streamCode);
  return (
    <li>
      {item.isRead ? <span aria-hidden /> : <span className={styles.unreadDot} role="img" aria-label={t('sellerHome.unread')} />}
      <span className={styles.newsBody}>
        <span className={styles.newsHead}>
          <span className={styles.chip} data-tone={view.kind?.tone ?? 'neutral'}>
            {Icon ? <Icon size={14} aria-hidden /> : null}
            {view.kind ? t(view.kind.label) : item.title}
          </span>
          <time dateTime={item.createdAt} className={styles.newsTime}>{tashkentClock(new Date(item.createdAt))}</time>
        </span>
        {view.heading ? (
          <span className={styles.newsProduct}>
            <span className={styles.newsProductName}>
              {product ?? view.heading}
              {product && stream ? <span className={styles.newsStream}> · {stream}</span> : null}
            </span>
            {view.amount ? <span className={styles.newsAmount}>{view.amount}</span> : null}
          </span>
        ) : null}
        {view.text ? <span className={styles.newsText}>{view.text}</span> : null}
      </span>
    </li>
  );
}

/** «Bugungi xabarlar» (sotuvchi-bosh): bugungi bildirishnomalar — qo'ng'iroqcha bilan bir xil ro'yxat. */
export function NewsToday({ today, asOf }: NewsTodayProps) {
  const { t } = useTranslation();
  const query = useNotificationsQuery(true);
  const items = (query.data?.items ?? []).filter((item) => tashkentDate(new Date(item.createdAt)) === today);
  const unread = items.filter((item) => !item.isRead).length;
  const nextHour = asOf ? `${String((Number(asOf.slice(0, 2)) + 1) % 24).padStart(2, '0')}:00` : null;

  return (
    <section className={`${styles.card} ${styles.news}`} aria-labelledby="affiliate-news">
      <header className={styles.newsTop}>
        <h2 id="affiliate-news">{t('sellerHome.newsTitle')}</h2>
        {unread ? <span className={styles.muted}>{t('sellerHome.newsUnread', { count: unread })}</span> : null}
      </header>
      {query.isPending ? (
        <div className={styles.newsPad}><Skeleton active title={false} paragraph={{ rows: 3 }} /></div>
      ) : items.length === 0 ? (
        <div className={styles.newsPad}>
          <div className={styles.empty}>
            <strong>{t('sellerHome.newsEmptyTitle')}</strong>
            <span className={styles.muted}>{t('sellerHome.newsEmptyText')}</span>
          </div>
        </div>
      ) : (
        <ul className={styles.newsList}>
          {items.slice(0, MAX_ITEMS).map((item) => <NewsItem key={item.id} item={item} />)}
        </ul>
      )}
      {asOf && nextHour ? (
        <p className={styles.newsFoot}>
          <Info size={14} aria-hidden />
          <span>{t('sellerHome.newsFooter', { time: asOf, next: nextHour })}</span>
        </p>
      ) : null}
    </section>
  );
}
