import { useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { CircleX, MapPinned, RefreshCw, Send } from 'lucide-react';
import { useState } from 'react';
import { regionKeys } from '../../../features/address/api/regionsQueries';
import { useGeoSyncMutation, useRefreshParcelMutation, useResendParcelMutation } from '../../../features/adminIntegrations/api/integrationQueries';
import { errorParts } from '../../../features/adminIntegrations/lib/integrationView';
import type { AdminShipment, ElchiRefreshResult, GeoSyncResult, OrderParcelInfo } from '../../../features/adminIntegrations/model/integrationTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortTime } from '../../../shared/lib/dayTime';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { Dialog, DialogCancel, DialogHint, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from '../AdminIntegrationsPage.module.css';
import { money } from './labels';
import { ElchiChip, OrderBadge } from './parts';

/** Oynaga kerak minimal posilka ma'lumoti: ro'yxat qatori yoki «Diqqat talab qiladi» bandi. */
export interface ParcelTarget {
  orderId: string;
  orderStatus: string | null;
  elchiStatus?: string | null;
  elchiStatusAt?: string | null;
}

const statusLabel = (t: ReturnType<typeof useTranslation>['t'], status: string) => t(`status.order.${status}` as TranslationKey);

/**
 * «Holatni yangilash — L-1081»: `POST /admin/orders/{id}/elchi/refresh` Elchi API dagi joriy holatni o'qiydi va faqat
 * oldinga qo'llaydi (backend bir qadamda qo'llaydi — oldindan ko'rish yo'q). Natija — xabar; Elchi javob bermasa
 * oynada «Qayta urinish».
 */
export function RefreshDialog({ target, phone, onClose }: { target: ParcelTarget; phone: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const refresh = useRefreshParcelMutation();
  const [failure, setFailure] = useState<{ title: string; text: string } | null>(null);
  const order = leadNumber(target.orderId);

  const run = () => {
    setFailure(null);
    refresh.mutate(target.orderId, {
      onSuccess: (result: ElchiRefreshResult) => {
        if (!result.elchiStatus) {
          // Backend izohi («Elchi javob bermadi — …», «Elchi bu posilkani topmadi») — umumiy sarlavha bilan, takrorsiz.
          setFailure(result.detail ? { title: t('itg.refresh.failed'), text: result.detail } : { title: t('itg.refresh.noAnswer'), text: t('itg.refresh.noAnswerText') });
          return;
        }
        const placement = phone ? 'top' : 'bottomRight';
        if (result.applied) {
          notification.success({ title: t('itg.refresh.appliedTitle', { order, status: statusLabel(t, result.status) }), description: t('itg.refresh.appliedText', { elchi: result.elchiStatus }), placement, duration: 5 });
        } else {
          notification.info({ title: t('itg.refresh.sameTitle', { order }), description: [t('itg.refresh.sameElchi', { elchi: result.elchiStatus }), result.detail].filter(Boolean).join(' '), placement, duration: 6 });
        }
        onClose();
      },
      onError: (error) => setFailure({ title: t('itg.refresh.failed'), text: getApiErrorMessage(error) }),
    });
  };

  return (
    <Dialog
      open
      title={t('itg.refresh.title', { order })}
      description={t('itg.refresh.description')}
      icon={<RefreshCw />}
      locked={refresh.isPending}
      onClose={onClose}
      testId="refresh-dialog"
      footer={
        <>
          <DialogCancel onClick={onClose} disabled={refresh.isPending}>{failure ? t('dialog.close') : t('itg.cancel')}</DialogCancel>
          <DialogPrimary onClick={run} saving={refresh.isPending} savingLabel={t('itg.refresh.saving')} icon={<RefreshCw />}>{failure ? t('itg.retry') : t('itg.action.refresh')}</DialogPrimary>
        </>
      }
    >
      <div className={styles.dialogBody}>
        <div className={styles.compare}>
          <div className={styles.compareBox}>
            <p>{t('itg.refresh.elchiBox')}</p>
            <div className={styles.compareLine}>
              {target.elchiStatus ? <><ElchiChip status={target.elchiStatus} />{target.elchiStatusAt ? <span className={styles.cellSub}>{shortTime(target.elchiStatusAt)}</span> : null}</> : <span className={styles.cellSub}>{t('itg.refresh.elchiUnknown')}</span>}
            </div>
          </div>
          <div className={styles.compareBox}>
            <p>{t('itg.col.ours')}</p>
            <div className={styles.compareLine}>{target.orderStatus ? <OrderBadge status={target.orderStatus} /> : '—'}</div>
          </div>
        </div>
        {failure ? (
          <div className={styles.result} data-tone="danger" role="alert" data-testid="refresh-error">
            <CircleX aria-hidden />
            <span><strong>{failure.title}</strong>{failure.text}</span>
          </div>
        ) : null}
        <DialogHint>{t('itg.refresh.hintForward')}</DialogHint>
        <DialogHint>{t('itg.refresh.hintSafe')}</DialogHint>
      </div>
    </Dialog>
  );
}

/**
 * «Posilkani qayta yuborish»: `POST /admin/orders/{id}/elchi/resend` — Elchi rad etgan (FAILED) so'rov navbatga qaytadi
 * (202, `elchiState: PENDING`). 409 — rad etilmagan yoki buyurtma topshirilgan.
 */
export function ResendDialog({ row, info, phone, onClose }: { row: AdminShipment; info: OrderParcelInfo | null; phone: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const resend = useResendParcelMutation();
  const [failure, setFailure] = useState<string | null>(null);
  const order = leadNumber(row.salesOrderId);
  const error = row.elchiError ?? info?.error ?? null;
  const parts = errorParts(error);
  const product = row.productName ?? info?.productName ?? null;
  const quantity = row.productCount ?? info?.quantity ?? null;
  const place = [row.regionName ?? info?.regionName, row.districtName ?? info?.districtName].filter(Boolean).join(', ');
  const at = row.queue?.lastAttemptAt ?? row.updatedAt;

  const run = () => {
    setFailure(null);
    resend.mutate(row.salesOrderId, {
      onSuccess: () => {
        notification.success({ title: t('itg.resend.doneTitle', { order }), description: t('itg.resend.doneText'), placement: phone ? 'top' : 'bottomRight', duration: 5 });
        onClose();
      },
      onError: (reason) => setFailure(getApiErrorMessage(reason)),
    });
  };

  return (
    <Dialog
      open
      title={t('itg.resend.title')}
      description={t('itg.resend.description', { order })}
      icon={<Send />}
      locked={resend.isPending}
      onClose={onClose}
      width={520}
      testId="resend-dialog"
      footer={
        <>
          <DialogCancel onClick={onClose} disabled={resend.isPending}>{t('itg.cancel')}</DialogCancel>
          <DialogPrimary onClick={run} saving={resend.isPending} savingLabel={t('itg.resend.saving')} icon={<Send />}>{t('itg.action.resend')}</DialogPrimary>
        </>
      }
    >
      <div className={styles.dialogBody}>
        <dl className={styles.facts}>
          <dt>{t('itg.resend.order')}</dt>
          <dd>{order} · {row.buyerName ?? '—'}</dd>
          {product ? <><dt>{t('itg.resend.product')}</dt><dd>{quantity ? t('itg.resend.productQty', { product, count: quantity }) : product}</dd></> : null}
          <dt>{t('itg.resend.address')}</dt>
          <dd>{[place, row.deliveryAddress].filter(Boolean).join(' · ') || '—'}</dd>
          <dt>{t('itg.resend.delivery')}</dt>
          <dd>{t(row.whereDeliver === 'CENTER' ? 'itg.resend.center' : 'itg.resend.door')}</dd>
          <dt>{t('itg.resend.cod')}</dt>
          <dd>{money(t, row.codAmount)}</dd>
        </dl>
        {parts ? (
          <div className={styles.response} data-testid="resend-last-answer">
            <span>{t('itg.resend.lastAnswer', { time: shortTime(at) })}</span>
            <code>{parts.code ? `${parts.code}: ${parts.text}` : parts.text}</code>
          </div>
        ) : null}
        {failure ? (
          <div className={styles.result} data-tone="danger" role="alert" data-testid="resend-error">
            <CircleX aria-hidden />
            <span><strong>{t('itg.resend.failed')}</strong>{failure}</span>
          </div>
        ) : null}
        <DialogHint>{t('itg.resend.hintIdempotent')}</DialogHint>
        <DialogHint>{t('itg.resend.hintSame')}</DialogHint>
      </div>
    </Dialog>
  );
}

/**
 * «Viloyatlarni sinxronlash»: `POST /admin/integration/geo/sync` — Elchi'dan viloyat va tumanlar ro'yxati olinadi
 * (har biri 15 s gacha). Elchi bo'sh ro'yxat qaytarsa yoki javob bermasa — mavjud ro'yxat o'zgarmaydi.
 */
export function GeoSyncDialog({ phone, onClose }: { phone: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const queryClient = useQueryClient();
  const sync = useGeoSyncMutation();
  const [failure, setFailure] = useState<string | null>(null);
  const run = () => {
    setFailure(null);
    sync.mutate(undefined, {
      onSuccess: (result: GeoSyncResult) => {
        void queryClient.invalidateQueries({ queryKey: regionKeys.tree });
        notification.success({
          title: t('itg.geo.doneTitle'),
          description: t('itg.geo.doneText', { regions: result.regions, districts: result.districts, added: result.added, updated: result.updated, deleted: result.deleted }),
          placement: phone ? 'top' : 'bottomRight',
          duration: 6,
        });
        onClose();
      },
      onError: (error) => setFailure(getApiErrorMessage(error)),
    });
  };
  return (
    <Dialog
      open
      title={t('itg.geo.title')}
      description={t('itg.geo.description')}
      icon={<MapPinned />}
      locked={sync.isPending}
      onClose={onClose}
      testId="geo-sync-dialog"
      footer={
        <>
          <DialogCancel onClick={onClose} disabled={sync.isPending}>{failure ? t('dialog.close') : t('itg.cancel')}</DialogCancel>
          <DialogPrimary onClick={run} saving={sync.isPending} savingLabel={t('itg.geo.saving')} icon={<MapPinned />}>{failure ? t('itg.retry') : t('itg.geo.run')}</DialogPrimary>
        </>
      }
    >
      <div className={styles.dialogBody}>
        {failure ? (
          <div className={styles.result} data-tone="danger" role="alert" data-testid="geo-sync-error">
            <CircleX aria-hidden />
            <span><strong>{t('itg.geo.failed')}</strong>{failure}</span>
          </div>
        ) : null}
        <DialogHint>{t('itg.geo.hintSafe')}</DialogHint>
        <DialogHint>{t('itg.geo.hintTime')}</DialogHint>
      </div>
    </Dialog>
  );
}
