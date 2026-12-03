import { ArrowRight, Building2, CalendarClock, ChevronRight, CircleAlert, CircleX, Clock, ClockAlert, Package, RefreshCw, TriangleAlert, Truck, Undo2 } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useHandoverActsQuery, usePickListQuery, useWarehouseReturnsQuery } from '../../features/fulfillment/api/fulfillmentQueries';
import { useAwaitingShipments, useLotsQuery, useReceivedToday, useWarehouseStockView } from '../../features/inbound/api/inboundQueries';
import { saleCutoff, daysLeft } from '../../features/inbound/lib/expiry';
import { shipmentTitle } from '../../features/inbound/lib/shipmentLabels';
import { loadDraft, startedDrafts } from '../../features/inbound/model/receivingDraft';
import { ScanField } from '../../features/warehouse/ui/ScanField';
import { ScannerStatus } from '../../features/warehouse/ui/WarehouseTopStatus';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { leadNumber } from '../../shared/lib/leadNumber';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { addDays, tashkentClock, tashkentDate, tashkentDay } from '../../shared/lib/tashkentTime';
import { Badge } from '../../shared/ui/Badge/Badge';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { PageActionBar } from '../../shared/ui/PageActionBar/PageActionBar';
import { StatusBadge } from '../../shared/ui/StatusBadge/StatusBadge';
import { arrivalKind, attentionLots, defectRows, lateDays, routeScan, stockTotals, waveSummary } from './model/todayView';
import styles from './WarehouseTodayPage.module.css';

const LIST_LIMIT = 3;
const dots = (iso: string) => iso.split('-').reverse().join('.');

/**
 * «Bugun» (ombor-bugun, FE-16; karkas: omborchining yangi bandi, bosqich «? [taklif]»): umumiy skan, bugungi to'lqin
 * (FE-17 `pick-list`), kutilayotgan postavkalar (BE-17), saralanmagan qaytganlar (`/warehouse/returns`), optovikka
 * qaytariladigan brak, yaroqlilik muddati va qoldiq. Hamma son real API dan; TZ'da yo'q vaqtlar — kulrang joy.
 */
