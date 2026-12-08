import { ChevronRight, CircleX, Info } from 'lucide-react';
import { Link } from 'react-router-dom';
import type { OperatorStatsRow } from '../../../features/staff/model/operatorTypes';
import type { CallRecord, QueueOperator } from '../../../features/supervisor/model/supervisorTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { addDays, tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { formatAudioTime } from '../../../shared/ui/AudioPlayer/audioTime';
import { percent } from '../../SupervisorOperatorsPage/model/nowRows';
import { stateSinceText } from '../../SupervisorOperatorsPage/model/operatorText';
import styles from '../SupervisorRecordingsPage.module.css';

const IN_CALL = ['IN_CALL', 'RINGING', 'CONNECTING'];

interface OperatorTodayProps {
  operatorId: string;
  name: string;
  live: QueueOperator | null;
  stats: OperatorStatsRow | null;
  /** Bugungi yozuvsiz qo'ng'iroqlar soni va oxirgisi. */
  missing: { count: number; latest: CallRecord | null } | null;
  now: number;
}

/**
 * «Shohruh M. · bugun» (nazoratchi-yozuvlar): holat (suhbatda bo'lsa — qaysi lid bilan va qancha vaqt), urinishlar,
 * tasdiq foizi, birinchi qo'ng'iroq mediani va yozuvsiz qo'ng'iroqlar (hisobotda xato).
 */
export function OperatorTodayCard({ operatorId, name, live, stats, missing, now }: OperatorTodayProps) {
  const { t } = useTranslation();
  const approve = percent(stats?.confirmed, stats?.valid);
  const activity = live?.activity ?? null;
  const inCall = activity && IN_CALL.includes(activity.kind) && activity.leadId ? activity : null;
  const callSince = inCall?.since ? Date.parse(inCall.since) : Number.NaN;
  const since = live && !inCall ? stateSinceText(t, live, now) : null;
  const inCallText = inCall ? t('nrec.op.inCall', { lead: '\u0000', time: Number.isNaN(callSince) ? '—' : formatAudioTime(Math.max(0, Math.floor((now - callSince) / 1000))) }).split('\u0000') : null;
  const latest = missing?.latest ?? null;
  const operatorsHref = `/supervisor/operators?operator=${encodeURIComponent(operatorId)}`;
  return (
    <section className={styles.card} aria-labelledby="call-operator-title" data-testid="call-operator">
      <div className={styles.cardHead}>
        <h2 id="call-operator-title" className={styles.cardTitle}>{t('nrec.op.title', { name })}</h2>
        <Link to={operatorsHref} className={styles.headLink}>{t('nrec.op.link')}<ChevronRight aria-hidden /></Link>
      </div>
      {live ? (
        <p className={styles.stateLine}>
          <span className={styles.stateName}><span className={styles.dot} data-state={live.state} aria-hidden />{t(`staff.ops.state.${live.state}`)}</span>
          {inCallText && inCall ? (
            <span>· {inCallText[0]}<Link to={`/supervisor?lead=${encodeURIComponent(inCall.leadId ?? '')}`} className={styles.leadLink}>{leadNumber(inCall.leadId)}</Link>{inCallText[1]}</span>
          ) : since ? <span>· {since}</span> : null}
        </p>
      ) : null}
      <dl className={styles.facts}>
        <div><dt>{t('nrec.op.attempts')}</dt><dd>{stats ? stats.attempts : '—'}</dd></div>
        <div>
          <dt>{t('nrec.op.approve')}</dt>
          <dd>{approve === null ? '—' : `${approve}%`}{stats && stats.valid ? <> <span className={styles.factsNote}>({stats.confirmed} / {stats.valid})</span></> : null}</dd>
        </div>
        <div>
          <dt>{t('nrec.op.firstCall')}</dt>
          <dd>{stats?.firstCallMedianMinutes == null ? '—' : t('so.d.minutes', { count: stats.firstCallMedianMinutes })}<small>{t('nrec.op.median')}</small></dd>
        </div>
        <div>
          <dt>{t('nrec.op.missing')}</dt>
          <dd>
            {missing === null ? '—' : missing.count > 0 ? (
              <>
                <span className={styles.danger}><CircleX aria-hidden />{latest ? `${missing.count} · ${leadNumber(latest.leadId)}` : missing.count}</span>
                <small>{t('nrec.op.missingSub')}</small>
              </>
            ) : 0}
          </dd>
        </div>
      </dl>
      {/* Telefon (mobil): havola kartaning pastida, to'liq kenglikda. */}
      <Link to={operatorsHref} className={styles.footLink}>{t('nrec.op.link')}<ChevronRight aria-hidden /></Link>
    </section>
  );
}

/** «Sifat bahosi» — 2-bosqich: M1 da baho yo'q, shubhali suhbat «Nizoli» bilan saqlanadi. */
export function QualityCard() {
  const { t } = useTranslation();
  return (
    <section className={styles.card} aria-labelledby="call-quality-title">
      <div className={styles.cardHead}>
        <h2 id="call-quality-title" className={styles.cardTitle}>{t('nrec.q.title')}</h2>
        <span className={styles.stageTag}>{t('nrec.p.stage2')}</span>
      </div>
      <p className={styles.text}>{t('nrec.q.text')}</p>
      <div className={styles.dashed}>{t('nrec.q.placeholder')}</div>
      <p className={styles.note}><Info aria-hidden /><span>{t('nrec.q.note')}</span></p>
    </section>
  );
}

/** «1 ta suhbat yozuvsiz qoldi — hisobotda xato» (TEL-3): har qo'ng'iroqda yozuv bo'lishi shart. */
export function MissingBanner({ count, latest, now, onOpen }: { count: number; latest: CallRecord | null; now: number; onOpen: () => void }) {
  const { t } = useTranslation();
  const at = latest ? Date.parse(latest.requestedAt) : Number.NaN;
  const day = Number.isNaN(at) ? null : tashkentDate(at);
  const today = tashkentDate(now);
  const when = Number.isNaN(at) ? '' : day === today
    ? t('nrec.when.today', { time: tashkentClock(at) })
    : day === addDays(today, -1) ? t('nrec.when.yesterday', { time: tashkentClock(at) }) : `${day?.split('-').reverse().join('.')}, ${tashkentClock(at)}`;
  const call = latest ? [leadNumber(latest.leadId), latest.customerName, latest.operatorName].filter(Boolean).join(' · ') : '';
  return (
    <div className={styles.banner} role="alert" data-testid="calls-missing-banner">
      <CircleX aria-hidden />
      <div className={styles.bannerBody}>
        <p className={styles.bannerTitle}>{t('nrec.banner.title', { count })}</p>
        {latest ? <p className={styles.bannerText}>{t(count > 1 ? 'nrec.banner.textMany' : 'nrec.banner.text', { call, when })}</p> : null}
        <button type="button" className={styles.bannerLink} onClick={onOpen}>{t(count > 1 ? 'nrec.banner.openMany' : 'nrec.banner.open')}</button>
      </div>
    </div>
  );
}
