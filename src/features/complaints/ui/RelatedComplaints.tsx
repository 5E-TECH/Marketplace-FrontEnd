import { App } from 'antd';
import { Info, MessageSquareWarning, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { orderNumber } from '../../orders/lib/orderView';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { Section } from '../../../shared/ui/RecordCard/RecordCard';
import { useComplaintScanQuery } from '../api/complaintsQueries';
import { RELATED_PAGES } from '../api/complaintsApi';
import { relatedComplaints, type ComplaintTarget } from '../lib/complaintRules';
import { ComplaintDialog } from './ComplaintDialog';
import { STATUS_META, complaintTime, complaintTitle } from './complaintLabels';
import styles from './RelatedComplaints.module.css';

interface RelatedComplaintsProps {
  kind: 'lead' | 'order';
  leadId: string;
  orderId: string | null;
  /** Sotuvchi: ro'yxat shu bo'yicha olinadi; `null` — noma'lum (eng yangilari ichidan qidiriladi). */
  affiliateId: string | null;
  /** Sayt lidi — sotuvchisiz: shikoyat yozilmaydi (backend 409), ro'yxat so'ralmaydi. */
  noSeller: boolean;
  customerName: string;
  productId: string | null;
  productName: string;
  phone: boolean;
}

/**
 * «Mijoz shikoyatlari» bo'limi — admin lid va buyurtma kartasida (FE-47, 2-mezon): shu lid / buyurtma bo'yicha yozilgan
 * shikoyatlar va «Shikoyat yozish». Backend ro'yxatni lid bo'yicha filtrlamaydi — sotuvchining eng yangi shikoyatlari
 * (≤ 500) olinib, shu lidniki ajratiladi (taklif: `leadId` / `orderId` filtri).
 */
export function RelatedComplaints({ kind, leadId, orderId, affiliateId, noSeller, customerName, productId, productName, phone }: RelatedComplaintsProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const scan = useComplaintScanQuery(affiliateId, !noSeller);
  const [writing, setWriting] = useState(false);
  const items = scan.data ? relatedComplaints(scan.data.items, { leadId, orderId }) : [];
  const target: ComplaintTarget = kind === 'order' && orderId ? { orderId } : { leadId };

  const write = noSeller ? null : (
    <button type="button" className={styles.write} onClick={() => setWriting(true)} data-testid="complaint-write">
      <MessageSquareWarning aria-hidden />
      {t('cmp.rel.write')}
    </button>
  );

  let body;
  if (noSeller) body = <p className={styles.note}><Info aria-hidden /><span>{t('cmp.rel.noSeller')}</span></p>;
  else if (scan.isPending) body = <p className={styles.muted} role="status">{t('cmp.rel.loading')}</p>;
  else if (scan.isError) {
    body = (
      <div className={styles.error} role="alert">
        <span>{t('cmp.rel.error')}</span>
        <button type="button" className={styles.retry} onClick={() => void scan.refetch()} disabled={scan.isFetching}><RefreshCw aria-hidden />{t('cmp.rel.retry')}</button>
      </div>
    );
  } else if (!items.length) body = <p className={styles.muted} data-testid="complaints-empty">{t('cmp.rel.empty')}</p>;
  else {
    body = (
      <ul className={styles.list}>
        {items.map((item) => {
          const meta = STATUS_META[item.status];
          return (
            <li key={item.id} data-testid={`related-complaint-${item.id}`}>
              <Link to={`/admin/complaints?id=${encodeURIComponent(item.id)}&status=ALL`} className={styles.item}>
                <span className={styles.itemTop}>
                  <span className={styles.itemTitle}>{complaintTitle(item, t)}</span>
                  <Badge tone={meta.tone} icon={meta.icon}>{t(`cmp.status.${item.status}`)}</Badge>
                </span>
                <span className={styles.itemMeta}>
                  {t('cmp.rel.item', { id: item.id, time: complaintTime(item.createdAt, t) })}
                  {item.createdByName ? ` · ${item.createdByName}` : ''}
                </span>
                {item.status === 'CLOSED' && item.closeComment ? <span className={styles.itemComment}>{item.closeComment}</span> : null}
              </Link>
            </li>
          );
        })}
      </ul>
    );
  }

  return (
    <Section
      title={t('cmp.rel.title')}
      description={kind === 'order' ? t('cmp.rel.descOrder') : t('cmp.rel.descLead')}
      link={write}
      phone={phone}
      id={`${kind}-complaints`}
    >
      <div data-testid="related-complaints">
        {body}
        {scan.data?.partial ? <p className={styles.partial}>{t('cmp.rel.partial', { n: RELATED_PAGES * 100 })}</p> : null}
      </div>
      {writing ? (
        <ComplaintDialog
          admin
          target={target}
          productId={productId}
          subtitle={t('cmp.rel.subtitle', { name: customerName, lead: leadNumber(leadId), product: productName })}
          summary={[
            { label: t('cmp.sum.lead'), value: `${leadNumber(leadId)} · ${customerName}` },
            ...(orderId ? [{ label: t('cmp.sum.order'), value: orderNumber({ id: orderId, leadId }) }] : []),
          ]}
          onClose={() => setWriting(false)}
          onSent={(complaint) => {
            setWriting(false);
            notification.success({
              title: t('cmp.toast.sent'),
              description: t('cmp.toast.sentText', { time: tashkentClock(Date.parse(complaint.createdAt)) }),
              placement: 'bottomRight',
              duration: 5,
            });
          }}
        />
      ) : null}
    </Section>
  );
}
