import { App } from 'antd';
import { Banknote, CalendarClock, Check, CircleX, FileSpreadsheet, MessageSquareReply, Send, Settings } from 'lucide-react';
import { useId, useRef, useState, type ReactNode, type Ref } from 'react';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import ui from '../../adminFraud/ui/fraudUi.module.css';
import { periodLabel } from '../../wholesalerCabinet/lib/panelStats';
import { payoutOf } from '../../wholesalerCabinet/lib/settlementView';
import {
  useAnswerDisputeMutation,
  useBankFileMutation,
  useMarkSettlementPaidMutation,
  useRunSettlementsMutation,
  useUpdateSettlementSettingsMutation,
} from '../api/financeSettlementsQueries';
import {
  bankFilePlan,
  cleanServerMessage,
  COMMENT_MAX,
  COMMENT_MIN,
  PAYER_FIELDS,
  payerMissing,
  SETTINGS_COMMENT_MAX,
  settingsCommentValid,
  settingsErrors,
  settingsForm,
  settingsPatch,
  type PeriodChoice,
  type SettingsForm,
} from '../lib/financeSettlementView';
import type { BankFileResult, FinanceDispute, FinanceSettlement, SettlementSettings } from '../model/financeSettlementTypes';
import styles from './settlementDialogs.module.css';

function useToastPlacement() {
  const phone = useMediaQuery('(max-width: 767.98px)');
  return phone ? 'top' as const : 'bottomRight' as const;
}

function Failure({ title, text }: { title: string; text: string }) {
  return (
    <div className={ui.alert} role="alert">
      <CircleX aria-hidden />
      <p><strong>{title}.</strong> {text}</p>
    </div>
  );
}

/**
 * «To'landi» (BE-33 `POST /admin/finance/settlements/{id}/paid`): faqat bank faylidagi (EXPORTED) akt; ledgerga
 * fayldagi summa yoziladi, optovikka «Pul o'tkazildi» (BE-47, bitta xabar). 409 — server matni.
 */
