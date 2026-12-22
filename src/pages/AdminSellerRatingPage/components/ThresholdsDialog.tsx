import { useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import { CircleX, Info, SlidersHorizontal } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useFraudSettingsQuery, useSaveFraudSettingsMutation } from '../../../features/fraudSettings/api/fraudSettingsQueries';
import { commentReady, currentValues, fraudRuleOf, parseRuleInput, UNIT_SHORT } from '../../../features/fraudSettings/lib/fraudRules';
import type { FraudSettingKey } from '../../../features/fraudSettings/model/fraudSettingsTypes';
import { ratingKeys } from '../../../features/sellerRating/api/ratingApi';
import type { RatingRules } from '../../../features/sellerRating/model/ratingTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { CommentField, SaveError } from '../../AdminSettingsPage/components/FraudSaveDialog';
import fraud from '../../AdminSettingsPage/components/FraudSection.module.css';
import styles from '../AdminSellerRatingPage.module.css';

/** Reyting chegaralari — firibgarlik sozlamasining «Sifat» kalitlari (BE-65; sifat tekshiruvi bilan umumiy). */
const KEYS: readonly { key: FraudSettingKey; label: TranslationKey; hint: TranslationKey }[] = [
  { key: 'quality_min_valid_percent', label: 'fs.rule.validPercent', hint: 'srt.limits.validHint' },
  { key: 'quality_min_confirm_percent', label: 'fs.rule.confirmPercent', hint: 'srt.limits.confirmHint' },
  { key: 'quality_min_leads', label: 'fs.rule.minLeads', hint: 'srt.limits.leadsHint' },
  { key: 'quality_window_days', label: 'fs.rule.windowDays', hint: 'srt.limits.windowHint' },
];

/** Sotilish chegarasi — yangi kalit (taklif `quality_min_sale_percent`): server bersa — qiymati, aks holda — reyting javobidagisi. */
const SALE_KEY = 'quality_min_sale_percent';

interface ThresholdsDialogProps {
  open: boolean;
  /** Faqat SUPERADMIN o'zgartiradi (backend `PUT /admin/settings/fraud/{key}`). */
  editable: boolean;
  /** Reyting javobidagi chegaralar (server reyting bersa). */
  rules: RatingRules | null;
  onClose: () => void;
}

/**
 * «Reyting chegaralari» oynasi (admin-sifat-reytingi «sozlash · oyna: chegaralar»; firibgarlik sozlamalari oynasi
 * naqshida). Qiymatlar — `GET /admin/settings/fraud`; superadmin to'rt sifat chegarasini izoh bilan saqlaydi (har kalitga
 * `PUT`, darhol kuchga kiradi — hisoblangan kunlar o'zgarmaydi). Admin — faqat ko'radi.
 */
