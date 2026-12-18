import { Dropdown } from 'antd';
import { Ban, ChevronRight, CircleX, EllipsisVertical, LockOpen, ShieldAlert, User } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useFraudIncidentQuery } from '../../../features/adminFraud/api/fraudQueries';
import { HOLD_META } from '../../../features/adminFraud/lib/fraudLabels';
import { fullDayClock, holdDay, HOLD_LIMIT_DAYS } from '../../../features/adminFraud/lib/fraudTime';
import type { FeeHold } from '../../../features/adminFraud/model/fraudTypes';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { lookupOr } from '../../../shared/lib/lookup';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { UNKNOWN_STATUS } from '../../../shared/ui/StatusBadge/statusConfig';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import rowMenu from '../../../shared/ui/RowMenu/RowMenu.module.css';
import { userCode, type Translate } from '../../AdminFraudPage/model/incidentText';
import { amountText, decidedByName, heldByName, holdLead, incidentHref, sellerHref, sellerLine, sellerName } from '../model/feeText';
import type { FeeDecision } from '../model/useFeeDecision';
import styles from '../AdminFeeHoldsPage.module.css';

interface Entry {
  key: string;
  tone: 'warning' | 'neutral' | 'success' | 'danger';
  title: string;
  meta: string;
  note?: string | null;
}

/** Tarix: haq ushlandi → hodisa ochildi → qaror (qo'yib yuborildi / bekor qilindi). */
function useEntries(hold: FeeHold, phone: boolean, t: Translate): Entry[] {
  const incident = useFraudIncidentQuery(hold.incidentId).data;
  const held = heldByName(hold, t);
  const entries: Entry[] = [{
    key: 'held',
    tone: 'warning',
    title: t('fh.history.held'),
    meta: phone
      ? t('fh.history.metaShort', { time: fullDayClock(hold.heldAt), who: held })
      : t('fh.history.meta', { time: fullDayClock(hold.heldAt), who: held, how: hold.heldBy ? t('fh.history.admin') : t('fh.history.auto') }),
  }];
  if (hold.incidentId) {
    const opened = incident?.detectedAt ?? hold.heldAt;
    const who = incident?.detectedBy ? incident.detectedByName ?? userCode(incident.detectedBy) : t('fh.row.system');
    const open = incident ? incident.status === 'OPEN' : hold.status === 'HELD';
    entries.push({
      key: 'incident',
      tone: 'neutral',
      title: phone ? t('fh.history.incidentShort') : t('fh.history.incident'),
      meta: phone
        ? t('fh.history.metaShort', { time: fullDayClock(opened), who })
        : t('fh.history.meta', { time: fullDayClock(opened), who, how: open ? t('fh.history.awaiting') : t('fh.history.closed') }),
    });
  }
  if (hold.status !== 'HELD') {
    entries.push({
      key: 'decided',
      tone: hold.status === 'RELEASED' ? 'success' : 'danger',
      title: hold.status === 'RELEASED' ? t('fh.history.released') : t('fh.history.cancelled'),
      meta: t('fh.history.metaShort', { time: fullDayClock(hold.decidedAt), who: decidedByName(hold, t) }),
      note: hold.decisionReason,
    });
  }
  return entries;
}

/** «⋯»: Hodisani ochish, Sotuvchi kartasi (telefon tafsilotida; desktopda havolalar kartada). */
function DetailMenu({ hold }: { hold: FeeHold }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const seller = sellerHref(hold);
  return (
    <Dropdown
      trigger={['click']}
      placement="bottomRight"
      rootClassName={rowMenu.root}
      menu={{
        items: [
          { key: 'incident', icon: <ShieldAlert />, label: t('fh.menu.incident'), disabled: !hold.incidentId },
          { key: 'seller', icon: <User />, label: t('fh.menu.seller'), disabled: !seller },
        ],
        onClick: ({ key }) => {
          if (key === 'incident' && hold.incidentId) void navigate(incidentHref(hold.incidentId));
          if (key === 'seller' && seller) void navigate(seller);
        },
      }}
    >
      <button type="button" className={styles.menuButton} aria-label={t('fh.row.actions', { lead: holdLead(hold) })} title={t('fh.row.actions', { lead: holdLead(hold) })} aria-haspopup="menu">
        <EllipsisVertical aria-hidden />
      </button>
    </Dropdown>
  );
}

interface FeeDetailProps {
  hold: FeeHold;
  now: number;
  /** `panel` — desktop va planshet (ro'yxat yonida / ostida); `phone` — alohida sahifa (R8). */
  layout: 'panel' | 'phone';
  decision: FeeDecision;
}

