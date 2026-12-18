import { App } from 'antd';
import { Calendar, ChevronDown, FileText, ListFilter, PackageOpen, PackagePlus, Plus } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { arrivalNote } from '../../features/inbound/lib/shipmentLabels';
import type { InboundShipment } from '../../features/inbound/model/inboundTypes';
import { useAllCabinetShipmentsQuery, useCabinetProductsQuery, useCabinetProfileQuery } from '../../features/wholesalerCabinet/api/cabinetQueries';
import { canDeclareShipments, canProposeProducts } from '../../features/wholesalerCabinet/lib/cabinetGate';
import { proposalPath, shipmentPath } from '../../features/wholesalerCabinet/lib/cabinetPaths';
import { hasAct, useShipmentActDownload, useShipmentProduct } from '../../features/wholesalerCabinet/lib/shipmentView';
import type { CabinetShipment } from '../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../features/wholesalerCabinet/ui/cabinet.module.css';
import { ShipmentCancelDialog, ShipmentSentDialog } from '../../features/wholesalerCabinet/ui/shipment/ShipmentDialogs';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { loadingCountText } from '../../shared/lib/countText';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { tashkentClock, tashkentDate, tashkentDateTime, tashkentDay } from '../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { SearchInput } from '../../shared/ui/SearchInput/SearchInput';
import { StatusBadge } from '../../shared/ui/StatusBadge/StatusBadge';
import { statusKey } from '../../shared/ui/StatusBadge/statusConfig';
import { ShipmentRowMenu } from './components/ShipmentRowMenu';
import {
  activeFilterCount,
  ARRIVAL_PRESETS,
  authorKind,
  EMPTY_FILTERS,
  matchesFilters,
  presetOf,
  presetRange,
  productOptions,
  SHIPMENT_TABS,
  shipmentActions,
  shipmentKpis,
  sortShipments,
  tabCounts,
  type ArrivalPreset,
  type ShipmentAction,
  type ShipmentFilters,
  type ShipmentTab,
} from './model/shipmentRows';
import styles from './WholesalerShipmentsPage.module.css';

const NEW_PATH = '/wholesaler/shipments/new';

/**
 * Optovik «Postavkalar» (optovik-postavkalar, OPT-4): kelmoqda / kirdi / brak kartochkalari, holat tablari, qidiruv,
 * mahsulot va kelish filtri, jadval va ⋯ menyusi (ochish, tahrir, «Jo'natdim», bekor — taklif §6, akt PDF).
 * Hamma o'z postavkalari bir so'rovda — tab, son va filtr brauzerda.
 */
