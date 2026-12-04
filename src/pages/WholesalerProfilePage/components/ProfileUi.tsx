import { CircleX, Lock } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from '../WholesalerProfilePage.module.css';

export type SectionOrder = 'requisites' | 'bank' | 'contract' | 'documents' | 'access' | 'sessions';

/** Bo'lim kartasi: sarlavha, izoh, o'ngda amal yoki belgi (optovik-profil). */
export function Section({ id, title, sub, aside, order, align, gap, testId, children }: {
  id: string;
  title: string;
  sub?: ReactNode;
  aside?: ReactNode;
  order: SectionOrder;
  align?: 'baseline';
  gap?: '16';
  testId?: string;
  children: ReactNode;
}) {
  return (
    <section className={styles.section} data-order={order} data-gap={gap} aria-labelledby={id} data-testid={testId}>
      <div className={styles.sectionHead} data-align={align}>
        <div className={styles.sectionTitle}>
          <h2 id={id}>{title}</h2>
          {sub ? <span className={styles.sectionSub}>{sub}</span> : null}
        </div>
        {aside}
      </div>
      {children}
    </section>
  );
}

/** Qator: nomi chapda (160 px), qiymat va izoh o'ngda, kerak bo'lsa amal. */
export function Row({ label, value, sub, action }: { label: string; value: ReactNode; sub?: ReactNode; action?: ReactNode }) {
  return (
    <div className={styles.row}>
      <dt>{label}</dt>
      <dd>
        <span className={styles.rowMain}>
          <span className={styles.value}>{value}</span>
          {sub ? <span className={styles.sub}>{sub}</span> : null}
        </span>
        {action}
      </dd>
    </div>
  );
}

/** So'rov banneri (bank yoki rekvizit so'rovi tekshiruvda / rad etildi; yangi shartnoma versiyasi). */
export function ChangeBanner({ tone, icon, title, children, action, testId }: {
  tone: 'info' | 'warning' | 'danger';
  icon: ReactNode;
  title: string;
  children: ReactNode;
  action?: ReactNode;
  testId?: string;
}) {
  return (
    <div className={styles.banner} data-tone={tone} role="status" data-testid={testId}>
      {icon}
      <div>
        <p className={styles.bannerTitle}>{title}</p>
        <p className={styles.bannerText}>{children}</p>
        {action ? <div className={styles.bannerAction}>{action}</div> : null}
      </div>
    </div>
  );
}

/** Oyna ichidagi kulrang xulosa («Hozirgi», «Hisob», «Qurilma»). */
export function Summary({ items }: { items: readonly { label: string; value: ReactNode }[] }) {
  return (
    <div className={styles.summary}>
      <dl>
        {items.map((item) => (
          <SummaryItem key={item.label} label={item.label} value={item.value} />
        ))}
      </dl>
    </div>
  );
}

function SummaryItem({ label, value }: { label: string; value: ReactNode }) {
  return (
    <>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </>
  );
}

export function FieldError({ id, children }: { id: string; children: ReactNode }) {
  return <p className={styles.error} id={id} role="alert"><CircleX aria-hidden />{children}</p>;
}

/** Matn maydoni (komponentlar-E §19): nom, majburiy belgisi, 44 px maydon; o'qish uchun — kulrang va qulf. */
export function TextField({ id, label, required = false, value, onChange, error, hint, readOnly = false, inputMode, maxLength, autoComplete, autoFocus, disabled }: {
  id: string;
  label: string;
  required?: boolean;
  value: string;
  onChange?: (value: string) => void;
  error?: string | null;
  hint?: string;
  readOnly?: boolean;
  inputMode?: 'numeric' | 'text';
  maxLength?: number;
  autoComplete?: string;
  autoFocus?: boolean;
  disabled?: boolean;
}) {
  const described = [hint ? `${id}-hint` : null, error ? `${id}-error` : null].filter(Boolean).join(' ') || undefined;
  return (
    <div className={styles.field}>
      <div className={styles.label}>
        <label htmlFor={id}>
          {label}
          {required ? <span className={styles.required}> *</span> : null}
        </label>
      </div>
      <div className={styles.inputWrap}>
        <input
          id={id}
          className={styles.input}
          value={value}
          readOnly={readOnly}
          disabled={disabled}
          required={required}
          inputMode={inputMode}
          maxLength={maxLength}
          autoComplete={autoComplete ?? 'off'}
          autoFocus={autoFocus}
          aria-invalid={error ? true : undefined}
          aria-describedby={described}
          onChange={(event) => onChange?.(event.target.value)}
        />
        {readOnly ? <Lock className={styles.inputLock} aria-hidden /> : null}
      </div>
      {hint ? <p className={styles.hint} id={`${id}-hint`}>{hint}</p> : null}
      {error ? <FieldError id={`${id}-error`}>{error}</FieldError> : null}
    </div>
  );
}

/** Bo'lim yuklanmoqda: sarlavha darhol, «Yuklanmoqda…» va qatorlar skeleti. */
export function SectionLoading({ id, title, rows, order }: { id: string; title: string; rows: number; order: SectionOrder }) {
  const { t } = useTranslation();
  return (
    <section className={styles.section} data-gap="16" data-order={order} aria-labelledby={id} aria-busy="true">
      <h2 id={id} className={styles.loadingTitle}>{title}</h2>
      <span className={styles.loading}><span className={styles.spinner} aria-hidden />{t('wc.profile.loading')}</span>
      <ul className={styles.skeletonRows} aria-hidden>
        {Array.from({ length: rows }, (_, index) => (
          <li key={index}>
            <span className={styles.bar} />
            <span className={styles.bar} />
          </li>
        ))}
      </ul>
    </section>
  );
}
