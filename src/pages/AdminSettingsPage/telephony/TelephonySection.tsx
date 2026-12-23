import { App } from 'antd';
import { ArrowRight, ChevronRight, CircleX, Info, Lock, Pencil, Save } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useRecordingRetentionQuery } from '../../../features/adminRecordings/api/adminRecordingsQueries';
import { useCurrentUserQuery } from '../../../features/auth/api/useCurrentUserQuery';
import { usePhoneNumberSettingQuery, useSaveRetentionMutation, useTelephonyAuditQuery, useUpdatePhoneNumberSettingMutation } from '../../../features/telephony/api/telephonyQueries';
import {
  SETTING_FIELDS,
  checkSettingDraft,
  retentionDaysOf,
  settingChanges,
  type SettingDraft,
  type SettingField,
} from '../../../features/telephony/lib/telephonyRules';
import { PHONE_NUMBER_SETTING_LIMITS, RECORDING_RETENTION_LIMITS, type PhoneNumberSettingInput } from '../../../features/telephony/model/telephonyTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import type { SettingsLayout } from '../components/FraudSection';
import base from '../components/FraudSection.module.css';
import { LoadError, LoadingRow } from '../platform/SettingsParts';
import { NumbersCard } from './NumbersCard';
import { FIELD_LABEL, useHistoryText, useValueText } from './useTelephonyText';
import styles from './Telephony.module.css';

const AUDIT_PATH = '/admin/audit-logs';

const FIELD_HINT: Record<SettingField, TranslationKey> = { minAnswerPercent: 'tlf.c.percentHint', windowDays: 'tlf.c.daysHint', minCalls: 'tlf.c.callsHint' };

/** Karta sarlavhasi: nom, izoh, o'ngda «O‘zgartirish» (superadmin) yoki qulf (admin), tahrirda — «Tahrirlanmoqda». */
function CardHead({ id, title, description, layout, canEdit, readOnly, editing, onEdit }: {
  id: string;
  title: string;
  description: ReactNode;
  layout: SettingsLayout;
  canEdit: boolean;
  readOnly: boolean;
  editing: boolean;
  onEdit: () => void;
}) {
  const { t } = useTranslation();
  const large = layout !== 'desktop';
  let action: ReactNode = null;
  if (editing) action = <span className={base.badgeEdit}><Pencil aria-hidden />{t('tlf.c.editing')}</span>;
  else if (canEdit) {
    action = (
      <button type="button" className={`${base.button} ${base.secondary} ${large ? base.large : ''}`} onClick={onEdit} data-testid={`${id}-edit`}>
        <Pencil aria-hidden />{t('fs.edit')}
      </button>
    );
  } else if (readOnly) action = <span className={base.badgeLock} data-testid={`${id}-read-only`}><Lock aria-hidden />{t('fs.readOnly')}</span>;
  return (
    <div className={base.head}>
      <div className={base.headText}>
        <div className={base.titleRow}><h2 id={`${id}-title`} className={base.title}>{title}</h2></div>
        <p className={base.desc}>{description}</p>
      </div>
      {action ? <div className={base.headActions}>{action}</div> : null}
    </div>
  );
}

/** Saqlashdan oldin tasdiq: o'zgargan qiymatlar «oldin → endi», izoh va server xatosi. */
function ConfirmChanges({ title, description, rows, saving, error, onClose, onConfirm, testId }: {
  title: string;
  description: string;
  rows: Array<{ label: string; before: string; after: string }>;
  saving: boolean;
  error: unknown;
  onClose: () => void;
  onConfirm: () => void;
  testId: string;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open
      title={title}
      description={description}
      icon={<Save />}
      locked={saving}
      onClose={onClose}
      testId={testId}
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('tlf.d.cancel')}</DialogCancel>
          <DialogPrimary onClick={onConfirm} saving={saving} savingLabel={t('tlf.d.saving')} shortcut={false} icon={<Save />}>{t('fs.save')}</DialogPrimary>
        </>
      )}
    >
      <ul className={styles.deltaList}>
        {rows.map((row) => (
          <li key={row.label} className={styles.deltaItem}>
            <span className={styles.deltaLabel}>{row.label}</span>
            <span className={styles.deltaValue}><s>{row.before}</s><ArrowRight aria-hidden /><span className={base.srOnly}>{' → '}</span><strong>{row.after}</strong></span>
          </li>
        ))}
      </ul>
      {error ? <p className={styles.dlgError} role="alert" data-testid="tlf-dialog-error"><CircleX aria-hidden /><span>{getApiErrorMessage(error)}</span></p> : null}
    </Dialog>
  );
}

