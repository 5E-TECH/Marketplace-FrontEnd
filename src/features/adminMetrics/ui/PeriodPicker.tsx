import { Check, ChevronDown, ChevronLeft, ChevronRight, X, type LucideIcon } from 'lucide-react';
import { useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { createPortal } from 'react-dom';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { MAX_PERIOD_DAYS, PERIOD_PRESETS, calendarDays, ddmmyyyy, periodLength, presetRange, rangeTextSpaced, type Period, type PeriodKind } from '../lib/period';
import { usePeriodLabel } from '../lib/usePeriod';
import styles from './PeriodPicker.module.css';

interface Draft {
  kind: PeriodKind;
  from: string;
  /** `null` — «Boshqa davr»da birinchi kun tanlangan, oxirgisi kutilmoqda. */
  to: string | null;
}

interface PeriodPickerProps {
  period: Period;
  today: string;
  onChange: (period: Period) => void;
  /** Pill matni o'rniga («Bugun, 14.01.2027» — operator-qongiroqlarim filtri); berilmasa «Bugun (14.01.2027)». */
  valueText?: string;
  /** Yorliq oldidagi belgi (filtr qatori: 📅 «Davr:»). */
  icon?: LucideIcon;
  /** Berilsa — pill faol (ko'k) va chevron o'rnida «✕» (komponentlar-E §4 faol filtr); `clearLabel` — tugma nomi. */
  onClear?: () => void;
  clearLabel?: string;
  /** Eng uzun davr (kun): sukut — 366 (BE-46); sotuvchilar ro'yxati (BE-55) — 92. */
  maxDays?: number;
}

/**
 * «Davr:» pilli va oynasi (komponentlar-E §9; admin-panel «Oynalar»): chapda tayyor davrlar, o'ngda oy kalendari
 * (oraliq), pastda «08.01 – 14.01.2027 · 7 kun», «Bekor qilish» / «Qo‘llash». Kelajak kunlar yopiq, ko'pi bilan 366 kun.
 * Oyna `body` ga chiziladi (sarlavha qatorida ham kesilmasin); telefonda pastki varaq.
 */
export function PeriodPicker({ period, today, onChange, valueText, icon: Icon, onClear, clearLabel, maxDays = MAX_PERIOD_DAYS }: PeriodPickerProps) {
  const { t } = useTranslation();
  const periodLabel = usePeriodLabel(period);
  const label = valueText ?? periodLabel;
  const [open, setOpen] = useState(false);
  const pillRef = useRef<HTMLButtonElement>(null);
  const dialogId = useId();

  const pill = (
    <button
      ref={pillRef}
      type="button"
      className={styles.pill}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls={open ? dialogId : undefined}
      data-testid="period-pill"
      data-icon={Icon ? true : undefined}
      data-active={onClear ? true : undefined}
      onClick={() => setOpen((value) => !value)}
    >
      {Icon ? <Icon className={styles.icon} aria-hidden /> : null}
      <span className={styles.pillLabel}>{t('dsh.period.label')}</span>
      <span className={styles.pillValue}>{label}</span>
      {onClear ? null : <ChevronDown className={styles.chevron} aria-hidden />}
    </button>
  );

  return (
    <>
      {onClear ? (
        <span className={styles.activeWrap}>
          {pill}
          <button type="button" className={styles.clear} aria-label={clearLabel} title={clearLabel} onClick={onClear}><X aria-hidden /></button>
        </span>
      ) : pill}
      {open ? (
        <PeriodDialog
          id={dialogId}
          anchor={pillRef}
          period={period}
          today={today}
          maxDays={maxDays}
          onClose={() => {
            setOpen(false);
            pillRef.current?.focus();
          }}
          onApply={(next) => {
            setOpen(false);
            onChange(next);
            pillRef.current?.focus();
          }}
        />
      ) : null}
    </>
  );
}

interface PeriodDialogProps {
  id: string;
  anchor: RefObject<HTMLButtonElement | null>;
  period: Period;
  today: string;
  maxDays: number;
  onClose: () => void;
  onApply: (period: Period) => void;
}

function PeriodDialog({ id, anchor, period, today, maxDays, onClose, onApply }: PeriodDialogProps) {
  const { t } = useTranslation();
  const ref = useRef<HTMLDivElement>(null);
  const [draft, setDraft] = useState<Draft>({ kind: period.kind, from: period.from, to: period.to });
  const [view, setView] = useState(() => ({ year: Number(period.to.slice(0, 4)), month: Number(period.to.slice(5, 7)) - 1 }));
  const [position, setPosition] = useState<CSSProperties>({});

  // Oyna pill ostida (oyna chetidan chiqmasin); telefonda CSS pastki varaq qiladi.
  useLayoutEffect(() => {
    const place = () => {
      const rect = anchor.current?.getBoundingClientRect();
      if (!rect) return;
      const width = ref.current?.offsetWidth ?? 500;
      const left = Math.max(12, Math.min(rect.left, window.innerWidth - width - 12));
      setPosition({ top: rect.bottom + 8, left });
    };
    place();
    window.addEventListener('resize', place);
    window.addEventListener('scroll', place, true);
    return () => {
      window.removeEventListener('resize', place);
      window.removeEventListener('scroll', place, true);
    };
  }, [anchor]);

  useEffect(() => {
    ref.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus();
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    const onPointer = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!ref.current?.contains(target) && !anchor.current?.contains(target)) onClose();
    };
    document.addEventListener('keydown', onKey);
    document.addEventListener('pointerdown', onPointer);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.removeEventListener('pointerdown', onPointer);
    };
  }, [anchor, onClose]);

  const pickPreset = (kind: PeriodKind) => {
    if (kind === 'custom') {
      setDraft((current) => ({ ...current, kind: 'custom' }));
      return;
    }
    const range = presetRange(kind, today);
    setDraft({ kind, ...range });
    setView({ year: Number(range.to.slice(0, 4)), month: Number(range.to.slice(5, 7)) - 1 });
  };

  // Birinchi bosish — boshlanish, ikkinchisi — oxiri (oldinroq kun bosilsa — almashadi).
  const pickDay = (iso: string) => {
    setDraft((current) => {
      if (current.kind !== 'custom' || current.to !== null) return { kind: 'custom', from: iso, to: null };
      return iso < current.from ? { kind: 'custom', from: iso, to: current.from } : { kind: 'custom', from: current.from, to: iso };
    });
  };

  const shift = (delta: number) =>
    setView(({ year, month }) => ({ year: year + Math.floor((month + delta) / 12), month: (month + delta + 12) % 12 }));

  const end = draft.to;
  const days = end ? periodLength(draft.from, end) : 0;
  const tooLong = days > maxDays;
  const canApply = Boolean(end) && !tooLong;
  const apply = () => {
    if (!end || tooLong) return;
    const kind = draft.kind === 'custom' ? matchPreset(draft.from, end, today) : draft.kind;
    onApply({ kind, from: draft.from, to: end });
  };
  const monthName = t(`calendar.month.${view.month}` as TranslationKey);
  const atCurrentMonth = view.year * 12 + view.month >= Number(today.slice(0, 4)) * 12 + Number(today.slice(5, 7)) - 1;

  return createPortal(
    <div ref={ref} id={id} role="dialog" aria-label={t('dsh.period.dialog')} className={styles.dialog} style={position} data-testid="period-dialog">
      <div className={styles.body}>
        <ul role="menu" aria-label={t('dsh.period.presets')} className={styles.presets}>
          {[...PERIOD_PRESETS, 'custom' as const].map((kind) => (
            <li key={kind} role="none">
              <button type="button" role="menuitemradio" aria-checked={draft.kind === kind} className={styles.preset} onClick={() => pickPreset(kind)}>
                {t(`dsh.period.${kind}` as TranslationKey)}
                {draft.kind === kind ? <Check aria-hidden /> : null}
              </button>
            </li>
          ))}
        </ul>
        <div className={styles.calendar}>
          <div className={styles.calendarHead}>
            <button type="button" className={styles.nav} aria-label={t('calendar.prev')} title={t('calendar.prev')} onClick={() => shift(-1)}>
              <ChevronLeft aria-hidden />
            </button>
            <span className={styles.month} aria-live="polite">{monthName} {view.year}</span>
            <button type="button" className={styles.nav} aria-label={t('calendar.next')} title={t('calendar.next')} disabled={atCurrentMonth} onClick={() => shift(1)}>
              <ChevronRight aria-hidden />
            </button>
          </div>
          <div className={styles.grid}>
            {Array.from({ length: 7 }, (_, index) => (
              <span key={index} className={styles.weekday} aria-hidden>{t(`calendar.weekday.${index}` as TranslationKey)}</span>
            ))}
            {calendarDays(view.year, view.month).map(({ iso, inMonth }) => {
              const isEnd = iso === draft.from || iso === end;
              const inRange = Boolean(end) && iso > draft.from && iso < (end ?? '');
              return (
                <button
                  key={iso}
                  type="button"
                  className={styles.day}
                  data-out={!inMonth || undefined}
                  data-end={isEnd || undefined}
                  data-range={inRange || undefined}
                  aria-label={ddmmyyyy(iso)}
                  aria-pressed={isEnd || inRange}
                  aria-current={iso === today ? 'date' : undefined}
                  disabled={iso > today}
                  onClick={() => pickDay(iso)}
                >
                  {Number(iso.slice(8))}
                </button>
              );
            })}
          </div>
        </div>
      </div>
      <div className={styles.footer}>
        <span className={styles.summary} data-error={tooLong || undefined} aria-live="polite">
          {tooLong
            ? t('dsh.period.tooLong', { max: maxDays })
            : end
              ? t('dsh.period.summary', { range: rangeTextSpaced(draft.from, end), days })
              : t('dsh.period.pickEnd', { date: ddmmyyyy(draft.from) })}
        </span>
        <div className={styles.actions}>
          <button type="button" className={styles.secondary} onClick={onClose}>{t('dsh.period.cancel')}</button>
          <button type="button" className={styles.primary} disabled={!canApply} onClick={apply}>{t('dsh.period.apply')}</button>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Kalendarda tanlangan oraliq tayyor davrga to'g'ri kelsa — o'sha nom bilan («Oxirgi 7 kun»). */
function matchPreset(from: string, to: string, today: string): PeriodKind {
  return PERIOD_PRESETS.find((preset) => {
    const range = presetRange(preset, today);
    return range.from === from && range.to === to;
  }) ?? 'custom';
}
