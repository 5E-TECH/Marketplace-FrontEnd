import { CloudOff, RefreshCw } from 'lucide-react';
import type { ReactNode } from 'react';
import { percentOf } from '../../../features/operatorProfile/lib/profileView';
import type { OperatorTodayStats, TeamTodayStats } from '../../../features/operatorProfile/model/operatorProfileTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMinutes, isLongMinutes } from '../../../shared/lib/duration';
import { groupMoneyDigits } from '../../../shared/lib/money';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../SupervisorOperatorProfilePage.module.css';

export interface TodaySectionProps {
  /** loading — skelet (holatlar 6), error — «Profil ochilmadi», ready — ko'rsatkichlar (yo'q qiymat — «—»). */
  status: 'loading' | 'error' | 'ready';
  today: OperatorTodayStats | null;
  team: TeamTodayStats | null;
  /** «14.01.2027» */
  date: string;
  /** «14:37» — ma'lumot qaysi paytgacha. */
  time: string;
  /** Ma’lumot kam: qiymatlar «—», urinishlar ostida «hali qo‘ng‘iroq yo‘q». */
  sparse: boolean;
  phone: boolean;
  onRetry: () => void;
}

const num = (value: number | null | undefined) => (value == null ? '—' : groupMoneyDigits(String(value)));

/**
 * «Bugun» (nazoratchi-operator-profili): urinishlar, tasdiqlangan, tasdiq foizi (jamoa bilan), birinchi qo'ng'iroq
 * medianasi, upsell va bonus (TZ'da yo'q — joy egasi). Telefonda sarlavha karta tashqarisida, ko'rsatkichlar kartalarda.
 */
export function TodaySection({ status, today, team, date, time, sparse, phone, onRetry }: TodaySectionProps) {
  const { t } = useTranslation();
  const stats = sparse ? null : today;
  const ready = status === 'ready';
  const sub = !ready || sparse ? date : phone ? t('opr.today.subShort', { time }) : t('opr.today.sub', { date, time });

  let body: ReactNode;
  if (status === 'loading') {
    body = (
      <>
        <div className={styles.kpis} aria-hidden>
          {Array.from({ length: 6 }, (_, index) => <div key={index} className={styles.skeleton}><span className={styles.bone} /><span className={styles.bone} /><span className={styles.bone} /></div>)}
        </div>
        <p className={styles.loading} role="status"><span className={styles.spinner} aria-hidden />{t('opr.loading')}</p>
      </>
    );
  } else if (status === 'error') {
    body = (
      <div className={styles.error} role="alert" data-testid="profile-error">
        <span className={styles.errorIcon} aria-hidden><CloudOff /></span>
        <div className={styles.errorBody}>
          <p>{t('opr.error.title')}</p>
          <p>{t('opr.error.text')}</p>
          <div><button type="button" className={styles.secondary} onClick={onRetry}><RefreshCw aria-hidden />{t('opr.error.retry')}</button></div>
        </div>
      </div>
    );
  } else {
    const approve = percentOf(stats?.confirmed, stats?.valid);
    const teamApprove = percentOf(team?.confirmed, team?.valid);
    const first = stats?.firstCallMedianMinutes ?? null;
    const answered = stats?.answered ?? null;
    let attemptsSub: string | null = null;
    if (sparse || stats?.attempts === 0) attemptsSub = t('opr.today.noCalls');
    else if (stats && answered !== null) attemptsSub = t('so.d.attemptsSub', { answered, missed: Math.max(0, stats.attempts - answered) });
    let approveSub: string | null = null;
    if (stats?.valid) {
      approveSub = teamApprove === null
        ? t('so.d.approveSub', { part: num(stats.confirmed), whole: num(stats.valid) })
        : t('opr.today.approveSub', { part: num(stats.confirmed), whole: num(stats.valid), team: teamApprove });
    }
    let firstSub: string | null = null;
    if (first !== null) firstSub = team?.firstCallMedianMinutes == null ? t('so.d.median') : t('opr.today.firstSub', { team: team.firstCallMedianMinutes });
    const tiles = [
      { key: 'attempts', label: t('so.d.attempts'), value: num(stats?.attempts), sub: attemptsSub },
      { key: 'confirmed', label: t('so.d.confirmed'), value: num(stats?.confirmed), sub: stats ? t('so.d.confirmedSub') : null },
      { key: 'approve', label: t('so.d.approve'), value: approve === null ? '—' : `${approve}%`, sub: approveSub },
      { key: 'first', label: t('so.d.firstCall'), value: first === null ? '—' : isLongMinutes(first) ? formatMinutes(t, first) : <>{first} <small>{t('opr.unit.minutes')}</small></>, sub: firstSub },
      { key: 'upsell', label: t('so.d.upsell'), value: stats?.upsellRate == null ? '—' : `${stats.upsellRate}%`, sub: t('opr.tz.upsell') },
      { key: 'bonus', label: t('so.d.bonus'), value: stats?.bonusAmount == null ? '—' : t('opr.money', { amount: formatMoney(stats.bonusAmount) }), sub: t('opr.tz.sum') },
    ];
    body = (
      <div className={phone ? styles.phoneKpis : styles.kpis}>
        {tiles.map((tile) => (
          <div key={tile.key} className={styles.kpi} data-testid={`today-${tile.key}`}>
            <span className={styles.kpiLabel}>{tile.label}</span>
            <span className={styles.kpiValue}>{tile.value}</span>
            {tile.sub ? <span className={styles.kpiSub}>{tile.sub}</span> : null}
          </div>
        ))}
      </div>
    );
  }

  const live = ready && !sparse ? (
    <div className={styles.headSide}>
      <span className={styles.live}><RefreshCw aria-hidden />{t('nq.live')} · <strong>{time}</strong></span>
    </div>
  ) : null;

  // Telefon (to'ldirilgan): sarlavha karta tashqarisida, 2 ustunli ko'rsatkich kartalari.
  if (phone && ready) {
    return (
      <section className={styles.phoneBlock} aria-labelledby="opr-today" data-order="today" data-testid="today-section">
        <div className={styles.phoneHead}>
          <h2 id="opr-today">{t('opr.today.title')}</h2>
          <span className={styles.headSub}>{sub}</span>
        </div>
        {body}
      </section>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="opr-today" aria-busy={status === 'loading' || undefined} data-order="today" data-testid="today-section">
      <div className={styles.head}>
        <div className={styles.headText}>
          <h2 id="opr-today">{t('opr.today.title')}</h2>
          <span className={styles.headSub}>{sub}</span>
        </div>
        {live}
      </div>
      {body}
    </section>
  );
}
