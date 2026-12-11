import { ChevronRight, CircleCheck, CircleMinus, CircleX, Clock, Info, Lock, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useFeeHoldQuery, useMetricsQuery } from '../../../features/adminFraud/api/fraudQueries';
import { readNote, readQuality, readSpam, summaryText } from '../../../features/adminFraud/lib/fraudLogic';
import { dayClock, periodRange, relativeDayClock } from '../../../features/adminFraud/lib/fraudTime';
import type { FraudAction, FraudIncidentDetail, QualityEvidence } from '../../../features/adminFraud/model/fraudTypes';
import { rich } from '../../../shared/i18n/richText';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { percent, useOperatorWeek, warnAt } from '../model/evidenceData';
import type { NameOf } from '../model/incidentText';
import styles from './IncidentPanel.module.css';

const clockOf = (value: string | null | undefined) => (value ? tashkentClock(Date.parse(value)) : '—');

interface EvidenceProps {
  detail: FraudIncidentDetail;
  name: NameOf;
  now: number;
  /** Sotuvchining barcha choralari (`actions?affiliateId=`) — «avvalgi choralar». */
  affiliateActions: readonly FraudAction[] | undefined;
}

/** «Dalil — tizim hisobladi · …» sarlavhasi. */
function When({ children }: { children: ReactNode }) {
  const { t } = useTranslation();
  return <p className={styles.when}><strong>{t('fr.ev.title')}</strong> {children}</p>;
}

function RuleBox({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className={styles.box}>
      <p className={styles.boxTitle}>{title}</p>
      <p className={styles.boxText}>{children}</p>
    </div>
  );
}

export function Rows({ rows }: { rows: ReadonlyArray<readonly [string, ReactNode]> }) {
  return (
    <dl className={styles.rows}>
      {rows.map(([dt, dd]) => <div key={dt}><dt>{dt}</dt><dd>{dd}</dd></div>)}
    </dl>
  );
}

export function Note({ icon: Icon, children }: { icon: LucideIcon; children: ReactNode }) {
  return <p className={styles.note}><Icon aria-hidden /><span>{children}</span></p>;
}

function MoreLink({ to, children }: { to: string; children: ReactNode }) {
  return <Link to={to} className={styles.link}>{children}<ChevronRight aria-hidden /></Link>;
}

/** Shkala: kulrang yo'l, qizil zona (chegaragacha), chegara chizig'i va qiymat nuqtasi. */
function Gauge({ label, formula, value, limit }: { label: string; formula: string; value: number; limit: number }) {
  const { t } = useTranslation();
  const low = value < limit;
  return (
    <div className={styles.metric}>
      <div className={styles.metricHead}>
        <span className={styles.metricLabel}>{label}<span className={styles.metricFormula}>{formula}</span></span>
        <span className={styles.metricValue}>{value}%</span>
      </div>
      <div className={styles.gauge} role="img" aria-label={t('fr.ev.gaugeAria', { label, value, limit })}>
        <span className={styles.gaugeTrack} />
        <span className={styles.gaugeZone} style={{ width: `${limit}%` }} />
        <span className={styles.gaugeLimit} style={{ left: `${limit}%` }} />
        <span className={styles.gaugeDot} style={{ left: `${Math.min(100, Math.max(0, value))}%` }} />
      </div>
      <div className={styles.scale}><span>0%</span><span className={styles.scaleLimit}>{t('fr.ev.limit', { limit })}</span><span>100%</span></div>
      {low
        ? <span className={styles.verdict} data-tone="danger"><CircleX aria-hidden />{t('fr.ev.below', { limit })}</span>
        : <span className={styles.verdict} data-tone="success"><CircleCheck aria-hidden />{t('fr.ev.above')}</span>}
    </div>
  );
}

function Outcome({ tone, icon, label, note, count }: { tone: BadgeTone; icon: LucideIcon; label: string; note?: string; count: number }) {
  return (
    <li>
      <Badge tone={tone} icon={icon}>{label}</Badge>
      <span className={styles.outcomeNote}>{note}</span>
      <span className={styles.outcomeCount}>{count}</span>
    </li>
  );
}

