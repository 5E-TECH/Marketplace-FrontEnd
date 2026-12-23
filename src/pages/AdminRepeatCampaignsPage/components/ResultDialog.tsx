import { App } from 'antd';
import { ChartNoAxesColumn, CircleAlert, CircleSlash } from 'lucide-react';
import { useState } from 'react';
import { useCancelRepeatCampaignMutation, useRepeatCampaignQuery } from '../../../features/repeatPurchase/api/repeatPurchaseApi';
import { rate } from '../../../features/repeatPurchase/lib/repeatPurchaseRules';
import { channelsText, percentNumber, segmentText } from '../../../features/repeatPurchase/lib/repeatText';
import type { RepeatCampaign } from '../../../features/repeatPurchase/model/repeatPurchaseTypes';
import { money } from '../../../features/sellerFinance/lib/financeFormat';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import b from '../../AdminBroadcastsPage/AdminBroadcastsPage.module.css';
import styles from '../AdminRepeatCampaignsPage.module.css';
import { StatusChip } from './StatusChip';

interface ResultDialogProps {
  item: RepeatCampaign;
  categoryName: (id: string) => string | undefined;
  onClose: () => void;
}

/**
 * Kampaniya natijalari (admin-takroriy-xarid «natijalar»): `GET /admin/repeat-campaigns/{id}` dan yangi holat (kelmasa —
 * ro'yxatdagisi), taklif, segment, kanallar va server sonlari (segment → rozilik yo'q → qabul qiluvchilar → yuborildi →
 * ochdi → buyurtma → tasdiq → yetkazildi, tushum va sotuvchilarga ulush). Rejalashtirilganini bekor qilish — ikki qadamda.
 */
