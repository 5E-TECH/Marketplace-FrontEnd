import { ChevronDown, ListFilter } from 'lucide-react';
import { useId, useState } from 'react';
import { useStockMovementsQuery } from '../../../features/wholesalerCabinet/api/stockQueries';
import { STOCK_MOVEMENT_TYPES, type StockMovement, type StockMovementPage, type StockMovementType } from '../../../features/wholesalerCabinet/model/stockTypes';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { addDays, tashkentClock, tashkentDate, tashkentDay } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { PillSelect } from '../../../shared/ui/PillSelect/PillSelect';
import { activeFilterCount, filterMovements, MOVEMENT_PERIODS, movementKind, movementRange, type MovementPeriod } from '../model/stockView';
import styles from '../WholesalerStockPage.module.css';
import { MoveTag, SectionHead } from './StockParts';
import { useMovementText, usePeriodLabel } from './useMovementText';

export interface MovementFilters {
  type: StockMovementType | '';
  productId: string;
  period: MovementPeriod;
}

interface MovementsSectionProps {
  page: StockMovementPage | undefined;
  loading: boolean;
  filters: MovementFilters;
  products: readonly { value: string; label: string }[];
  phone: boolean;
  onFilters: (filters: MovementFilters) => void;
  onOpen: (movement: StockMovement) => void;
}

/**
 * «Harakatlar jurnali» (taklif §9 `GET /wholesaler/stock/movements`): tur, mahsulot va davr filtrlari (telefonda — varaq,
 * holatlar 3.2); qator — manba oynasi (2.2). Pastida Elchi'ga topshirish izohi: chiqim akt yakunlanganda yoziladi.
 */
