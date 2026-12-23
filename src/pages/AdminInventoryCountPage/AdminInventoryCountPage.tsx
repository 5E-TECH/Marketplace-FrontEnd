import { Alert } from 'antd';
import { Ban, ClipboardCheck } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useParams } from 'react-router-dom';
import { useCountQuery } from '../../features/inventoryCount/api/inventoryCountQueries';
import type { InventoryCount } from '../../features/inventoryCount/model/inventoryCountTypes';
import { CountHeader, CountMissing } from '../../features/inventoryCount/ui/CountHeader';
import { CountResult } from '../../features/inventoryCount/ui/CountResult';
import styles from '../../features/inventoryCount/ui/InventoryCount.module.css';
import { getApiErrorStatus } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { PageLoader } from '../../shared/ui/PageLoader/PageLoader';
import { ApproveDialog, CancelDialog } from './components/CountDialogs';

/** Sanash davom etmoqda (admin): faqat jarayon — tizimdagi son va farq yakunlangach (ko‘r-ko‘rona sanash). */
function Progress({ count }: { count: InventoryCount }) {
  const { t } = useTranslation();
  const { counted, lines } = count.summary;
  return (
    <section className={styles.card} data-testid="admin-count-progress">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2>{t('ivc.admin.progressTitle')}</h2>
          <span>{t('ivc.admin.progressText')}</span>
        </div>
      </div>
      <div className={styles.progress}>
        <div className={styles.progressHead}>
          <span>{t('ivc.progress.label')}: <strong>{t('ivc.progress.value', { counted, lines })}</strong></span>
          <span data-tone={lines - counted ? undefined : 'success'}>{lines - counted ? t('ivc.progress.left', { count: lines - counted }) : t('ivc.progress.all')}</span>
        </div>
        <div className={styles.bar} role="progressbar" aria-valuemin={0} aria-valuemax={lines} aria-valuenow={counted} aria-label={t('ivc.progress.label')}>
          <span style={{ width: `${lines ? (counted / lines) * 100 : 0}%` }} />
        </div>
      </div>
    </section>
  );
}

/**
 * Inventarizatsiya kartasi (admin; ombor-inventarizatsiya «oyna: farqni tasdiqlash», hujjat №286): natija, farqni
 * tasdiqlash (qoldiq yangilanadi) yoki bekor qilish. Menyuda «Qoldiq» faol, orqaga — «Inventarizatsiya» yorlig‘i.
 */
export default function AdminInventoryCountPage() {
  const { t } = useTranslation();
  const { countId } = useParams();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const query = useCountQuery(countId);
  const [dialog, setDialog] = useState<'approve' | 'cancel' | null>(null);
  // Tasdiq yo‘li yo‘q (server faqat qoldiqni tuzatdi): tuzatilgan qatorlar shu sahifada belgilanadi.
  const [adjusted, setAdjusted] = useState<{ at: string; variantIds: string[] } | null>(null);
  const loaded = query.data?.available ? query.data.data : null;
  const count = useMemo(() => (loaded && adjusted
    ? { ...loaded, lines: loaded.lines.map((line) => (adjusted.variantIds.includes(line.variantId) ? { ...line, adjustedAt: adjusted.at } : line)) }
    : loaded), [loaded, adjusted]);
  usePageTitle(count?.number ?? null);
  usePageBack({ path: '/admin/inventory?tab=counts', label: t('ivc.count.back') });

  if (query.isPending) return <PageLoader compact />;
  if (query.data?.available === false) return <CountMissing title={t('ivc.missing.item')} text={t('ivc.missing.itemText')} />;
  if (!count) return <LoadError error={query.error} onRetry={() => void query.refetch()} heading={getApiErrorStatus(query.error) === 404 ? t('ivc.notFound') : t('ivc.loadError')} />;

  const cancellable = count.status === 'PLANNED' || count.status === 'COUNTING';
  const approvable = count.status === 'REVIEW' && !adjusted;
  const cancelButton = cancellable ? (
    <button type="button" className={styles.dangerSoft} onClick={() => setDialog('cancel')} data-testid="count-cancel"><Ban aria-hidden />{t('ivc.cancel')}</button>
  ) : null;
  const approveButton = approvable ? (
    <button type="button" className={styles.primary} onClick={() => setDialog('approve')} data-testid="count-approve"><ClipboardCheck aria-hidden />{t('ivc.approve')}</button>
  ) : null;

  return (
    <div className={styles.page} data-testid="admin-count" data-status={count.status}>
      <CountHeader count={count} actions={cancelButton} />
      {adjusted ? <Alert type="success" showIcon title={t('ivc.approve.adjustedNote', { count: adjusted.variantIds.length })} data-testid="count-adjusted" /> : null}
      {cancellable ? <Progress count={count} /> : <CountResult count={count} phone={phone} actions={approveButton} />}
      {approvable ? (
        <ApproveDialog
          key={dialog === 'approve' ? 'open' : 'closed'}
          count={count}
          open={dialog === 'approve'}
          phone={phone}
          onClose={() => setDialog(null)}
          onApproved={(result) => {
            setDialog(null);
            if (result.mode === 'adjusted') setAdjusted({ at: new Date().toISOString(), variantIds: result.adjusted.map((item) => item.variantId) });
          }}
        />
      ) : null}
      {cancellable ? <CancelDialog key={dialog === 'cancel' ? 'open' : 'closed'} count={count} open={dialog === 'cancel'} phone={phone} onClose={() => setDialog(null)} /> : null}
    </div>
  );
}
