import type { ReactNode } from 'react';
import ui from './integrationUi.module.css';

/** Katta bo'sh holat (sotuvchi-yuborish-jurnali 3, sotuvchi-api-kalitlar): ikonka doirasi, sarlavha, matn, amal. */
export function BigEmpty({ icon, title, text, action, testId }: { icon: ReactNode; title: string; text: string; action?: ReactNode; testId?: string }) {
  return (
    <div className={ui.empty} data-testid={testId}>
      <span className={ui.emptyIcon} aria-hidden>{icon}</span>
      <p className={ui.emptyTitle}>{title}</p>
      <p>{text}</p>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

/** Jadval ichidagi ixcham qator: filtr natijasi bo'sh, xato («Jurnalni yuklab bo‘lmadi»), postbacksiz sahifa. */
export function InlineState({ icon, title, text, action, tone, testId }: { icon: ReactNode; title: string; text: string; action?: ReactNode; tone?: 'danger'; testId?: string }) {
  return (
    <div className={ui.inline} data-tone={tone} role={tone === 'danger' ? 'alert' : undefined} data-testid={testId}>
      <span className={ui.inlineIcon} aria-hidden>{icon}</span>
      <span className={ui.inlineText}>
        <span>{title}</span>
        <span>{text}</span>
      </span>
      {action}
    </div>
  );
}
