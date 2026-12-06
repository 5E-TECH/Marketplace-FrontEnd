import { Check, CircleMinus, CircleX, Clock, Coins } from 'lucide-react';
import { useId, useRef, useState, type ReactNode } from 'react';
import { shortPersonName } from '../../../shared/lib/personName';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { itemLeft, money, resolverName, signed, type ItemSverka } from '../../../features/financeReconciliation/lib/reconView';
import type { RemittanceItem } from '../../../features/financeReconciliation/model/reconciliationTypes';
import styles from '../FinanceReconciliationPage.module.css';
import { dayClock } from './reconFormat';

export type Tone = 'danger' | 'warning' | 'success' | 'neutral';

/** Holat belgisi (komponentlar-E §3): 24 px, ikonka 14. */
export function Chip({ tone, icon, children }: { tone: Tone; icon: ReactNode; children: ReactNode }) {
  return <span className={styles.chip} data-tone={tone}>{icon}{children}</span>;
}

/** «Mos» — yashil belgi va kulrang matn (dizaynda belgi emas). */
export function Matched() {
  const { t } = useTranslation();
  return <span className={styles.mos}><Check aria-hidden />{t('frc.state.MATCHED')}</span>;
}

/** Posilka qatori natijasi: belgi va pastki yozuv (dizayn «Sverka» ustuni). */
export function ItemResult({ item, kind, awaiting = false, phone = false }: { item: RemittanceItem; kind: ItemSverka; awaiting?: boolean; phone?: boolean }) {
  const { t } = useTranslation();
  const chip = (() => {
    switch (kind) {
      case 'diff':
        return <Chip tone="danger" icon={<CircleX aria-hidden />}>{t('frc.state.DIFF')}</Chip>;
      case 'partial':
        return <Chip tone="warning" icon={<Coins aria-hidden />}>{t('frc.state.PARTIAL')}</Chip>;
      case 'pending':
        return <Chip tone="warning" icon={<Clock aria-hidden />}>{t('frc.state.PENDING')}</Chip>;
      case 'late':
        return <Chip tone="danger" icon={<Clock aria-hidden />}>{t('frc.items.lateDays', { days: item.lateDays ?? 0 })}</Chip>;
      case 'resolved':
        return <Chip tone="neutral" icon={<CircleMinus aria-hidden />}>{t('frc.state.RESOLVED')}</Chip>;
      default:
        return <Matched />;
    }
  })();
  const sub = (() => {
    if (kind === 'diff' && item.diff !== null) return { tone: 'danger', text: t('frc.sumSom', { amount: signed(item.diff) }) };
    if (kind === 'partial') return { tone: undefined, text: t('frc.items.left', { amount: money(itemLeft(item)) }) };
    if (kind === 'pending' && !awaiting) return { tone: undefined, text: t('frc.items.notIncluded') };
    if (kind === 'late') return { tone: undefined, text: (item.marketPaidAmount ?? 0) > 0 ? t('frc.items.left', { amount: money(itemLeft(item)) }) : t('frc.items.notAny') };
    return null;
  })();
  if (phone) {
    return (
      <>
        {chip}
        {sub && kind === 'diff' ? <span className={styles.dayAmount}>{sub.text}</span> : null}
      </>
    );
  }
  return (
    <span className={styles.result}>
      {chip}
      {sub ? <span className={styles.resultSub} data-tone={sub.tone}>{sub.text}</span> : null}
    </span>
  );
}

/** Yopilgan farq qatori: «Gulnora S., 14.01, 11:20 · farq yopildi: …». */
export function ResolutionLine({ resolution, me, className }: {
  resolution: { comment: string; by: string; at: string; byName?: string | null; carried?: boolean };
  me: { id: string; name: string } | null | undefined;
  className?: string;
}) {
  const { t } = useTranslation();
  const name = resolverName(resolution, me);
  const who = name ? shortPersonName(name) : t('frc.resolved.user', { id: resolution.by });
  return (
    <div className={`${styles.resolution} ${className ?? ''}`}>
      <Check aria-hidden />
      <span>
        <strong>{t('frc.resolved.line', { who, when: dayClock(resolution.at) })}</strong> {resolution.comment}
        {resolution.carried ? ` ${t('frc.resolved.carried')}` : ''}
      </span>
    </div>
  );
}

/** «Nima farq qildi» va tekshiruv tafsilotidagi juftliklar. */
export function Facts({ rows }: { rows: ReadonlyArray<{ label: string; value: ReactNode }> }) {
  return (
    <div className={styles.facts}>
      <dl>
        {rows.map((row) => (
          <div key={row.label} className={styles.fact}>
            <dt>{row.label}</dt>
            <dd>{row.value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

interface ResolveFormProps {
  /** Forma nomi: «L-1049 farqini hal qilish». */
  label: string;
  pending: boolean;
  /** Server xatosi (400/404/409) — forma ostida. */
  serverError: string | null;
  phone: boolean;
  submitLabel?: string;
  onCancel: () => void;
  onSubmit: (comment: string) => void;
}

/** Farqni yopish formasi: izoh majburiy (3–1000 belgi), audit jurnaliga yoziladi. */
export function ResolveForm({ label, pending, serverError, phone, submitLabel, onCancel, onSubmit }: ResolveFormProps) {
  const { t } = useTranslation();
  const id = useId();
  const ref = useRef<HTMLTextAreaElement>(null);
  const [comment, setComment] = useState('');
  const [error, setError] = useState<string | null>(null);
  const shown = error ?? serverError;

  const submit = () => {
    const text = comment.trim();
    const problem = !text ? t('frc.form.required') : text.length < 3 ? t('frc.form.short') : null;
    setError(problem);
    if (problem) {
      ref.current?.focus();
      return;
    }
    onSubmit(text);
  };

  const cancel = <button key="cancel" type="button" className={styles.button} onClick={onCancel} disabled={pending}>{t('frc.form.cancel')}</button>;
  const confirm = (
    <button key="submit" type="button" className={`${styles.button} ${styles.primary}`} onClick={submit} disabled={pending} aria-busy={pending || undefined}>
      <Check aria-hidden />{submitLabel ?? t('frc.form.submit')}
    </button>
  );

  return (
    <div className={styles.form} role="group" aria-label={label}>
      <div>
        <label className={styles.label} htmlFor={id}>{t('frc.form.comment')} <span aria-hidden>*</span></label>
        <textarea
          ref={ref}
          id={id}
          className={styles.textarea}
          value={comment}
          maxLength={1000}
          required
          placeholder={t('frc.form.placeholder')}
          aria-invalid={shown ? true : undefined}
          aria-describedby={`${id}-note`}
          onChange={(event) => {
            setComment(event.target.value);
            if (error) setError(null);
          }}
        />
        {shown ? (
          <p id={`${id}-note`} className={styles.error} role="alert"><CircleX aria-hidden /><span>{shown}</span></p>
        ) : (
          <p id={`${id}-note`} className={styles.hint}>{t('frc.form.hint')}</p>
        )}
      </div>
      <div className={styles.formButtons}>{phone ? [confirm, cancel] : [cancel, confirm]}</div>
    </div>
  );
}
