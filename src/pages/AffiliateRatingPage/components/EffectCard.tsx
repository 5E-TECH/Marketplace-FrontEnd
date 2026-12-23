import { Ban, ChevronRight, CircleCheck, CirclePause, Lock, ShieldAlert, type LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { RatingEffect } from '../../../features/sellerRating/lib/ratingRules';
import { maskPhones } from '../../../features/sellerQuality/lib/sellerQualityLogic';
import { rich } from '../../../shared/i18n/richText';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import type { Tone } from '../model/ratingText';
import q from '../../AffiliateQualityPage/AffiliateQualityPage.module.css';
import styles from '../AffiliateRatingPage.module.css';
import { CardMissing, CardSkeleton, RatingError } from './RatingStates';

interface EffectCardProps {
  loading: boolean;
  error: boolean;
  onRetry: () => void;
  /** Server choralarni bermaydi (BE-66 404). */
  missing: boolean;
  effect: RatingEffect;
}

interface ItemProps {
  id: string;
  tone: Tone;
  icon: LucideIcon;
  title: string;
  text: string;
  term: ReactNode;
  measureId: string | null;
}

/** Bitta ta'sir: nima bo'ldi, sababi, muddati va «Tafsilot» (chora oynasi «Sifat va choralar»da). */
function EffectItem({ id, tone, icon: Icon, title, text, term, measureId }: ItemProps) {
  const { t } = useTranslation();
  return (
    <li data-testid={`rating-effect-${id}`}>
      <span className={styles.effectIcon} data-tone={tone} aria-hidden><Icon /></span>
      <div className={styles.effectBody}>
        <p className={styles.effectTitle}>{title}</p>
        <p className={styles.effectText} data-testid="rating-effect-reason">{text}</p>
        {term ? <p className={styles.effectTerm} data-testid="rating-effect-term">{term}</p> : null}
        {measureId ? (
          <Link className={`${q.linkButton} ${styles.effectLink}`} to={`/affiliate/quality?measure=${encodeURIComponent(measureId)}`}>
            {t('sq.details')}
          </Link>
        ) : null}
      </div>
    </li>
  );
}

/**
 * «Reyting ta'siri»: hozir amaldagi ogohlantirish (sabab va «… gacha amal qiladi»), ushlab turilgan haq (muddati bilan),
 * to'xtatilgan sahifalar (sababi bilan) va blok. Manba — «Sifat va choralar» bilan bir xil (BE-66 choralari).
 */
export function EffectCard({ loading, error, onRetry, missing, effect }: EffectCardProps) {
  const { t } = useTranslation();
  const reason = (text: string | null) => (text ? maskPhones(text) : t('srt.effect.noReason'));
  const items: ItemProps[] = [];
  if (effect.block) {
    items.push({ id: 'block', tone: 'danger', icon: Ban, title: t('srt.effect.block'), text: reason(effect.block.reason), term: t('srt.effect.since', { date: tashkentDay(effect.block.since) }), measureId: effect.block.measureId });
  }
  if (effect.hold) {
    const { hold } = effect;
    items.push({
      id: 'hold',
      tone: 'warning',
      icon: Lock,
      title: t('srt.effect.hold', { count: hold.count, amount: formatMoney(hold.amount) }),
      text: reason(hold.reason),
      term: rich(t('srt.effect.holdUntil'), { date: <strong>{tashkentDay(hold.until)}</strong> }),
      measureId: hold.measureId,
    });
  }
  if (effect.warning) {
    const { warning } = effect;
    items.push({
      id: 'warning',
      tone: 'warning',
      icon: ShieldAlert,
      title: warning.streamCode ? t('srt.effect.warningStream', { code: warning.streamCode }) : t('srt.effect.warning'),
      text: reason(warning.reason),
      term: <>{t('srt.effect.since', { date: tashkentDay(warning.since) })} · {rich(t('srt.effect.untilText'), { date: <strong>{tashkentDay(warning.until)}</strong> })}</>,
      measureId: warning.measureId,
    });
  }
  for (const stream of effect.stopped) {
    items.push({
      id: `stopped-${stream.streamId}`,
      tone: 'danger',
      icon: CirclePause,
      title: t('srt.effect.stopped', { code: stream.code }),
      text: reason(stream.reason),
      term: [stream.since ? t('srt.effect.since', { date: tashkentDay(stream.since) }) : null, stream.by ? t(stream.by === 'ADMIN' ? 'srt.effect.byAdmin' : 'srt.effect.byFraud') : null]
        .filter(Boolean)
        .join(' · '),
      measureId: stream.measureId,
    });
  }

  let body: ReactNode;
  if (loading) body = <CardSkeleton widths={[80, 60, 70]} />;
  else if (error) body = <RatingError onRetry={onRetry} testId="rating-effect-error" text={t('srt.effect.error')} />;
  else if (missing) body = <CardMissing text={t('srt.effect.missing')} testId="rating-effect-missing" />;
  else if (!items.length) {
    body = (
      <ul className={styles.effects}>
        <li data-testid="rating-effect-none">
          <span className={styles.effectIcon} data-tone="success" aria-hidden><CircleCheck /></span>
          <div className={styles.effectBody}>
            <p className={styles.effectTitle}>{t('srt.effect.none.title')}</p>
            <p className={styles.effectText}>{t('srt.effect.none.text')}</p>
          </div>
        </li>
      </ul>
    );
  } else body = <ul className={styles.effects}>{items.map((item) => <EffectItem key={item.id} {...item} />)}</ul>;

  return (
    <section className={q.card} aria-labelledby="rating-effect" data-testid="rating-effect">
      <div className={q.cardHead}>
        <div className={q.cardTitle}><h2 id="rating-effect">{t('srt.effect.title')}</h2></div>
        <Link className={q.headLink} to="/affiliate/quality">{t('srt.effect.all')}<ChevronRight aria-hidden /></Link>
      </div>
      {body}
    </section>
  );
}
