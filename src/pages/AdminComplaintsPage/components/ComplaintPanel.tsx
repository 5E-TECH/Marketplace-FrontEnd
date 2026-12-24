import { App } from 'antd';
import { ExternalLink, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import { usePersonNames } from '../../../features/adminFraud/api/fraudQueries';
import { FraudErrorBlock } from '../../../features/adminFraud/ui/FraudStates';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useComplaintQuery, useReviewComplaintMutation } from '../../../features/complaints/api/complaintsQueries';
import { parseComplaintText } from '../../../features/complaints/lib/complaintRules';
import type { Complaint } from '../../../features/complaints/model/complaintTypes';
import { STATUS_META, complaintTime } from '../../../features/complaints/ui/complaintLabels';
import { orderNumber } from '../../../features/orders/lib/orderView';
import { getApiErrorCode, getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { shortPersonName } from '../../../shared/lib/personName';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { CloseForm } from './CloseForm';
import styles from '../AdminComplaintsPage.module.css';

type Layout = 'desktop' | 'phone';

interface PanelProps {
  layout: Layout;
  now: number;
  /** Ko'rib chiqish yoki yopishdan oldin: shikoyat tanlovda qoladi (filtrdan chiqsa ham panel yopilmaydi). */
  onAct?: () => void;
}

/** «Shikoyat #15» — sarlavha, 4 katak, mijoz aytgani va faktlar (chap), qaror (o'ng; telefonda pastda). */
export function ComplaintPanel({ id, layout, now, onAct }: PanelProps & { id: string }) {
  const { t } = useTranslation();
  const query = useComplaintQuery(id);
  const complaint = query.data;
  if (query.isPending) return <PanelSkeleton layout={layout} />;
  if (!complaint) {
    return (
      <section className={styles.panel} data-state="error" data-layout={layout} data-testid="complaint-panel-error">
        <FraudErrorBlock title={t('cmp.error.detail.title')} text={t('cmp.error.detail.text')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} size="large" />
      </section>
    );
  }
  return <PanelBody complaint={complaint} layout={layout} now={now} onAct={onAct} />;
}

function PanelBody({ complaint, layout, now, onAct }: PanelProps & { complaint: Complaint }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const review = useReviewComplaintMutation();
  const names = usePersonNames([complaint.reviewedBy]);
  const parsed = parseComplaintText(complaint.text);
  const meta = STATUS_META[complaint.status];
  const phone = layout === 'phone';
  const reviewer = complaint.reviewedBy ? names.get(complaint.reviewedBy) : null;
  const source = t(`cmp.source.${complaint.source}`);
  // BE-137: saytdan kelgan shikoyatda lid, sotuvchi, mahsulot va yozuvchi bo'lmasligi mumkin.
  const { leadId, affiliateId, productId } = complaint;
  const author = complaint.createdByName ? shortPersonName(complaint.createdByName) : complaint.createdBy ? `#${complaint.createdBy}` : t('cmp.panel.byCustomer');

  const takeForReview = () => {
    onAct?.();
    review.mutate(complaint.id, {
      onSuccess: () => notification.success({ key: `complaint-review-${complaint.id}`, title: t('cmp.toast.reviewed'), placement: phone ? 'top' : 'bottomRight', duration: 4 }),
      onError: (error) => notification.warning({
        key: `complaint-review-error-${complaint.id}`,
        title: getApiErrorCode(error) === 'COMPLAINT_STATUS_CONFLICT' ? t('cmp.toast.conflict') : t('cmp.close.failed'),
        description: getApiErrorMessage(error),
        placement: phone ? 'top' : 'bottomRight',
        duration: 6,
      }),
    });
  };

  const head = (
    <div className={styles.head}>
      <div className={styles.titleRow}>
        <h2>{t('cmp.panel.title', { id: complaint.id })}</h2>
        <Badge tone={meta.tone} icon={meta.icon} testId="complaint-status">{t(`cmp.status.${complaint.status}`)}</Badge>
      </div>
      <dl className={styles.cells}>
        <div><dt>{t('cmp.f.reason')}</dt><dd>{parsed.reason ? t(`cmp.reason.${parsed.reason}` as TranslationKey) : t('cmp.f.reasonFree')}</dd></div>
        <div>
          <dt>{t('cmp.f.seller')}</dt>
          <dd>{affiliateId ? <Link to={`/admin/users/${encodeURIComponent(affiliateId)}`} className={styles.inlineLink}>{complaint.affiliateName ?? `#${affiliateId}`}</Link> : <span className={styles.mutedValue}>{t('cmp.f.sellerNone')}</span>}</dd>
        </div>
        <div><dt>{t('cmp.f.product')}</dt><dd>{complaint.productName ?? (productId ? `#${productId}` : <span className={styles.mutedValue}>{t('cmp.f.productNone')}</span>)}</dd></div>
        <div><dt>{t('cmp.f.createdAt')}</dt><dd>{complaintTime(complaint.createdAt, t, now)}</dd></div>
      </dl>
    </div>
  );

  const evidence = (
    <div className={styles.evidence}>
      <p className={styles.when}>
        {t('cmp.panel.written', { who: author, source, time: complaintTime(complaint.createdAt, t, now) })}
      </p>
      <div className={styles.box}>
        <p className={styles.boxTitle}>{t('cmp.panel.said')}</p>
        <p className={styles.boxText} data-testid="complaint-text">{parsed.words || t('cmp.panel.noWords')}</p>
      </div>
      <dl className={styles.rows}>
        {parsed.channel ? <div><dt>{t('cmp.f.channel')}</dt><dd>{parsed.channel}</dd></div> : null}
        <div><dt>{t('cmp.f.customer')}</dt><dd>{complaint.customerName ?? '—'} · {complaint.customerPhone}</dd></div>
        <div>
          <dt>{t('cmp.f.lead')}</dt>
          <dd>{leadId ? <Link to={`/admin/leads/${encodeURIComponent(leadId)}`} className={styles.inlineLink} data-testid="complaint-lead-link">{leadNumber(leadId)}</Link> : <span className={styles.mutedValue}>{t('cmp.f.leadNone')}</span>}</dd>
        </div>
        <div>
          <dt>{t('cmp.f.order')}</dt>
          <dd>{complaint.orderId ? <Link to={`/admin/orders/${encodeURIComponent(complaint.orderId)}`} className={styles.inlineLink}>{orderNumber({ id: complaint.orderId, leadId })}</Link> : <span className={styles.mutedValue}>{t('cmp.f.orderNone')}</span>}</dd>
        </div>
        {complaint.claimedOrderNumber ? <div><dt>{t('cmp.f.claimedOrder')}</dt><dd>{complaint.claimedOrderNumber}</dd></div> : null}
        <div><dt>{t('cmp.f.stream')}</dt><dd>{complaint.stream ? <span className={styles.code}>{complaint.stream.code}</span> : <span className={styles.mutedValue}>{t('cmp.f.streamNone')}</span>}</dd></div>
        <div>
          <dt>{t('cmp.f.creative')}</dt>
          <dd>{complaint.creativeId && productId ? <Link to={`/admin/products/${encodeURIComponent(productId)}`} className={styles.inlineLink}>#{complaint.creativeId}</Link> : <span className={styles.mutedValue}>{t('cmp.f.creativeNone')}</span>}</dd>
        </div>
        <div><dt>{t('cmp.f.source')}</dt><dd>{source}</dd></div>
        {complaint.reviewedBy && complaint.status !== 'CLOSED' ? (
          <div><dt>{t('cmp.f.reviewedBy')}</dt><dd>{t('cmp.f.reviewedValue', { name: reviewer ?? `#${complaint.reviewedBy}`, time: complaintTime(complaint.reviewedAt, t, now) })}</dd></div>
        ) : null}
      </dl>
      {complaint.verified ? null : (
        <p className={styles.note} data-testid="complaint-unverified">
          <Info aria-hidden />
          <span>{t('cmp.panel.unverified')}</span>
        </p>
      )}
      {leadId ? (
        <p className={styles.note}>
          <Info aria-hidden />
          <span>{t('cmp.panel.recording')} <Link to={`/admin/leads/${encodeURIComponent(leadId)}#lead-attempts`} className={styles.inlineLink}>{t('cmp.panel.openLead')}</Link></span>
        </p>
      ) : null}
    </div>
  );

  const decision = (
    <div className={styles.decision} data-testid="complaint-decision">
      {complaint.status === 'CLOSED' ? (
        <>
          <p className={styles.when}><strong>{t('cmp.d.title')}</strong></p>
          <dl className={styles.rows}>
            <div>
              <dt>{t('cmp.d.who')}</dt>
              <dd>{t('cmp.d.whoValue', { name: complaint.closedByName ? shortPersonName(complaint.closedByName) : `#${complaint.closedBy ?? '—'}`, time: complaintTime(complaint.closedAt, t, now) })}</dd>
            </div>
            <div>
              <dt>{t('cmp.d.measures')}</dt>
              <dd data-testid="complaint-measures">{complaint.measures.length ? complaint.measures.map((measure) => t(`cmp.m.${measure}`)).join(', ') : t('cmp.d.none')}</dd>
            </div>
          </dl>
          <div className={styles.box}>
            <p className={styles.boxTitle}>{t('cmp.d.comment')}</p>
            <p className={styles.boxText} data-testid="complaint-close-comment">{complaint.closeComment ?? '—'}</p>
          </div>
          {complaint.fraudIncidentId ? (
            <Link to={`/admin/fraud?incident=${encodeURIComponent(complaint.fraudIncidentId)}&state=ALL&period=all`} className={styles.link}>
              <ExternalLink aria-hidden />
              {t('cmp.d.incident', { id: complaint.fraudIncidentId })}
            </Link>
          ) : null}
        </>
      ) : (
        <>
          <p className={styles.when}><strong>{t('cmp.a.decision')}</strong></p>
          {complaint.status === 'NEW' ? (
            <div className={styles.reviewRow}>
              <button type="button" className={`${ui.btn} ${styles.reviewButton}`} onClick={takeForReview} disabled={review.isPending} aria-busy={review.isPending || undefined} data-testid="complaint-review">
                {review.isPending ? t('cmp.a.reviewing') : t('cmp.a.review')}
              </button>
              <p className={styles.decisionNote}>{t('cmp.a.reviewHint')}</p>
            </div>
          ) : null}
          <CloseForm key={complaint.id} complaint={complaint} phone={phone} onAct={onAct} />
        </>
      )}
    </div>
  );

  return (
    <section className={styles.panel} data-layout={layout} aria-label={t('cmp.panel.title', { id: complaint.id })} data-testid="complaint-panel">
      {head}
      <div className={styles.body}>
        {evidence}
        {decision}
      </div>
    </section>
  );
}

function PanelSkeleton({ layout }: { layout: Layout }) {
  return (
    <section className={styles.panel} data-layout={layout} aria-busy="true">
      <div className={styles.head}>
        <span className={styles.skeletonLine} style={{ width: 180, height: 22 }} />
        <span className={styles.skeletonLine} style={{ width: '100%', height: 56 }} />
      </div>
      <div className={styles.body}>
        <div className={styles.evidence}>
          {[220, 260, 200, 240].map((width, index) => <span key={index} className={styles.skeletonLine} style={{ width, height: 14 }} />)}
        </div>
        <div className={styles.decision}>
          {[160, 300, 300, 120].map((width, index) => <span key={index} className={styles.skeletonLine} style={{ width, height: 14 }} />)}
        </div>
      </div>
    </section>
  );
}
