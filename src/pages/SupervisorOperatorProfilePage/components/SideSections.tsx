import { CircleX, Info } from 'lucide-react';
import { fullDay } from '../../../features/operatorProfile/lib/profileView';
import type { BonusRequest, BonusRevoked } from '../../../features/operatorProfile/model/operatorProfileTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import styles from '../SupervisorOperatorProfilePage.module.css';

/** «Sifat bahosi» — 2-bosqich: baholash varaqasi mezonlari TZ'da yo'q; hozircha nizoli belgilash bilan saqlash. */
export function QualitySection() {
  const { t } = useTranslation();
  return (
    <section className={styles.card} aria-labelledby="opr-quality" data-testid="quality-section">
      <div className={styles.head}>
        <div className={styles.headText}><h2 id="opr-quality">{t('opr.quality.title')}</h2></div>
        <div className={styles.headSide}><span className={styles.tag}>{t('opr.quality.stage')}</span></div>
      </div>
      <p className={styles.quality}>{t('opr.quality.text')}</p>
      <div className={styles.dashed}>{t('opr.quality.tz')}</div>
      <p className={styles.note}><Info aria-hidden /><span>{t('opr.quality.note')}</span></p>
    </section>
  );
}

export interface BonusSectionProps {
  /** Bugungi bonus summasi (EQ-04) — yo'q bo'lsa joy egasi. */
  amount: number | null;
  revoked: BonusRevoked | null;
  request: BonusRequest | null;
}

/**
 * «Bonus» (EQ-04): bugungi summa va qaytarib olingani; admin qaytarib olgan bo'lsa (holatlar 3) — qizil izoh, buyurtma,
 * qaror va bonus hisobi. Nazoratchi so'rovi yuborilgan bo'lsa — holati (dizaynda kadr yo'q, qo'shimcha qator).
 */
export function BonusSection({ amount, revoked, request }: BonusSectionProps) {
  const { t } = useTranslation();
  const sum = amount === null ? <span className={styles.muted}>{t('opr.tz.sum')}</span> : t('opr.money', { amount: formatMoney(amount) });
  const requestRow = request ? (
    <div data-testid="bonus-request">
      <dt>{t('opr.bonus.request')}</dt>
      <dd>{t(`opr.bonus.request.${request.status}`, { date: fullDay(tashkentDate(Date.parse(request.at))).slice(0, 5), time: tashkentClock(Date.parse(request.at)) })}</dd>
    </div>
  ) : null;

  return (
    <section className={styles.card} aria-labelledby="opr-bonus" data-testid="bonus-section">
      <div className={styles.head}>
        <div className={styles.headText}><h2 id="opr-bonus">{t('opr.bonus.title')}</h2></div>
        <div className={styles.headSide}><span className={styles.tag}>{t('opr.bonus.tag')}</span></div>
      </div>
      {revoked ? (
        <>
          <div className={styles.revoked} role="alert" data-testid="bonus-revoked">
            <CircleX aria-hidden />
            <div>
              <p>{t('opr.bonus.revokedTitle', { count: revoked.orderIds.length })}</p>
              <p>
                {t('opr.bonus.revokedText', {
                  date: revoked.at ? fullDay(tashkentDate(Date.parse(revoked.at))) : t('opr.bonus.datePlaceholder'),
                  reason: revoked.rule ? t(`opr.bonus.reason.${revoked.rule}`) : revoked.reason ?? '—',
                  amount: revoked.amount === null ? t('opr.bonus.amountPlaceholder') : t('opr.money', { amount: formatMoney(revoked.amount) }),
                })}
              </p>
            </div>
          </div>
          <dl className={styles.pairs}>
            <div>
              <dt>{t('opr.bonus.order')}</dt>
              <dd>{revoked.orderIds.length ? revoked.orderIds.map((id) => leadNumber(id)).join(', ') : <span className={styles.muted}>{t('opr.bonus.orderPlaceholder')}</span>}</dd>
            </div>
            <div><dt>{t('opr.bonus.decision')}</dt><dd>{t('opr.bonus.decisionValue', { name: shortPersonName(revoked.decidedBy) })}</dd></div>
            <div><dt>{t('opr.bonus.account')}</dt><dd>{sum}</dd></div>
          </dl>
        </>
      ) : (
        <>
          <dl className={styles.pairs}>
            <div><dt>{t('opr.bonus.today')}</dt><dd>{sum}</dd></div>
            <div><dt>{t('opr.bonus.revoked')}</dt><dd>{t('opr.bonus.none')}</dd></div>
            {requestRow}
          </dl>
          <p className={styles.text}>{t('opr.bonus.text')}</p>
        </>
      )}
    </section>
  );
}
