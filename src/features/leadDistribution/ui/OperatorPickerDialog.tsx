import { ListChecks } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { SearchInput } from '../../../shared/ui/SearchInput/SearchInput';
import { FraudErrorBlock, FraudSpinner } from '../../adminFraud/ui/FraudStates';
import { useMarketOperatorsQuery } from '../api/distributionQueries';
import { SELECTED_MAX, type DistributionOperator, type MarketOperator, type MarketOperatorSort } from '../model/distributionTypes';
import { AvailabilityBadge, Avatar, MissingNote } from './DistributionParts';
import { asDistributionOperator, useStatText } from './distributionView';
import styles from './leadDistribution.module.css';

const SORTS: readonly MarketOperatorSort[] = ['RATING', 'CONFIRM_RATE', 'CALLS'];
const CATALOGUE_LIMIT = 50;

/**
 * «Operator tanlash» (sotuvchi-lid-taqsimoti, oyna): bozordagi faol operatorlar — reyting, tasdiq %, liniyada;
 * qidiruv va saralash serverda, ko'pi bilan `SELECTED_MAX` ta. Avval tanlangan, endi lid ololmaydigan operator
 * tepada — faqat olib tashlash mumkin (TC2).
 */
export function OperatorPickerDialog({ selected, onClose, onApply }: {
  selected: readonly DistributionOperator[];
  onClose: () => void;
  onApply: (operators: DistributionOperator[]) => void;
}) {
  const { t } = useTranslation();
  const stat = useStatText();
  const [search, setSearch] = useState('');
  const [sort, setSort] = useState<MarketOperatorSort>('RATING');
  const [picked, setPicked] = useState<DistributionOperator[]>(() => [...selected]);
  const query = useMarketOperatorsQuery({ search: useDebouncedValue(search), sort, page: 1, limit: CATALOGUE_LIMIT });
  const items = query.data?.items ?? [];
  const ids = new Set(picked.map((item) => item.id));
  const pinned = picked.filter((item) => item.availability !== 'ACTIVE' && !items.some((row) => row.id === item.id));
  const full = picked.length >= SELECTED_MAX;
  const toggle = (operator: DistributionOperator) => setPicked((current) => (current.some((item) => item.id === operator.id)
    ? current.filter((item) => item.id !== operator.id)
    : current.length >= SELECTED_MAX ? current : [...current, operator]));

  const row = (operator: DistributionOperator, extra: MarketOperator | null) => {
    const checked = ids.has(operator.id);
    const disabled = !checked && (full || operator.availability !== 'ACTIVE');
    return (
      <li key={operator.id}>
        <label className={styles.pick} data-disabled={disabled || undefined}>
          <CheckBox checked={checked} disabled={disabled} onChange={() => toggle(operator)} aria-label={t('ld.picker.choose', { name: operator.name })} />
          <Avatar name={operator.name} online={extra?.online ?? false} />
          <span className={styles.rowMain}>
            <span className={styles.rowName}>
              {operator.name}
              <AvailabilityBadge availability={operator.availability} />
            </span>
            <span className={styles.rowSub}>
              <span>{t('ld.rating')}: <strong>{stat.rating(operator.rating)}</strong></span>
              <span>{t('ld.confirm')}: <strong>{stat.percent(operator.confirmRate)}</strong></span>
              {extra ? <span>{extra.online ? t('ld.online') : t('ld.offline')}</span> : null}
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
      width={600}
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
              <select className={styles.select} value={sort} onChange={(event) => setSort(event.target.value as MarketOperatorSort)} aria-label={t('ld.picker.sort')}>
                {SORTS.map((value) => <option key={value} value={value}>{t(`ld.sort.${value}`)}</option>)}
              </select>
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
                {pinned.map((operator) => row(operator, null))}
                {items.map((item) => row(picked.find((operator) => operator.id === item.id) ?? asDistributionOperator(item), item))}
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
