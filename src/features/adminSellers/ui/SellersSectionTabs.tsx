import { useNavigate } from 'react-router-dom';
import tabs from '../../adminFraud/ui/SectionTabs.module.css';
import { useSelfEmployedPageQuery, useSellerCountQuery } from '../../selfEmployedReview/api/selfEmployedQueries';
import { useTranslation } from '../../../shared/i18n/useTranslation';

export type SellersSection = 'sellers' | 'review' | 'pages' | 'broadcasts' | 'academy' | 'rating';

const PATHS: Record<SellersSection, string> = {
  sellers: '/admin/sellers',
  review: '/admin/sellers/self-employed',
  pages: '/admin/sellers/pages',
  broadcasts: '/admin/sellers/broadcasts',
  academy: '/admin/sellers/academy',
  rating: '/admin/sellers/rating',
};

/**
 * «Sotuvchilar · JShShIR tekshiruvi · Sahifalar · Ommaviy xabarlar · Akademiya · Sifat reytingi» (admin-sotuvchilar,
 * admin-jshshir, admin-ommaviy-xabarlar, admin-akademiya, admin-sifat-reytingi): pill tablar. Sotuvchilar soni —
 * `GET /admin/users?role=AFFILIATE` jami; navbat — JShShIR arizalari (FE-20) soni. `sellers` berilsa — o'sha son.
 */
export function SellersSectionTabs({ current, sellers }: { current: SellersSection; sellers?: number | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const total = useSellerCountQuery(sellers === undefined);
  const queue = useSelfEmployedPageQuery({ status: 'PENDING', page: 1, limit: 1 });
  const counts: Record<SellersSection, number | null> = {
    sellers: sellers === undefined ? total.data ?? null : sellers,
    review: queue.data?.counts.PENDING ?? null,
    pages: null,
    broadcasts: null,
    academy: null,
    rating: null,
  };
  return (
    <div role="tablist" aria-label={t('sel.tabs')} className={tabs.tabs}>
      {(Object.keys(PATHS) as SellersSection[]).map((section) => (
        <button
          key={section}
          type="button"
          role="tab"
          aria-selected={current === section}
          className={tabs.tab}
          onClick={() => { if (current !== section) void navigate(PATHS[section]); }}
          data-testid={`sellers-tab-${section}`}
        >
          {t(`sel.tab.${section}`)}
          {counts[section] !== null ? <span className={tabs.count}>{counts[section]}</span> : null}
        </button>
      ))}
    </div>
  );
}
