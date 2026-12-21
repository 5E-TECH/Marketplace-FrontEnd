import { App } from 'antd';
import { CalendarClock, CalendarX, CircleX, CloudOff, History, Info, Lock, Pencil, RefreshCw } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { useCurrentUserQuery } from '../../../features/auth/api/useCurrentUserQuery';
import { useCancelFraudSettingsMutation, useFraudSettingsQuery, useSaveFraudSettingsMutation } from '../../../features/fraudSettings/api/fraudSettingsQueries';
import {
  FRAUD_GROUPS,
  UNIT_LABEL,
  UNIT_SHORT,
  checkDraft,
  flagText,
  currentValues,
  draftOf,
  historyEntries,
  inEffect,
  scheduledGroups,
  type FraudFieldError,
  type FraudGroup,
  type FraudRuleSpec,
  type FraudScheduledGroup,
  type FraudValues,
} from '../../../features/fraudSettings/lib/fraudRules';
import type { FraudSettingKey } from '../../../features/fraudSettings/model/fraudSettingsTypes';
import { getApiRequestId } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';
import { PageActionBar } from '../../../shared/ui/PageActionBar/PageActionBar';
import { Delta } from './FraudBits';
import { FraudCancelDialog } from './FraudCancelDialog';
import { FraudHistoryDrawer } from './FraudHistoryDrawer';
import { FraudSaveDialog, type FraudSaveInput } from './FraudSaveDialog';
import { useRuleText } from './useRuleText';
import styles from './FraudSection.module.css';

export type SettingsLayout = 'desktop' | 'tablet' | 'phone';

type Draft = Record<FraudSettingKey, string>;

const LOCKED_RULES = [
  { name: 'fs.locked.base', text: 'fs.locked.baseText' },
  { name: 'fs.locked.cash', text: 'fs.locked.cashText' },
  { name: 'fs.locked.ads', text: 'fs.locked.adsText' },
  { name: 'fs.locked.steps', text: 'fs.locked.stepsText' },
] as const;

/**
 * Sozlamalar → «Firibgarlik qoidalari» (superadmin-sozlama-firibgarlik): TZ 7 chegaralari. Superadmin
 * «O‘zgartirish» bilan tahrirlaydi va darhol yoki belgilangan vaqtda saqlaydi; admin faqat ko'radi. Backendda
 * sozlash API si yo'q (404) — kod qiymatlari faqat o'qish uchun, tahrir va tarix chiqmaydi.
 */
