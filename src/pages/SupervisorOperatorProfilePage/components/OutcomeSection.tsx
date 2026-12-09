import { CircleCheck, TriangleAlert } from 'lucide-react';
import { rangeLabel, refusalRate, teamComparison } from '../../../features/operatorProfile/lib/profileView';
import type { OperatorPeriodStats } from '../../../features/operatorProfile/model/operatorProfileTypes';
import { rich } from '../../../shared/i18n/richText';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { groupMoneyDigits } from '../../../shared/lib/money';
import { Badge } from '../../../shared/ui/Badge/Badge';
import styles from '../SupervisorOperatorProfilePage.module.css';

const num = (value: number | null | undefined) => (value == null ? '—' : groupMoneyDigits(String(value)));
const PARTS = ['received', 'refused', 'open'] as const;

/**
 * «Tasdiqlaganlari qanday yakunlandi» (TZ 7): oxirgi 7 kunda tasdiqlagan buyurtmalaridan mijoz oldi / olmadi / hali
 * yakunlanmagan; rad foizi = olmadi / (oldi + olmadi), jamoa o'rtachasi bilan — belgi faqat «yuqori / yuqori emas»
 * («ancha» chegarasi TZ'da yo'q). Ma'lumot yo'q (taklif endpointi 404) — qiymatlar «—», chiziq kulrang.
 */
export function OutcomeSection({ stats, range, phone }: { stats: OperatorPeriodStats | null; range: { from: string; to: string }; phone: boolean }) {
  const { t } = useTranslation();
  const total = stats?.total ?? null;
  const rate = refusalRate(total);
  const teamRate = refusalRate(stats?.team);
  const compare = teamComparison(rate, teamRate);
  const finished = total ? total.received + total.refused : null;
  const counts = { received: total?.received ?? null, refused: total?.refused ?? null, open: total?.open ?? null };
  const label = rangeLabel(range.from, range.to);
  const team = stats?.team ?? null;

  return (
    <section className={styles.card} aria-labelledby="opr-rad" data-order="outcome" data-testid="outcome-section">
      <div className={styles.head}>
        <div className={styles.headText}>
          <h2 id="opr-rad">{t(phone ? 'opr.rad.titleShort' : 'opr.rad.title')}</h2>
          <span className={styles.headSub}>{phone ? label : t('opr.rad.sub', { range: label })}</span>
        </div>
      </div>
      <div className={styles.outcome}>
        <div className={styles.outcomeRate}>
          <span className={styles.kpiLabel}>{t('opr.rad.rate')}</span>
          <span className={styles.kpiValue} data-tone={compare === 'above' ? 'danger' : undefined} data-testid="outcome-rate">{rate === null ? '—' : `${rate}%`}</span>
          {total ? <span className={styles.kpiSub}>{t('opr.rad.finished', { refused: num(total.refused), finished: num(finished) })}</span> : null}
          {compare ? (
            <span>
              {compare === 'above'
                ? <Badge tone="warning" icon={TriangleAlert} testId="outcome-badge">{t('opr.rad.above')}</Badge>
                : <Badge tone="success" icon={CircleCheck} testId="outcome-badge">{t('opr.rad.notAbove')}</Badge>}
            </span>
          ) : null}
        </div>
        <div className={styles.outcomeSplit}>
          <span className={styles.outcomeOf}>{rich(t('opr.rad.of'), { count: <strong>{num(total?.confirmed)}</strong> })}</span>
          {total && total.confirmed > 0 ? (
            <div className={styles.bar} role="img" aria-label={t('opr.rad.bar', { total: num(total.confirmed), received: num(total.received), refused: num(total.refused), open: num(total.open) })}>
              {PARTS.map((part) => <span key={part} data-part={part} style={{ flexGrow: counts[part] ?? 0 }} />)}
            </div>
          ) : <div className={styles.bar} aria-hidden><span /></div>}
          <div className={styles.legend}>
            {PARTS.map((part) => (
              <span key={part}><i data-part={part} aria-hidden />{t(`opr.rad.${part}`)} <strong>{num(counts[part])}</strong></span>
            ))}
          </div>
          <p className={styles.outcomeTeam}>
            {team && teamRate !== null ? rich(t('opr.rad.team'), {
              rate: <strong>{`${teamRate}%`}</strong>,
              refused: num(team.refused),
              finished: num(team.received + team.refused),
            }) : t('opr.rad.teamNone')}
          </p>
        </div>
      </div>
      <p className={styles.text}>{t('opr.rad.tz')}</p>
    </section>
  );
}
