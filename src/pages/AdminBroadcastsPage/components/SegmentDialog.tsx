import { CircleAlert, Users } from 'lucide-react';
import { useId, useMemo, useState } from 'react';
import { ACTIVE_DAY_PRESETS, BROADCAST_LIMITS, SELLER_QUALITIES, emptySegment, segmentErrors } from '../../../features/broadcasts/lib/broadcastRules';
import type { SegmentForm } from '../../../features/broadcasts/model/broadcastTypes';
import { useAdminCategoriesQuery } from '../../../features/categories/api/categoryQueries';
import type { Category } from '../../../features/categories/model/categoryTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { DateInput } from '../../../shared/ui/DateInput/DateInput';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { SearchSelect, type SelectOption } from '../../../shared/ui/SearchSelect/SearchSelect';
import styles from '../AdminBroadcastsPage.module.css';

const ANY = 'any';

/** Kategoriya daraxti → tanlov: «Elektronika › Quloqchinlar» (ichki kategoriyalar ham segmentga kiradi). */
function categoryOptions(items: readonly Category[], prefix = ''): SelectOption[] {
  return items.flatMap((item) => {
    const label = prefix ? `${prefix} › ${item.name}` : item.name;
    return [{ value: item.id, label }, ...categoryOptions(item.children, label)];
  });
}

interface SegmentDialogProps {
  value: SegmentForm;
  onApply: (value: SegmentForm) => void;
  onClose: () => void;
}

/**
 * «Kimga yuboriladi» oynasi (admin-ommaviy-xabarlar · oyna «segment»; BE-87 `SellerSegmentDto`): faollik (oxirgi N
 * kunda lid, 1..90), kategoriya (ichkilari bilan), sifat (admin «Sotuvchilar» dagi, 30 kun), ro'yxatdan o'tgan sana.
 * Shartlar VA bilan; hammasi bo'sh — bloklanmagan barcha sotuvchilar. Xato bo'lsa «Qo‘llash» ishlamaydi (backend 400 ga
 * yetmaydi).
 */
export function SegmentDialog({ value, onApply, onClose }: SegmentDialogProps) {
  const { t } = useTranslation();
  const ids = useId();
  const [form, setForm] = useState<SegmentForm>(value);
  const [tried, setTried] = useState(false);
  const categories = useAdminCategoriesQuery();
  const options = useMemo(() => [{ value: ANY, label: t('bc.seg.categoryAny') }, ...categoryOptions(categories.data ?? [])], [categories.data, t]);
  const errors = segmentErrors(form);
  const show = (key: ReturnType<typeof segmentErrors>[number]) => (tried || key === 'range') && errors.includes(key);
  const update = (patch: Partial<SegmentForm>) => setForm((current) => ({ ...current, ...patch }));
  const apply = () => {
    setTried(true);
    if (!errors.length) onApply(form);
  };
  const days = form.activeDays.trim();

  return (
    <Dialog
      open
      title={t('bc.seg.title')}
      description={t('bc.seg.text')}
      icon={<Users />}
      width={560}
      onClose={onClose}
      testId="segment-dialog"
      footer={
        <>
          <DialogCancel onClick={() => { setForm(emptySegment()); setTried(false); }}>{t('bc.seg.reset')}</DialogCancel>
          <DialogPrimary shortcut={false} onClick={apply}>{t('bc.seg.apply')}</DialogPrimary>
        </>
      }
    >
      <div className={styles.dialogForm}>
        <div className={styles.field}>
          <label htmlFor={`${ids}-days`} className={styles.fieldLabel}>{t('bc.seg.active')}</label>
          <div className={styles.daysRow}>
            <span className={styles.daysInput}>
              <input
                id={`${ids}-days`}
                className={styles.input}
                inputMode="numeric"
                value={form.activeDays}
                placeholder={t('bc.seg.activeAny')}
                onChange={(event) => update({ activeDays: event.target.value.replace(/[^\d]/g, '').slice(0, 3) })}
                aria-invalid={show('activeDays') || undefined}
                aria-describedby={`${ids}-days-hint`}
                data-testid="segment-days"
              />
              {days ? <span className={styles.daysSuffix} aria-hidden>{t('bc.seg.daysUnit')}</span> : null}
            </span>
            {ACTIVE_DAY_PRESETS.map((preset) => (
              <button key={preset} type="button" className={styles.preset} aria-pressed={days === String(preset)} onClick={() => update({ activeDays: days === String(preset) ? '' : String(preset) })}>
                {t('bc.seg.days', { count: preset })}
              </button>
            ))}
          </div>
          {show('activeDays')
            ? <p className={styles.error} role="alert"><CircleAlert aria-hidden />{t('bc.seg.error.activeDays', { min: BROADCAST_LIMITS.minActiveDays, max: BROADCAST_LIMITS.maxActiveDays })}</p>
            : <p id={`${ids}-days-hint`} className={styles.hint}>{t('bc.seg.activeHint', { max: BROADCAST_LIMITS.maxActiveDays })}</p>}
        </div>

        <div className={styles.field}>
          <label htmlFor={`${ids}-category`} className={styles.fieldLabel}>{t('bc.seg.category')}</label>
          <SearchSelect
            id={`${ids}-category`}
            value={form.categoryId || ANY}
            options={options}
            onChange={(next) => update({ categoryId: next === ANY ? '' : next })}
            placeholder={t('bc.seg.categoryAny')}
            loading={categories.isLoading}
            label={t('bc.seg.category')}
            searchLabel={t('bc.seg.categorySearch')}
            describedBy={`${ids}-category-hint`}
            searchable
          />
          <p id={`${ids}-category-hint`} className={styles.hint}>{t('bc.seg.categoryHint')}</p>
        </div>

        <div className={styles.field}>
          <span id={`${ids}-quality`} className={styles.fieldLabel}>{t('bc.seg.quality')}</span>
          <div role="radiogroup" aria-labelledby={`${ids}-quality`} className={styles.segmented} data-testid="segment-quality">
            {(['', ...SELLER_QUALITIES] as const).map((quality) => (
              <button key={quality || 'any'} type="button" role="radio" aria-checked={form.quality === quality} className={styles.segmentedItem} onClick={() => update({ quality })}>
                {quality ? t(`bc.quality.${quality}`) : t('bc.seg.qualityAny')}
              </button>
            ))}
          </div>
          <p className={styles.hint}>{t('bc.seg.qualityHint')}</p>
        </div>

        <div className={styles.field}>
          <span className={styles.fieldLabel}>{t('bc.seg.registered')}</span>
          <div className={styles.dates}>
            <div className={styles.field}>
              <label htmlFor={`${ids}-from`} className={styles.hint}>{t('bc.seg.from')}</label>
              <DateInput id={`${ids}-from`} value={form.registeredFrom || null} onChange={(next) => update({ registeredFrom: next ?? '' })} max={form.registeredTo || undefined} status={show('range') ? 'error' : undefined} data-testid="segment-from" />
            </div>
            <div className={styles.field}>
              <label htmlFor={`${ids}-to`} className={styles.hint}>{t('bc.seg.to')}</label>
              <DateInput id={`${ids}-to`} value={form.registeredTo || null} onChange={(next) => update({ registeredTo: next ?? '' })} min={form.registeredFrom || undefined} status={show('range') ? 'error' : undefined} data-testid="segment-to" />
            </div>
          </div>
          {show('range')
            ? <p className={styles.error} role="alert"><CircleAlert aria-hidden />{t('bc.seg.error.range')}</p>
            : <p className={styles.hint}>{t('bc.seg.registeredHint')}</p>}
        </div>
      </div>
    </Dialog>
  );
}