/** Tahrir pasti: bekor qilish va saqlash; o'zgarish yo'q yoki xato bo'lsa — saqlash yopiq, sababi yonida. */
function EditFoot({ blocked, reason, onCancel, onSave, testId }: { blocked: boolean; reason: string | null; onCancel: () => void; onSave: () => void; testId: string }) {
  const { t } = useTranslation();
  return (
    <div className={styles.foot}>
      {reason ? <span className={styles.footHint}><Info aria-hidden />{reason}</span> : null}
      <button type="button" className={`${base.button} ${base.secondary} ${base.large}`} onClick={onCancel}>{t('fs.cancel')}</button>
      <button type="button" className={`${base.button} ${base.primary} ${base.large}`} onClick={onSave} disabled={blocked} data-testid={testId}>{t('fs.save')}</button>
    </div>
  );
}

function NumberInput({ id, label, hint, value, error, onChange }: { id: string; label: string; hint: string; value: string; error: string | null; onChange: (value: string) => void }) {
  return (
    <div className={styles.field}>
      <label htmlFor={id} className={styles.label}>{label}</label>
      <input
        id={id}
        className={styles.textInput}
        type="text"
        inputMode="numeric"
        autoComplete="off"
        value={value}
        aria-invalid={error ? true : undefined}
        aria-describedby={`${id}-hint`}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? <p id={`${id}-hint`} className={styles.error}><CircleX aria-hidden /><span>{error}</span></p> : <p id={`${id}-hint`} className={styles.hint}>{hint}</p>}
    </div>
  );
}

/** «Javob foizi tekshiruvi» (BE-93 sozlamasi): chegara, davr, eng kam qo'ng'iroq; o'zgartirish — faqat superadmin. */
function CheckCard({ layout, role }: { layout: SettingsLayout; role: string | undefined }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const query = usePhoneNumberSettingQuery();
  const save = useUpdatePhoneNumberSettingMutation();
  const valueText = useValueText();
  const id = useId();
  const [draft, setDraft] = useState<SettingDraft | null>(null);
  const [confirming, setConfirming] = useState(false);
  const setting = query.data;
  const canEdit = role === 'SUPERADMIN' && Boolean(setting);
  const readOnly = role !== undefined && role !== 'SUPERADMIN' && Boolean(setting);
  const editing = canEdit && draft !== null;
  const check = draft ? checkSettingDraft(draft) : null;
  const current: PhoneNumberSettingInput | null = setting ? { minAnswerPercent: setting.minAnswerPercent, windowDays: setting.windowDays, minCalls: setting.minCalls } : null;
  const changes = check?.value && current ? settingChanges(current, check.value) : [];

  const description = setting && setting.minAnswerPercent === 0
    ? t('tlf.c.descOff')
    : t('tlf.c.desc', { days: setting?.windowDays ?? '—', calls: setting?.minCalls ?? '—', percent: setting?.minAnswerPercent ?? '—' });

  let body: ReactNode;
  if (query.isPending) body = <LoadingRow />;
  else if (!setting || !current) body = <LoadError error={query.error} retrying={query.isFetching} onRetry={() => void query.refetch()} />;
  else if (editing && draft && check) {
    const errors = Object.keys(check.errors).length;
    body = (
      <>
        <div className={styles.fields}>
          {SETTING_FIELDS.map((field) => {
            const limit = PHONE_NUMBER_SETTING_LIMITS[field];
            return (
              <NumberInput
                key={field}
                id={`${id}-${field}`}
                label={t(FIELD_LABEL[field])}
                hint={t(FIELD_HINT[field])}
                value={draft[field]}
                error={check.errors[field] ? t('tlf.c.rangeError', { min: limit.min, max: limit.max }) : null}
                onChange={(value) => setDraft((state) => (state ? { ...state, [field]: value } : state))}
              />
            );
          })}
        </div>
        <EditFoot
          blocked={errors > 0 || changes.length === 0}
          reason={errors === 0 && changes.length === 0 ? t('tlf.c.noChange') : null}
          onCancel={() => setDraft(null)}
          onSave={() => { save.reset(); setConfirming(true); }}
          testId="tlf-check-save"
        />
      </>
    );
  } else {
    body = (
      <>
        <dl className={styles.values} data-testid="tlf-check-values">
          {SETTING_FIELDS.map((field) => (
            <div key={field} className={styles.value}>
              <dt>{t(FIELD_LABEL[field])}</dt>
              <dd data-testid={`tlf-check-${field}`}>{valueText(field, current[field])}</dd>
            </div>
          ))}
        </dl>
        <p className={styles.changed}>{setting.updatedAt && setting.updatedBy ? t('tlf.c.changedAt', { date: tashkentDateTime(setting.updatedAt) }) : t('tlf.c.initial')}</p>
      </>
    );
  }

  return (
    <section className={base.card} data-layout={layout} aria-labelledby="tlf-check-title" data-testid="tlf-check-card">
      <CardHead
        id="tlf-check"
        title={t('tlf.c.title')}
        description={description}
        layout={layout}
        canEdit={canEdit}
        readOnly={readOnly}
        editing={editing}
        onEdit={() => current && setDraft({ minAnswerPercent: String(current.minAnswerPercent), windowDays: String(current.windowDays), minCalls: String(current.minCalls) })}
      />
      {body}
      {confirming && check?.value && current ? (
        <ConfirmChanges
          title={t('tlf.c.saveTitle')}
          description={t('tlf.c.saveDesc')}
          rows={changes.map((change) => ({ label: t(FIELD_LABEL[change.field]), before: valueText(change.field, change.before), after: valueText(change.field, change.after) }))}
          saving={save.isPending}
          error={save.error}
          onClose={() => setConfirming(false)}
          testId="tlf-check-confirm"
          onConfirm={() => {
            if (!check.value) return;
            save.mutate(check.value, {
              onSuccess: () => {
                setConfirming(false);
                setDraft(null);
                notification.success({ title: t('tlf.c.saved'), placement: layout === 'phone' ? 'top' : 'bottomRight', duration: 4 });
              },
            });
          }}
        />
      ) : null}
    </section>
  );
}