export default function WholesalerShipmentsPage() {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const compact = useMediaQuery('(max-width: 1023.98px)') && !phone;
  const [params, setParams] = useSearchParams();
  /** Ariza formasidan qaytganda yangi ariza belgilanadi (optovik-postavka-yangi holatlar 5). */
  const created = (useLocation().state as { created?: string } | null)?.created ?? null;
  const tab = (SHIPMENT_TABS as readonly string[]).includes(params.get('tab') ?? '') ? (params.get('tab') as ShipmentTab) : 'ALL';
  const [filters, setFilters] = useState<ShipmentFilters>(EMPTY_FILTERS);
  const [menuFor, setMenuFor] = useState<string | null>(null);
  const [sending, setSending] = useState<CabinetShipment | null>(null);
  const [cancelling, setCancelling] = useState<CabinetShipment | null>(null);
  const [sheet, setSheet] = useState<ShipmentFilters | null>(null);

  const profile = useCabinetProfileQuery();
  const products = useCabinetProductsQuery();
  const shipments = useAllCabinetShipmentsQuery();
  const act = useShipmentActDownload();
  const product = useShipmentProduct();
  const canRequest = canDeclareShipments(profile.data);
  const hasApproved = products.data?.some((item) => item.status === 'ACTIVE' || item.status === 'OUT_OF_STOCK') ?? true;
  const today = tashkentDate();

  const all = useMemo(() => (shipments.data ? sortShipments(shipments.data.items) : null), [shipments.data]);
  const filtered = useMemo(() => all?.filter((item) => matchesFilters(item, filters)) ?? [], [all, filters]);
  const counts = tabCounts(filtered);
  const shown = tab === 'ALL' ? filtered : filtered.filter((item) => item.status === tab);
  const kpis = shipmentKpis(all ?? []);
  const productChoices = productOptions(all ?? []);
  const preset = presetOf(filters, today);
  const filtering = Boolean(filters.query.trim()) || activeFilterCount(filters) > 0;

  const setTab = (next: ShipmentTab) => setParams(next === 'ALL' ? {} : { tab: next }, { replace: true });
  const setPreset = (value: string) => {
    if (value === 'custom') return;
    setFilters((current) => ({ ...current, ...(value ? presetRange(value as ArrivalPreset, today) : { from: '', to: '' }) }));
  };

  /** Formadan hozirgina yuborilgani — «siz kiritdingiz · hozir». */
  const author = (shipment: CabinetShipment) => [t(`wc.ship.${authorKind(shipment)}`), created === shipment.id ? t('wc.ship.justNow') : null].filter(Boolean).join(' · ');
  const note = (shipment: CabinetShipment) => {
    if (shipment.status === 'CANCELLED') {
      if (!shipment.cancelledAt) return t('wc.home.ship.cancelled');
      const at = Date.parse(shipment.cancelledAt);
      return t('wc.ship.cancelledAt', { time: tashkentDate(at) === today ? tashkentClock(at) : tashkentDateTime(at) });
    }
    if (shipment.receivingStartedAt) return t('wc.ship.receiving');
    return arrivalNote(t, shipment as unknown as InboundShipment, today);
  };
  const day = (shipment: CabinetShipment) => tashkentDay(`${shipment.expectedAt}T12:00:00+05:00`);
  const firstBarcode = (shipment: CabinetShipment) => shipment.items[0]?.barcode ?? null;
  const received = (shipment: CabinetShipment, value: number) => (hasAct(shipment) ? formatMoney(value) : t('wc.panel.dash'));

  const run = (shipment: CabinetShipment, action: ShipmentAction) => {
    if (action === 'open') void navigate(shipmentPath(shipment.id));
    else if (action === 'edit') void navigate(`${shipmentPath(shipment.id)}?edit=1`);
    else if (action === 'sent') setSending(shipment);
    else if (action === 'cancel') setCancelling(shipment);
    else act.download(shipment);
  };

  const newButton = canRequest && hasApproved ? (
    <Link to={NEW_PATH} className={cabinet.primary}><PackagePlus aria-hidden />{t('wc.ship.new')}</Link>
  ) : (
    <button type="button" className={cabinet.primary} disabled><PackagePlus aria-hidden />{t('wc.ship.new')}</button>
  );

  const kpiTiles = (
    <div className={styles.kpis}>
      <div className={styles.kpi}>
        <span className={styles.kpiLabel}>{t('wc.ship.kpi.incoming')}</span>
        <span className={styles.kpiValue}>{formatMoney(kpis.incoming.quantity)}<span>{t('wc.ship.unit')}</span></span>
        <span className={styles.kpiSub}>
          {kpis.incoming.numbers.length
            ? phone || compact ? t('wc.ship.kpi.incomingShort', { count: kpis.incoming.numbers.length }) : t('wc.ship.kpi.incomingSub', { count: kpis.incoming.numbers.length, numbers: kpis.incoming.numbers.join(', ') })
            : t('wc.ship.kpi.incomingNone')}
        </span>
      </div>
      <div className={styles.kpi}>
        <span className={styles.kpiLabel}>{t('wc.ship.kpi.received')}</span>
        <span className={styles.kpiValue}>{formatMoney(kpis.received.quantity)}<span>{t('wc.ship.unit')}</span></span>
        <span className={styles.kpiSub}>{t(phone || compact ? 'wc.ship.kpi.receivedShort' : 'wc.ship.kpi.receivedSub', { count: kpis.received.count })}</span>
      </div>
      <div className={styles.kpi}>
        <span className={styles.kpiLabel}>{t('wc.ship.kpi.defect')}</span>
        <span className={styles.kpiValue}>{formatMoney(kpis.defect.quantity)}<span>{t('wc.ship.unit')}</span></span>
        <span className={styles.kpiSub}>
          {kpis.defect.numbers.length ? t('wc.ship.kpi.defectSub', { numbers: kpis.defect.numbers.join(', ') }) : t('wc.ship.kpi.defectNone')}
        </span>
      </div>
    </div>
  );

  const tabs = (
    <div className={styles.tabs} role="tablist" aria-label={t('wc.ship.tabs')}>
      {SHIPMENT_TABS.map((key) => (
        <button key={key} type="button" role="tab" className={styles.tab} aria-selected={tab === key} onClick={() => setTab(key)}>
          {key === 'ALL' ? t('wc.ship.tab.all') : t(statusKey('shipment', key))}
          <span className={styles.count}>{all ? counts[key] : loadingCountText(null, shipments.isError)}</span>
        </button>
      ))}
    </div>
  );

  const filterCount = activeFilterCount(filters);
  const toolbar = (
    <div className={styles.toolbar}>
      <SearchInput
        className={styles.search}
        placeholder={t(phone ? 'wc.ship.searchShort' : 'wc.ship.search')}
        aria-label={t('wc.ship.search')}
        value={filters.query}
        onValueChange={(query) => setFilters((current) => ({ ...current, query }))}
        allowClear
      />
      {phone ? (
        <button type="button" className={styles.filterButton} data-active={filterCount ? true : undefined} onClick={() => setSheet(filters)}>
          <ListFilter aria-hidden />
          {filterCount ? t('wc.ship.filtersActive', { count: filterCount }) : t('wc.ship.filters')}
        </button>
      ) : (
        <>
          <PillSelect
            label={t('wc.ship.product')}
            value={filters.productId}
            onChange={(productId) => setFilters((current) => ({ ...current, productId }))}
            options={[{ value: '', label: t('wc.ship.all') }, ...productChoices]}
          />
          <PillSelect
            label={t('wc.ship.arrival')}
            icon={Calendar}
            value={preset}
            onChange={setPreset}
            options={[
              { value: '', label: t('wc.ship.all') },
              ...ARRIVAL_PRESETS.map((key) => ({ value: key, label: t(`wc.ship.arrival.${key}`) })),
              ...(preset === 'custom' ? [{ value: 'custom', label: t('wc.ship.arrival.custom') }] : []),
            ]}
          />
        </>
      )}
    </div>
  );

  const emptyState = () => {
    if (all && all.length === 0) {
      return hasApproved ? (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden><PackageOpen /></span>
          <h3>{t('wc.ship.empty')}</h3>
          <p>{t(phone ? 'wc.ship.emptyTextShort' : 'wc.ship.emptyText')}</p>
          {phone ? null : <div className={styles.emptyActions}>{newButton}</div>}
        </div>
      ) : (
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden><PackageOpen /></span>
          <h3>{t('wc.ship.noProduct')}</h3>
          <p>{t('wc.ship.noProductText')}</p>
          <div className={styles.emptyActions}>
            {canProposeProducts(profile.data) ? <Link to={proposalPath()} className={cabinet.primary}><Plus aria-hidden />{t('wc.ship.propose')}</Link> : null}
          </div>
        </div>
      );
    }
    if (filtering && filtered.length === 0) {
      return (
        <div className={styles.empty} aria-live="polite">
          <h3>{t('wc.ship.emptyFilter')}</h3>
          <p>{t('wc.ship.emptyFilterText')}</p>
          <div className={styles.emptyActions}>
            <button type="button" className={cabinet.smallButton} onClick={() => setFilters(EMPTY_FILTERS)}>{t('wc.ship.clearFilters')}</button>
          </div>
        </div>
      );
    }
    return (
      <div className={styles.empty}>
        <h3>{tab === 'CANCELLED' ? t('wc.ship.emptyCancelled') : t('wc.ship.emptyTab', { tab: tab === 'ALL' ? t('wc.ship.tab.all') : t(statusKey('shipment', tab)) })}</h3>
        <p>{tab === 'CANCELLED' ? t('wc.ship.emptyCancelledText') : t('wc.ship.emptyTabText')}</p>
      </div>
    );
  };

  const actCell = (shipment: CabinetShipment) =>
    hasAct(shipment) ? (
      <button
        type="button"
        className={cabinet.pdf}
        disabled={act.busy === shipment.id}
        onClick={(event) => {
          event.stopPropagation();
          act.download(shipment);
        }}
      >
        <FileText aria-hidden />
        {t('wc.ship.pdf')}
      </button>
    ) : (
      <span className={styles.sub}>{shipment.status === 'CANCELLED' ? t('wc.panel.dash') : t('wc.home.ship.actLater')}</span>
    );

  const loading = shipments.isPending;
  const failed = shipments.isError && !shipments.data;
  const columns = compact ? 7 : 9;

  const table = (
    <div className={cabinet.tableWrap}>
      <table className={`${cabinet.table} ${styles.table}`} aria-busy={loading || undefined}>
        <caption className={cabinet.visuallyHidden}>{t('wc.ship.caption')}</caption>
        <thead>
          <tr>
            <th scope="col">{t('wc.home.ship.colNumber')}</th>
            <th scope="col">{t('wc.home.ship.colProduct')}</th>
            {compact ? null : <th scope="col">{t('wc.home.ship.colExpected')}</th>}
            <th scope="col" data-end>{t('wc.home.ship.colDeclared')}</th>
            <th scope="col" data-end>{t('wc.home.ship.colAccepted')}</th>
            <th scope="col" data-end>{t('wc.home.ship.colDefect')}</th>
            <th scope="col">{t('wc.home.ship.colStatus')}</th>
            {compact ? null : <th scope="col" data-end>{t('wc.home.ship.colAct')}</th>}
            <th scope="col" data-end><span className={cabinet.visuallyHidden}>{t('wc.products.colActions')}</span></th>
          </tr>
        </thead>
        <tbody>
          {loading ? (
            <>
              <tr><td colSpan={columns}><span className={styles.loadingRow}><span className={styles.spinner} aria-hidden />{t('wc.ship.loading')}</span></td></tr>
              {[0, 1, 2].map((index) => (
                <tr key={index}>{[...Array(columns).keys()].map((cell) => <td key={cell}><span className={styles.bone} /></td>)}</tr>
              ))}
            </>
          ) : shown.map((shipment) => {
            const dateNote = note(shipment);
            return (
              <tr
                key={shipment.id}
                className={cabinet.clickRow}
                data-selected={menuFor === shipment.id || created === shipment.id || undefined}
                onClick={() => void navigate(shipmentPath(shipment.id))}
              >
                <td>
                  <span className={styles.stack}>
                    <Link to={shipmentPath(shipment.id)} className={styles.number} onClick={(event) => event.stopPropagation()}>{shipment.number}</Link>
                    <span className={styles.sub}>{compact ? [day(shipment), dateNote].filter(Boolean).join(' · ') : author(shipment)}</span>
                  </span>
                </td>
                <td>
                  <span className={styles.stack}>
                    <span className={styles.name}>{product(shipment)}</span>
                    {shipment.items.length > 1 ? <span className={styles.sub}>{t('wc.ship.productCount', { count: shipment.items.length })}</span>
                      : firstBarcode(shipment) ? <span className={styles.sub}>{firstBarcode(shipment)}</span> : null}
                  </span>
                </td>
                {compact ? null : (
                  <td>
                    <span className={styles.stack}>
                      <span className={styles.day}>{day(shipment)}</span>
                      {dateNote ? <span className={styles.sub}>{dateNote}</span> : null}
                    </span>
                  </td>
                )}
                <td data-end className={cabinet.tabular}>{formatMoney(shipment.declared)}</td>
                <td data-end className={cabinet.tabular}>{received(shipment, shipment.accepted)}</td>
                <td data-end className={cabinet.tabular}>
                  {hasAct(shipment) && shipment.defect > 0 ? <span className={styles.defect}>{formatMoney(shipment.defect)}</span> : received(shipment, shipment.defect)}
                </td>
                <td><StatusBadge family="shipment" code={shipment.status} /></td>
                {compact ? null : <td data-end>{actCell(shipment)}</td>}
                <td data-end data-menu>
                  <ShipmentRowMenu
                    number={shipment.number}
                    actions={shipmentActions(shipment, canRequest)}
                    open={menuFor === shipment.id}
                    onOpenChange={(open) => setMenuFor(open ? shipment.id : null)}
                    onAction={(action) => run(shipment, action)}
                  />
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );

  const phoneList = (
    <div className={styles.phoneCard}>
      <ul className={styles.phoneList} aria-busy={loading || undefined}>
        {loading ? (
          <li className={styles.loadingRow}><span className={styles.spinner} aria-hidden />{t('wc.ship.loading')}</li>
        ) : shown.map((shipment) => (
          <li key={shipment.id}>
            <Link to={shipmentPath(shipment.id)} className={styles.phoneItem} data-selected={created === shipment.id || undefined}>
              <span className={styles.phoneTop}>
                <span className={styles.phoneNumber}>{shipment.number}</span>
                <StatusBadge family="shipment" code={shipment.status} />
              </span>
              <span className={styles.phoneName}>{product(shipment)}</span>
              <span className={styles.phoneBottom}>
                <span>{[day(shipment), note(shipment), author(shipment)].filter(Boolean).join(' · ')}</span>
                <span className={styles.phoneQty}>
                  <span>{t('wc.ship.phoneDeclared')}</span>
                  <span>{t('wc.ship.units', { count: formatMoney(shipment.declared) })}</span>
                </span>
              </span>
              {hasAct(shipment) ? (
                <span className={styles.phoneAct}>
                  {t('wc.ship.phoneAccepted', { accepted: formatMoney(shipment.accepted) })}
                  {' · '}
                  <span className={shipment.defect > 0 ? styles.defect : undefined}>{t('wc.ship.phoneDefect', { defect: formatMoney(shipment.defect) })}</span>
                  {' · '}
                  {t('wc.ship.phoneActPdf')}
                </span>
              ) : null}
            </Link>
          </li>
        ))}
      </ul>
      {loading ? null : <p className={styles.phoneFoot}>{t('wc.ship.phoneFooter', { shown: shown.length, total: all?.length ?? 0 })}</p>}
    </div>
  );

  const applySheet = () => {
    if (sheet) setFilters({ ...sheet, from: sheet.from && sheet.to && sheet.from > sheet.to ? sheet.to : sheet.from, to: sheet.from && sheet.to && sheet.from > sheet.to ? sheet.from : sheet.to });
    setSheet(null);
  };

  return (
    <div className={cabinet.page}>
      <div className={styles.intro}>
        <p>{t('wc.ship.intro')}</p>
        {phone ? null : newButton}
      </div>

      {failed ? null : kpiTiles}

      {failed ? (
        <LoadError error={shipments.error} onRetry={() => void shipments.refetch()} body={t('wc.ship.errorText')} />
      ) : (
        <section className={styles.listCard} aria-labelledby="wc-shipments-title">
          <div className={styles.listHead}>
            <h2 id="wc-shipments-title">{t('wc.ship.title')}</h2>
            <span>{phone && all ? t('wc.ship.phoneSummary', { count: all.length }) : t('wc.ship.sub')}</span>
          </div>
          {tabs}
          {toolbar}
          {!loading && shown.length === 0 ? emptyState() : phone ? phoneList : table}
          {!phone && !loading && shown.length > 0 ? (
            <p className={styles.foot}>
              <span>{t('wc.ship.footer', { from: 1, to: shown.length, total: all?.length ?? 0 })}</span>
              <span>{t(compact ? 'wc.ship.footerHintCompact' : 'wc.ship.footerHint')}</span>
            </p>
          ) : null}
        </section>
      )}

      <PageActionBar>
        {canRequest && hasApproved ? (
          <Link to={NEW_PATH} className={cabinet.barPrimary}><PackagePlus aria-hidden />{t('wc.ship.new')}</Link>
        ) : (
          <button type="button" className={cabinet.barPrimary} disabled><PackagePlus aria-hidden />{t('wc.ship.new')}</button>
        )}
      </PageActionBar>

      <ShipmentSentDialog
        shipment={sending}
        onClose={() => setSending(null)}
        onDone={(next) => {
          setSending(null);
          notification.success({ title: t('wc.ship.sent.done', { number: next.number }), description: t('wc.ship.sent.doneText'), placement: phone ? 'top' : 'bottomRight', duration: 4 });
        }}
      />
      <ShipmentCancelDialog
        shipment={cancelling}
        onClose={() => setCancelling(null)}
        onDone={(next) => {
          setCancelling(null);
          notification.success({
            title: t('wc.ship.cancel.done', { number: next.number }),
            description: t('wc.ship.cancel.doneText', { product: product(next), count: formatMoney(next.declared) }),
            placement: phone ? 'top' : 'bottomRight',
            duration: 5,
          });
        }}
      />
      <Dialog
        open={sheet !== null}
        title={t('wc.ship.filters')}
        icon={<ListFilter size={20} />}
        width={440}
        onClose={() => setSheet(null)}
        testId="shipment-filters"
        footer={
          <>
            <DialogCancel onClick={() => setSheet({ ...EMPTY_FILTERS, query: filters.query })}>{t('wc.ship.filter.clear')}</DialogCancel>
            <DialogPrimary shortcut={false} onClick={applySheet}>{t('wc.ship.filter.apply')}</DialogPrimary>
          </>
        }
      >
        {sheet ? (
          <div className={styles.sheet}>
            <div className={styles.sheetField}>
              <label htmlFor="ship-filter-product">{t('wc.ship.product')}</label>
              <div className={styles.sheetControl}>
                <select id="ship-filter-product" value={sheet.productId} onChange={(event) => setSheet({ ...sheet, productId: event.target.value })}>
                  <option value="">{t('wc.ship.all')}</option>
                  {productChoices.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
                </select>
                <ChevronDown aria-hidden />
              </div>
            </div>
            <div className={styles.sheetGrid}>
              <div className={styles.sheetField}>
                <label htmlFor="ship-filter-from">{t('wc.ship.filter.from')}</label>
                <div className={styles.sheetControl}>
                  <input id="ship-filter-from" type="date" value={sheet.from} onChange={(event) => setSheet({ ...sheet, from: event.target.value })} />
                </div>
              </div>
              <div className={styles.sheetField}>
                <label htmlFor="ship-filter-to">{t('wc.ship.filter.to')}</label>
                <div className={styles.sheetControl}>
                  <input id="ship-filter-to" type="date" value={sheet.to} onChange={(event) => setSheet({ ...sheet, to: event.target.value })} />
                </div>
              </div>
            </div>
            <p className={styles.sheetHint}>{t('wc.ship.filter.statusHint')}</p>
          </div>
        ) : null}
      </Dialog>
    </div>
  );
}
