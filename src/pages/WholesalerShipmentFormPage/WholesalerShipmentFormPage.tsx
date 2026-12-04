import { App, Button } from 'antd';
import { CircleX, Clock4, FileText, Lock, MapPin, PackageOpen, Plus, Send, Trash, TriangleAlert } from 'lucide-react';
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useAppSelector } from '../../app/store/hooks';
import { inheritedFlag } from '../../features/adminProducts/model/productForm';
import { selectAuthUser } from '../../features/auth/model/authSlice';
import { usePublicCategoriesQuery } from '../../features/categories/api/categoryQueries';
import type { Category } from '../../features/categories/model/categoryTypes';
import {
  useAllCabinetShipmentsQuery,
  useCabinetDashboardQuery,
  useCabinetProductsQuery,
  useCabinetProfileQuery,
  useDeclareShipmentMutation,
} from '../../features/wholesalerCabinet/api/cabinetQueries';
import { canDeclareShipments, canProposeProducts } from '../../features/wholesalerCabinet/lib/cabinetGate';
import { proposalPath, shipmentPath } from '../../features/wholesalerCabinet/lib/cabinetPaths';
import { incomingFor, stockByProduct } from '../../features/wholesalerCabinet/lib/panelStats';
import { readProductDrafts } from '../../features/wholesalerCabinet/lib/productDraft';
import type { CabinetProduct, CabinetShipment } from '../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../features/wholesalerCabinet/ui/cabinet.module.css';
import { getApiErrorMessage, isConnectionError, isTimeoutError } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { addDays, tashkentClock, tashkentDate, tashkentDay } from '../../shared/lib/tashkentTime';
import { DateInput } from '../../shared/ui/DateInput/DateInput';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import { usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { SearchSelect, type SelectOption } from '../../shared/ui/SearchSelect/SearchSelect';
import { ConfirmDialog, type ConfirmSummary } from './components/ConfirmDialog';
import { ApprovedCard, PathCard, type ApprovedItem } from './components/FormAside';
import {
  barcodeMap,
  buildRequest,
  checkForm,
  emptyRow,
  expiryWindow,
  formTotals,
  MAX_ROWS,
  NOTE_MAX,
  productState,
  rowOfProduct,
  SALE_MIN_DAYS,
  type FormRow,
  type ProductState,
} from './model/shipmentForm';
import styles from './WholesalerShipmentFormPage.module.css';

const LIST_PATH = '/wholesaler/shipments';
const flatCategories = (items: readonly Category[]): Category[] => items.flatMap((item) => [item, ...flatCategories(item.children)]);
const isoDay = (iso: string) => tashkentDay(`${iso}T12:00:00+05:00`);

/** Tanlovdagi mahsulot: holati, shtrix-kod, sotuvdagi qoldiq, kelayotgan postavka va muddat kuzatilishi. */
interface Choice {
  id: string;
  name: string;
  state: ProductState;
  since: string | null;
  barcode: string | null;
  available: number | null;
  incoming: { shipment: CabinetShipment; quantity: number } | null;
  expiryTracked: boolean;
  category: string;
}

type Failure = { kind: 'server'; message: string } | { kind: 'offline' };

/**
 * «Yangi postavka arizasi» (optovik-postavka-yangi, OPT-4 / OMB-1): bir arizada bir nechta tasdiqlangan mahsulot,
 * kelish sanasi va izoh; muddatli kategoriyada partiya va yaroqlilik muddati (taklif §6). Tasdiq oynasidan keyin
 * `POST /wholesaler/shipments`, so'ng ro'yxatga — yangi ariza tepada belgilangan va toast «Postavkani ochish».
 */
export default function WholesalerShipmentFormPage() {
  const { t } = useTranslation();
  usePageTitle(t('wc.shipNew.title'));
  const profile = useCabinetProfileQuery();
  const products = useCabinetProductsQuery();
  const dashboard = useCabinetDashboardQuery();
  const shipments = useAllCabinetShipmentsQuery();
  const categories = usePublicCategoriesQuery();
  const userId = useAppSelector(selectAuthUser)?.id;
  const [drafts] = useState(() => readProductDrafts(userId));

  const choices = useMemo(() => {
    const tree = categories.data ?? [];
    const flat = flatCategories(tree);
    const stock = stockByProduct(dashboard.data?.stock ?? []);
    const own = shipments.data?.items ?? [];
    const barcodes = barcodeMap(own);
    const list: Choice[] = [];
    for (const product of products.data ?? []) {
      const state = productState(product);
      if (!state) continue;
      const isBad = product.categoryId ? inheritedFlag(tree, product.categoryId, 'isBad').value : false;
      list.push({
        id: product.id,
        name: product.name,
        state,
        since: sinceOf(product, state),
        barcode: barcodes.get(product.id) ?? null,
        available: stock.get(product.id)?.available ?? null,
        incoming: incomingFor(product.id, own),
        expiryTracked: product.categoryId ? inheritedFlag(tree, product.categoryId, 'expiryTracked').value : false,
        category: isBad ? t('wc.card.bad') : flat.find((item) => item.id === product.categoryId)?.name ?? '',
      });
    }
    for (const draft of drafts) {
      if (draft.name.trim()) list.push({ id: draft.id, name: draft.name, state: 'draft', since: null, barcode: null, available: null, incoming: null, expiryTracked: false, category: '' });
    }
    // Tasdiqlanganlar tepada — sotuvdagi qoldig'i ko'pi oldin (dizayn: 120 → 45 → 26 → 0), qolganlari kelgan tartibda.
    const rank = (item: Choice) => (item.state === 'approved' ? 0 : 1);
    return list.sort((a, b) => rank(a) - rank(b) || (rank(a) === 0 ? (b.available ?? -1) - (a.available ?? -1) || a.name.localeCompare(b.name, 'uz') : 0));
  }, [categories.data, dashboard.data, shipments.data, products.data, drafts, t]);

  if (products.isPending || profile.isPending) {
    return (
      <div className={cabinet.page}>
        <div className={styles.card}><p className={styles.loading}><span className={styles.spinner} aria-hidden />{t('wc.shipNew.loading')}</p></div>
      </div>
    );
  }
  if (products.isError) {
    return <div className={cabinet.page}><LoadError error={products.error} onRetry={() => void products.refetch()} body={t('wc.shipNew.errorText')} /></div>;
  }

  const approved = choices.filter((item) => item.state === 'approved');
  const asOf = tashkentClock(products.dataUpdatedAt);
  const aside = (
    <div className={styles.aside}>
      <PathCard />
      <ApprovedCard
        items={approved.map((item): ApprovedItem => ({ id: item.id, name: item.name, barcode: item.barcode, available: item.available ?? 0 }))}
        reviewNames={choices.filter((item) => item.state === 'review').map((item) => item.name)}
        time={asOf}
      />
    </div>
  );

  if (!canDeclareShipments(profile.data) || !approved.length) {
    const locked = !canDeclareShipments(profile.data);
    return (
      <div className={cabinet.page}>
        <div className={styles.layout}>
          <div className={styles.main}>
            <section className={styles.card} data-testid="ship-new-blocked">
              <div className={styles.empty}>
                <span className={styles.emptyIcon}>{locked ? <Lock aria-hidden /> : <PackageOpen aria-hidden />}</span>
                <h3>{t(locked ? 'wc.shipNew.locked' : 'wc.ship.noProduct')}</h3>
                <p>{t(locked ? 'wc.shipNew.lockedText' : 'wc.ship.noProductText')}</p>
                <div className={styles.emptyActions}>
                  {!locked && canProposeProducts(profile.data) ? <Link className={cabinet.primary} to={proposalPath()}>{t('wc.ship.propose')}</Link> : null}
                  <Link className={cabinet.button} to={LIST_PATH}>{t('wc.ship.title')}</Link>
                </div>
              </div>
            </section>
          </div>
          {aside}
        </div>
      </div>
    );
  }

  return (
    <div className={cabinet.page}>
      <div className={styles.layout}>
        <div className={styles.main}>
          <ShipmentForm choices={choices} company={profile.data?.name ?? null} onFailure={() => void products.refetch()} />
        </div>
        {aside}
      </div>
    </div>
  );
}

function sinceOf(product: CabinetProduct, state: ProductState): string | null {
  if (state === 'review') return product.submittedAt ?? product.statusChangedAt ?? product.updatedAt;
  if (state === 'rejected' || state === 'blocked') return product.statusChangedAt ?? product.updatedAt;
  return null;
}

function ShipmentForm({ choices, company, onFailure }: { choices: readonly Choice[]; company: string | null; onFailure: () => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const declare = useDeclareShipmentMutation();
  const [params] = useSearchParams();
  const id = useId();
  const today = tashkentDate();
  const [rows, setRows] = useState<FormRow[]>(() => [emptyRow(choices.some((item) => item.id === params.get('product')) ? params.get('product') ?? '' : '')]);
  const [expectedAt, setExpectedAt] = useState<string | null>(null);
  const [note, setNote] = useState('');
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<Failure | null>(null);
  const [confirming, setConfirming] = useState(false);
  /** «Yana mahsulot qo'shish» dan keyin fokus yangi qatorning mahsulot maydoniga. */
  const focusRow = useRef<number | null>(null);
  const alertRef = useRef<HTMLDivElement>(null);

  const byId = useMemo(() => new Map(choices.map((item) => [item.id, item])), [choices]);
  const deliverable = (productId: string) => byId.get(productId)?.state === 'approved';
  const tracked = (productId: string) => byId.get(productId)?.expiryTracked ?? false;
  const check = checkForm({ rows, expectedAt, today, deliverable, tracked });
  const totals = formTotals(rows);
  const totalText = totals.quantity > 0
    ? t('wc.shipNew.total', { count: totals.count, quantity: formatMoney(totals.quantity) })
    : t('wc.shipNew.totalCount', { count: totals.count });
  const sending = declare.isPending;
  const showFields = tried && check.count > 0;
  const alert = failure ?? (showFields ? 'fields' : null);

  useEffect(() => {
    if (focusRow.current === null) return;
    document.getElementById(`${id}-product-${focusRow.current}`)?.focus();
    focusRow.current = null;
  }, [rows, id]);

  const update = (key: number, patch: Partial<FormRow>) => setRows((list) => list.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  const addRow = () => {
    const row = emptyRow();
    setRows((list) => (list.length >= MAX_ROWS ? list : [...list, row]));
    focusRow.current = row.key;
  };
  const removeRow = (key: number) => setRows((list) => (list.length > 1 ? list.filter((row) => row.key !== key) : [emptyRow()]));

  const submit = () => {
    if (sending) return;
    setTried(true);
    setFailure(null);
    if (check.count > 0) {
      window.setTimeout(() => alertRef.current?.focus());
      return;
    }
    setConfirming(true);
  };

  const send = () => {
    if (!expectedAt) return;
    setConfirming(false);
    const request = buildRequest(rows, expectedAt, note, tracked);
    const summary = totalText;
    declare.mutate(request, {
      onSuccess: (created) => {
        const key = `ship-new-${created.id}`;
        notification.success({
          key,
          title: t('wc.shipNew.done', { number: created.number }),
          description: t(phone ? 'wc.shipNew.doneTextShort' : 'wc.shipNew.doneText', { summary, date: isoDay(created.expectedAt) }),
          placement: phone ? 'top' : 'bottomRight',
          duration: 8,
          actions: (
            <Button size="small" onClick={() => { notification.destroy(key); void navigate(shipmentPath(created.id)); }}>
              {t('wc.shipNew.open')}
            </Button>
          ),
        });
        void navigate(LIST_PATH, { state: { created: created.id } });
      },
      onError: (error) => {
        if (isConnectionError(error) || isTimeoutError(error)) setFailure({ kind: 'offline' });
        else {
          setFailure({ kind: 'server', message: getApiErrorMessage(error) });
          onFailure();
        }
        window.setTimeout(() => alertRef.current?.focus());
      },
    });
  };

  const weekday = (iso: string) => t(`wc.shipCard.weekday.${new Date(`${iso}T12:00:00Z`).getUTCDay() as 0 | 1 | 2 | 3 | 4 | 5 | 6}`);
  const summary: ConfirmSummary | null = expectedAt ? {
    total: totalText,
    lines: rows.map((row) => ({ key: row.key, name: byId.get(row.productId)?.name ?? '', quantity: t('wc.ship.units', { count: formatMoney(Number(row.quantity) || 0) }) })),
    day: t('wc.shipNew.confirm.day', { date: isoDay(expectedAt), weekday: weekday(expectedAt) }),
  } : null;

  const options = (row: FormRow): SelectOption[] => {
    const approved = choices.filter((item) => item.state === 'approved');
    const closed = choices.filter((item) => item.state !== 'approved');
    return [
      ...approved.map((item): SelectOption => {
        const inRow = rowOfProduct(rows, item.id, row.key);
        return {
          value: item.id,
          label: item.name,
          tag: inRow ? t('wc.shipNew.inRow', { n: inRow }) : undefined,
          description: [item.barcode, item.available === null ? null : t('wc.shipNew.option.onSale', { count: formatMoney(item.available) })].filter(Boolean).join(' · ') || undefined,
          searchText: item.barcode ?? undefined,
        };
      }),
      ...closed.map((item, index): SelectOption => {
        const state = item.state as Exclude<ProductState, 'approved'>;
        return {
          value: item.id,
          label: item.name,
          disabled: true,
          separatorBefore: index === 0,
          description: t(`wc.shipNew.option.${state}`, { date: item.since ? tashkentDay(item.since) : '—' }),
          reason: t(`wc.shipNew.option.${state}Reason`),
        };
      }),
    ];
  };

  const rowHint = (choice: Choice) => {
    const parts = [choice.barcode, choice.available === null ? null : t('wc.shipNew.hint.onSale', { count: formatMoney(choice.available) })];
    if (choice.incoming) {
      const { shipment, quantity } = choice.incoming;
      const when = shipment.receivingStartedAt ? t('wc.shipNew.when.receiving')
        : shipment.expectedAt === today ? t('wc.shipNew.when.today')
        : shipment.expectedAt === addDays(today, 1) ? t('wc.shipNew.when.tomorrow')
          : shipment.expectedAt < today ? t('wc.shipNew.when.late')
            : t('wc.shipNew.when.date', { date: isoDay(shipment.expectedAt) });
      parts.push(t('wc.shipNew.hint.incoming', { number: shipment.number, count: formatMoney(quantity), when }));
    }
    parts.push(choice.expiryTracked ? t('wc.shipNew.hint.expiryOn', { category: choice.category || t('wc.shipNew.expiry') }) : t('wc.shipNew.hint.expiryOff'));
    return parts.filter(Boolean).join(' · ');
  };

  const productProblem = (row: FormRow, index: number) => {
    const problem = check.rows[index].product;
    if (problem === 'unavailable') {
      const choice = byId.get(row.productId);
      if (choice?.state === 'review') return t('wc.shipNew.hint.review', { date: choice.since ? tashkentDay(choice.since) : '—' });
      return t(choice?.state === 'rejected' ? 'wc.shipNew.hint.rejected' : 'wc.shipNew.hint.unavailable');
    }
    if (problem === 'duplicate') return t('wc.shipNew.duplicateError', { n: check.rows[index].duplicateOf ?? 1 });
    if (problem === 'product' && tried) return t('wc.shipNew.productError');
    return null;
  };

  const fieldError = (text: string | null, errorId: string) => (text ? <p className={styles.error} id={errorId}><CircleX aria-hidden />{text}</p> : null);
  const dateError = tried && check.date ? t('wc.shipNew.datePast', { date: tashkentDay(`${today}T12:00:00+05:00`) }) : null;

  return (
    <form className={styles.form} noValidate data-testid="ship-new-form" aria-busy={sending || undefined} onSubmit={(event) => { event.preventDefault(); submit(); }}>
      <div className={styles.head}>
        <h2>{t('wc.shipNew.formTitle')}</h2>
        <span>{t('wc.shipNew.formSub')}</span>
      </div>

      {alert ? (
        <div className={styles.alert} role="alert" tabIndex={-1} ref={alertRef} data-testid="ship-new-alert">
          <CircleX aria-hidden />
          <div>
            <p>{t(alert !== 'fields' && alert.kind === 'offline' ? 'wc.shipNew.offlineTitle' : 'wc.shipNew.errorTitle')}</p>
            <p>
              {alert === 'fields' ? t(phone ? 'wc.shipNew.errorFieldsShort' : 'wc.shipNew.errorFields', { count: check.count })
                : alert.kind === 'offline' ? t('wc.shipNew.offlineText')
                  : check.rows.some((item) => item.product === 'unavailable') && !phone
                    ? `${alert.message} ${t('wc.shipNew.errorProductHint')}`
                    : alert.message}
            </p>
          </div>
        </div>
      ) : null}

      <fieldset className={styles.rows} disabled={sending}>
        <legend className={styles.visuallyHidden}>{t('wc.shipNew.products')}</legend>
        {rows.map((row, index) => {
          const choice = byId.get(row.productId);
          const rowCheck = check.rows[index];
          const problem = productProblem(row, index);
          const qtyError = tried && rowCheck.quantity ? t('wc.shipNew.quantityError') : null;
          const ids = { product: `${id}-product-${row.key}`, qty: `${id}-qty-${row.key}`, batch: `${id}-batch-${row.key}`, expiry: `${id}-expiry-${row.key}` };
          const showExpiry = Boolean(choice?.expiryTracked && choice.state === 'approved');
          const expiryError = tried && rowCheck.expiry ? t(rowCheck.expiry === 'required' ? 'wc.shipNew.expiryRequired' : 'wc.shipNew.expiryPast') : null;
          const expiryInfo = showExpiry && row.expiryDate && !rowCheck.expiry ? expiryWindow(row.expiryDate, expectedAt ?? today) : null;
          return (
            <Fragment key={row.key}>
              {index > 0 ? <div className={styles.divider} aria-hidden /> : null}
              <div className={styles.row} data-testid="ship-new-row">
                <div className={`${styles.field} ${styles.picker}`}>
                  <div className={styles.labelRow}>
                    <label htmlFor={ids.product}>{t('wc.shipNew.product')} <span aria-hidden>*</span></label>
                  </div>
                  <SearchSelect
                    id={ids.product}
                    label={t('wc.shipNew.product')}
                    sheetHint={t('wc.shipNew.productSheetHint')}
                    searchLabel={t('wc.shipNew.productSearch')}
                    listLabel={t('wc.shipNew.products')}
                    emptyText={(query) => t('wc.shipNew.productEmpty', { query })}
                    value={row.productId || null}
                    placeholder={t('wc.shipNew.productPlaceholder')}
                    searchable
                    lockAtEnd
                    required
                    disabled={sending}
                    invalid={Boolean(problem)}
                    describedBy={problem ? `${ids.product}-e` : choice ? `${ids.product}-h` : undefined}
                    options={options(row)}
                    onChange={(productId) => update(row.key, { productId, batch: '', expiryDate: null })}
                  />
                  {problem ? fieldError(problem, `${ids.product}-e`)
                    : choice && choice.state === 'approved' ? <p className={styles.hint} id={`${ids.product}-h`}>{rowHint(choice)}</p> : null}
                </div>
                <div className={styles.rowQty}>
                  <div className={styles.field}>
                    <div className={styles.labelRow}>
                      <label htmlFor={ids.qty}>{t('wc.shipNew.quantity')} <span aria-hidden>*</span></label>
                    </div>
                    <div className={styles.control} data-invalid={qtyError ? true : undefined}>
                      <input
                        id={ids.qty}
                        inputMode="numeric"
                        autoComplete="off"
                        value={row.quantity}
                        aria-required
                        aria-invalid={qtyError ? true : undefined}
                        aria-describedby={qtyError ? `${ids.qty}-e` : undefined}
                        onChange={(event) => update(row.key, { quantity: event.target.value.replace(/\D/g, '').slice(0, 7) })}
                      />
                      <span className={styles.unit} aria-hidden>{t('wc.shipNew.unit')}</span>
                    </div>
                    {fieldError(qtyError, `${ids.qty}-e`)}
                  </div>
                  <div className={styles.remove}>
                    <button
                      type="button"
                      className={styles.removeButton}
                      aria-label={t('wc.shipNew.removeRow', { n: index + 1 })}
                      title={t('wc.shipNew.removeRow', { n: index + 1 })}
                      onClick={() => removeRow(row.key)}
                    >
                      <Trash aria-hidden />
                    </button>
                  </div>
                </div>
              </div>
              {showExpiry ? (
                <div className={styles.expiryBlock}>
                  <div className={styles.expiryGrid}>
                    <div className={styles.field}>
                      <div className={styles.labelRow}>
                        <label htmlFor={ids.batch}>{t('wc.shipNew.batch')}</label>
                        <span>{t('wc.shipNew.optional')}</span>
                      </div>
                      <div className={styles.control}>
                        <input id={ids.batch} autoComplete="off" maxLength={64} placeholder={t('wc.shipNew.batchPlaceholder')} value={row.batch} onChange={(event) => update(row.key, { batch: event.target.value })} />
                      </div>
                    </div>
                    <div className={styles.field}>
                      <div className={styles.labelRow}>
                        <label htmlFor={ids.expiry}>{t('wc.shipNew.expiry')} <span aria-hidden>*</span></label>
                      </div>
                      <DateInput
                        id={ids.expiry}
                        className={styles.date}
                        value={row.expiryDate}
                        min={addDays(expectedAt ?? today, 1)}
                        status={expiryError ? 'error' : undefined}
                        aria-required
                        aria-invalid={expiryError ? true : undefined}
                        aria-describedby={expiryError ? `${ids.expiry}-e` : undefined}
                        onChange={(value) => update(row.key, { expiryDate: value })}
                      />
                      {fieldError(expiryError, `${ids.expiry}-e`)}
                    </div>
                  </div>
                  {expiryInfo?.short ? (
                    <div className={styles.warning} role="status">
                      <TriangleAlert aria-hidden />
                      <div>
                        <p>{t('wc.shipNew.expiryShort', { days: expiryInfo.daysLeft, min: SALE_MIN_DAYS })}</p>
                        <p>{t('wc.shipNew.expiryShortText', { date: isoDay(expiryInfo.saleFrom) })}</p>
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </Fragment>
          );
        })}
        <div className={styles.rowsFoot}>
          <button type="button" className={styles.addButton} disabled={rows.length >= MAX_ROWS} onClick={addRow}>
            <Plus aria-hidden />{t('wc.shipNew.addRow')}
          </button>
          <span className={styles.total} aria-live="polite">{totalText}</span>
        </div>
      </fieldset>

      <div className={styles.fields}>
        <div className={styles.field}>
          <div className={styles.labelRow}>
            <label htmlFor={`${id}-date`}>{t('wc.shipNew.date')} <span aria-hidden>*</span></label>
          </div>
          <DateInput
            id={`${id}-date`}
            className={styles.date}
            value={expectedAt}
            min={today}
            disabled={sending}
            status={dateError ? 'error' : undefined}
            aria-required
            aria-invalid={dateError ? true : undefined}
            aria-describedby={dateError ? `${id}-date-e` : undefined}
            onChange={setExpectedAt}
          />
          {fieldError(dateError, `${id}-date-e`)}
        </div>
        <div className={styles.field}>
          <div className={styles.labelRow}>
            <label htmlFor={`${id}-note`}>{t('wc.shipNew.note')}</label>
            <span>{t('wc.shipNew.noteHint')}</span>
          </div>
          <div className={styles.control}>
            <input id={`${id}-note`} autoComplete="off" maxLength={NOTE_MAX} disabled={sending} placeholder={t('wc.shipNew.notePlaceholder')} value={note} onChange={(event) => setNote(event.target.value)} />
          </div>
        </div>
      </div>

      <div className={styles.notes}>
        <p>
          <MapPin aria-hidden />
          <span>
            <strong>{t('wc.shipNew.where')}</strong> <span className={styles.tbd}>{t('wc.shipNew.whereTbd')}</span> {t('wc.shipNew.whereTime')}{' '}
            <span className={styles.tbd}>{t('wc.shipNew.whereTimeTbd')}</span>
          </span>
        </p>
        <p><FileText aria-hidden /><span>{t('wc.shipNew.actNote')}</span></p>
        <p><Clock4 aria-hidden /><span>{t('wc.shipNew.expiryNote')}</span></p>
      </div>

      <div className={styles.actions}>
        <button type="submit" className={`${cabinet.primary} ${styles.submit} ${sending ? styles.sending : ''}`} disabled={sending} data-testid="ship-new-submit">
          {sending ? <span className={styles.spinner} aria-hidden /> : <Send aria-hidden />}
          {t(sending ? 'wc.shipNew.sending' : failure?.kind === 'offline' ? 'wc.shipNew.retry' : 'wc.shipNew.submit')}
        </button>
        {phone ? null : <Link className={styles.ghost} to={LIST_PATH} aria-disabled={sending || undefined}>{t('wc.shipNew.cancel')}</Link>}
        <span>{t('wc.shipNew.footer')}</span>
      </div>

      <ConfirmDialog open={confirming} company={company} summary={summary} phone={phone} onClose={() => setConfirming(false)} onConfirm={send} />
    </form>
  );
}
