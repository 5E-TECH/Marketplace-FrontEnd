import { App } from 'antd';
import { Play } from 'lucide-react';
import { useParams } from 'react-router-dom';
import { useCountQuery, useStartCountMutation } from '../../features/inventoryCount/api/inventoryCountQueries';
import { CountHeader, CountMissing } from '../../features/inventoryCount/ui/CountHeader';
import { CountResult } from '../../features/inventoryCount/ui/CountResult';
import styles from '../../features/inventoryCount/ui/InventoryCount.module.css';
import { getApiErrorMessage, getApiErrorStatus } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { isoToDots } from '../../shared/ui/DateInput/dateInput';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { PageLoader } from '../../shared/ui/PageLoader/PageLoader';
import { CountingPanel } from './components/CountingPanel';

/**
 * Inventarizatsiya vazifasi (omborchi; ombor-inventarizatsiya №218 holatlari): rejalashtirilgan — «Sanashni boshlash»,
 * sanalmoqda — skan va son, farq > 0,5% / yakunlandi — natija (hujjat-inventarizatsiya №286). Menyuda «Qoldiq» faol.
 */
export default function WarehouseCountPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const { countId } = useParams();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const query = useCountQuery(countId);
  const start = useStartCountMutation();
  const count = query.data?.available ? query.data.data : null;
  usePageTitle(count?.number ?? null);
  usePageBack({ path: '/warehouse/stock?tab=inventory', label: t('ivc.count.back') });

  if (query.isPending) return <PageLoader compact />;
  if (query.data?.available === false) return <CountMissing title={t('ivc.missing.item')} text={t('ivc.missing.itemText')} />;
  if (!count) return <LoadError error={query.error} onRetry={() => void query.refetch()} heading={getApiErrorStatus(query.error) === 404 ? t('ivc.notFound') : t('ivc.loadError')} />;

  const notDue = count.status === 'PLANNED' && count.plannedFor > tashkentDate();
  const onStart = () => start.mutate(count.id, {
    onError: (error) => notification.error({ title: t('ivc.count.startError'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight' }),
  });

  return (
    <div className={styles.page} data-testid="warehouse-count" data-status={count.status}>
      <CountHeader count={count}>
        {count.status === 'PLANNED' ? (
          <div className={styles.finishBar}>
            <p><strong>{t('ivc.count.plannedTitle')}.</strong> {notDue ? t('ivc.count.notDue', { date: isoToDots(count.plannedFor) }) : t('ivc.count.plannedText')}</p>
            <button type="button" className={styles.primary} data-size="large" disabled={notDue || start.isPending} onClick={onStart} data-testid="count-start">
              <Play aria-hidden />{t('ivc.count.start')}
            </button>
          </div>
        ) : null}
      </CountHeader>
      {count.status === 'COUNTING' ? <CountingPanel count={count} phone={phone} /> : null}
      {count.status === 'REVIEW' || count.status === 'COMPLETED' || count.status === 'CANCELLED' ? <CountResult count={count} phone={phone} /> : null}
    </div>
  );
}