export function FraudSection({ layout }: { layout: SettingsLayout }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const role = useCurrentUserQuery().data?.role;
  const query = useFraudSettingsQuery();
  const save = useSaveFraudSettingsMutation();
  const cancel = useCancelFraudSettingsMutation();
  const snapshot = query.data;
  const values = useMemo(() => currentValues(snapshot), [snapshot]);
  const scheduled = useMemo(() => scheduledGroups(snapshot), [snapshot]);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [saveOpen, setSaveOpen] = useState(false);
  const [cancelling, setCancelling] = useState<FraudScheduledGroup | null>(null);
  const [historyOpen, setHistoryOpen] = useState(false);
  const check = useMemo(() => (draft ? checkDraft(values, draft) : null), [values, draft]);
  const phone = layout === 'phone';
  const placement = phone ? 'top' : 'bottomRight';
  const fromApi = snapshot?.source === 'api';
  const canEdit = role === 'SUPERADMIN' && fromApi;
  const readOnly = Boolean(snapshot) && role !== undefined && role !== 'SUPERADMIN';
  const editing = draft !== null && canEdit;
  const effect = inEffect(snapshot);

  const startEdit = () => {
    save.reset();
    setDraft(draftOf(values));
  };

  const submit = ({ effectiveFrom, comment }: FraudSaveInput) => {
    if (!check) return;
    save.mutate(
      { changes: check.changes.map((change) => ({ key: change.spec.key, value: change.after })), effectiveFrom, comment },
      {
        onSuccess: () => {
          setSaveOpen(false);
          setDraft(null);
          notification.success(effectiveFrom
            ? { title: t('fs.toast.scheduled'), description: t('fs.toast.scheduledText', { at: tashkentDateTime(effectiveFrom) }), placement, duration: 4 }
            : { title: t('fs.toast.saved'), description: t('fs.toast.savedText'), placement, duration: 4 });
        },
      },
    );
  };

  const confirmCancel = (comment: string) => {
    if (!cancelling) return;
    cancel.mutate(
      { keys: cancelling.changes.map((change) => change.spec.key), effectiveFrom: cancelling.effectiveFrom, comment },
      {
        onSuccess: () => {
          setCancelling(null);
          notification.success({ title: t('fs.toast.cancelled'), description: t('fs.toast.cancelledText'), placement, duration: 4 });
        },
      },
    );
  };

  // ── Sarlavha ──
  const inEffectText = effect ? (
    <span className={styles.inEffect} data-testid="fraud-in-effect">
      {t('fs.inEffect')} <strong>{tashkentDay(effect.effectiveFrom)}</strong> {t('fs.inEffectBy', { name: effect.changedBy ? shortOptionalName(effect.changedByName) ?? '—' : t('fs.hist.system') })}
    </span>
  ) : null;
  const large = layout !== 'desktop';
  const historyButton = fromApi ? (
    <button type="button" className={`${styles.button} ${styles.link} ${large ? styles.large : ''}`} onClick={() => setHistoryOpen(true)}>
      <History aria-hidden />{t('fs.history')}
    </button>
  ) : null;
  const editButton = canEdit ? (
    <button type="button" className={`${styles.button} ${styles.secondary} ${large ? styles.large : ''}`} onClick={startEdit}>
      <Pencil aria-hidden />{t('fs.edit')}
    </button>
  ) : null;
  const editingBadge = <span className={styles.badgeEdit}><Pencil aria-hidden />{t('fs.editing')}</span>;
  const lockBadge = readOnly ? <span className={styles.badgeLock} data-testid="fraud-read-only"><Lock aria-hidden />{t('fs.readOnly')}</span> : null;
  const ready = Boolean(snapshot);

  let actions: ReactNode = null;
  let meta: ReactNode = null;
  if (ready && layout === 'desktop') {
    actions = <>{inEffectText}{editing ? editingBadge : <>{historyButton}{editButton}{lockBadge}</>}</>;
  } else if (ready && layout === 'tablet') {
    actions = editing ? null : editButton;
    meta = <>{inEffectText}{editing ? editingBadge : <>{historyButton}{lockBadge}</>}</>;
  } else if (ready) {
    meta = editing ? editingBadge : <>{inEffectText}{historyButton}{editButton}{lockBadge}</>;
  }

  const description = phone && editing ? null : (
    <p className={styles.desc}>
      {t(layout === 'desktop' ? 'fs.desc' : 'fs.descShort')}
      {/* Taklif izohi faqat backendda o'qish/saqlash API si yo'q bo'lganda (404 — kod qiymatlari). */}
      {snapshot?.source === 'code' ? <> <span>{t('fs.descNote')}</span></> : null}
    </p>
  );

  const head = (
    <div className={styles.head}>
      <div className={styles.headText}>
        <div className={styles.titleRow}><h2 id="fraud-title" className={styles.title}>{t('fs.title')}</h2></div>
        {description}
        {meta ? <div className={styles.meta}>{meta}</div> : null}
      </div>
      {actions ? <div className={styles.headActions}>{actions}</div> : null}
    </div>
  );

  // ── Mazmun ──
  let body: ReactNode;
  if (query.isPending) {
    body = (
      <>
        <p className={styles.loading} role="status"><span className={styles.spinner} aria-hidden />{t('fs.loading')}</p>
        {FRAUD_GROUPS.map((group) => <GroupView key={group.id} group={group} values={null} />)}
      </>
    );
  } else if (!snapshot) {
    const code = getApiRequestId(query.error);
    body = (
      <div className={styles.alert} role="alert" data-testid="fraud-load-error">
        <span className={styles.alertIcon} aria-hidden><CloudOff /></span>
        <div className={styles.alertBody}>
          <p className={styles.alertTitle}>{t('fs.loadError')}</p>
          <p className={styles.alertText}>
            {t('fs.loadErrorText')}
            {code ? <> {t('fs.errCode')} <span className={styles.code}>{code}</span></> : null}
          </p>
          <div className={styles.alertActions}>
            <button type="button" className={`${styles.button} ${styles.secondary} ${styles.large}`} onClick={() => void query.refetch()} disabled={query.isFetching}>
              <RefreshCw aria-hidden />{t('fs.retry')}
            </button>
          </div>
        </div>
      </div>
    );
  } else if (editing && check) {
    const changed = check.changes.length;
    const errors = Object.keys(check.errors).length;
    const blocked = changed === 0 || errors > 0;
    const footText = errors > 0 ? t('fs.foot.errors', { count: errors }) : changed > 0 ? t('fs.foot.changed', { count: changed }) : t('fs.foot.idle');
    const reason = errors > 0 ? t('fs.hint.fix') : changed === 0 ? t('fs.hint.noChange') : null;
    const cancelButton = <button type="button" className={`${styles.button} ${styles.secondary} ${styles.large}`} onClick={() => setDraft(null)}>{t('fs.cancel')}</button>;
    const saveButton = (
      <button type="button" className={`${styles.button} ${styles.primary} ${styles.large}`} onClick={() => setSaveOpen(true)} disabled={blocked} aria-describedby={reason ? 'fraud-save-reason' : undefined} data-testid="fraud-save">
        {t('fs.save')}
      </button>
    );
    body = (
      <>
        {FRAUD_GROUPS.map((group) => (
          <GroupEdit key={group.id} group={group} values={values} draft={draft} errors={check.errors} onChange={(key, value) => setDraft((current) => (current ? { ...current, [key]: value } : current))} />
        ))}
        {phone ? (
          <PageActionBar>
            <div className={styles.bar}>
              <div className={styles.barButtons}>{cancelButton}{saveButton}</div>
              {reason ? <p id="fraud-save-reason" className={styles.barReason}><Info aria-hidden />{reason}</p> : null}
            </div>
          </PageActionBar>
        ) : (
          <div className={styles.foot}>
            <p className={styles.footText} data-testid="fraud-foot-text">{footText}</p>
            <div className={styles.footActions}>
              {reason ? <span id="fraud-save-reason" className={styles.footHint}><Info aria-hidden />{reason}</span> : null}
              {cancelButton}
              {saveButton}
            </div>
          </div>
        )}
      </>
    );
  } else {
    body = (
      <>
        {scheduled.map((group) => (
          <ScheduledBlock key={group.effectiveFrom} group={group} canCancel={canEdit} onCancel={() => { cancel.reset(); setCancelling(group); }} />
        ))}
        {FRAUD_GROUPS.map((group) => <GroupView key={group.id} group={group} values={values} />)}
        <div className={styles.locked}>
          <p className={styles.lockedTitle}>{t('fs.locked.title')}</p>
          <ul className={styles.lockedList}>
            {LOCKED_RULES.map((item) => (
              <li key={item.name} className={styles.lockedItem}>
                <span className={styles.lockedName}>{phone ? <Lock className={styles.lockedIcon} aria-hidden /> : null}{t(item.name)}</span>
                <span className={styles.lockedText}>{t(item.text)}</span>
                {phone ? null : <Lock className={styles.lockedIcon} aria-hidden />}
              </li>
            ))}
          </ul>
        </div>
      </>
    );
  }

  return (
    <section className={styles.card} data-layout={layout} aria-labelledby="fraud-title" data-testid="fraud-settings">
      {head}
      {body}
      {saveOpen && check ? (
        <FraudSaveDialog
          changes={check.changes}
          saving={save.isPending}
          error={save.error}
          onClose={() => { setSaveOpen(false); save.reset(); }}
          onSubmit={submit}
        />
      ) : null}
      {cancelling ? (
        <FraudCancelDialog group={cancelling} cancelling={cancel.isPending} error={cancel.error} onClose={() => setCancelling(null)} onConfirm={confirmCancel} />
      ) : null}
      {fromApi ? <FraudHistoryDrawer open={historyOpen} entries={historyOpen ? historyEntries(snapshot) : []} onClose={() => setHistoryOpen(false)} /> : null}
    </section>
  );
}