export function ResultDialog({ item, categoryName, onClose }: ResultDialogProps) {
  const { t, language } = useTranslation();
  const { message } = App.useApp();
  const detail = useRepeatCampaignQuery(item.id);
  const cancel = useCancelRepeatCampaignMutation();
  const [confirming, setConfirming] = useState(false);
  const campaign = detail.data ?? item;
  const r = campaign.results;
  const sum = (value: number) => t('sfin.money', { amount: money(value) });
  const num = (value: number) => formatMoney(value);
  const rateText = (part: number, whole: number, key: 'rp.res.rateSent' | 'rp.res.rateOpened' | 'rp.res.rateOrdered') => {
    const value = rate(part, whole);
    return value === null ? null : <small>{t(key, { rate: value })}</small>;
  };

  const runCancel = () => {
    cancel.mutate(campaign.id, {
      onSuccess: () => {
        setConfirming(false);
        void message.success(t('rp.res.cancelDone'));
      },
      onError: () => {
        setConfirming(false);
        void detail.refetch();
      },
    });
  };

  const footer = confirming ? (
    <>
      <DialogCancel onClick={() => setConfirming(false)} disabled={cancel.isPending}>{t('rp.res.cancelBack')}</DialogCancel>
      <DialogPrimary danger shortcut={false} saving={cancel.isPending} icon={<CircleSlash aria-hidden />} onClick={runCancel}>{t('rp.res.cancelConfirm')}</DialogPrimary>
    </>
  ) : (
    <>
      <DialogCancel onClick={onClose}>{t('rp.res.close')}</DialogCancel>
      {campaign.status === 'SCHEDULED' ? (
        <DialogPrimary danger shortcut={false} icon={<CircleSlash aria-hidden />} onClick={() => { cancel.reset(); setConfirming(true); }}>{t('rp.res.cancel')}</DialogPrimary>
      ) : null}
    </>
  );

  return (
    <Dialog
      open
      title={campaign.name}
      description={campaign.createdBy
        ? t('rp.res.created', { time: tashkentDateTime(campaign.createdAt), name: campaign.createdBy.name })
        : t('rp.res.createdNoName', { time: tashkentDateTime(campaign.createdAt) })}
      icon={<ChartNoAxesColumn />}
      tone="neutral"
      width={640}
      locked={cancel.isPending}
      onClose={onClose}
      testId="repeat-result-dialog"
      footer={footer}
    >
      <div className={styles.dialogBody}>
        {detail.isError ? <p className={b.alert} data-tone="warning" role="status"><CircleAlert aria-hidden /><span>{t('rp.res.loadError')}</span></p> : null}
        {confirming ? (
          <div className={styles.cancelBox} role="alert" data-testid="repeat-cancel-confirm"><strong>{t('rp.res.cancel')}</strong><span>{t('rp.res.cancelText')}</span></div>
        ) : null}
        {cancel.isError ? (
          <p className={b.alert} data-tone="danger" role="alert" data-testid="repeat-cancel-error">
            <CircleAlert aria-hidden /><span><strong>{t('rp.res.cancelError')}</strong> — {getApiErrorMessage(cancel.error)}</span>
          </p>
        ) : null}
        <dl className={b.summary}>
          <div><dt>{t('rp.res.status')}</dt><dd><StatusChip status={campaign.status} /></dd></div>
          <div><dt>{t('rp.res.product')}</dt><dd>{campaign.product.name}</dd></div>
          <div>
            <dt>{t('rp.res.offer')}</dt>
            <dd data-testid="repeat-result-offer">{t('rp.res.offerLine', { offer: sum(campaign.offer.offerPrice), regular: sum(campaign.offer.regularPrice), hours: campaign.offerTtlHours })}</dd>
          </div>
          <div><dt>{t('rp.res.share')}</dt><dd>{t('rp.preview.shareLine', { share: sum(campaign.offer.share), percent: percentNumber(campaign.offer.sharePercent, language) })}</dd></div>
          <div><dt>{t('rp.res.segment')}</dt><dd>{segmentText(campaign.segment, categoryName, t)}</dd></div>
          <div><dt>{t('rp.res.channels')}</dt><dd>{channelsText(campaign.channels, t)}</dd></div>
          <div><dt>{t('rp.res.sendAt')}</dt><dd>{tashkentDateTime(campaign.sendAt)}</dd></div>
          {campaign.finishedAt ? <div><dt>{t('rp.res.finished')}</dt><dd>{tashkentDateTime(campaign.finishedAt)}</dd></div> : null}
          {campaign.cancelledAt ? <div><dt>{t('rp.res.cancelled')}</dt><dd>{tashkentDateTime(campaign.cancelledAt)}</dd></div> : null}
          {campaign.lastError ? <div><dt>{t('rp.res.error')}</dt><dd>{campaign.lastError}</dd></div> : null}
        </dl>
        <h3 className={styles.sectionTitle}>{t('rp.res.funnel')}</h3>
        <dl className={styles.funnel} data-testid="repeat-result-funnel">
          <div data-testid="repeat-result-candidates"><dt>{t('rp.res.candidates')}</dt><dd>{num(r.candidates)}</dd></div>
          <div data-testid="repeat-result-excluded"><dt>{t('rp.res.excluded')}</dt><dd>{num(r.excludedNoConsent)}</dd></div>
          <div data-testid="repeat-result-recipients"><dt>{t('rp.res.recipients')}</dt><dd>{num(r.recipients)}</dd></div>
          <div data-testid="repeat-result-sent"><dt>{t('rp.res.sent')}</dt><dd>{num(r.sent)}</dd></div>
          <div data-testid="repeat-result-failed"><dt>{t('rp.res.failed')}</dt><dd>{num(r.failed)}</dd></div>
          <div data-testid="repeat-result-unsubscribed"><dt>{t('rp.res.unsubscribed')}</dt><dd>{num(r.unsubscribed)}</dd></div>
          <div data-testid="repeat-result-opened"><dt>{t('rp.res.opened')}</dt><dd>{num(r.opened)}{rateText(r.opened, r.sent, 'rp.res.rateSent')}</dd></div>
          <div data-testid="repeat-result-ordered"><dt>{t('rp.res.ordered')}</dt><dd>{num(r.ordered)}{rateText(r.ordered, r.opened, 'rp.res.rateOpened')}</dd></div>
          <div data-testid="repeat-result-confirmed"><dt>{t('rp.res.confirmed')}</dt><dd>{num(r.confirmed)}</dd></div>
          <div data-testid="repeat-result-delivered"><dt>{t('rp.res.delivered')}</dt><dd>{num(r.delivered)}{rateText(r.delivered, r.ordered, 'rp.res.rateOrdered')}</dd></div>
          <div data-testid="repeat-result-revenue"><dt>{t('rp.res.revenue')}</dt><dd>{sum(r.revenue)}</dd></div>
          <div data-testid="repeat-result-share"><dt>{t('rp.res.shareTotal')}</dt><dd>{sum(r.shareTotal)}</dd></div>
        </dl>
        <p className={b.hint}>{t('rp.res.note')}</p>
      </div>
    </Dialog>
  );
}
