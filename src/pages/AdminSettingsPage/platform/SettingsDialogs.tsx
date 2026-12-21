import { Drawer } from 'antd';
import { CalendarClock, CalendarX, ChevronRight, CircleX, History, Info, Save, X } from 'lucide-react';
import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { initialsOf, tashkentIso } from '../../../features/fraudSettings/lib/fraudRules';
import { plainValue, type SettingSpec } from '../../../features/platformSettings/lib/settingsCatalog';
import type { ScheduledGroup, SettingHistoryEntry } from '../../../features/platformSettings/lib/settingsHistory';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { addDays, tashkentDate, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { DateInput } from '../../../shared/ui/DateInput/DateInput';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { TimeSelect } from '../../../shared/ui/TimeSelect/TimeSelect';
import { Delta } from '../components/FraudBits';
import { SaveError } from '../components/FraudSaveDialog';
import base from '../components/FraudSection.module.css';
import { useValueText } from './settingsText';
import styles from './PlatformSettings.module.css';

/** Oynalardagi «O‘zgarishlar» qatori — matnlar tayyor (birlik bilan). */
export interface ChangeRow {
  key: string;
  label: string;
  before: string;
  after: string;
}


export function ChangeRows({ rows }: { rows: readonly ChangeRow[] }) {
  return (
    <ul className={base.changes} data-testid="settings-change-list">
      {rows.map((row) => (
        <li key={row.key} className={base.change}>
          <span className={base.changeLabel}>{row.label}</span>
          <Delta before={row.before} after={row.after} />
        </li>
      ))}
    </ul>
  );
}

interface SaveDialogProps {
  /** «Narx kalkulyatori · 2 ta qiymat». */
  description: string;
  rows: readonly ChangeRow[];
  /** Ta'sir izohi (narx: «140 000 lik tovarda tavsiya narx …»). */
  impact?: ReactNode;
  /** Kelajak vaqtga saqlab bo'lmaydi — «Belgilangan vaqtda» yopiq, sababi ostida. */
  canSchedule: boolean;
  /** Izoh majburiy (backend b0e9ab7: narx, moliya va lid sozlamasida `comment` 3–500). */
  commentRequired: boolean;
  nowHint: string;
  saving: boolean;
  error: unknown;
  onClose: () => void;
  onSubmit: (input: { effectiveFrom?: string; comment: string }) => void;
}

/**
 * «O‘zgarishni saqlash» (superadmin-sozlama-narx 4–5): o'zgarishlar, ta'sir, kuchga kirish — darhol yoki
 * belgilangan vaqtda (Toshkent), izoh (o'zgarish bo'lsa majburiy). Server xatosida oyna ochiq, kiritilgani joyida.
 */
export function SettingsSaveDialog({ description, rows, impact, canSchedule, commentRequired, nowHint, saving, error, onClose, onSubmit }: SaveDialogProps) {
  const { t } = useTranslation();
  const [later, setLater] = useState(false);
  const [date, setDate] = useState<string | null>(null);
  const [time, setTime] = useState<string | null>('00:00');
  const [comment, setComment] = useState('');
  const [openedAt] = useState(() => Date.now());
  const at = later && date && time ? tashkentIso(date, time) : null;
  const past = at !== null && Date.parse(at) <= openedAt;
  const trimmed = comment.trim();
  // Izoh berilsa — kamida 3 belgi (BE-09/BE-27 `MinLength(3)`).
  const commentShort = trimmed.length > 0 && trimmed.length < 3;
  const commentMissing = commentRequired && trimmed.length === 0;
  const ready = (!later || (at !== null && !past)) && !commentShort && !commentMissing;

  const pickLater = (value: boolean) => {
    setLater(value);
    if (value && !date) setDate(addDays(tashkentDate(), 1));
  };
  const submit = () => {
    if (!ready || saving) return;
    onSubmit({ effectiveFrom: at ?? undefined, comment: trimmed });
  };

  return (
    <Dialog
      open
      title={t('fs.dlg.title')}
      description={description}
      icon={<Save />}
      locked={saving}
      onClose={onClose}
      testId="settings-save-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('fs.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={!ready} saving={saving} savingLabel={t('fs.dlg.saving')} shortcut={false}>
            {later ? t('fs.dlg.schedule') : t('fs.save')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={base.dialogBody}>
        {error ? <SaveError error={error} /> : null}
        <p className={base.dialogLabel}>{t('fs.dlg.changes')}</p>
        <ChangeRows rows={rows} />
        {impact ? <div className={styles.impact}>{impact}</div> : null}
        <div className={base.when}>
          <div className={base.whenPick}>
            <span id="settings-when" className={base.whenLabel}>{t('fs.dlg.when')}</span>
            <div role="radiogroup" aria-labelledby="settings-when" className={base.segment}>
              <button type="button" role="radio" aria-checked={!later} className={base.segmentItem} onClick={() => pickLater(false)} disabled={saving}>{t('fs.dlg.now')}</button>
              <button type="button" role="radio" aria-checked={later} className={base.segmentItem} onClick={() => pickLater(true)} disabled={saving || !canSchedule}>{t('fs.dlg.later')}</button>
            </div>
          </div>
          {later ? (
            <>
              <div className={base.whenFields}>
                <div className={base.field}>
                  <label htmlFor="settings-when-date" className={base.fieldLabel}>{t('fs.dlg.date')}</label>
                  <DateInput id="settings-when-date" value={date} onChange={setDate} min={tashkentDate()} disabled={saving} status={past ? 'error' : undefined} />
                </div>
                <div className={base.field}>
                  <label htmlFor="settings-when-time" className={base.fieldLabel}>{t('fs.dlg.time')}</label>
                  <TimeSelect id="settings-when-time" value={time} onChange={setTime} disabled={saving} />
                </div>
              </div>
              {past ? (
                <p className={base.error} role="alert"><CircleX aria-hidden /><span>{t('fs.dlg.past')}</span></p>
              ) : (
                <p className={base.whenHint}>{t('fs.dlg.laterHint')}</p>
              )}
            </>
          ) : (
            <p className={base.whenHint}>{nowHint}</p>
          )}
          {canSchedule ? null : <p className={styles.note} data-testid="settings-no-schedule"><Info aria-hidden />{t('pst.dlg.noSchedule')}</p>}
        </div>
        <div className={base.field}>
          <div className={base.commentHead}>
            <label htmlFor="settings-comment" className={base.commentLabel}>{t('fs.dlg.comment')}</label>
            <span className={base.commentHint}>{t(commentRequired ? 'pst.dlg.commentRequired' : 'fs.dlg.commentHint')}</span>
          </div>
          <textarea
            id="settings-comment"
            className={base.textarea}
            placeholder={t('fs.dlg.commentPlaceholder')}
            value={comment}
            maxLength={500}
            onChange={(event) => setComment(event.target.value)}
            disabled={saving}
            aria-invalid={commentShort || undefined}
          />
          {commentShort ? <p className={base.error}><CircleX aria-hidden /><span>{t('pst.err.comment')}</span></p> : null}
        </div>
      </div>
    </Dialog>
  );
}

/**
 * «Rejalashtirilgan o‘zgarish bekor qilinsinmi?» (narx 7): joriy qiymatlar ishlashda davom etadi. Narx, moliya va lid
 * sozlamasida backend sabab so'raydi (`comment` majburiy) — «Sabab» maydoni shunda chiqadi; kelgusi tarifda ixtiyoriy.
 */
export function SettingsCancelDialog({ description, rows, effectiveFrom, reasonRequired, cancelling, error, onClose, onConfirm }: {
  description: string;
  rows: readonly ChangeRow[];
  effectiveFrom: string;
  reasonRequired: boolean;
  cancelling: boolean;
  error: unknown;
  onClose: () => void;
  onConfirm: (comment: string) => void;
}) {
  const { t } = useTranslation();
  const [reason, setReason] = useState('');
  const ready = !reasonRequired || reason.trim().length >= 3;
  return (
    <Dialog
      open
      title={t('fs.cx.title')}
      description={description}
      icon={<CalendarX />}
      tone="danger"
      width={440}
      locked={cancelling}
      onClose={onClose}
      testId="settings-cancel-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={cancelling}>{t('fs.cx.back')}</DialogCancel>
          <DialogPrimary onClick={() => ready && onConfirm(reason.trim())} disabled={!ready} saving={cancelling} savingLabel={t('fs.cx.cancelling')} shortcut={false} danger>
            {t('fs.cx.confirm')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={base.cancelBody}>
        {error ? <SaveError error={error} title={t('fs.cx.failed')} /> : null}
        <ChangeRows rows={rows} />
        <p className={base.cancelText}>{t('fs.cx.text', { at: tashkentDateTime(effectiveFrom) })}</p>
        {reasonRequired ? (
          <div className={base.field}>
            <div className={base.commentHead}>
              <label htmlFor="settings-cancel-reason" className={base.commentLabel}>{t('pst.cx.reason')}</label>
              <span className={base.commentHint}>{t('pst.dlg.commentRequired')}</span>
            </div>
            <textarea id="settings-cancel-reason" className={base.textarea} value={reason} maxLength={500} onChange={(event) => setReason(event.target.value)} disabled={cancelling} />
          </div>
        ) : null}
      </div>
    </Dialog>
  );
}

/** «Rejalashtirilgan o‘zgarish · 15.01.2027, 00:00 dan»: qiymatlar hali eski; superadmin bekor qila oladi. */
export function ScheduledNotice({ group, rows, note, canCancel, onCancel }: {
  group: ScheduledGroup;
  rows: readonly ChangeRow[];
  note?: string;
  canCancel: boolean;
  onCancel: () => void;
}) {
  const { t } = useTranslation();
  const meta = [shortOptionalName(group.actorName), group.createdAt ? tashkentDateTime(group.createdAt) : null, group.comment ? t('fs.sch.comment', { comment: group.comment }) : null]
    .filter(Boolean)
    .join(' · ');
  return (
    <div className={base.scheduled} role="status" data-testid="settings-scheduled">
      <CalendarClock className={base.scheduledIcon} aria-hidden />
      <div className={base.scheduledBody}>
        <p className={base.scheduledTitle}>{t('fs.sch.title', { at: tashkentDateTime(group.effectiveFrom) })}</p>
        <div className={styles.scheduledRows}>
          {rows.map((row) => (
            <span key={row.key} className={styles.scheduledRow}>{row.label}: <Delta before={row.before} after={row.after} /></span>
          ))}
        </div>
        {meta ? <p className={base.scheduledMeta}>{meta}</p> : null}
        {note ? <p className={styles.scheduledNote}>{note}</p> : null}
      </div>
      {canCancel ? (
        <button type="button" className={`${base.button} ${base.secondary}`} onClick={onCancel}>
          <CalendarX aria-hidden />{t('fs.sch.cancel')}
        </button>
      ) : null}
    </div>
  );
}

/** Tarix yozuvidagi qiymatlar: so'm — guruhlangan son, qolgani birligi bilan (dizayn: «29 688 · 15 232 · 9 000 · 1.29 · 4%»). */
function shortText(spec: SettingSpec, value: number | null, full: (spec: SettingSpec, value: number | null) => string) {
  return spec.unit === 'sum' ? plainValue(spec, value) : full(spec, value);
}

/**
 * «O‘zgarishlar tarixi» (narx 8, umumiy-ozgarishlar-tarixi): o'ngdan 480 px; kim, qachon, nima, Oldin → Keyin,
 * kuchga kirish vaqti va izoh; rejalashtirilgani tepada. `lines` — har qiymat alohida qatorda (yetkazish).
 */
export function SettingsHistoryDrawer({ open, title, subtitle, entries, lines = false, toolbar, testId = 'settings-history', footer, format, onClose }: {
  open: boolean;
  title?: string;
  subtitle: string;
  entries: readonly SettingHistoryEntry[];
  lines?: boolean;
  toolbar?: ReactNode;
  testId?: string;
  /** Pastki izoh (sukut — «Har o‘zgarish audit jurnalida…»). */
  footer?: string;
  /** Yetkazish sahifasi: qator nomi, qiymat matni va yozuv sarlavhasi («Elchi tarifi · yangi tarif»). */
  format?: {
    label?: (spec: SettingSpec) => string;
    value?: (spec: SettingSpec, value: number | null) => string;
    title?: (entry: SettingHistoryEntry) => string;
  };
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const defaultText = useValueText();
  const full = format?.value ?? defaultText;
  const scheduled = entries.filter((entry) => entry.scheduled);
  const rest = entries.filter((entry) => !entry.scheduled);
  const joined = (entry: SettingHistoryEntry, pick: (change: SettingHistoryEntry['changes'][number]) => number | null) =>
    entry.changes.map((change) => shortText(change.spec, pick(change), full)).join(' · ');

  const note = (entry: SettingHistoryEntry) => {
    const comment = entry.comment ? t('fs.sch.comment', { comment: entry.comment }) : null;
    if (entry.cancellation) return [t('pst.hist.cancelled', { at: tashkentDateTime(entry.effectiveFrom) }), comment].filter(Boolean).join(' · ');
    if (entry.revoked) return [t('pst.hist.revoked', { at: tashkentDateTime(entry.effectiveFrom) }), comment].filter(Boolean).join(' · ');
    if (entry.immediate) return [t(entry.initial ? 'fs.hist.immediate' : 'pst.hist.now'), comment].filter(Boolean).join(' · ');
    const at = tashkentDateTime(entry.effectiveFrom);
    return [t(entry.scheduled ? 'fs.hist.effective' : 'fs.hist.effectivePast', { at }), comment].filter(Boolean).join(' · ');
  };

  const item = (entry: SettingHistoryEntry) => {
    const labels = entry.changes.map((change) => t(entry.initial && change.spec.short ? change.spec.short : change.spec.label)).join(' · ');
    return (
      <li key={entry.id} className={base.historyItem} data-testid="settings-history-item">
        <span className={base.avatar} aria-hidden>{initialsOf(entry.actorName)}</span>
        <div className={base.historyBody}>
          <div className={base.historyHead}>
            <span className={base.historyName}>{shortOptionalName(entry.actorName) ?? '—'}</span>
            <span className={base.historyTime}>{tashkentDateTime(entry.createdAt)}</span>
            {entry.scheduled ? (
              <span className={base.historyBadge}><span className={base.badgeEdit}><CalendarClock aria-hidden />{t('fs.hist.scheduled')}</span></span>
            ) : null}
          </div>
          {lines ? (
            <>
              <p className={base.historyLabels}>{format?.title ? format.title(entry) : entry.initial ? t('pst.hist.initialShort') : entry.cancellation ? t('pst.hist.cancelTitle') : t('pst.hist.changed')}</p>
              {entry.changes.map((change) => (
                <p key={change.spec.key} className={base.historyDelta}>
                  <span className={styles.lineLabel}>{format?.label ? format.label(change.spec) : t(change.spec.label)}:</span>
                  <Delta before={entry.initial ? '—' : full(change.spec, change.before)} after={entry.cancellation ? '—' : full(change.spec, change.after)} />
                </p>
              ))}
            </>
          ) : (
            <>
              <p className={base.historyLabels}>{entry.initial ? t('fs.hist.initial', { labels }) : labels}</p>
              <p className={base.historyDelta}>
                <Delta before={entry.initial ? '—' : joined(entry, (change) => change.before)} after={entry.cancellation ? '—' : joined(entry, (change) => change.after)} />
              </p>
            </>
          )}
          <p className={entry.scheduled ? `${base.historyNote} ${styles.noteScheduled}` : base.historyNote}>{note(entry)}</p>
        </div>
      </li>
    );
  };

  return (
    <Drawer
      open={open}
      onClose={onClose}
      size="min(480px, 100vw)"
      closable={false}
      rootClassName={base.drawer}
      aria-labelledby="settings-history-title"
      footer={(
        <div className={styles.drawerFoot}>
          <p>{footer ?? t('fs.hist.footer')}</p>
          <Link to="/admin/audit-logs" className={styles.footLink}>{t('pst.hist.openAudit')}<ChevronRight aria-hidden /></Link>
        </div>
      )}
    >
      <div className={base.drawerHead}>
        <span className={base.drawerIcon} aria-hidden><History /></span>
        <div className={base.drawerTitle}>
          <h3 id="settings-history-title">{title ?? t('fs.hist.title')}</h3>
          <p>{subtitle}</p>
        </div>
        <button type="button" className={base.drawerClose} aria-label={t('dialog.close')} title={t('dialog.close')} onClick={onClose}><X aria-hidden /></button>
      </div>
      {toolbar ? <div className={styles.drawerBar}>{toolbar}</div> : null}
      <div className={base.drawerBody} data-testid={testId}>
        {entries.length === 0 ? <p className={base.drawerEmpty}>{t('pst.hist.empty')}</p> : null}
        <ol className={base.history} aria-label={t('pst.hist.listLabel')}>
          {scheduled.length > 0 ? <li className={styles.historyGroup} aria-hidden>{t('fs.hist.scheduled')}<span>{scheduled.length}</span></li> : null}
          {scheduled.map(item)}
          {scheduled.length > 0 && rest.length > 0 ? <li className={styles.historyGroup} aria-hidden>{t('pst.hist.inEffect')}<span>{rest.length}</span></li> : null}
          {rest.map(item)}
        </ol>
      </div>
    </Drawer>
  );
}