/** Haq tafsiloti (admin-ushlangan-haqlar o'ng karta; telefonda «Tafsilot» sahifasi). */
export function FeeDetail({ hold, now, layout, decision }: FeeDetailProps) {
  const { t } = useTranslation();
  const phone = layout === 'phone';
  const entries = useEntries(hold, phone, t);
  const meta = lookupOr(HOLD_META, hold.status, UNKNOWN_STATUS);
  const lead = holdLead(hold);
  const seller = sellerHref(hold);
  const day = holdDay(hold.heldAt, now);
  const held = hold.status === 'HELD';
  const alert = decision.alert?.leadId === hold.leadId ? decision.alert : null;

  const rows: { key: string; dt: string; dd: ReactNode; danger?: boolean }[] = phone
    ? [
      { key: 'seller', dt: t('fh.dt.seller'), dd: hold.streamCode ? t('fh.dd.seller', { name: sellerName(hold), code: hold.streamCode }) : sellerName(hold) },
      { key: 'rule', dt: t('fh.dt.rule'), dd: hold.rule ? t(`fr.rule.${hold.rule}`) : '—' },
    ]
    : [
      { key: 'seller', dt: t('fh.dt.seller'), dd: seller ? <Link to={seller} className={styles.ddLink}>{sellerName(hold)}</Link> : sellerName(hold) },
      ...(hold.streamCode ? [{ key: 'stream', dt: t('fh.dt.stream'), dd: hold.productName ? t('fh.dd.stream', { code: hold.streamCode, product: hold.productName }) : hold.streamCode }] : []),
      { key: 'rule', dt: t('fh.dt.rule'), dd: hold.rule ? t('fh.dd.rule', { rule: t(`fr.rule.${hold.rule}`) }) : '—' },
    ];
  rows.push({ key: 'heldBy', dt: t('fh.dt.heldBy'), dd: t('fh.row.by', { who: heldByName(hold, t), time: fullDayClock(hold.heldAt) }) });
  if (held) rows.push({ key: 'term', dt: t('fh.dt.term'), dd: t('fh.dd.term', { day }), danger: day > HOLD_LIMIT_DAYS });
  else rows.push({ key: 'decided', dt: t('fh.dt.decided'), dd: t('fh.dd.decided', { status: t(`fh.status.${hold.status}`), time: fullDayClock(hold.decidedAt), who: decidedByName(hold, t) }) });
  rows.push({ key: 'amount', dt: t('fh.dt.amount'), dd: phone && hold.amount === null && !hold.delivered ? t('fh.dd.amountNone') : amountText(hold, t) });

  const evidence = hold.rule === 'SELF_ORDER'
    ? (phone ? t('fh.evidence.selfOrderShort') : t('fh.evidence.selfOrder', { lead }))
    : t('fh.evidence.text', { reason: hold.reason });
  const evidenceMore = !phone && held
    ? (hold.delivered && hold.amount !== null ? t('fh.evidence.delivered', { amount: formatMoney(hold.amount) }) : t('fh.evidence.notDelivered'))
    : null;

  const badge = <Badge tone={meta.tone} icon={meta.icon} testId="fee-detail-status">{t(`fh.status.${hold.status}`) || t('status.unknown')}</Badge>;

  return (
    <section className={`${ui.card} ${styles.detail}`} data-phone={phone || undefined} aria-labelledby={`fee-detail-${hold.leadId}`} data-testid="fee-detail" data-lead={hold.leadId}>
      {phone ? (
        <>
          <div className={styles.detailHead}>
            <h2 id={`fee-detail-${hold.leadId}`}>{t('fh.detail.section')}</h2>
            <DetailMenu hold={hold} />
          </div>
          <div>{badge}</div>
        </>
      ) : (
        <>
          <div className={styles.detailHead}>
            <h2 id={`fee-detail-${hold.leadId}`}>{t('fh.detail.title', { lead })}</h2>
            <span>{sellerLine(hold)}</span>
          </div>
          <div className={styles.detailMeta}>
            {badge}
            {hold.incidentId ? <Link to={incidentHref(hold.incidentId)} className={ui.link}>{t('fh.menu.incident')}<ChevronRight aria-hidden /></Link> : null}
          </div>
        </>
      )}

      <dl className={styles.detailList} data-phone={phone || undefined}>
        {rows.map((row) => (
          <div key={row.key}>
            <dt>{row.dt}</dt>
            <dd data-danger={row.danger || undefined}>{row.dd}</dd>
          </div>
        ))}
      </dl>

      <div className={styles.evidence}>
        <p>{evidence}</p>
        {evidenceMore ? <p>{evidenceMore}</p> : null}
      </div>

      <div className={styles.history}>
        {phone ? null : <h3>{t('fh.history')}</h3>}
        <ol className={styles.timeline} aria-label={t('fh.history')}>
          {entries.map((entry) => (
            <li key={entry.key} data-tone={entry.tone}>
              <span className={styles.timelineTitle}>{entry.title}</span>
              <span className={styles.timelineMeta}>{entry.meta}</span>
              {entry.note ? <span className={styles.timelineNote}>{entry.note}</span> : null}
            </li>
          ))}
        </ol>
      </div>

      {alert ? (
        <div className={ui.alert} role="alert" data-testid="fee-alert">
          <CircleX aria-hidden />
          <p>{alert.text}</p>
        </div>
      ) : null}

      {held && !phone ? (
        <div className={styles.detailActions}>
          <button type="button" className={`${ui.btn} ${ui.primary} ${styles.releaseButton}`} disabled={!hold.incidentId || decision.saving} onClick={() => decision.open('release', hold)} data-testid="fee-release">
            <LockOpen aria-hidden />
            {t('fh.detail.release')}
          </button>
          <button type="button" className={`${ui.btn} ${ui.dangerSoft}`} disabled={decision.saving} onClick={() => decision.open('cancel', hold)} data-testid="fee-cancel">
            <Ban aria-hidden />
            {t('fh.detail.cancel')}
          </button>
        </div>
      ) : null}
      {held && !hold.incidentId ? <p className={styles.detailNote}>{t('fh.detail.noIncident')}</p> : null}
      {phone ? null : <p className={styles.detailNote}>{t('fh.detail.note')}</p>}
    </section>
  );
}