function GroupHead({ group }: { group: FraudGroup }) {
  const { t } = useTranslation();
  return (
    <div className={styles.groupHead}>
      <h3 className={styles.groupTitle}>{t(group.title)}</h3>
      <span className={styles.groupSub}>{t(group.sub)}</span>
    </div>
  );
}

/** Ko'rish: qator nomi va izohi, o'ngda qiymat («60 %», «sahifa bo‘yicha»); `values=null` — yuklanmoqda (skelet). */
function GroupView({ group, values }: { group: FraudGroup; values: FraudValues | null }) {
  const { t } = useTranslation();
  return (
    <>
      <GroupHead group={group} />
      <dl className={styles.rows} aria-busy={values === null || undefined}>
        {group.rows.map((row) => {
          const id = row.kind === 'value' ? row.rule.key : row.row.id;
          const spec = row.kind === 'value' ? row.rule : row.row;
          let value: ReactNode;
          if (values === null) value = <span className={styles.number}><span className={styles.skeleton} aria-hidden /></span>;
          else if (row.kind === 'fixed') value = <span className={row.row.tone === 'auto' ? styles.auto : styles.missing}>{t(row.row.text)}</span>;
          else value = <RuleValue spec={row.rule} value={values[row.rule.key]} />;
          return (
            <div key={id} className={styles.row} data-testid={`fraud-row-${id}`}>
              <div className={styles.rowText}>
                <dt className={styles.rowName}>{t(spec.label)}</dt>
                <p className={styles.rowDesc}>{values === null ? null : t(spec.desc)}</p>
              </div>
              <dd className={styles.rowValue}>{value}</dd>
            </div>
          );
        })}
      </dl>
    </>
  );
}