/** «Yozuv saqlash muddati» (BE-52, TEL-6): oddiy yozuv N kun, nizoli — 1 yil; o'zgartirish — faqat superadmin. */
function RetentionCard({ layout, role }: { layout: SettingsLayout; role: string | undefined }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const query = useRecordingRetentionQuery();
  const save = useSaveRetentionMutation();
  const valueText = useValueText();
  const id = useId();
  const [draft, setDraft] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const setting = query.data;
  const canEdit = role === 'SUPERADMIN' && Boolean(setting);
  const readOnly = role !== undefined && role !== 'SUPERADMIN' && Boolean(setting);
  const editing = canEdit && draft !== null;
  const next = draft === null ? null : retentionDaysOf(draft);
  const changed = next !== null && setting ? next !== setting.retentionDays : false;

  let body: ReactNode;
  if (query.isPending) body = <LoadingRow />;
  else if (!setting) body = <LoadError error={query.error} retrying={query.isFetching} onRetry={() => void query.refetch()} />;
  else if (editing && draft !== null) {
    body = (
      <>
        <div className={styles.fieldsOne}>
          <NumberInput
            id={`${id}-retention`}
            label={t('tlf.k.field')}
            hint={t('tlf.k.fieldHint')}
            value={draft}
            error={next === null ? t('tlf.c.rangeError', { min: RECORDING_RETENTION_LIMITS.min, max: RECORDING_RETENTION_LIMITS.max }) : null}
            onChange={setDraft}
          />
        </div>
        <EditFoot
          blocked={!changed}
          reason={next !== null && !changed ? t('tlf.c.noChange') : null}
          onCancel={() => setDraft(null)}
          onSave={() => { save.reset(); setConfirming(true); }}
          testId="tlf-retention-save"
        />
      </>
    );
  } else {
    body = (
      <>
        <dl className={styles.values} data-count="2" data-testid="tlf-retention-values">
          <div className={styles.value}>
            <dt>{t('tlf.k.days')}</dt>
            <dd data-testid="tlf-retention-days">{valueText('retentionDays', setting.retentionDays)}</dd>
            <span className={styles.valueSub}>{t('tlf.k.daysSub')}</span>
          </div>
          <div className={styles.value}>
            <dt>{t('tlf.k.disputed')}</dt>
            <dd>{t('tlf.k.disputedValue')}</dd>
            <span className={styles.valueSub}>{t('tlf.k.disputedSub')}</span>
          </div>
        </dl>
        {setting.updatedAt && setting.updatedBy ? <p className={styles.changed}>{t('tlf.c.changedAt', { date: tashkentDateTime(setting.updatedAt) })}</p> : null}
      </>
    );
  }

  return (
    <section className={base.card} data-layout={layout} aria-labelledby="tlf-retention-title" data-testid="tlf-retention-card">
      <CardHead
        id="tlf-retention"
        title={t('tlf.k.title')}
        description={t('tlf.k.desc')}
        layout={layout}
        canEdit={canEdit}
        readOnly={readOnly}
        editing={editing}
        onEdit={() => setting && setDraft(String(setting.retentionDays))}
      />
      {body}
      {confirming && setting && next !== null ? (
        <ConfirmChanges
          title={t('tlf.k.saveTitle')}
          description={t('tlf.k.saveDesc', { before: setting.retentionDays, after: next })}
          rows={[{ label: t('tlf.k.field'), before: valueText('retentionDays', setting.retentionDays), after: valueText('retentionDays', next) }]}
          saving={save.isPending}
          error={save.error}
          onClose={() => setConfirming(false)}
          testId="tlf-retention-confirm"
          onConfirm={() => save.mutate(next, {
            onSuccess: (saved) => {
              setConfirming(false);
              setDraft(null);
              notification.success({ title: t('tlf.k.saved'), description: t('tlf.k.savedText', { n: saved.retentionDays }), placement: layout === 'phone' ? 'top' : 'bottomRight', duration: 4 });
            },
          })}
        />
      ) : null}
    </section>
  );
}

