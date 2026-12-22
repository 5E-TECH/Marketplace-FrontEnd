import { ListChecks } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { SearchInput } from '../../../shared/ui/SearchInput/SearchInput';
import { FraudErrorBlock, FraudSpinner } from '../../adminFraud/ui/FraudStates';
import { useDistributionOperatorsQuery } from '../api/distributionQueries';
import { activeIdsOf, operatorName } from '../lib/distributionRules';
import { SELECTED_MAX, type DistributionOperator } from '../model/distributionTypes';
import { Avatar, InactiveBadge, MissingNote, OwnBadge } from './DistributionParts';
import styles from './leadDistribution.module.css';

const matches = (operator: DistributionOperator, search: string) => !search || operatorName(operator).toLocaleLowerCase().includes(search);

/**
 * «Operator tanlash» (sotuvchi-lid-taqsimoti, oyna): faol operatorlar (`GET /affiliate/distribution-operators` — ID va
 * ism; o'z operatoringiz belgili), qidiruv ism bo'yicha, ko'pi bilan `SELECTED_MAX` ta. Avval tanlangan, endi lid
 * ololmaydigan operator tepada — faqat olib tashlash mumkin (TC2).
 */
export function OperatorPickerDialog({ selected, onClose, onApply }: {
  selected: readonly DistributionOperator[];
  onClose: () => void;
  onApply: (operators: DistributionOperator[]) => void;
}) {
  const { t } = useTranslation();
  const [search, setSearch] = useState('');
  const [picked, setPicked] = useState<DistributionOperator[]>(() => [...selected]);
  const query = useDistributionOperatorsQuery();
  const needle = search.trim().toLocaleLowerCase();
  const activeIds = activeIdsOf(query.data);
  const items = (query.data ?? []).filter((item) => matches(item, needle));
  const ids = new Set(picked.map((item) => item.id));
  const pinned = picked.filter((item) => activeIds !== null && !activeIds.has(item.id) && matches(item, needle));
  const full = picked.length >= SELECTED_MAX;
  const toggle = (operator: DistributionOperator) => setPicked((current) => (current.some((item) => item.id === operator.id)
    ? current.filter((item) => item.id !== operator.id)
    : current.length >= SELECTED_MAX ? current : [...current, operator]));

  const row = (operator: DistributionOperator, active: boolean) => {
    const checked = ids.has(operator.id);
    const disabled = !checked && (full || !active);
    const name = operatorName(operator);
    return (
      <li key={operator.id}>
        <label className={styles.pick} data-disabled={disabled || undefined}>
          <CheckBox checked={checked} disabled={disabled} onChange={() => toggle(operator)} aria-label={t('ld.picker.choose', { name })} />
          <Avatar name={name} />
          <span className={styles.rowMain}>
            <span className={styles.rowName}>
              {name}
              {operator.own ? <OwnBadge /> : null}
              {active ? null : <InactiveBadge />}
            </span>
          </span>
        </label>
      </li>
    );
  };

  return (
    <Dialog
      open
      onClose={onClose}
      title={t('ld.picker.title')}
      description={t('ld.picker.text', { max: SELECTED_MAX })}
      icon={<ListChecks />}
      width={560}
      testId="operator-picker"
      footer={
        <>
          <DialogCancel onClick={onClose}>{t('ld.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} onClick={() => onApply(picked)}>{t('ld.picker.apply')}</DialogPrimary>
        </>
      }
    >
      <div className={styles.dlgBody}>
        {query.data === null ? (
          <MissingNote title={t('ld.catalog.missingTitle')} text={t('ld.catalog.missingText')} testId="catalog-missing" />
        ) : (
          <>
            <div className={styles.toolbar}>
              <SearchInput value={search} onValueChange={setSearch} placeholder={t('ld.picker.search')} aria-label={t('ld.picker.search')} />
            </div>
            <p className={styles.pickCount} aria-live="polite">
              <span>{t('ld.picker.selected', { count: picked.length, max: SELECTED_MAX })}</span>
              {full ? <strong>{t('ld.picker.limit', { max: SELECTED_MAX })}</strong> : null}
            </p>
            {query.isError && !query.data ? (
              <FraudErrorBlock title={t('ld.errorTitle')} text={t('ld.errorText')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
            ) : !query.data ? (
              <FraudSpinner>{t('ld.loading')}</FraudSpinner>
            ) : items.length || pinned.length ? (
              <ul className={styles.pickList}>
                {pinned.map((operator) => row(operator, false))}
                {items.map((item) => row(item, true))}
              </ul>
            ) : (
              <p className={styles.hint}>{t('ld.picker.empty')}</p>
            )}
          </>
        )}
      </div>
    </Dialog>
  );
}