function QualityPanel({ detail, evidence, now }: { detail: FraudIncidentDetail; evidence: QualityEvidence; now: number }) {
  const { t } = useTranslation();
  const today = tashkentDate(now);
  const platform = useMetricsQuery({ from: today, to: today, groupBy: 'DAY' });
  const totals = platform.data?.leads.totals;
  const { thresholds } = evidence;
  const warned = warnAt(detail, evidence);
  const to = dayClock(evidence.to ?? detail.detectedAt);
  return (
    <>
      <When>
        {warned
          ? t('fr.ev.quality.afterWarn', { from: dayClock(warned), to })
          : t('fr.ev.quality.range', { from: dayClock(evidence.from), to })}
      </When>
      <RuleBox title={t('fr.ev.rule')}>{t('fr.ev.quality.rule', { valid: thresholds.validPercent, confirm: thresholds.confirmPercent, min: thresholds.minLeads })}</RuleBox>
      <div className={styles.metric}>
        <div className={styles.metricHead}>
          <span className={styles.metricLabel}>{t('fr.ev.leads')}</span>
          <span className={styles.metricValue}>{evidence.leads}</span>
        </div>
        {evidence.leads >= thresholds.minLeads
          ? <span className={styles.verdict} data-tone="success"><CircleCheck aria-hidden />{t('fr.ev.minOk', { min: thresholds.minLeads })}</span>
          : <span className={styles.verdict} data-tone="danger"><CircleX aria-hidden />{t('fr.ev.minLow', { min: thresholds.minLeads })}</span>}
        <div className={styles.split} role="img" aria-label={t('fr.ev.barAria', { valid: evidence.valid, invalid: evidence.invalid, duplicate: evidence.duplicate })}>
          {evidence.valid ? <span data-kind="valid" style={{ flexGrow: evidence.valid }} /> : null}
          {evidence.invalid ? <span data-kind="invalid" style={{ flexGrow: evidence.invalid }} /> : null}
          {evidence.duplicate ? <span data-kind="duplicate" style={{ flexGrow: evidence.duplicate }} /> : null}
        </div>
        <div className={styles.legend}>
          <span><i data-kind="valid" aria-hidden />{t('fr.ev.legend.valid', { count: evidence.valid })}</span>
          <span><i data-kind="invalid" aria-hidden />{t('fr.ev.legend.invalid', { count: evidence.invalid })}</span>
          <span><i data-kind="duplicate" aria-hidden />{t('fr.ev.legend.duplicate', { count: evidence.duplicate })}</span>
        </div>
      </div>
      <Gauge
        label={t('fr.ev.validRate')}
        formula={t('fr.ev.validFormula', { leads: evidence.leads, invalid: evidence.invalid, duplicate: evidence.duplicate, valid: evidence.valid })}
        value={evidence.validRate}
        limit={thresholds.validPercent}
      />
      <Gauge
        label={t('fr.ev.confirmRate')}
        formula={t('fr.ev.confirmFormula', { confirmed: evidence.confirmed, valid: evidence.valid })}
        value={evidence.confirmRate}
        limit={thresholds.confirmPercent}
      />
      <div className={styles.metric}>
        <span className={styles.metricLabel}>{t('fr.ev.outcomes')}</span>
        <ul className={styles.outcomes}>
          <Outcome tone="success" icon={CircleCheck} label={t('fr.ev.outcome.confirmed')} count={evidence.confirmed} />
          <Outcome tone="danger" icon={CircleX} label={t('fr.ev.outcome.rejected')} count={evidence.rejected} />
          <Outcome tone="neutral" icon={CircleMinus} label={t('fr.ev.outcome.noContact')} count={evidence.noContact} />
          <Outcome tone="warning" icon={Clock} label={t('fr.ev.outcome.callback')} note={t('fr.ev.outcome.callbackNote')} count={evidence.callback} />
          <Outcome tone="neutral" icon={CircleMinus} label={t('fr.ev.outcome.invalid')} note={t('fr.ev.outcome.invalidNote')} count={evidence.invalid} />
          <Outcome tone="neutral" icon={CircleMinus} label={t('fr.ev.outcome.duplicate')} count={evidence.duplicate} />
        </ul>
        <p className={styles.outcomesFoot}>
          {t('fr.ev.outcomesFoot', { valid: evidence.valid, confirmed: evidence.confirmed, rejected: evidence.rejected, noContact: evidence.noContact, callback: evidence.callback })}
        </p>
      </div>
      {totals && totals.validLeadRate !== null && totals.approveRate !== null ? (
        <p className={styles.compare}>
          {rich(t('fr.ev.compare'), {
            valid: <strong>{Math.round(totals.validLeadRate ?? 0)}%</strong>,
            confirm: <strong>{Math.round(totals.approveRate ?? 0)}%</strong>,
            link: <Link to="/admin/dashboard" className={styles.inlineLink}>{t('fr.ev.dashboard')}</Link>,
          })}
        </p>
      ) : null}
    </>
  );
}