export function MarkPaidDialog({ settlement, wholesaler, onClose }: { settlement: FinanceSettlement | null; wholesaler: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const placement = useToastPlacement();
  const paid = useMarkSettlementPaidMutation();
  const [failure, setFailure] = useState<string | null>(null);
  const close = () => {
    if (paid.isPending) return;
    setFailure(null);
    onClose();
  };
  const submit = () => {
    if (!settlement) return;
    setFailure(null);
    paid.mutate(settlement.id, {
      onSuccess: () => {
        notification.success({ title: t('fws.paid.done', { number: settlement.number }), description: t('fws.paid.doneText'), placement, duration: 5 });
        onClose();
      },
      onError: (error) => setFailure(cleanServerMessage(getApiErrorMessage(error))),
    });
  };
  return (
    <Dialog
      open={settlement !== null}
      title={settlement ? t('fws.paid.title', { number: settlement.number }) : ''}
      description={settlement ? t('fws.paid.sub', { wholesaler, period: periodLabel(settlement.periodStart, settlement.periodEnd), amount: formatMoney(payoutOf(settlement)) }) : null}
      icon={<Banknote size={20} />}
      tone="success"
      locked={paid.isPending}
      onClose={close}
      testId="fws-paid-dialog"
      footer={
        <>
          <DialogCancel onClick={close} disabled={paid.isPending}>{t('fws.paid.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} icon={<Check size={18} aria-hidden />} saving={paid.isPending} savingLabel={t('fws.paid.saving')} onClick={submit}>
            {t('fws.paid.confirm')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.stack}>
        <p className={styles.text}>{t('fws.paid.text')}</p>
        {failure ? <Failure title={t('fws.paid.failed')} text={failure} /> : null}
      </div>
    </Dialog>
  );
}

/**
 * E'tirozga javob (BE-46 `POST /admin/finance/act-responses/disputes/{id}/answer`, 3–2000 belgi): optovik aktida
 * ko'rinadi, audit jurnaliga yoziladi. Ikkinchi javob — 409 (server matni).
 */
export function AnswerDisputeDialog({ dispute, wholesaler, onClose }: { dispute: FinanceDispute | null; wholesaler: string; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const placement = useToastPlacement();
  const answer = useAnswerDisputeMutation();
  const [comment, setComment] = useState('');
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const reset = () => {
    setComment('');
    setTried(false);
    setFailure(null);
  };
  const close = () => {
    if (answer.isPending) return;
    reset();
    onClose();
  };
  const submit = () => {
    if (!dispute) return;
    setTried(true);
    setFailure(null);
    const trimmed = comment.trim();
    if (trimmed.length < COMMENT_MIN) return;
    answer.mutate({ id: dispute.id, comment: trimmed }, {
      onSuccess: () => {
        notification.success({ title: t('fws.answer.done'), description: t('fws.answer.doneText', { number: dispute.settlementNumber }), placement, duration: 5 });
        reset();
        onClose();
      },
      onError: (error) => setFailure(cleanServerMessage(getApiErrorMessage(error))),
    });
  };
  return (
    <Dialog
      open={dispute !== null}
      title={dispute ? t('fws.answer.title', { number: dispute.settlementNumber }) : ''}
      description={dispute ? t('fws.answer.sub', { wholesaler, when: tashkentDateTime(dispute.createdAt) }) : null}
      icon={<MessageSquareReply size={20} />}
      locked={answer.isPending}
      onClose={close}
      width={520}
      testId="fws-answer-dialog"
      footer={
        <>
          <DialogCancel onClick={close} disabled={answer.isPending}>{t('fws.answer.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} icon={<Send size={18} aria-hidden />} saving={answer.isPending} savingLabel={t('fws.answer.sending')} onClick={submit}>
            {t('fws.answer.send')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.stack}>
        {dispute ? (
          <figure className={styles.quote}>
            <figcaption>{t('fws.answer.comment')}</figcaption>
            <blockquote>{dispute.comment}</blockquote>
          </figure>
        ) : null}
        <AnswerField value={comment} onChange={setComment} invalid={tried && comment.trim().length < COMMENT_MIN} />
        <p className={styles.note}>{t('fws.answer.note')}</p>
        {failure ? <Failure title={t('fws.answer.failed')} text={failure} /> : null}
      </div>
    </Dialog>
  );
}

/** Javob maydoni (oyna va akt sahifasi): hisoblagich, 2000 belgi chegarasi, xato matni. */
export function AnswerField({ value, onChange, invalid, label }: { value: string; onChange: (value: string) => void; invalid: boolean; label?: string }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className={ui.field}>
      <div className={ui.labelRow}>
        <label htmlFor={id}>{label ?? t('fws.answer.label')}</label>
        <span className={styles.counter} aria-hidden>{t('fws.answer.counter', { count: value.length, max: COMMENT_MAX })}</span>
      </div>
      <textarea
        id={id}
        className={`${ui.textarea} ${styles.textarea}`}
        value={value}
        maxLength={COMMENT_MAX}
        placeholder={t('fws.answer.placeholder')}
        aria-required
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-e` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {invalid ? <p className={ui.fieldError} id={`${id}-e`}><CircleX aria-hidden />{t('fws.answer.error')}</p> : null}
    </div>
  );
}

/**
 * Bank fayli (BE-33 `GET /admin/finance/settlements/bank-file?periodEnd=`): davr tanlanadi, «Tayyor» aktlar muzlatiladi
 * va faylga chiqadi. Natija — fayldagi qatorlar soni va summa (TC3), keyin «Bank faylida» aktlar soni bilan solishtiriladi.
 */
export function BankFileDialog({ open, periods, initialPeriod, items, settings, exportedCount, onClose }: {
  open: boolean;
  periods: readonly PeriodChoice[];
  initialPeriod: string | null;
  /** Davr aktlari (READY va EXPORTED) — reja uchun. */
  items: readonly FinanceSettlement[];
  settings: SettlementSettings | undefined;
  /** Fayldan keyin «Bank faylida» holatidagi aktlar soni (shu davr) — sahifa yangilagach. */
  exportedCount: (periodEnd: string) => number | null;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const placement = useToastPlacement();
  const bank = useBankFileMutation();
  const [period, setPeriod] = useState<string | null>(initialPeriod);
  const [result, setResult] = useState<(BankFileResult & { periodEnd: string }) | null>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const selected = period ?? periods[0]?.periodEnd ?? null;
  const plan = selected ? bankFilePlan(items, selected) : null;
  const missing = payerMissing(settings);
  const close = () => {
    if (bank.isPending) return;
    setFailure(null);
    setResult(null);
    onClose();
  };
  const submit = () => {
    if (!selected) return;
    setFailure(null);
    bank.mutate(selected, {
      onSuccess: (file) => {
        setResult({ ...file, periodEnd: selected });
        notification.success({
          title: t('fws.bank.done', { rows: file.rows, amount: formatMoney(file.total) }),
          description: t('fws.bank.doneText', { file: file.fileName, count: file.rows }),
          placement,
          duration: 6,
        });
      },
      onError: (error) => setFailure(cleanServerMessage(getApiErrorMessage(error))),
    });
  };
  const after = result ? exportedCount(result.periodEnd) : null;
  const again = Boolean(plan && !plan.ready.length && plan.exported.length);
  return (
    <Dialog
      open={open}
      title={t('fws.bank.title')}
      description={t('fws.bank.sub')}
      icon={<FileSpreadsheet size={20} />}
      locked={bank.isPending}
      onClose={close}
      width={540}
      testId="fws-bank-dialog"
      footer={
        <>
          <DialogCancel onClick={close} disabled={bank.isPending}>{t('fws.bank.cancel')}</DialogCancel>
          <DialogPrimary
            shortcut={false}
            icon={<FileSpreadsheet size={18} aria-hidden />}
            saving={bank.isPending}
            savingLabel={t('fws.bank.saving')}
            disabled={!selected || Boolean(missing.length) || !plan || (!plan.ready.length && !plan.exported.length)}
            onClick={submit}
          >
            {again ? t('fws.bank.again') : t('fws.bank.create')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.stack}>
        {!periods.length ? <p className={styles.text}>{t('fws.bank.noPeriods')}</p> : (
          <label className={styles.select}>
            <span>{t('fws.bank.period')}</span>
            <select value={selected ?? ''} onChange={(event) => { setPeriod(event.target.value); setResult(null); setFailure(null); }} data-testid="fws-bank-period">
              {periods.map((item) => <option key={item.periodEnd} value={item.periodEnd}>{periodLabel(item.periodStart, item.periodEnd)}</option>)}
            </select>
          </label>
        )}
        {plan ? (
          <dl className={ui.pairs} data-testid="fws-bank-plan">
            <div><dt>{t('fws.bank.ready')}</dt><dd>{t('fws.bank.count', { count: plan.ready.length, amount: formatMoney(plan.readySum) })}</dd></div>
            <div><dt>{t('fws.bank.exported')}</dt><dd>{t('fws.bank.count', { count: plan.exported.length, amount: formatMoney(plan.exportedSum) })}</dd></div>
          </dl>
        ) : null}
        {plan && !plan.ready.length && !plan.exported.length ? <p className={styles.text}>{t('fws.bank.none')}</p> : null}
        {missing.length ? (
          <Failure title={t('fws.bank.failed')} text={t('fws.settings.missing', { fields: missing.map((field) => t(`fws.payer.${field}`)).join(', ') })} />
        ) : null}
        <p className={styles.note}>{t('fws.bank.note')}</p>
        {result ? (
          <div className={styles.result} role="status" data-testid="fws-bank-result">
            <Check aria-hidden />
            <p>
              {t('fws.bank.result', { rows: result.rows, amount: formatMoney(result.total), count: after ?? '…' })}
              {after !== null && after !== result.rows ? <><br /><strong>{t('fws.bank.mismatch', { rows: result.rows, count: after })}</strong></> : null}
            </p>
          </div>
        ) : null}
        {failure ? <Failure title={t('fws.bank.failed')} text={failure} /> : null}
      </div>
    </Dialog>
  );
}

/** Qo'lda ishga tushirish (BE-33 `POST /admin/finance/settlements/run`): natija — tuzilgan aktlar yoki sabab. */
export function RunSettlementsDialog({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const placement = useToastPlacement();
  const run = useRunSettlementsMutation();
  const [failure, setFailure] = useState<string | null>(null);
  const close = () => {
    if (run.isPending) return;
    setFailure(null);
    onClose();
  };
  const submit = () => {
    setFailure(null);
    run.mutate(undefined, {
      onSuccess: (result) => {
        let title: string;
        if (result.skipped === 'RETURN_WINDOW_NOT_SET') title = t('fws.run.skippedWindow');
        else if (result.skipped === 'PERIOD_ALREADY_EXPORTED') title = t('fws.run.skippedExported', { period: result.periodEnd.split('-').reverse().join('.') });
        else if (result.settlements > 0) title = t('fws.run.done', { count: result.settlements, items: result.items });
        else title = t('fws.run.doneNone');
        const warn = Boolean(result.skipped);
        notification[warn ? 'warning' : 'success']({ title, placement, duration: 6 });
        onClose();
      },
      onError: (error) => setFailure(cleanServerMessage(getApiErrorMessage(error))),
    });
  };
  return (
    <Dialog
      open={open}
      title={t('fws.run.title')}
      icon={<CalendarClock size={20} />}
      locked={run.isPending}
      onClose={close}
      testId="fws-run-dialog"
      footer={
        <>
          <DialogCancel onClick={close} disabled={run.isPending}>{t('fws.run.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} icon={<CalendarClock size={18} aria-hidden />} saving={run.isPending} savingLabel={t('fws.run.running')} onClick={submit}>
            {t('fws.run.confirm')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.stack}>
        <p className={styles.text}>{t('fws.run.text')}</p>
        {failure ? <Failure title={t('fws.run.failed')} text={failure} /> : null}
      </div>
    </Dialog>
  );
}

/**
 * Hisob-kitob sozlamalari (BE-33 `PUT /admin/finance/settlements/settings`, faqat SUPERADMIN): qaytarish muddati va
 * to'lovchi rekvizitlari. Bo'sh maydon yuborilmaydi (backend: berilmagani o'zgarmaydi). Izoh majburiy (BE-27: kim
 * so'radi va sabab, 3–500 belgi) — backend uni eski va yangi qiymat bilan audit jurnaliga yozadi.
 */
export function SettlementSettingsDialog({ open, settings, onClose }: { open: boolean; settings: SettlementSettings | undefined; onClose: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const placement = useToastPlacement();
  const save = useUpdateSettlementSettingsMutation();
  const [form, setForm] = useState<SettingsForm>(() => settingsForm(settings));
  const [comment, setComment] = useState('');
  const commentRef = useRef<HTMLTextAreaElement>(null);
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const errors = tried ? settingsErrors(form) : {};
  const commentInvalid = tried && !settingsCommentValid(comment);
  const close = () => {
    if (save.isPending) return;
    setFailure(null);
    setTried(false);
    setComment('');
    onClose();
  };
  const submit = () => {
    setTried(true);
    setFailure(null);
    if (Object.keys(settingsErrors(form)).length) return;
    if (!settingsCommentValid(comment)) {
      // Telefonda izoh maydoni oyna pastida — xatoni ko'rsatish uchun unga o'tiladi
      commentRef.current?.focus();
      return;
    }
    const patch = settingsPatch(form, settings);
    if (!Object.keys(patch).length) {
      setFailure(t('fws.settingsDialog.nothing'));
      return;
    }
    save.mutate({ ...patch, comment: comment.trim() }, {
      onSuccess: () => {
        notification.success({ title: t('fws.settingsDialog.done'), placement, duration: 4 });
        setTried(false);
        setComment('');
        onClose();
      },
      onError: (error) => setFailure(cleanServerMessage(getApiErrorMessage(error))),
    });
  };
  const field = (key: keyof SettingsForm, hint?: ReactNode, inputMode?: 'numeric') => (
    <SettingsInput
      key={key}
      label={t(`fws.settings.${key}`)}
      hint={hint}
      value={form[key]}
      inputMode={inputMode}
      error={errors[key] ? t(`fws.settingsErr.${errors[key]}`) : null}
      onChange={(value) => setForm((current) => ({ ...current, [key]: value }))}
    />
  );
  return (
    <Dialog
      open={open}
      title={t('fws.settingsDialog.title')}
      description={t('fws.settingsDialog.sub')}
      icon={<Settings size={20} />}
      locked={save.isPending}
      onClose={close}
      width={560}
      testId="fws-settings-dialog"
      footer={
        <>
          <DialogCancel onClick={close} disabled={save.isPending}>{t('fws.settingsDialog.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} icon={<Check size={18} aria-hidden />} saving={save.isPending} savingLabel={t('fws.settingsDialog.saving')} onClick={submit}>
            {t('fws.settingsDialog.save')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.stack}>
        <div className={styles.grid}>
          {field('returnWindowDays', t('fws.settingsDialog.daysHint'), 'numeric')}
          {PAYER_FIELDS.map((key) => field(key, undefined, key === 'payerName' || key === 'payerBankName' ? undefined : 'numeric'))}
        </div>
        <SettingsComment ref={commentRef} value={comment} onChange={setComment} invalid={commentInvalid} />
        {failure ? <Failure title={t('fws.settingsDialog.failed')} text={failure} /> : null}
      </div>
    </Dialog>
  );
}

/** O'zgarish izohi (majburiy): kim so'radi va sabab — audit jurnaliga yoziladi. */
function SettingsComment({ ref, value, onChange, invalid }: { ref: Ref<HTMLTextAreaElement>; value: string; onChange: (value: string) => void; invalid: boolean }) {
  const { t } = useTranslation();
  const id = useId();
  return (
    <div className={ui.field}>
      <div className={ui.labelRow}>
        <label htmlFor={id}>{t('fws.settingsDialog.comment')}</label>
        <span className={styles.counter} aria-hidden>{t('fws.answer.counter', { count: value.length, max: SETTINGS_COMMENT_MAX })}</span>
      </div>
      <textarea
        ref={ref}
        id={id}
        className={`${ui.textarea} ${styles.textarea} ${styles.short}`}
        value={value}
        maxLength={SETTINGS_COMMENT_MAX}
        placeholder={t('fws.settingsDialog.commentPlaceholder')}
        aria-required
        aria-invalid={invalid || undefined}
        aria-describedby={`${id}-h`}
        onChange={(event) => onChange(event.target.value)}
      />
      {invalid
        ? <p className={ui.fieldError} id={`${id}-h`}><CircleX aria-hidden />{t('fws.settingsErr.comment')}</p>
        : <p className={styles.hint} id={`${id}-h`}>{t('fws.settingsDialog.commentHint')}</p>}
    </div>
  );
}

function SettingsInput({ label, hint, value, inputMode, error, onChange }: { label: string; hint?: ReactNode; value: string; inputMode?: 'numeric'; error: string | null; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className={ui.field}>
      <div className={ui.labelRow}>
        <label htmlFor={id}>{label}</label>
        {hint ? <span className={styles.counter}>{hint}</span> : null}
      </div>
      <input
        id={id}
        className={styles.input}
        value={value}
        inputMode={inputMode}
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? `${id}-e` : undefined}
        onChange={(event) => onChange(event.target.value)}
      />
      {error ? <p className={ui.fieldError} id={`${id}-e`}><CircleX aria-hidden />{error}</p> : null}
    </div>
  );
}
