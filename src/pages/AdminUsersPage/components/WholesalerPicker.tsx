import { ChevronDown, CircleX } from 'lucide-react';
import { useWholesalersQuery } from '../../../features/wholesalers/api/wholesalersQueries';
import staffUi from '../../../features/staff/ui/staffUi.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import styles from './NewStaffPanel.module.css';

interface WholesalerPickerProps {
  id: string;
  value: string;
  onChange: (id: string) => void;
  /** «Optovikni tanlang» — yuborishda tanlanmagan bo'lsa. */
  error?: string;
}

/**
 * Optovik hisobi (FE-107): katalogdagi optovik (FE-25 `GET /admin/wholesalers`) — hisob uning kabinet egasi bo'ladi.
 * Kabinet egasi bor yoki rad etilgan optovik tanlanmaydi (backend 409 / 404 beradi).
 */
export function WholesalerPicker({ id, value, onChange, error }: WholesalerPickerProps) {
  const { t } = useTranslation();
  const list = useWholesalersQuery();
  const items = (list.data ?? []).filter((item) => item.status !== 'REJECTED');
  const free = items.filter((item) => !item.ownerUserId);
  const note = list.isError ? t('pwl.form.wholesalersError') : list.data && !free.length ? t('pwl.form.wholesalersEmpty') : null;
  return (
    <div className={styles.picker}>
      <div>
        <div className={staffUi.labelRow}><label htmlFor={id}>{t('pwl.form.wholesaler')} <span className={styles.required} aria-hidden>*</span></label></div>
        <div className={staffUi.select}>
          <select
            id={id}
            value={value}
            aria-invalid={error ? true : undefined}
            aria-describedby={error || note ? `${id}-note` : `${id}-hint`}
            disabled={list.isPending}
            onChange={(event) => onChange(event.target.value)}
            data-testid="account-wholesaler"
          >
            <option value="">{t('pwl.form.wholesalerPick')}</option>
            {items.map((item) => (
              <option key={item.id} value={item.id} disabled={Boolean(item.ownerUserId)}>
                {item.ownerUserId ? t('pwl.form.wholesalerOwned', { name: item.name }) : item.name}
              </option>
            ))}
          </select>
          <ChevronDown aria-hidden />
        </div>
      </div>
      {error || note ? (
        <p id={`${id}-note`} className={styles.error}><CircleX aria-hidden /><span>{error ?? note}</span></p>
      ) : (
        <p id={`${id}-hint`} className={styles.pickerHint}>{t('pwl.form.wholesalerHint')}</p>
      )}
    </div>
  );
}
