import { Check, CircleCheck } from 'lucide-react';
import { Link } from 'react-router-dom';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import styles from '../WholesalerHomePage.module.css';

export interface FirstStepsState {
  signed: boolean;
  proposed: boolean;
  approved: boolean;
  requested: boolean;
  received: boolean;
}

interface FirstStepsProps {
  state: FirstStepsState;
  /** «Kabinet ochildi — 07.01.2027» (admin tasdig'i yoki birinchi kirish). */
  openedAt: string | null;
  contractVersion: string | null;
}

const STEPS: { key: keyof FirstStepsState; title: TranslationKey; text: TranslationKey; action?: TranslationKey; to: string }[] = [
  { key: 'signed', title: 'wc.home.steps.s1', text: 'wc.home.steps.s1Text', to: '/wholesaler/profile' },
  { key: 'proposed', title: 'wc.home.steps.s2', text: 'wc.home.steps.s2Text', action: 'wc.home.steps.s2Action', to: '/wholesaler/products/new' },
  { key: 'approved', title: 'wc.home.steps.s3', text: 'wc.home.steps.s3Text', action: 'wc.home.steps.s3Action', to: '/wholesaler/products' },
  { key: 'requested', title: 'wc.home.steps.s4', text: 'wc.home.steps.s4Text', action: 'wc.home.steps.s4Action', to: '/wholesaler/shipments/new' },
  { key: 'received', title: 'wc.home.steps.s5', text: 'wc.home.steps.s5Text', action: 'wc.home.steps.s5Action', to: '/wholesaler/stock' },
];

/**
 * «Birinchi qadamlar» (optovik-bosh holatlar 1, sotuvchi-boshlash kabi): yangi optovik — main tepasida, birinchi
 * qabulgacha. Joriy qadam ajratilgan va asosiy tugma bilan; qolganlari oq tugma.
 */
export function FirstSteps({ state, openedAt, contractVersion }: FirstStepsProps) {
  const { t } = useTranslation();
  const done = STEPS.filter((step) => state[step.key]).length;
  const current = STEPS.findIndex((step) => !state[step.key]);
  const half = Math.ceil(STEPS.length / 2);
  const columns = [STEPS.slice(0, half), STEPS.slice(half)];

  return (
    <section className={`${cabinet.card} ${styles.steps}`} aria-labelledby="wc-home-steps">
      <div className={styles.stepsHead}>
        <div className={styles.stepsTitle}>
          <h2 id="wc-home-steps">{t('wc.home.steps.title')}</h2>
          <p>{openedAt ? t('wc.home.steps.lead', { date: openedAt }) : t('wc.home.steps.leadNoDate')}</p>
        </div>
        <div className={styles.progress}>
          <span>
            <strong>{t('wc.home.steps.progress', { done, total: STEPS.length })}</strong> {t('wc.home.steps.progressWord')}
          </span>
          <span className={styles.progressBar} aria-hidden>
            {STEPS.map((step, index) => <span key={step.key} data-done={index < done || undefined} />)}
          </span>
        </div>
      </div>
      <div className={styles.stepColumns}>
        {columns.map((column, columnIndex) => (
          <ol key={columnIndex} className={styles.stepList} start={columnIndex * half + 1}>
            {column.map((step) => {
              const index = STEPS.indexOf(step);
              const status = state[step.key] ? 'done' : index === current ? 'current' : 'todo';
              return (
                <li key={step.key} className={styles.step} data-state={status} aria-current={status === 'current' ? 'step' : undefined}>
                  <div className={styles.stepRail}>
                    <span className={styles.stepDot} aria-hidden>{status === 'done' ? <Check /> : index + 1}</span>
                    {index < STEPS.length - 1 ? <span className={styles.stepLine} aria-hidden /> : null}
                  </div>
                  <div className={styles.stepBody}>
                    <span className={styles.stepTitle}>{t(step.title)}</span>
                    <span className={styles.stepText}>{t(step.text)}</span>
                    {status === 'done' ? (
                      <span className={styles.stepMeta}>
                        <Badge tone="success" icon={CircleCheck}>{t('wc.home.steps.done')}</Badge>
                        {step.key === 'signed' ? <span>{contractVersion ? t('wc.home.steps.s1Meta', { version: contractVersion }) : t('wc.home.steps.s1Paper')}</span> : null}
                      </span>
                    ) : step.action ? (
                      <span className={styles.stepAction}>
                        <Link to={step.to} className={status === 'current' ? cabinet.primary : cabinet.smallButton}>{t(step.action)}</Link>
                      </span>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ol>
        ))}
      </div>
    </section>
  );
}
