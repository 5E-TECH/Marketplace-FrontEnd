import { App } from 'antd';
import axios from 'axios';
import { CircleX, Lock } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useDecideMutation, useFraudActionsQuery, useFraudIncidentQuery, useLeadProductQuery } from '../../../features/adminFraud/api/fraudQueries';
import { decisionOf, displayStatus, readSpam, streamCodeOf } from '../../../features/adminFraud/lib/fraudLogic';
import { ACTION_META, STATUS_META } from '../../../features/adminFraud/lib/fraudLabels';
import { fullDayClock, periodLabel, periodRange, relativeDayClock } from '../../../features/adminFraud/lib/fraudTime';
import type { FraudDecisionAction, FraudIncidentDetail } from '../../../features/adminFraud/model/fraudTypes';
import { FraudErrorBlock } from '../../../features/adminFraud/ui/FraudStates';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useFraudNames } from '../../../features/adminFraud/ui/useFraudNames';
import { getApiErrorCode, getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { useIncidentHeading } from '../model/evidenceData';
import { detectedText, userCode, type NameOf, type Translate } from '../model/incidentText';
import { DecisionPanel, type DecisionRequest } from './DecisionPanel';
import { Evidence, Note, Rows } from './Evidence';
import styles from './IncidentPanel.module.css';

export type PanelLayout = 'desktop' | 'tablet' | 'phone';

type AlertState = { id: string; kind: 'closed' | 'block' | 'notApplicable' | 'failed'; message: string };

interface IncidentPanelProps {
  id: string;
  layout: PanelLayout;
  now: number;
  /** Qaror hodisani yopdi — ro'yxatda keyingisini tanlash uchun. */
  onClosed?: (id: string) => void;
}

/** Sarlavha ostidagi 4 katak — qoidaga qarab (dizayn: sifatsiz trafik, spam, o'z buyurtmasi, soxta tasdiq, yopilgan). */
function headCells(detail: FraudIncidentDetail, name: NameOf, t: Translate, now: number, product: string | null): Array<readonly [string, ReactNode]> {
  // Ism topilmasa — sotuvchi kodi (ro'yxatdagi «Bobur Y. · U-1932» kabi); sahifasiz hodisada «Sahifa» — «—».
  const affiliate = name(detail.affiliateId, detail.affiliateName) ?? (detail.affiliateId ? userCode(detail.affiliateId) : '—');
  const stream = streamCodeOf(detail) ?? '—';
  const detected = detectedText(detail, name, t, now);
  if (detail.rule === 'FAKE_CONFIRM') {
    const week = periodRange('7', now);
    const opener = detail.detectedBy ? t('fr.dd.opened', { name: name(detail.detectedBy, detail.detectedByName) ?? '—', time: relativeDayClock(detail.detectedAt, (clock) => t('fr.list.today', { clock }), now) }) : detected;
    const cells: Array<readonly [string, ReactNode]> = [
      [t('fr.dt.operator'), name(detail.operatorId, detail.operatorName) ?? '—'],
      [t('fr.dt.period'), week ? periodLabel(week) : '—'],
      [t('fr.dt.opened'), opener],
      [t('fr.dt.bonus'), <span className={styles.bracket}>{t('fr.dd.bonus')}</span>],
    ];
    if (detail.status !== 'OPEN') cells[3] = [t('fr.dt.closed'), relativeDayClock(detail.closedAt, (clock) => t('fr.list.today', { clock }), now)];
    return cells;
  }
  if (detail.status !== 'OPEN') {
    return [
      [t('fr.dt.affiliate'), affiliate],
      [t('fr.dt.stream'), stream],
      [t('fr.dt.detected'), detected],
      [t('fr.dt.closed'), relativeDayClock(detail.closedAt, (clock) => t('fr.list.today', { clock }), now)],
    ];
  }
  const third: readonly [string, ReactNode] = detail.rule === 'QUALITY'
    ? [t('fr.dt.product'), product ?? '—']
    : detail.rule === 'SPAM_IP'
      ? [t('fr.dt.ip'), readSpam(detail.evidence).ip ?? '—']
      : [t('fr.dt.lead'), detail.leadId ? leadNumber(detail.leadId) : '—'];
  return [[t('fr.dt.affiliate'), affiliate], [t('fr.dt.stream'), stream], third, [t('fr.dt.detected'), detected]];
}

/** Yopilgan hodisa: «Qaror — faqat o‘qish». */
function ClosedDecision({ detail, name }: { detail: FraudIncidentDetail; name: NameOf }) {
  const { t } = useTranslation();
  const decision = decisionOf(detail);
  const meta = decision ? ACTION_META[decision.action] : null;
  return (
    <>
      <p className={styles.when}><strong>{t('fr.dec.readonlyTitle')}</strong> {t('fr.dec.readonly')}</p>
      <Rows
        rows={[
          [t('fr.closed.decision'), decision && meta ? <Badge tone={meta.tone} icon={meta.icon}>{t(`fr.action.${decision.action}`)}</Badge> : '—'],
          [t('fr.closed.who'), name(decision?.actorId ?? detail.closedBy, decision?.actorName ?? detail.closedByName) ?? '—'],
          [t('fr.closed.when'), fullDayClock(decision?.at ?? detail.closedAt)],
        ]}
      />
      {decision?.reason ? (
        <div className={styles.box}>
          <p className={styles.boxTitle}>{t('fr.closed.reason')}</p>
          <p className={styles.boxText}>{decision.reason}</p>
        </div>
      ) : null}
      <Note icon={Lock}>{t('fr.closed.note')}</Note>
    </>
  );
}

/** Yuklanish skeleti (dizayn «Yuklanish»): sarlavha, 4 katak, dalil qatorlari, qaror bloklari. */
export function IncidentSkeleton() {
  const { t } = useTranslation();
  const bar = (width: number | string, height = 12, radius = 6) => <span aria-hidden className={ui.bar} style={{ width, height, borderRadius: radius }} />;
  return (
    <section className={styles.panel} aria-busy="true" aria-label={t('fr.incidentLoading')} data-layout="skeleton">
      <div className={styles.head}>
        <div className={styles.titleRow}>{bar(420, 20, 8)}{bar(132, 24, 999)}</div>
        <div className={styles.cellsSkeleton} aria-hidden>
          {[0, 1, 2, 3].map((index) => <div key={index}>{bar(56)}{bar(88)}</div>)}
        </div>
      </div>
      <div className={styles.body}>
        <div className={styles.evidence} data-gap="10">
          <p className={styles.when}><strong>{t('fr.ev.title')}</strong></p>
          {[150, 130, 150, 130, 150].map((width, index) => <div key={index} className={styles.skeletonRow}>{bar(width)}{bar(56)}</div>)}
        </div>
        <div className={styles.decision} data-gap="10">
          <p className={styles.when}><strong>{t('fr.dec.title')}</strong></p>
          {bar('100%', 56, 12)}{bar('100%', 56, 12)}{bar('100%', 56, 12)}{bar('100%', 88, 12)}
          <span aria-hidden className={ui.bar} style={{ height: 40, borderRadius: 12, background: 'var(--color-border)' }} />
        </div>
      </div>
    </section>
  );
}

/**
 * Hodisa paneli: sarlavha va 4 katak, dalil, qaror (ochiq) yoki «faqat o‘qish» (yopilgan). Desktopda bitta karta
 * ichida ikki ustun, planshetda uch karta, telefonda ikki karta (R8 — alohida sahifa).
 */
export function IncidentPanel({ id, layout, now, onClosed }: IncidentPanelProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const headingId = useId();
  const query = useFraudIncidentQuery(id);
  const detail = query.data;
  const phone = layout === 'phone';
  const name = useFraudNames([
    [detail?.affiliateId, detail?.affiliateName],
    [detail?.operatorId, detail?.operatorName],
    [detail?.detectedBy, detail?.detectedByName],
    [detail?.closedBy, detail?.closedByName],
    [detail?.decision?.actorId, detail?.decision?.actorName],
    ...(detail?.actions ?? []).map((action) => [action.actorId, action.actorName] as const),
  ]);
  const affiliateActions = useFraudActionsQuery({ affiliateId: detail?.affiliateId ?? undefined, page: 1, limit: 100 }, Boolean(detail?.affiliateId));
  const product = useLeadProductQuery(detail?.leadId, Boolean(detail && !detail.productName && detail.rule !== 'SPAM_IP'));
  const heading = useIncidentHeading(detail, name, t, now);
  const decide = useDecideMutation();
  const [alertState, setAlertState] = useState<AlertState | null>(null);
  const activeAlert = alertState?.id === id ? alertState : null;

  if (query.isPending) return <IncidentSkeleton />;
  if (query.isError || !detail) {
    const missing = axios.isAxiosError(query.error) && query.error.response?.status === 404;
    return (
      <section className={styles.panel} aria-label={t('fr.incident')} data-state="error">
        <FraudErrorBlock
          title={t('fr.error.incident.title')}
          text={missing ? t('fr.error.incident.missing') : t('fr.error.incident.text')}
          error={query.error}
          onRetry={() => void query.refetch()}
          retrying={query.isFetching}
          size="large"
          testId="fraud-incident-error"
        />
      </section>
    );
  }

  const status = displayStatus(detail, detail.actions);
  const statusMeta = STATUS_META[status];
  const affiliate = name(detail.affiliateId, detail.affiliateName) ?? '—';
  const placement = phone ? 'top' as const : 'bottomRight' as const;

  const onDecide = ({ action, reason }: DecisionRequest, onDone: () => void) => {
    decide.mutate({ id: detail.id, action, reason }, {
      onSuccess: (result) => {
        onDone();
        setAlertState(null);
        const closed = result.status !== 'OPEN';
        const titles: Record<FraudDecisionAction, string> = {
          STOP_STREAM: t('fr.toast.STOP_STREAM', { code: streamCodeOf(detail) ?? '—' }),
          WARN: t('fr.toast.WARN', { name: affiliate }),
          BLOCK_AFFILIATE: t('fr.toast.BLOCK_AFFILIATE', { name: affiliate }),
          RELEASE_FEE: t('fr.toast.RELEASE_FEE', { lead: leadNumber(detail.leadId) }),
          HOLD_FEE: t('fr.toast.HOLD_FEE', { lead: leadNumber(detail.leadId) }),
          REVOKE_BONUS: t('fr.toast.REVOKE_BONUS'),
          DISMISS: t('fr.toast.DISMISS'),
        };
        const text = !closed ? t('fr.toast.open') : detail.affiliateId ? t('fr.toast.closedNotify', { name: affiliate }) : t('fr.toast.closed');
        notification.success({ title: titles[action], description: text, placement, duration: 5 });
        if (closed) onClosed?.(detail.id);
      },
      onError: (error) => {
        onDone();
        const code = getApiErrorCode(error);
        const statusCode = axios.isAxiosError(error) ? error.response?.status : undefined;
        if (code === 'FRAUD_INCIDENT_CLOSED' || statusCode === 409) setAlertState({ id, kind: 'closed', message: '' });
        else if (action === 'BLOCK_AFFILIATE' && statusCode === 502) setAlertState({ id, kind: 'block', message: '' });
        else if (code === 'FRAUD_ACTION_NOT_APPLICABLE') setAlertState({ id, kind: 'notApplicable', message: getApiErrorMessage(error).replace(/\.$/, '') });
        else setAlertState({ id, kind: 'failed', message: getApiErrorMessage(error) });
      },
    });
  };

  let alert: ReactNode = null;
  if (activeAlert) {
    const closedClock = detail.status !== 'OPEN' && detail.closedAt ? tashkentClock(Date.parse(detail.closedAt)) : null;
    const [title, text, link] = activeAlert.kind === 'closed'
      ? [t('fr.alert.closed'), closedClock ? t('fr.alert.closedText', { clock: closedClock }) : t('fr.alert.closedTextNoTime'), null]
      : activeAlert.kind === 'block'
        ? [t('fr.alert.block'), t('fr.alert.blockText'), detail.affiliateId ? `/admin/users/${detail.affiliateId}` : '/admin/users']
        : activeAlert.kind === 'notApplicable'
          ? [t('fr.alert.notApplicable'), t('fr.alert.notApplicableText', { message: activeAlert.message }), null]
          : [t('fr.alert.failed'), activeAlert.message, null];
    alert = (
      <div className={ui.alert} role="alert" data-testid="fraud-decision-alert">
        <CircleX aria-hidden />
        <div>
          <p><strong>{title}</strong></p>
          <p>{text}{link ? <> <Link to={link}>{t('fr.alert.users')}</Link></> : null}</p>
        </div>
      </div>
    );
  }

  const cells = headCells(detail, name, t, now, detail.productName ?? product.data ?? null);
  const head = (
    <>
      <div className={styles.titleRow}>
        <h2 id={headingId}>{heading}</h2>
        <Badge tone={statusMeta.tone} icon={statusMeta.icon} testId="fraud-incident-status">{t(`fr.status.${status}`)}</Badge>
      </div>
      <dl className={styles.cells}>
        {cells.map(([dt, dd]) => <div key={dt}><dt>{dt}</dt><dd>{dd}</dd></div>)}
      </dl>
    </>
  );
  const evidence = <Evidence detail={detail} name={name} now={now} affiliateActions={affiliateActions.data?.items} />;
  const decision = detail.status === 'OPEN'
    ? (
      <DecisionPanel
        key={detail.id}
        detail={detail}
        name={name}
        phone={phone}
        affiliateActions={affiliateActions.data?.items}
        saving={decide.isPending}
        onDecide={onDecide}
        alert={alert}
      />
    )
    : <>{alert}<ClosedDecision detail={detail} name={name} /></>;

  if (phone) {
    return (
      <section className={styles.phonePanel} aria-labelledby={headingId} data-testid="fraud-incident" data-incident={detail.id}>
        <div className={styles.phoneCard}>{head}{evidence}</div>
        <div className={styles.phoneCard}>{decision}</div>
      </section>
    );
  }
  return (
    <section className={styles.panel} aria-labelledby={headingId} data-testid="fraud-incident" data-incident={detail.id}>
      <div className={styles.head}>{head}</div>
      <div className={styles.body}>
        <div className={styles.evidence}>{evidence}</div>
        <div className={styles.decision}>{decision}</div>
      </div>
    </section>
  );
}
