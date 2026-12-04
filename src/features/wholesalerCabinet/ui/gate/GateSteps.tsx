import { Check } from 'lucide-react';
import styles from '../../../../pages/RegisterPage/RegisterPage.module.css';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import type { GateStep } from '../../lib/gateSteps';

/** Bosqichlar (optovik-royxat — 4, optovik-imzo — 3): o'tilgani navy belgi, joriysi `aria-current="step"`. */
export function GateSteps({ steps, current }: { steps: readonly GateStep[]; current: number }) {
  const { t } = useTranslation();
  return (
    <ol className={styles.steps} aria-label={t('wc.gate.steps')}>
      {steps.map((step, index) => {
        const number = index + 1;
        const state = number < current ? 'done' : number === current ? 'current' : 'next';
        return (
          <li key={step.title} className={styles.step} data-state={state} aria-current={state === 'current' ? 'step' : undefined}>
            <span className={styles.stepHead}>
              <span className={styles.stepDot} aria-hidden>
                {state === 'done' ? <Check size={16} /> : number}
              </span>
              {number < steps.length ? <span className={styles.stepLine} aria-hidden /> : null}
            </span>
            <span className={styles.stepText}>
              <span className={styles.stepTitle}>{t(step.title)}</span>
              <span className={styles.stepHint}>{t(state === 'done' ? step.done : step.hint)}</span>
            </span>
          </li>
        );
      })}
    </ol>
  );
}