const HISTORY_LIMIT = 10;

/** «O‘zgarishlar tarixi»: raqam amallari, kunlik tekshiruv, sozlama va saqlash muddati — audit jurnalidan, yangisi tepada. */
function HistoryCard({ layout }: { layout: SettingsLayout }) {
  const { t } = useTranslation();
  const query = useTelephonyAuditQuery();
  const describe = useHistoryText();
  const entries = query.data?.slice(0, HISTORY_LIMIT) ?? null;
  let body: ReactNode;
  if (query.isPending) body = <LoadingRow />;
  else if (!entries) body = <LoadError error={query.error} retrying={query.isFetching} onRetry={() => void query.refetch()} title={t('tlf.h.failed')} />;
  else if (!entries.length) body = <p className={styles.hint} data-testid="tlf-history-empty">{t('tlf.h.empty')}</p>;
  else {
    body = (
      <ul className={styles.history} data-testid="tlf-history">
        {entries.map((entry) => {
          const { title, sub } = describe(entry);
          const actor = entry.actorId ? shortOptionalName(entry.actorName) ?? '—' : t('tlf.h.system');
          return (
            <li key={entry.id} className={styles.historyItem} data-testid="tlf-history-item" data-action={entry.action}>
              <div className={styles.historyMain}>
                <span className={styles.historyTitle}>{title}</span>
                <span className={styles.historySub}>{[actor, sub].filter(Boolean).join(' · ')}</span>
              </div>
              <span className={styles.historyWhen}>{tashkentDateTime(entry.at)}</span>
            </li>
          );
        })}
      </ul>
    );
  }
  return (
    <section className={base.card} data-layout={layout} aria-labelledby="tlf-history-title" data-testid="tlf-history-card">
      <div className={base.head}>
        <div className={base.headText}>
          <div className={base.titleRow}><h2 id="tlf-history-title" className={base.title}>{t('tlf.h.title')}</h2></div>
          <p className={base.desc}>{t('tlf.h.sub')}</p>
        </div>
        <div className={base.headActions}>
          <Link to={AUDIT_PATH} className={styles.auditLink}>{t('tlf.h.audit')}<ChevronRight aria-hidden /></Link>
        </div>
      </div>
      {body}
    </section>
  );
}

/**
 * Sozlamalar → «Telefoniya» (`admin-telefoniya` №173; TZ TEL-1, TEL-6, TEL-15): chiquvchi raqamlar to'plami (holat,
 * javob foizi, spam belgisi, almashtirish), javob foizi tekshiruvi sozlamasi, yozuv saqlash muddati va o'zgarishlar
 * tarixi. Raqamlar — admin va superadmin; tekshiruv va muddat — faqat superadmin o'zgartiradi (admin — qulf bilan
 * ko'radi). Taxta chizilmagan (DZ-19) — E uslubidagi sozlama kartalari.
 */
export function TelephonySection({ layout }: { layout: SettingsLayout }) {
  const role = useCurrentUserQuery().data?.role;
  return (
    <div className={styles.stack} data-layout={layout} data-testid="tlf-settings">
      <NumbersCard layout={layout} />
      <CheckCard layout={layout} role={role} />
      <RetentionCard layout={layout} role={role} />
      <HistoryCard layout={layout} />
    </div>
  );
}