function SpamPanel({ detail, affiliateActions }: { detail: FraudIncidentDetail; affiliateActions: EvidenceProps['affiliateActions'] }) {
  const { t } = useTranslation();
  const evidence = readSpam(detail.evidence);
  const from = clockOf(evidence.firstAt);
  const to = clockOf(evidence.lastAt ?? detail.detectedAt);
  const review = detail.actions.find((action) => action.incidentId === detail.id && action.action === 'REVIEW_HOLD');
  const systemAction = t('fr.ev.spam.systemActionValue', { action: t('fr.action.REVIEW_HOLD'), clock: clockOf(review?.createdAt ?? detail.detectedAt) });
  const leads = evidence.firstAt ? t('fr.ev.spam.leadsValue', { count: evidence.leadsInWindow, from, to }) : t('fr.ev.spam.leadsCount', { count: evidence.leadsInWindow });
  const previous = affiliateActions?.filter((action) => action.actorId !== null && action.incidentId !== detail.id).length;
  const open = detail.status === 'OPEN';
  const rows: Array<readonly [string, ReactNode]> = [[t('fr.ev.spam.leads'), leads], [t('fr.ev.spam.ip'), evidence.ip ?? '—']];
  if (open && evidence.devices !== null) rows.push([t('fr.ev.spam.devices'), t('fr.ev.spam.devicesValue', { count: evidence.devices })]);
  rows.push([t('fr.ev.spam.systemAction'), systemAction]);
  if (open) rows.push([t('fr.ev.spam.previous'), previous === undefined ? '…' : previous ? t('fr.ev.spam.previousCount', { count: previous }) : t('fr.ev.spam.previousNone')]);
  else if (evidence.confirmed !== null) rows.push([t('fr.ev.spam.after'), t('fr.ev.spam.afterValue', { confirmed: evidence.confirmed })]);
  return (
    <>
      <When>{evidence.firstAt ? t('fr.ev.spam.window', { from, to }) : t('fr.ev.system')}</When>
      <RuleBox title={t('fr.ev.rule')}>{t('fr.ev.spam.rule', { window: evidence.windowMinutes, limit: 5 })}</RuleBox>
      <Rows rows={rows} />
      {open ? (
        <>
          <Note icon={Info}>{t('fr.ev.spam.note')}</Note>
          <MoreLink to="/admin/leads?tab=REVIEW">{t('fr.ev.spam.link', { count: evidence.queued ?? evidence.leadsInWindow })}</MoreLink>
        </>
      ) : null}
    </>
  );
}

function SelfOrderPanel({ detail, name, now }: { detail: FraudIncidentDetail; name: NameOf; now: number }) {
  const { t } = useTranslation();
  const hold = useFeeHoldQuery(detail.leadId);
  const week = periodRange('7', now);
  const metrics = useMetricsQuery(week ? { ...week, groupBy: 'AFFILIATE' } : null);
  const row = metrics.data?.leads.rows.find((item) => item.key === detail.affiliateId);
  const affiliate = name(detail.affiliateId, detail.affiliateName) ?? '—';
  const fee = hold.data
    ? hold.data.status === 'RELEASED'
      ? t('fr.ev.self.feeReleased')
      : hold.data.amount !== null ? t('fr.ev.self.feeAmount', { amount: formatMoney(hold.data.amount) }) : t('fr.ev.self.feeNone')
    : hold.isError ? '—' : t('fr.ev.self.feeNone');
  const heldAt = hold.data?.heldAt ?? detail.detectedAt;
  const rows: Array<readonly [string, ReactNode]> = [
    [t('fr.ev.self.lead'), [leadNumber(detail.leadId), detail.productName].filter(Boolean).join(' · ')],
    [t('fr.ev.self.match'), t('fr.ev.self.matchPhone')],
    [t('fr.ev.self.fee'), fee],
    [t('fr.ev.self.held'), t('fr.dd.system', { time: relativeDayClock(heldAt, (clock) => t('fr.list.today', { clock }), now) })],
  ];
  if (row) rows.push([t('fr.ev.self.week', { name: affiliate }), t('fr.ev.self.weekValue', { leads: row.leads ?? 0, confirmed: row.confirmed, delivered: row.delivered })]);
  return (
    <>
      <When>{t('fr.ev.self.when')}</When>
      <RuleBox title={t('fr.ev.rule')}>{t('fr.ev.self.rule')}</RuleBox>
      <Rows rows={rows} />
      <Note icon={Lock}>{t('fr.ev.self.note')}</Note>
    </>
  );
}

