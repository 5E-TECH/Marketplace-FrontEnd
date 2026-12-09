import { CircleAlert, CircleDot, CircleX, Clock, Lock } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { useTranslation } from '../../../../shared/i18n/useTranslation';
import { initials } from '../../../../shared/lib/initials';
import { Badge } from '../../../../shared/ui/Badge/Badge';
import { RadioDot } from '../../../../shared/ui/CheckBox/CheckBox';
import { freeSlots } from '../../lib/redList';
import { activityText, fits } from './transferText';
import type { QueueOperator } from '../../model/supervisorTypes';
import type { TransferLeadView } from '../../model/transferView';
import styles from './TransferParts.module.css';

/** Lid nishoni: «Yangi» (yangi lid), «Vaqti o‘tdi» (rejalashtirilgan qo'ng'iroq). */
export function LeadBadge({ lead }: { lead: TransferLeadView }) {
  const { t } = useTranslation();
  if (lead.red === 'CALLBACK_OVERDUE') return <Badge tone="warning" icon={Clock}>{t('rl.p.badgeOverdue')}</Badge>;
  if (lead.status === 'NEW') return <Badge tone="info" icon={CircleDot}>{t('rl.p.badgeNew')}</Badge>;
  return null;
}

interface OperatorChoiceProps {
  name: string;
  operators: readonly QueueOperator[];
  value: string | null;
  onChange: (operatorId: string) => void;
  /** O'tkaziladigan lidlar soni va ulardan bron oladiganlari. */
  count: number;
  bookings: number;
  now: number;
  /** Panel: «1/5 · bron» yoki «1/5 · 4 ta joy»; navbat oynasi: «1/5 bron · +1 rejalashtirilgan». */
  variant?: 'panel' | 'queue';
  /** Shundan ortig'i «yana 2 ta: Shohruh M. (2/5), Sanjar B. (2/5)» ostida. */
  limit?: number;
  grid?: boolean;
  loading?: boolean;
  error?: string | null;
}

/** «Kimga — onlayn operatorlar»: radio kartochkalar (ism, hozir nima qilyapti, bronlar). */
export function OperatorChoice({ name, operators, value, onChange, count, bookings, now, variant = 'panel', limit, grid = false, loading = false, error = null }: OperatorChoiceProps) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const selectedIndex = operators.findIndex((item) => item.operatorId === value);
  const cut = limit && !expanded && operators.length > limit && selectedIndex < limit ? limit : operators.length;
  const shown = operators.slice(0, cut);
  const rest = operators.slice(cut);
  const restText = rest.length <= 3
    ? t('rl.p.more', { count: rest.length, list: rest.map((item) => `${item.name} (${item.activeBookings}/${item.maxBookings})`).join(', ') })
    : t('rl.p.moreOps', { count: rest.length });

  return (
    <fieldset className={styles.fieldset}>
      <legend>{t('rl.p.to')} <span className={styles.required} aria-hidden>*</span></legend>
      {loading ? <span className={styles.bone} aria-busy="true" /> : operators.length ? (
        <div className={styles.operators} data-grid={grid || undefined}>
          {shown.map((item) => {
            const disabled = !fits(item, bookings);
            const checked = item.operatorId === value;
            const load = variant === 'queue'
              ? [t('rl.p.bookings', { count: item.activeBookings, max: item.maxBookings }), t('rl.p.scheduled', { count: item.scheduledCalls })]
              : [`${item.activeBookings}/${item.maxBookings}`, count > 1 ? t('rl.p.slots', { count: freeSlots(item) }) : t('rl.p.booking')];
            return (
              <label key={item.operatorId} className={styles.operator} data-selected={checked || undefined} data-disabled={disabled || undefined}>
                <RadioDot name={name} value={item.operatorId} checked={checked} disabled={disabled} onChange={() => onChange(item.operatorId)} />
                <span className={styles.avatar} aria-hidden>{initials(item.name)}</span>
                <span className={styles.operatorText}>
                  <span className={styles.operatorName}>{item.name}</span>
                  <span className={styles.operatorMeta}>{disabled ? t('rl.p.full') : activityText(t, item.activity, now)}</span>
                </span>
                <span className={styles.load}>
                  <span>{load[0]}</span>
                  <span>{load[1]}</span>
                </span>
              </label>
            );
          })}
        </div>
      ) : <p className={styles.hint}><Lock aria-hidden />{t('rl.p.noOnline')}</p>}
      {rest.length ? <button type="button" className={styles.more} aria-expanded={false} onClick={() => setExpanded(true)}>{restText}</button> : null}
      {error ? <p className={styles.fieldError} role="alert"><CircleAlert aria-hidden />{error}</p> : null}
    </fieldset>
  );
}

/** «Tanaffusdagi (Feruza Y., Jamshid E.) va oflayn (Lola A., …) operatorga o‘tkazib bo‘lmaydi.» */
export function UnavailableNote({ onBreak, offline }: { onBreak: readonly string[]; offline: readonly string[] }) {
  const { t } = useTranslation();
  const text = onBreak.length && offline.length
    ? t('rl.p.offBreakOffline', { onBreak: onBreak.join(', '), offline: offline.join(', ') })
    : onBreak.length ? t('rl.p.offBreak', { onBreak: onBreak.join(', ') }) : offline.length ? t('rl.p.offOffline', { offline: offline.join(', ') }) : null;
  return text ? <p className={styles.hint}><Lock aria-hidden /><span>{text}</span></p> : null;
}

/** Xato (409 va boshqalar): lid joyida, tanlov saqlanadi. */
export function TransferAlert({ title, text }: { title: string; text: ReactNode }) {
  return (
    <div className={styles.alert} role="alert">
      <CircleX aria-hidden />
      <div>
        <p>{title}</p>
        <p>{text}</p>
      </div>
    </div>
  );
}

export function ReasonField({ id, value, onChange, touch = false }: { id: string; value: string; onChange: (value: string) => void; touch?: boolean }) {
  const { t } = useTranslation();
  return (
    <div>
      <div className={styles.labelRow}>
        <label htmlFor={id}>{t('rl.p.reason')}</label>
        <span>{t('rl.p.optional')}</span>
      </div>
      <textarea
        id={id}
        className={styles.textarea}
        data-touch={touch || undefined}
        value={value}
        maxLength={500}
        placeholder={t('rl.p.reasonPlaceholder')}
        onChange={(event) => onChange(event.target.value)}
      />
    </div>
  );
}