export function ThresholdsDialog({ open, editable, rules, onClose }: ThresholdsDialogProps) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const queryClient = useQueryClient();
  const query = useFraudSettingsQuery();
  const save = useSaveFraudSettingsMutation();
  const [draft, setDraft] = useState<Partial<Record<FraudSettingKey, string>>>({});
  const [comment, setComment] = useState('');
  const values = currentValues(query.data);
  const fromServer = query.data?.source === 'api';
  const canEdit = editable && fromServer;
  const saleState = query.data?.states.find((state) => state.key === SALE_KEY);
  const sale = saleState?.value ?? rules?.salePercent ?? null;

  const close = () => {
    if (save.isPending) return;
    setDraft({});
    setComment('');
    save.reset();
    onClose();
  };

  const fields = KEYS.map((item) => {
    const spec = fraudRuleOf(item.key);
    const raw = draft[item.key] ?? (values[item.key] === null ? '' : String(values[item.key]));
    const parsed = spec ? parseRuleInput(spec, raw) : null;
    return { ...item, spec, raw, parsed, changed: Boolean(parsed && parsed.value !== null && parsed.value !== values[item.key]) };
  });
  const changes = fields.flatMap((field) => (field.changed && field.parsed?.value != null ? [{ key: field.key, value: field.parsed.value }] : []));
  const invalid = fields.some((field) => field.parsed?.error);
  const ready = canEdit && changes.length > 0 && !invalid && commentReady(comment);

  const submit = () => {
    if (!ready || save.isPending) return;
    save.mutate(
      { changes, comment: comment.trim() },
      {
        onSuccess: () => {
          // Amaldagi chegaralar reyting javobida ham bor — ro'yxat yangilanadi (hisoblangan kunlar o'zgarmaydi).
          void queryClient.invalidateQueries({ queryKey: ratingKeys.all });
          void message.success(t('srt.limits.saved'));
          setDraft({});
          setComment('');
          onClose();
        },
      },
    );
  };

  const errorText = (field: (typeof fields)[number]) => {
    const error = field.parsed?.error;
    if (!error || !field.spec) return null;
    return error === 'range' ? t('fs.err.range', { min: field.spec.min, max: field.spec.max }) : t(`fs.err.${error}`);
  };

  return (
    <Dialog
      open={open}
      title={t('srt.limits.title')}
      description={t('srt.limits.desc')}
      icon={<SlidersHorizontal />}
      locked={save.isPending}
      onClose={close}
      width={520}
      testId="rating-limits-dialog"
      footer={canEdit ? (
        <>
          <DialogCancel onClick={close} disabled={save.isPending}>{t('fs.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={!ready} saving={save.isPending} savingLabel={t('fs.dlg.saving')} shortcut={false}>{t('fs.save')}</DialogPrimary>
        </>
      ) : (
        <DialogCancel onClick={close}>{t('srt.limits.close')}</DialogCancel>
      )}
    >
      <div className={fraud.dialogBody}>
        {save.error ? <SaveError error={save.error} /> : null}
        {query.isPending ? <p className={styles.limitNote} role="status">{t('fs.loading')}</p> : null}
        {query.isError && !query.data ? (
          <p className={styles.limitNote} role="alert" data-testid="rating-limits-error"><CircleX aria-hidden />{t('srt.limits.loadError')}</p>
        ) : null}
        {query.data ? (
          <ul className={styles.limits} data-testid="rating-limits">
            {fields.map((field) => {
              const unit = field.spec ? t(UNIT_SHORT[field.spec.unit]) : '';
              const error = errorText(field);
              return (
                <li key={field.key} data-testid={`rating-limit-${field.key}`}>
                  <span className={styles.limitText}>
                    <label className={styles.limitLabel} htmlFor={`rating-limit-${field.key}`}>{t(field.label)}</label>
                    <span className={styles.limitHint}>{t(field.hint)}</span>
                    {error ? <span className={fraud.error} role="alert"><CircleX aria-hidden />{error}</span> : null}
                  </span>
                  {canEdit ? (
                    <span className={`${fraud.inputWrap} ${styles.limitInput}`}>
                      <input
                        id={`rating-limit-${field.key}`}
                        className={fraud.input}
                        inputMode="numeric"
                        value={field.raw}
                        aria-invalid={Boolean(error) || undefined}
                        data-changed={field.changed || undefined}
                        disabled={save.isPending}
                        onChange={(event) => setDraft((current) => ({ ...current, [field.key]: event.target.value }))}
                      />
                      <span className={fraud.inputUnit} aria-hidden>{unit}</span>
                    </span>
                  ) : (
                    <output id={`rating-limit-${field.key}`} className={styles.limitValue} data-testid="rating-limit-value">
                      {values[field.key] === null ? '—' : field.spec?.unit === 'percent' ? `${String(values[field.key])}%` : `${String(values[field.key])} ${unit}`}
                    </output>
                  )}
                </li>
              );
            })}
            <li data-testid={`rating-limit-${SALE_KEY}`}>
              <span className={styles.limitText}>
                <span className={styles.limitLabel}>{t('srt.limits.sale')}</span>
                <span className={styles.limitHint}>{t(saleState ? 'srt.limits.saleHint' : 'srt.limits.saleMissing')}</span>
              </span>
              <output className={styles.limitValue} data-testid="rating-limit-value">{sale === null ? '—' : `${String(sale)}%`}</output>
            </li>
          </ul>
        ) : null}
        {query.data && !fromServer ? <p className={styles.limitNote}><Info aria-hidden />{t('srt.limits.codeValues')}</p> : null}
        {query.data && fromServer && !editable ? <p className={styles.limitNote} data-testid="rating-limits-readonly"><Info aria-hidden />{t('srt.limits.adminNote')}</p> : null}
        {canEdit ? <CommentField id="rating-limits-comment" value={comment} onChange={setComment} disabled={save.isPending} placeholder={t('srt.limits.commentPlaceholder')} /> : null}
        <p className={styles.limitNote}>
          <Info aria-hidden />
          <span>{t('srt.limits.shared')} <Link className={styles.link} to="/admin/settings/fraud">{t('srt.limits.allRules')}</Link></span>
        </p>
      </div>
    </Dialog>
  );
}