function FakeConfirmPanel({ detail, now }: { detail: FraudIncidentDetail; now: number }) {
  const { t } = useTranslation();
  const week = useOperatorWeek(detail.operatorId, now);
  const note = readNote(detail.evidence) ?? summaryText(detail.summary);
  const rows: Array<readonly [string, ReactNode]> = [];
  if (week) {
    const worked = week.row.worked ?? week.row.validLeads ?? null;
    rows.push(
      [t('fr.ev.fake.approve'), worked ? t('fr.ev.fake.approveValue', { rate: Math.round(week.row.approveRate ?? 0), confirmed: week.row.confirmed, worked }) : t('fr.ev.fake.approveShort', { rate: Math.round(week.row.approveRate ?? 0), confirmed: week.row.confirmed })],
      [t('fr.ev.fake.sale'), t('fr.ev.fake.saleValue', { rate: percent(week.row.delivered, week.done), delivered: week.row.delivered, done: week.done })],
      [t('fr.ev.fake.refused'), t('fr.ev.fake.refusedValue', { count: week.row.refused, rate: week.refusedRate })],
      [t('fr.ev.fake.team'), t('fr.ev.fake.teamValue', { rate: percent(week.totals.delivered, week.teamDone), delivered: week.totals.delivered, done: week.teamDone })],
    );
  }
  return (
    <>
      <When>{week ? t('fr.ev.fake.when') : t('fr.ev.manual.when')}</When>
      <RuleBox title={t('fr.ev.note.title', { time: dayClock(detail.detectedAt) })}>{note}</RuleBox>
      {rows.length ? <Rows rows={rows} /> : null}
      <Note icon={Info}>
        {rich(t('fr.ev.fake.note'), { bracket: <span className={styles.bracket}>{t('fr.ev.fake.bracket')}</span> })}
      </Note>
      <div className={styles.links}>
        <MoreLink to="/admin/recordings">{t('fr.ev.fake.recordings')}</MoreLink>
        <MoreLink to="/admin/users">{t('fr.ev.fake.report')}</MoreLink>
      </div>
    </>
  );
}

function ManualPanel({ detail }: { detail: FraudIncidentDetail }) {
  const { t } = useTranslation();
  const note = readNote(detail.evidence) ?? summaryText(detail.summary);
  return (
    <>
      <When>{t('fr.ev.manual.when')}</When>
      <RuleBox title={t('fr.ev.note.title', { time: dayClock(detail.detectedAt) })}>{note}</RuleBox>
    </>
  );
}

/** Dalil bloki — qoida turiga qarab (dizayn: sifatsiz trafik, spam, o'z buyurtmasi, soxta tasdiq, qo'lda ochilgan). */
export function Evidence({ detail, name, now, affiliateActions }: EvidenceProps) {
  const quality = detail.rule === 'QUALITY' ? readQuality(detail.evidence) : null;
  if (quality) return <QualityPanel detail={detail} evidence={quality} now={now} />;
  if (detail.rule === 'SPAM_IP') return <SpamPanel detail={detail} affiliateActions={affiliateActions} />;
  if (detail.rule === 'SELF_ORDER' && detail.leadId) return <SelfOrderPanel detail={detail} name={name} now={now} />;
  if (detail.rule === 'FAKE_CONFIRM') return <FakeConfirmPanel detail={detail} now={now} />;
  return <ManualPanel detail={detail} />;
}
