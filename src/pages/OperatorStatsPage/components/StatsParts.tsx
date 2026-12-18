import { Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { percentText } from '../../../features/operator/lib/operatorStatsView';
import type { OperatorStatsView } from '../../../features/operator/model/operatorStatsTypes';
import type { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../OperatorStatsPage.module.css';

type Translate = ReturnType<typeof useTranslation>['t'];

/** Ko'rsatkichlar qatori: desktopda 6 ustun, planshetda 3 (operator-statistikam.planshet). */
export function TileGrid({ children }: { children: ReactNode }) {
  return <div className={styles.tiles}>{children}</div>;
}

interface TileProps {
  label: string;
  value?: string;
  /** Son yonidagi kichik birlik: « daq», « so‘m». */
  unit?: string;
  sub?: ReactNode;
  extra?: ReactNode;
  skeleton?: boolean;
  testId?: string;
}

/** KPI katagi: yorliq 13, son 28/36, izoh 12. */
export function Tile({ label, value, unit, sub, extra, skeleton = false, testId }: TileProps) {
  if (skeleton) {
    return (
      <div className={styles.tile} aria-hidden>
        <span className={styles.skeleton} style={{ width: 80, height: 12 }} />
        <span className={styles.skeleton} style={{ width: 56, height: 28 }} />
        <span className={styles.skeleton} style={{ width: 110, height: 10 }} />
      </div>
    );
  }
  return (
    <div className={styles.tile} data-testid={testId}>
      <span className={styles.tileLabel}>{label}</span>
      <span className={styles.tileValue}>{value}{unit ? <span className={styles.tileUnit}>{' '}{unit}</span> : null}</span>
      {sub ? <span className={styles.tileSub}>{sub}</span> : null}
      {extra}
    </div>
  );
}

/**
 * Upsell foizi va bonus. Upsell katagida — upsell bonusi (`upsellBonus`, tovar soni bilan). «Bonus» katagi — sotuv
 * bonusi (`salesBonus`): hisoblanmaguncha «— so‘m» (taxta); bonus qaytarib olingan bo'lsa — «Qaytarib olindi: … · Batafsil».
 */
export function UpsellTiles({ t, stats, onBonus }: { t: Translate; stats: OperatorStatsView; onBonus?: () => void }) {
  const cancelled = stats.upsellBonusCancelled ?? 0;
  const sales = typeof stats.salesBonus === 'number' ? stats.salesBonus : null;
  const upsellSub = stats.upsellRate === null
    ? t('ost.sub.upsellNone')
    : stats.upsellBonusCount > 0
      ? t('ost.sub.upsellBonus', { sum: formatMoney(stats.upsellBonus ?? 0), count: stats.upsellBonusCount })
      : t('ost.sub.upsell');
  return (
    <>
      <Tile label={t('ost.kpi.upsell')} value={percentText(stats.upsellRate) ?? '—'} sub={upsellSub} testId="kpi-upsell" />
      <Tile
        label={t('ost.kpi.bonus')}
        value={sales === null ? '—' : formatMoney(sales)}
        unit={t('ost.unit.sum')}
        sub={sales === null ? t('ost.sub.bonusPending') : t('ost.sub.bonusSales')}
        extra={cancelled > 0 ? (
          <span className={styles.revoked}>
            <span className={styles.revokedText}><Undo2 aria-hidden />{t('ost.bonus.revoked', { sum: formatMoney(cancelled) })}</span>
            {onBonus ? <button type="button" className={styles.linkButton} aria-haspopup="dialog" onClick={onBonus} data-testid="bonus-details">{t('ost.bonus.details')}</button> : null}
          </span>
        ) : null}
        testId="kpi-bonus"
      />
    </>
  );
}