export function MovementsSection({ page, loading, filters, products, phone, onFilters, onOpen }: MovementsSectionProps) {
  const { t } = useTranslation();
  const text = useMovementText();
  const periodLabel = usePeriodLabel();
  const [sheetOpen, setSheetOpen] = useState(false);
  const today = tashkentDate();
  const items = filterMovements(page?.items ?? [], filters.type, filters.productId);
  const active = activeFilterCount(filters.type, filters.productId, filters.period);
  // «Hisobdan chiqdi» filtri optovikka topshirilganini ham qaytaradi (backendda bitta tur) — nomi shuni aytadi.
  const typeLabel = (type: StockMovementType) => (type === 'WRITTEN_OFF' ? t('wc.stock.move.writtenOffAny') : text.label(type));
  const typeOptions = [{ value: '', label: t('wc.stock.sku.all') }, ...STOCK_MOVEMENT_TYPES.map((type) => ({ value: type, label: typeLabel(type) }))];
  const productOptions = [{ value: '', label: t('wc.stock.sku.all') }, ...products];
  const periodOptions = MOVEMENT_PERIODS.map((period) => ({ value: period, label: periodLabel(period, today) }));
  const time = (item: StockMovement) => {
    const clock = tashkentClock(Date.parse(item.at));
    return tashkentDate(Date.parse(item.at)) === today ? clock : `${tashkentDay(item.at).slice(0, 5)}, ${clock}`;
  };
  const handover = page?.handover;
  const handoverWhen = (at: string) => (tashkentDate(Date.parse(at)) === addDays(today, -1)
    ? t('wc.stock.moves.yesterdayAt', { time: tashkentClock(Date.parse(at)) })
    : `${tashkentDay(at)}, ${tashkentClock(Date.parse(at))}`);
  const summary = [
    periodLabel(filters.period, today),
    filters.type ? typeLabel(filters.type) : null,
    filters.productId ? products.find((item) => item.value === filters.productId)?.label ?? null : t('wc.stock.moves.allProducts'),
  ].filter(Boolean).join(' · ');

  return (
    <section className={cabinet.card} aria-labelledby="stock-moves" data-testid="stock-moves">
      <SectionHead id="stock-moves" title={t('wc.stock.moves.title')} sub={t('wc.stock.moves.sub', { count: items.length })} />
      <div className={styles.body}>
        {phone ? (
          <div className={styles.filterBar}>
            <button type="button" className={styles.filterButton} data-active={active > 0 || undefined} onClick={() => setSheetOpen(true)} aria-haspopup="dialog">
              <ListFilter aria-hidden />
              {t('wc.stock.moves.filters')}
              <span>{active}</span>
            </button>
            <span className={styles.filterSummary}>{summary}</span>
          </div>
        ) : (
          <div className={styles.filters}>
            <PillSelect
              className={styles.pill}
              label={t('wc.stock.moves.type')}
              value={filters.type}
              onChange={(value) => onFilters({ ...filters, type: value as StockMovementType | '' })}
              onClear={() => onFilters({ ...filters, type: '' })}
              clearLabel={t('wc.stock.moves.clear')}
              options={typeOptions}
            />
            <PillSelect
              className={styles.pill}
              label={t('wc.stock.moves.product')}
              value={filters.productId}
              onChange={(value) => onFilters({ ...filters, productId: value })}
              onClear={() => onFilters({ ...filters, productId: '' })}
              clearLabel={t('wc.stock.moves.clear')}
              options={productOptions}
            />
            <PillSelect
              className={styles.pill}
              label={t('wc.stock.moves.period')}
              value={filters.period}
              onChange={(value) => onFilters({ ...filters, period: value as MovementPeriod })}
              options={periodOptions}
            />
          </div>
        )}

        {loading && !page ? (
          <p className={styles.loading}><span className={styles.spinner} aria-hidden />{t('wc.stock.loading')}</p>
        ) : !items.length ? (
          <p className={styles.empty}>{t(page?.items.length ? 'wc.stock.moves.emptyFiltered' : 'wc.stock.moves.empty')}</p>
        ) : phone ? (
          <ul className={styles.list}>
            {items.map((item) => (
              <li key={item.id}>
                <button type="button" className={styles.listItem} data-compact onClick={() => onOpen(item)} data-testid="stock-move-item">
                  <span className={styles.listTop} data-center>
                    <span className={styles.listLead}>
                      <span className={styles.listTitle}>{time(item)}</span>
                      <MoveTag kind={movementKind(item)} />
                    </span>
                    <span className={styles.listTitle}>{text.quantity(item)}</span>
                  </span>
                  <span className={styles.listText}>{item.productName}</span>
                  <span className={styles.listSub}>{`${text.docNumber(item)} · ${text.reason(item)} · ${item.onHand} / ${item.reserved}`}</span>
                </button>
              </li>
            ))}
          </ul>
        ) : (
          <div className={cabinet.tableWrap}>
            <table className={`${cabinet.table} ${styles.grid}`}>
              <caption className={cabinet.visuallyHidden}>{t('wc.stock.moves.title')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('wc.stock.moves.time')}</th>
                  <th scope="col">
                    <span className={styles.onlyDesktop}>{t('wc.stock.moves.action')}</span>
                    <span className={styles.onlyTablet}>{t('wc.stock.moves.actionProduct')}</span>
                  </th>
                  <th scope="col" className={styles.onlyDesktop}>{t('wc.stock.moves.product')}</th>
                  <th scope="col" data-end>{t('wc.stock.moves.quantity')}</th>
                  <th scope="col" data-end className={styles.onlyDesktop}>{t('wc.stock.moves.balance')}</th>
                  <th scope="col">{t('wc.stock.moves.document')}</th>
                </tr>
              </thead>
              <tbody>
                {items.map((item) => (
                  <tr key={item.id} className={cabinet.clickRow} onClick={() => onOpen(item)} data-testid="stock-move-row">
                    <td><strong className={styles.strong}>{time(item)}</strong></td>
                    <td data-wrap>
                      <span className={styles.actionCell}>
                        <MoveTag kind={movementKind(item)} />
                        <span className={styles.onlyTablet}>{item.productName}</span>
                      </span>
                    </td>
                    <td data-wrap className={styles.onlyDesktop}>{item.productName}</td>
                    <td data-end><strong className={styles.strong}>{text.quantity(item)}</strong></td>
                    <td data-end className={styles.onlyDesktop}>{`${item.onHand} / ${item.reserved}`}</td>
                    <td>
                      <button type="button" className={styles.linkButton} onClick={(event) => { event.stopPropagation(); onOpen(item); }}>{text.docNumber(item)}</button>
                      {' '}<span className={styles.docNote}>· {text.reason(item)}</span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {handover && (handover.last || handover.openNumber) ? (
          <p className={styles.legend}>
            {[
              handover.last ? t('wc.stock.moves.handover', { when: handoverWhen(handover.last.at), number: handover.last.number, count: handover.last.quantity, parcels: handover.last.parcels }) : null,
              handover.openNumber ? t('wc.stock.moves.handoverOpen', { number: handover.openNumber }) : null,
            ].filter(Boolean).join(' ')}
          </p>
        ) : null}
      </div>

      {sheetOpen ? (
        <FilterSheet
          filters={filters}
          typeOptions={typeOptions}
          productOptions={productOptions}
          periodOptions={periodOptions}
          onClose={() => setSheetOpen(false)}
          onApply={(next) => { onFilters(next); setSheetOpen(false); }}
        />
      ) : null}
    </section>
  );
}

interface FilterSheetProps {
  filters: MovementFilters;
  typeOptions: readonly { value: string; label: string }[];
  productOptions: readonly { value: string; label: string }[];
  periodOptions: readonly { value: string; label: string }[];
  onClose: () => void;
  onApply: (filters: MovementFilters) => void;
}

/** Telefon filtrlari — pastdan varaq (holatlar 3.2): tur, mahsulot, davr; «N ta harakatni ko‘rsatish». */
function FilterSheet({ filters, typeOptions, productOptions, periodOptions, onClose, onApply }: FilterSheetProps) {
  const { t } = useTranslation();
  const [draft, setDraft] = useState(filters);
  const ids = { type: useId(), product: useId(), period: useId() };
  const range = movementRange(draft.period, tashkentDate());
  const query = useStockMovementsQuery(range);
  const count = filterMovements(query.data?.items ?? [], draft.type, draft.productId).length;
  const field = (id: string, label: string, value: string, options: readonly { value: string; label: string }[], onChange: (value: string) => void) => (
    <div>
      <label className={styles.fieldLabel} htmlFor={id}>{label}</label>
      <div className={styles.select}>
        <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <ChevronDown aria-hidden />
      </div>
    </div>
  );
  return (
    <Dialog
      open
      title={t('wc.stock.moves.filters')}
      icon={<ListFilter size={20} />}
      width={420}
      onClose={onClose}
      testId="stock-filter-sheet"
      footer={
        <>
          <DialogCancel onClick={() => setDraft({ type: '', productId: '', period: 'today' })}>{t('wc.stock.moves.clear')}</DialogCancel>
          <DialogPrimary shortcut={false} saving={query.isFetching && !query.data} onClick={() => onApply(draft)}>{t('wc.stock.moves.show', { count })}</DialogPrimary>
        </>
      }
    >
      <div className={styles.fields}>
        {field(ids.type, t('wc.stock.moves.type'), draft.type, typeOptions, (value) => setDraft({ ...draft, type: value as StockMovementType | '' }))}
        {field(ids.product, t('wc.stock.moves.product'), draft.productId, productOptions, (value) => setDraft({ ...draft, productId: value }))}
        {field(ids.period, t('wc.stock.moves.period'), draft.period, periodOptions, (value) => setDraft({ ...draft, period: value as MovementPeriod }))}
      </div>
    </Dialog>
  );
}