function RuleValue({ spec, value }: { spec: FraudRuleSpec; value: number | null }) {
  const { t } = useTranslation();
  // Bayroq (muddat o'tganda): son emas — holat matni («admin qaror qiladi»).
  if (spec.unit === 'flag') return <span className={styles.auto}>{value === null ? '—' : t(flagText(value))}</span>;
  return (
    <>
      <span className={styles.number}>
        {value === null ? '—' : value}
        {value === null ? null : <span className={styles.unit}>{'\u00a0'}{t(UNIT_LABEL[spec.unit])}</span>}
      </span>
      {spec.extra && value !== null ? <span className={styles.extra}>{t(spec.extra)}</span> : null}
    </>
  );
}

const ERROR_TEXT: Record<FraudFieldError, 'fs.err.empty' | 'fs.err.integer' | 'fs.err.percent' | 'fs.err.range'> = {
  empty: 'fs.err.empty',
  integer: 'fs.err.integer',
  percent: 'fs.err.percent',
  range: 'fs.err.range',
};

/** Tahrir: raqamli qoidalar — maydon (birlik o'ngda), raqami yo'qlari — qulflangan quti. */
function GroupEdit({ group, values, draft, errors, onChange }: {
  group: FraudGroup;
  values: FraudValues;
  draft: Draft;
  errors: Partial<Record<FraudSettingKey, FraudFieldError>>;
  onChange: (key: FraudSettingKey, value: string) => void;
}) {
  const { t } = useTranslation();
  const text = useRuleText();
  return (
    <>
      <GroupHead group={group} />
      <div className={styles.fields}>
        {group.rows.map((row) => {
          if (row.kind === 'fixed') {
            return (
              <div key={row.row.id} className={styles.field}>
                <p className={styles.fieldLabel}>{t(row.row.label)}</p>
                <div className={styles.lockedField}><Lock aria-hidden />{row.row.tone === 'auto' ? t(row.row.text) : <span>{t(row.row.text)}</span>}</div>
                <p className={styles.lockedHint}>{t(row.row.desc)}</p>
              </div>
            );
          }
          const spec = row.rule;
          const id = `fraud-field-${spec.key}`;
          const error = errors[spec.key];
          const raw = draft[spec.key];
          const changed = !error && raw.trim() !== '' && Number(raw.trim()) !== values[spec.key];
          return (
            <div key={spec.key} className={styles.field}>
              <label htmlFor={id} className={styles.fieldLabel}>{t(spec.label)}</label>
              <div className={styles.inputWrap}>
                {spec.unit === 'flag' ? (
                  // Bayroq — ikki holatdan biri (backend 0 yoki 1).
                  <select
                    id={id}
                    className={`${styles.input} ${styles.select}`}
                    value={raw}
                    onChange={(event) => onChange(spec.key, event.target.value)}
                    aria-describedby={`${id}-hint`}
                    data-changed={changed || undefined}
                  >
                    <option value="0">{t(flagText(0))}</option>
                    <option value="1">{t(flagText(1))}</option>
                  </select>
                ) : (
                  <>
                    <input
                      id={id}
                      className={styles.input}
                      type="text"
                      inputMode="decimal"
                      autoComplete="off"
                      value={raw}
                      onChange={(event) => onChange(spec.key, event.target.value)}
                      aria-invalid={error ? true : undefined}
                      aria-describedby={`${id}-hint`}
                      data-changed={changed || undefined}
                    />
                    <span className={styles.inputUnit} aria-hidden>{t(UNIT_SHORT[spec.unit])}</span>
                  </>
                )}
              </div>
              {error ? (
                <p id={`${id}-hint`} className={styles.error}><CircleX aria-hidden /><span>{t(ERROR_TEXT[error], { min: spec.min, max: spec.max })}</span></p>
              ) : (
                <p id={`${id}-hint`} className={styles.hint}>
                  {changed ? <span className={styles.chip}>{t('fs.changed')}</span> : null}
                  <span>{changed ? `${t('fs.beforeValue', { value: text({ spec }, values[spec.key]) })} · ${t(spec.desc)}` : t(spec.desc)}</span>
                </p>
              )}
            </div>
          );
        })}
      </div>
    </>
  );
}

