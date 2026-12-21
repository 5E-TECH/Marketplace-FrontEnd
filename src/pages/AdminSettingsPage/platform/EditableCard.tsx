import { App } from 'antd';
import { Info } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { plainValue, type SettingSpec } from '../../../features/platformSettings/lib/settingsCatalog';
import type { ScheduledGroup } from '../../../features/platformSettings/lib/settingsHistory';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import type { SettingsLayout } from '../components/FraudSection';
import base from '../components/FraudSection.module.css';
import { EditFoot } from './PriceSection';
import { SettingsCardHead } from './SettingsCardHead';
import { ScheduledNotice, SettingsCancelDialog, SettingsHistoryDrawer, SettingsSaveDialog, type ChangeRow } from './SettingsDialogs';
import { LoadError, LoadingRow } from './SettingsParts';
import { useValueText } from './settingsText';
import type { PlatformSettings } from './usePlatformSettings';
import { useSettingsEditor, type CrossCheck, type SettingsEditor } from './useSettingsEditor';
import styles from './PlatformSettings.module.css';

/**
 * «Pul qoidalari», «Lid qoidalari», «Qo‘ng‘iroq vaqti» kartalari (superadmin-sozlama-qoidalar): har biri o'zi
 * tahrirlanadi, saqlanadi (darhol yoki belgilangan vaqtda), rejalashtirilgani bekor qilinadi, tarixi ochiladi.
 * `fromLeads` — qiymatlar lid sozlamalari API sidan (BE-48): u yo'q bo'lsa (404, eski backend) karta «Faqat ko‘rish»
 * belgisi va izoh bilan tizimdagi qiymatlarni ko'rsatadi, «O‘zgartirish» yo'q; yuklanayotganda — «Yuklanmoqda…», xatoda —
 * «Qayta urinish».
 */