export default function WarehouseTodayPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const today = tashkentDate();
  const tomorrow = addDays(today, 1);
  const wave = usePickListQuery(today);
  const nextWave = usePickListQuery(tomorrow);
  const acts = useHandoverActsQuery();
  const awaiting = useAwaitingShipments();
  const received = useReceivedToday(today);
  const returns = useWarehouseReturnsQuery();
  const stock = useWarehouseStockView(today);
  const lots = useLotsQuery();
  const [unknown, setUnknown] = useState<string | null>(null);

  // Akt vaqti — Toshkent «YYYY-MM-DD HH:MI»: kun satrdan olinadi (brauzer mintaqasiga bog'liq emas).
  const actsToday = (acts.data ?? []).filter((act) => act.createdAt.slice(0, 10) === today).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const actToday = actsToday[0] ?? null;
  const summary = waveSummary(wave.data, actsToday);
  const tasks = useMemo(() => [...(wave.data?.items ?? []), ...(nextWave.data?.items ?? [])], [wave.data, nextWave.data]);
  const tomorrowCount = (nextWave.data?.items ?? []).filter((task) => task.status !== 'CANCELLED' && task.pickDate === tomorrow).length;
  const drafts = useMemo(() => startedDrafts(), []);
  const stockRows = useMemo(() => stock.data ?? [], [stock.data]);
  const totals = stockTotals(stockRows);
  const defects = defectRows(stockRows);
  const attention = attentionLots(lots.data ?? [], today);
  const returnList = returns.data ?? [];
  const refreshedAt = Math.max(wave.dataUpdatedAt, stock.dataUpdatedAt, returns.dataUpdatedAt);

  const refresh = () => void Promise.all([wave.refetch(), nextWave.refetch(), acts.refetch(), awaiting.refetch(), returns.refetch(), stock.refetch(), lots.refetch()]);

  const onScan = (code: string) => {
    const path = routeScan(code, { awaiting: awaiting.items, tasks, returns: returnList, stock: stockRows });
    if (path) {
      setUnknown(null);
      void navigate(path);
    } else setUnknown(code);
  };

  // Qabulda (shu qurilmada boshlangan) — yakunlangach qoldiqqa qo'shiladigan son.
  const inProgress = awaiting.items
    .map((shipment) => ({ shipment, draft: drafts.has(shipment.id) ? loadDraft(shipment.id) : null }))
    .filter((entry) => entry.draft !== null)
    .map(({ shipment, draft }) => ({ shipment, accepted: Object.values(draft?.counts ?? {}).reduce((sum, value) => sum + value.accepted, 0), counted: Object.values(draft?.counts ?? {}).reduce((sum, value) => sum + value.accepted + value.defect, 0) }));
  const late = awaiting.items.find((shipment) => shipment.expectedAt < today && !drafts.has(shipment.id)) ?? null;
  const weekday = t(`wtd.weekday.${new Date(`${today}T12:00:00Z`).getUTCDay()}` as 'wtd.weekday.0');

  // Bugun kutilayotgani (kechikkan va qabuldagisi bilan) yo'q bo'lsa — eng yaqin kun postavkalari (ombor-bugun, bo'sh).
  const dueToday = awaiting.items.filter((shipment) => shipment.expectedAt <= today || inProgress.some((entry) => entry.shipment.id === shipment.id));
  const nextDate = dueToday.length ? null : awaiting.items[0]?.expectedAt ?? null;
  const shownShipments = nextDate ? awaiting.items.filter((shipment) => shipment.expectedAt === nextDate) : awaiting.items;

  const continueButton = summary.total > summary.packed ? (
    <Link to="/warehouse/picking" className={phone ? `${styles.primary} ${styles.barPrimary}` : styles.primary}>{t('wtd.wave.continue')}<ArrowRight aria-hidden /></Link>
  ) : null;

  return (
    <div className={styles.page} data-testid="today-page">
      <section className={styles.card} aria-label={t('wtd.scan.label')}>
        <ScanField label={t('wtd.scan.label')} labelExtra={phone ? <ScannerStatus /> : undefined} placeholder={t('wtd.scan.placeholder')} onScan={onScan} invalidCode={unknown} onInvalidClear={() => setUnknown(null)} testId="today-scan" />
        {unknown ? <p className={styles.scanError} role="alert"><CircleAlert aria-hidden />{t('wtd.scan.unknown', { code: unknown })}</p> : <p className={styles.hint}>{t('wtd.scan.hint')}</p>}
      </section>

      <div className={styles.dateRow}>
        <p className={styles.date}>{weekday}, {tashkentDay(today)}</p>
        <div className={styles.updated}>
          <span>{t('wtd.updated')} <strong>{refreshedAt ? tashkentClock(refreshedAt) : '—'}</strong></span>
          <button type="button" className={styles.refresh} onClick={refresh}><RefreshCw aria-hidden />{t('wtd.refresh')}</button>
        </div>
      </div>

      <section className={styles.card} aria-labelledby="wtd-wave" data-testid="today-wave">
        <div className={styles.cardHead}>
          <div className={styles.titleBlock}>
            <h2 id="wtd-wave">{t('wtd.wave.title')}</h2>
            <span>{t(summary.total ? 'wtd.wave.sub' : 'wtd.wave.subEmpty', { date: tashkentDay(today) })}</span>
          </div>
          {summary.total ? (
            summary.overdue ? <Badge tone="danger" icon={ClockAlert}>{t('wtd.wave.late')}</Badge>
              : summary.packed === summary.total ? <Badge tone="success">{t('wtd.wave.done')}</Badge>
                : <Badge tone="warning" icon={Clock}>{t('wtd.wave.picking')}</Badge>
          ) : null}
        </div>
        {wave.isError && !wave.data ? <LoadError error={wave.error} onRetry={() => void wave.refetch()} /> : (
          <>
            {summary.overdue ? (
              <div className={styles.alert} data-tone="danger" role="note">
                <CircleX aria-hidden />
                <p><strong>{t('wtd.wave.lateTitle')}</strong>{t('wtd.wave.lateText', { count: summary.overdue, unpacked: summary.total - summary.packed, picking: summary.picking, queued: summary.queued })}</p>
              </div>
            ) : null}
            <div className={styles.waveBody}>
              {summary.total ? (
                <div className={styles.waveMain}>
                  <div className={styles.waveCount}>
                    <span className={styles.label}>{t('wtd.wave.packedLabel')}</span>
                    <span className={styles.big} data-testid="wave-packed">{summary.packed}&nbsp;/&nbsp;{summary.total}<span>&nbsp;{t('wtd.wave.parcels')}</span></span>
                  </div>
                  <div className={styles.bar} role="img" aria-label={t('wtd.wave.barAria', { total: summary.total, packed: summary.packed, picking: summary.picking, queued: summary.queued })}>
                    {summary.segments.map((segment, index) => <span key={index} data-segment={segment} />)}
                  </div>
                  <div className={styles.legend}>
                    <span><i data-segment="packed" aria-hidden />{t('wtd.wave.legendPacked')} <strong>{summary.packed}</strong></span>
                    <span><i data-segment="picking" aria-hidden />{t('wtd.wave.legendPicking')} <strong>{summary.picking}</strong>{summary.pickingOrder ? ` · ${summary.pickingOrder}` : ''}</span>
                    <span><i data-segment="queued" aria-hidden />{t('wtd.wave.legendQueued')} <strong>{summary.queued}</strong></span>
                  </div>
                </div>
              ) : (
                <div className={styles.okRow}>
                  <span className={styles.emptyIcon} aria-hidden><Package /></span>
                  <div className={styles.empty}>
                    <p className={styles.emptyTitle}>{t('wtd.wave.emptyTitle')}</p>
                    <p>{t('wtd.wave.emptyText')}</p>
                  </div>
                </div>
              )}
              <dl className={styles.facts}>
                <div><dt>{t('wtd.wave.pickup')}</dt><dd><span className={styles.placeholder}>{t('wtd.wave.pickupPlaceholder')}</span></dd></div>
                {summary.total ? <div><dt>{t('wtd.wave.act')}</dt><dd>{actToday ? t('wtd.wave.actValue', { id: actToday.id, count: actToday.parcelCount }) : '—'}</dd></div> : null}
                <div><dt>{t('wtd.wave.tomorrow')}</dt><dd>{t('wtd.wave.tomorrowValue', { count: tomorrowCount, date: tashkentDay(tomorrow) })}</dd></div>
              </dl>
            </div>
            {summary.total ? (
              <div className={styles.actions}>
                {phone ? null : continueButton}
                <Link to="/warehouse/handover" className={styles.secondary}><Truck aria-hidden />{t('wtd.wave.handover')}</Link>
                <p className={styles.note}>{t('wtd.wave.rule')}</p>
              </div>
            ) : null}
          </>
        )}
      </section>

      <div className={styles.grid}>
        <Panel
          id="wtd-in" title={t('wtd.in.title')} count={String(nextDate ? 0 : awaiting.items.length)}
          unit={nextDate ? t('wtd.in.todayUnit') : awaiting.items.length ? `· ${t('wtd.in.total', { count: awaiting.items.reduce((sum, item) => sum + item.declared, 0) })}` : undefined}
          link={{ to: '/warehouse', label: t('wtd.in.link') }} testId="today-inbound"
        >
          {late ? (
            <div className={styles.alert} role="note">
              <TriangleAlert aria-hidden />
              <p><strong>{t('wtd.in.lateTitle', { number: late.number })}</strong>{t('wtd.in.lateText', { date: tashkentDay(late.expectedAt) })}</p>
            </div>
          ) : null}
          {nextDate ? (
            <>
              <div className={styles.okRow}>
                <span className={styles.emptyIcon} aria-hidden><Package /></span>
                <p className={`${styles.emptyTitle} ${styles.centerTitle}`}>{t('wtd.in.noneTodayTitle')}</p>
              </div>
              <p className={styles.nextLine}>{t(nextDate === tomorrow ? 'wtd.in.nextTomorrow' : 'wtd.in.nextLater', { date: tashkentDay(nextDate), count: shownShipments.length, qty: shownShipments.reduce((sum, item) => sum + item.declared, 0) })}</p>
            </>
          ) : null}
          {awaiting.isError && !awaiting.items.length ? <LoadError error={awaiting.error} onRetry={() => void awaiting.refetch()} /> : awaiting.items.length ? (
            <ul className={styles.list} aria-label={t('wtd.in.title')}>
              {shownShipments.slice(0, LIST_LIMIT).map((shipment) => {
                const progress = inProgress.find((entry) => entry.shipment.id === shipment.id) ?? null;
                const kind = arrivalKind(shipment, today, tomorrow, Boolean(progress));
                const when = kind === 'receiving' ? t('wtd.in.receiving', { counted: progress?.counted ?? 0, declared: shipment.declared })
                  : kind === 'late' ? t('wtd.in.lateArrival', { date: tashkentDay(shipment.expectedAt) })
                    : kind === 'today' ? t('wtd.in.today')
                      : kind === 'tomorrow' ? t('wtd.in.tomorrow', { date: tashkentDay(shipment.expectedAt) }) : t('wtd.in.later', { date: tashkentDay(shipment.expectedAt) });
                return (
                  <li key={shipment.id} data-shipment-id={shipment.id}>
                    <span className={styles.rowMain}>
                      <span className={styles.rowTitle}>{shipment.number} · {shipmentTitle(t, shipment)}</span>
                      <span className={styles.rowSub}>{t('wtd.in.qty', { count: shipment.declared })}{nextDate ? '' : ` · ${when}`}</span>
                    </span>
                    <span className={styles.rowSide}>
                      <StatusBadge family="shipment" code={shipment.status} />
                      {kind === 'receiving' ? <span className={styles.rowSideNote}>{t('wtd.in.receivingNote')}</span> : kind === 'late' ? <span className={styles.rowSideNote} data-tone="danger">{t('wtd.in.lateDays', { count: lateDays(shipment.expectedAt, today) })}</span> : null}
                    </span>
                  </li>
                );
              })}
            </ul>
          ) : awaiting.isPending ? <span className={styles.skeleton} aria-busy="true" /> : (
            <div className={styles.okRow}>
              <span className={styles.emptyIcon} aria-hidden><Package /></span>
              <div className={styles.empty}><p className={styles.emptyTitle}>{t('wtd.in.emptyTitle')}</p><p>{t('wtd.in.emptyText')}</p></div>
            </div>
          )}
          {shownShipments.length > LIST_LIMIT ? <p className={styles.more}>{t('wtd.in.more', { count: shownShipments.length - LIST_LIMIT })}</p> : null}
          {received.items[0] ? (
            <div className={styles.box}>
              <p>{t('wtd.in.receivedToday')} <strong>{received.items[0].number}</strong> · {t('wtd.in.receivedValue', {
                product: shipmentTitle(t, received.items[0]),
                accepted: received.items[0].accepted,
                declared: received.items[0].declared,
                time: received.items[0].receivedAt ? tashkentClock(Date.parse(received.items[0].receivedAt)) : '—',
                diff: t(received.items[0].status === 'RECEIVED' ? 'wtd.in.noDiff' : 'wtd.in.withDiff'),
              })}</p>
            </div>
          ) : null}
        </Panel>

        <Panel id="wtd-ret" title={t('wtd.ret.title')} count={String(returnList.length)} link={{ to: '/warehouse/returns', label: t('wtd.ret.link') }} testId="today-returns">
          {returns.isError && !returns.data ? <LoadError error={returns.error} onRetry={() => void returns.refetch()} title={t('wtd.ret.error')} /> : returnList.length ? (
            <ul className={styles.list} aria-label={t('wtd.ret.title')}>
              {returnList.slice(0, LIST_LIMIT).map((item) => {
                const at = Date.parse(item.updatedAt);
                const product = item.items[0]?.productName ?? '—';
                return (
                  <li key={item.orderId}>
                    <span className={styles.rowMain}>
                      <span className={styles.rowTitle}>{leadNumber(item.orderId)} · {product}{item.items.length > 1 ? ` +${item.items.length - 1}` : ''}</span>
                      <span className={styles.rowSub}>{tashkentDate(at) === today ? t('wtd.ret.sinceToday', { time: tashkentClock(at) }) : t('wtd.ret.sinceOn', { date: tashkentDay(at) })}</span>
                    </span>
                    <span className={styles.rowSide}><Badge tone="warning" icon={Clock}>{t('wtd.ret.badge')}</Badge></span>
                  </li>
                );
              })}
            </ul>
          ) : returns.isPending ? <span className={styles.skeleton} aria-busy="true" /> : (
            <div className={styles.okRow}>
              <span className={styles.emptyIcon} aria-hidden><Undo2 /></span>
              <div className={styles.empty}><p className={styles.emptyTitle}>{t('wtd.ret.emptyTitle')}</p><p>{t('wtd.ret.emptyText')}</p></div>
            </div>
          )}
          {returnList.length > LIST_LIMIT ? <p className={styles.more}>{t('wtd.ret.more', { count: returnList.length - LIST_LIMIT })}</p> : null}
          {returnList.length ? <div className={styles.box}><p className={styles.boxIcon}><Clock aria-hidden /><span>{t('wtd.ret.hint')} <span className={styles.placeholder}>{t('wtd.ret.hintPlaceholder')}</span></span></p></div> : null}
        </Panel>

        <Panel id="wtd-wh" title={t('wtd.wh.title')} count={String(totals.defect)} unit={t('wtd.wh.unit')} link={{ to: '/warehouse/wholesaler-handover', label: t('wtd.wh.link') }} testId="today-wholesaler">
          {defects.length ? (
            <>
              <div className={styles.box}>
                <dl className={styles.boxList}>
                  {defects.slice(0, 5).map((row) => (
                    <div key={row.variantId}>
                      <dt><strong>{row.name}</strong>{row.wholesalerName ? ` · ${row.wholesalerName}` : ''}{row.cell ? ` · ${t('wtd.wh.rowSub', { cell: row.cell })}` : ''}</dt>
                      <dd>{t('wtd.wh.row', { count: row.defect })}</dd>
                    </div>
                  ))}
                </dl>
              </div>
              <p className={styles.text}>{t('wtd.wh.note')}</p>
            </>
          ) : stock.isPending ? <span className={styles.skeleton} aria-busy="true" /> : (
            <div className={styles.okRow}>
              <span className={styles.emptyIcon} aria-hidden><Building2 /></span>
              <p className={`${styles.emptyTitle} ${styles.centerTitle}`}>{t('wtd.wh.emptyTitle')}</p>
            </div>
          )}
        </Panel>

        <Panel id="wtd-exp" title={t('wtd.exp.title')} count={String(attention.length)} unit={t('wtd.exp.unit')} link={{ to: '/warehouse/stock?tab=expiry', label: t('wtd.exp.link') }} testId="today-expiry">
          {attention.length ? (
            <ul className={styles.list} aria-label={t('wtd.exp.title')}>
              {attention.slice(0, LIST_LIMIT).map((lot) => {
                const expired = lot.expiryDate < today;
                return (
                  <li key={lot.id}>
                    <span className={styles.rowMain}>
                      <span className={styles.rowTitle}>{t('wtd.exp.row', { batch: lot.batch ?? `#${lot.id}`, product: lot.productName })}</span>
                      <span className={styles.rowSub}>{expired ? t('wtd.exp.expired', { date: dots(lot.expiryDate) }) : t('wtd.exp.blocked', { date: dots(lot.expiryDate), days: daysLeft(lot.expiryDate, today) })} · {lot.quantity} {t('wtd.stock.unit')}</span>
                    </span>
                    <span className={styles.rowSide}><Badge tone="danger">{t(expired ? 'wtd.exp.badgeExpired' : 'wtd.exp.badgeBlocked')}</Badge></span>
                  </li>
                );
              })}
            </ul>
          ) : (
            <div className={styles.okRow}>
              <span className={styles.okIcon} aria-hidden><CalendarClock /></span>
              <div>
                <p className={styles.emptyTitle}>{t('wtd.exp.emptyTitle')}</p>
                <p>{totals.skus ? t('wtd.exp.emptyText', { count: totals.skus }) : t('wtd.exp.emptyNoStock')}</p>
              </div>
            </div>
          )}
          {attention.length > LIST_LIMIT ? <p className={styles.more}>{t('wtd.exp.more', { count: attention.length - LIST_LIMIT })}</p> : null}
          <dl className={styles.plainFacts}>
            <div><dt>{t('wtd.exp.tracked')}</dt><dd>{t('wtd.exp.trackedValue')}</dd></div>
            <div><dt>{t('wtd.exp.notSold')}</dt><dd>{t('wtd.exp.notSoldValue')}</dd></div>
            <div><dt>{t('wtd.exp.cutoff')}</dt><dd>{t('wtd.exp.cutoffValue', { date: dots(saleCutoff(today)) })}</dd></div>
          </dl>
        </Panel>
      </div>

      <section className={styles.stock} aria-labelledby="wtd-stock" data-testid="today-stock">
        <div className={styles.stockHead}>
          <h2 id="wtd-stock">{t('wtd.stock.title')}</h2>
          <Link to="/warehouse/stock" className={styles.link}>{t('wtd.stock.link')}<ChevronRight aria-hidden /></Link>
        </div>
        {stock.isError && !stock.data ? <LoadError error={stock.error} onRetry={() => void stock.refetch()} /> : (
          <div className={styles.kpis}>
            <Kpi label={t('wtd.stock.onHand')} value={totals.onHand} unit={t('wtd.stock.unit')} sub={totals.onHand ? t('wtd.stock.onHandSub', { skus: totals.skus, cells: totals.cells }) : t('wtd.stock.onHandEmpty')} />
            <Kpi label={t('wtd.stock.reserved')} value={totals.reserved} unit={t('wtd.stock.unit')} sub={totals.reserved ? t('wtd.stock.reservedSub', { today: totals.reservedToday, tomorrow: totals.reservedTomorrow }) : t('wtd.stock.reservedEmpty')} />
            <Kpi label={t('wtd.stock.available')} value={totals.available} unit={t('wtd.stock.unit')} sub={t(totals.onHand ? 'wtd.stock.availableSub' : 'wtd.stock.availableEmpty')} />
            <Kpi label={t('wtd.stock.defect')} value={totals.defect} unit={t('wtd.stock.unit')} sub={t('wtd.stock.defectSub')} />
          </div>
        )}
        {inProgress.filter((entry) => entry.accepted > 0).map((entry) => (
          <p key={entry.shipment.id} className={styles.text}>{t('wtd.stock.pending', { number: entry.shipment.number, count: entry.accepted })}</p>
        ))}
      </section>

      {phone && continueButton ? <PageActionBar>{continueButton}</PageActionBar> : null}
    </div>
  );
}

function Panel({ id, title, count, unit, link, testId, children }: { id: string; title: string; count: string; unit?: string; link: { to: string; label: string }; testId: string; children: ReactNode }) {
  return (
    <section className={styles.card} aria-labelledby={id} data-testid={testId}>
      <div className={styles.cardHead}>
        <div className={styles.titleBlock}><h2 id={id}>{title}</h2></div>
        <span className={styles.count}><strong>{count}</strong>{unit ? <span>{unit}</span> : null}</span>
      </div>
      {children}
      <div className={styles.cardFoot}><Link to={link.to} className={styles.link}>{link.label}<ChevronRight aria-hidden /></Link></div>
    </section>
  );
}

function Kpi({ label, value, unit, sub }: { label: string; value: number; unit: string; sub: string }) {
  return (
    <div className={styles.kpi}>
      <span className={styles.kpiLabel}>{label}</span>
      <span className={styles.kpiValue}>{value}<span> {unit}</span></span>
      <span className={styles.kpiSub}>{sub}</span>
    </div>
  );
}