/** «Rejalashtirilgan o‘zgarish · 15.01.2027, 00:00 dan»: qiymatlar hali eski; superadmin bekor qila oladi. */
function ScheduledBlock({ group, canCancel, onCancel }: { group: FraudScheduledGroup; canCancel: boolean; onCancel: () => void }) {
  const { t } = useTranslation();
  const text = useRuleText();
  const meta = [shortOptionalName(group.changedByName), tashkentDateTime(group.createdAt), group.comment ? t('fs.sch.comment', { comment: group.comment }) : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className={styles.scheduled} role="status" data-testid="fraud-scheduled">
      <CalendarClock className={styles.scheduledIcon} aria-hidden />
      <div className={styles.scheduledBody}>
        <p className={styles.scheduledTitle}>{t('fs.sch.title', { at: tashkentDateTime(group.effectiveFrom) })}</p>
        {group.changes.map((change) => (
          <p key={change.spec.key} className={styles.scheduledChange}>
            {t(change.spec.label)}:{' '}
            <Delta before={text(change, change.before)} after={text(change, change.after)} />
          </p>
        ))}
        <p className={styles.scheduledMeta}>{meta}</p>
      </div>
      {canCancel ? (
        <button type="button" className={`${styles.button} ${styles.secondary}`} onClick={onCancel}>
          <CalendarX aria-hidden />{t('fs.sch.cancel')}
        </button>
      ) : null}
    </div>
  );
}

