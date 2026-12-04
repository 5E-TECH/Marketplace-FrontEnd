import { Check, CircleMinus, ImageIcon, Lock, PackagePlus, Pause, Pencil, X } from 'lucide-react';
import { Link } from 'react-router-dom';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { SafeImage } from '../../../shared/ui/SafeImage/SafeImage';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import type { StepKey, StepState } from '../model/cardModel';
import styles from '../WholesalerProductPage.module.css';

export interface CardStep {
  key: StepKey;
  state: StepState;
  text: string;
}

const STEP_LABEL: Record<StepKey, TranslationKey> = {
  moderation: 'wc.card.step.moderation', price: 'wc.card.step.price', stock: 'wc.card.step.stock', sale: 'wc.card.step.sale',
};
const STATE_LABEL: Record<StepState, TranslationKey> = {
  done: 'wc.card.step.done', current: 'wc.card.step.current', todo: 'wc.card.step.todo', warning: 'wc.card.step.problem', error: 'wc.card.step.problem',
};

function Marker({ state }: { state: StepState }) {
  return (
    <span className={styles.marker} data-state={state} aria-hidden>
      {state === 'done' ? <Check strokeWidth={2.5} /> : state === 'error' ? <X strokeWidth={2.5} /> : state === 'warning' ? <Pause strokeWidth={2.5} /> : null}
    </span>
  );
}

/** Moderatsiya yo'li (taklif §7): Moderatsiya · Narx · Ombor · Sotuv; chiziq bajarilgan bosqichdan keyin to'q. */
export function CardSteps({ steps }: { steps: readonly CardStep[] }) {
  const { t } = useTranslation();
  return (
    <ol className={styles.steps} aria-label={t('wc.card.steps')}>
      {steps.map((step, index) => (
        <li key={step.key} aria-current={step.state === 'current' ? 'step' : undefined}>
          <span className={styles.track}>
            <Marker state={step.state} />
            {index < steps.length - 1 ? <span className={styles.connector} data-done={step.state === 'done' || undefined} aria-hidden /> : null}
          </span>
          <span className={styles.stepText}>
            <span className={styles.stepTitle} data-muted={step.state === 'todo' || undefined}>
              {t(STEP_LABEL[step.key])}
              <span className={cabinet.visuallyHidden}> — {t(STATE_LABEL[step.state])}</span>
            </span>
            <span className={styles.stepSub}>{step.text}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

interface Props {
  imageUrl: string | null;
  meta: string;
  status: 'ACTIVE' | 'PENDING_REVIEW' | 'REJECTED' | 'DRAFT' | 'BLOCKED';
  soldOut: boolean;
  line: string;
  steps: readonly CardStep[];
  /** Amallar (telefonda pastki panelda): faol — narx (2-bosqich) va postavka; to'xtatilgan — faqat narx; rad — yangi taklif. */
  actions: { changePrice: boolean; ship: boolean; fixPath: string | null };
  phone: boolean;
  onChangePrice: () => void;
  onShip: () => void;
}

/** Holat kartasi (optovik-mahsulot-karta): rasm, kategoriya va o'lcham, holat, amallar, ajratgich va moderatsiya yo'li. */
export function StatusCard({ imageUrl, meta, status, soldOut, line, steps, actions, phone, onChangePrice, onShip }: Props) {
  const { t } = useTranslation();
  const hasActions = !phone && (actions.changePrice || actions.ship || actions.fixPath);
  return (
    <section className={styles.statusCard} aria-label={t('wc.card.product')} data-testid="product-status-card">
      <div className={styles.statusHead}>
        <span className={styles.thumb} aria-hidden>
          <ImageIcon />
          {imageUrl ? <SafeImage src={imageUrl} alt="" /> : null}
        </span>
        <div className={styles.headInfo}>
          <p className={styles.meta}>{meta}</p>
          <div className={styles.badgeRow}>
            <div className={styles.badges}>
              <StatusBadge family="product" code={status} />
              {soldOut ? <Badge tone="neutral" icon={CircleMinus}>{t('wc.card.outOfStock')}</Badge> : null}
            </div>
            <p className={styles.line}>{line}</p>
          </div>
        </div>
        {hasActions ? (
          <div className={styles.actions}>
            {actions.changePrice ? (
              <div className={styles.priceAction}>
                <button type="button" className={`${cabinet.button} ${styles.locked}`} aria-disabled="true" aria-describedby="card-stage2" onClick={onChangePrice}>
                  <Pencil aria-hidden />
                  {t('wc.card.changePrice')}
                </button>
                <span className={styles.stage} id="card-stage2"><Lock aria-hidden />{t('wc.card.stage2')}</span>
              </div>
            ) : null}
            {actions.ship ? (
              <button type="button" className={cabinet.primary} onClick={onShip}>
                <PackagePlus aria-hidden />
                {t('wc.card.ship')}
              </button>
            ) : null}
            {actions.fixPath ? (
              <Link className={cabinet.primary} to={actions.fixPath}>
                <Pencil aria-hidden />
                {t('wc.card.fixAsNew')}
              </Link>
            ) : null}
          </div>
        ) : null}
      </div>
      <hr className={styles.divider} />
      <CardSteps steps={steps} />
    </section>
  );
}