export function EditableCard({ id, testId, title, description, specs, data, layout, cross, view, edit, footIdle, nowHint, extraNote, editNote, cardClass, fromLeads = false }: {
  /** Sarlavha va qismlar uchun DOM id (`pul`, `lid`, `vaqt`). */
  id: string;
  testId: string;
  title: string;
  description: ReactNode;
  specs: readonly SettingSpec[];
  data: PlatformSettings;
  layout: SettingsLayout;
  cross?: CrossCheck;
  view: ReactNode;
  edit: (editor: SettingsEditor) => ReactNode;
  /** Tahrirda o'zgarish yo'qdagi pastki matn. */
  footIdle: string;
  nowHint: string;
  /** Ko'rish holatida kartaning eng pastidagi izoh. */
  extraNote?: ReactNode;
  /** Tahrirda maydonlar bilan pastki qator orasidagi izoh. */
  editNote?: ReactNode;
  /** Kartaning o'z oralig'i (pul qoidalari — 10 px). */
  cardClass?: string;
  /** Qiymatlar lid sozlamalari API sidan (lid qoidalari, qo'ng'iroq vaqti). */
  fromLeads?: boolean;
}) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const text = useValueText();
  const editor = useSettingsEditor(specs, data, cross);
  const [historyOpen, setHistoryOpen] = useState(false);
  const [saveOpen, setSaveOpen] = useState(false);
  const [cancelling, setCancelling] = useState<ScheduledGroup | null>(null);
  const history = useMemo(() => data.history(specs), [data, specs]);
  const scheduled = useMemo(() => data.scheduled(specs, history), [data, specs, history]);
  const phone = layout === 'phone';
  const placement = phone ? 'top' : 'bottomRight';
  const leads = fromLeads ? data.leadsState : null;
  // API hali yo'q: qiymatlar tizimda belgilangan — rolga qaramay faqat ko'rish (superadmin ham o'zgartira olmaydi).
  const viewOnly = leads === 'code';
  // «O‘zgartirish» faqat qiymatlar API dan kelganda — 404, yuklanish yoki xatoda tugma yo'q (hech qayerga olib bormaydi).
  const canEdit = editor.editableSpecs.length > 0 && (leads === null || leads === 'api');
  const check = editor.check;
  const changes = check?.changes ?? [];
  const errorCount = check ? Object.keys(check.errors).length : 0;

  const rowsOf = (list: readonly { spec: SettingSpec; before: number | null; after: number | null }[]): ChangeRow[] =>
    list.map((change) => ({ key: change.spec.key, label: t(change.spec.label), before: change.spec.unit === 'sum' ? plainValue(change.spec, change.before) : text(change.spec, change.before), after: text(change.spec, change.after) }));

  const submit = ({ effectiveFrom, comment }: { effectiveFrom?: string; comment: string }) => {
    editor.save.mutate({ changes, effectiveFrom, comment }, {
      onSuccess: () => {
        setSaveOpen(false);
        editor.stop();
        notification.success(effectiveFrom
          ? { title: t('fs.toast.scheduled'), description: t('pst.toast.scheduled', { section: title, at: tashkentDateTime(effectiveFrom) }), placement, duration: 4 }
          : { title: t('fs.toast.saved'), description: t('pst.toast.saved', { section: title }), placement, duration: 4 });
      },
    });
  };
  const confirmCancel = (comment: string) => {
    if (!cancelling) return;
    editor.cancel.mutate({ group: cancelling, comment }, {
      onSuccess: () => {
        setCancelling(null);
        notification.success({ title: t('fs.toast.cancelled'), description: t('pst.toast.cancelled', { section: title }), placement, duration: 4 });
      },
    });
  };

  let body: ReactNode;
  if (editor.editing && check) {
    const blocked = changes.length === 0 || errorCount > 0;
    const footText = errorCount > 0 ? t('fs.foot.errors', { count: errorCount }) : changes.length > 0 ? t('fs.foot.changed', { count: changes.length }) : footIdle;
    const reason = errorCount > 0 ? t(errorCount === 1 ? 'pst.hint.fixOne' : 'pst.hint.fixMany') : changes.length === 0 ? t('fs.hint.noChange') : null;
    body = (
      <>
        {edit(editor)}
        {editNote}
        <EditFoot phone={phone} footText={footText} reason={reason} blocked={blocked} onCancel={editor.stop} onSave={() => setSaveOpen(true)} testId={`${testId}-save`} />
      </>
    );
  } else if (leads === 'loading') {
    body = <LoadingRow />;
  } else if (leads === 'error') {
    body = <LoadError error={data.leadsQuery.error} retrying={data.leadsQuery.isFetching} onRetry={() => void data.leadsQuery.refetch()} />;
  } else {
    body = (
      <>
        {viewOnly ? (
          <div className={styles.plainNote} role="note" data-testid={`${testId}-view-only`}>
            <Info aria-hidden />
            <p><strong>{t('pst.viewOnly.title')}</strong> {t('pst.viewOnly.text')}</p>
          </div>
        ) : null}
        {scheduled.map((group) => (
          <ScheduledNotice
            key={group.effectiveFrom}
            group={group}
            rows={rowsOf(group.changes)}
            note={t('pst.sch.note')}
            canCancel={data.superadmin && group.changes.every((change) => data.editable(change.spec))}
            onCancel={() => { editor.cancel.reset(); setCancelling(group); }}
          />
        ))}
        {view}
        {extraNote}
      </>
    );
  }

  return (
    <section id={id} className={cardClass ? `${base.card} ${cardClass}` : base.card} data-layout={layout} data-editing={editor.editing || undefined} aria-labelledby={`${testId}-title`} data-testid={testId}>
      <SettingsCardHead
        id={testId}
        title={title}
        description={description}
        layout={layout}
        inEffect={data.inEffect(history)}
        historyLabel={t('fs.history')}
        onHistory={data.auditReady && history.length > 0 ? () => setHistoryOpen(true) : null}
        onEdit={canEdit ? editor.start : null}
        editing={editor.editing}
        readOnly={data.readOnly}
        lockText={viewOnly ? t('pst.viewOnly.badge') : undefined}
      />
      {body}
      {saveOpen && check ? (
        <SettingsSaveDialog
          description={t('pst.dlg.desc', { section: title, count: changes.length })}
          rows={rowsOf(changes)}
          canSchedule={editor.canSchedule(changes)}
          commentRequired={editor.commentRequired(changes)}
          nowHint={nowHint}
          saving={editor.save.isPending}
          error={editor.save.error}
          onClose={() => { setSaveOpen(false); editor.save.reset(); }}
          onSubmit={submit}
        />
      ) : null}
      {cancelling ? (
        <SettingsCancelDialog
          description={t('pst.cx.desc', { section: title, name: cancelling.actorName ?? '—', at: cancelling.createdAt ? tashkentDateTime(cancelling.createdAt) : '—' })}
          rows={rowsOf(cancelling.changes)}
          effectiveFrom={cancelling.effectiveFrom}
          // BE-27 QA: bekor qilishda ham izoh majburiy — moliya, narx va lid sozlamasida (`CancelLeadRuleSettingDto`).
          reasonRequired
          cancelling={editor.cancel.isPending}
          error={editor.cancel.error}
          onClose={() => setCancelling(null)}
          onConfirm={confirmCancel}
        />
      ) : null}
      <SettingsHistoryDrawer open={historyOpen} subtitle={title} entries={historyOpen ? history : []} testId={`${testId}-history-list`} onClose={() => setHistoryOpen(false)} />
    </section>
  );
}
