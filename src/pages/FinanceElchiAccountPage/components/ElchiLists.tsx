import { useQueries, type UseQueryResult } from '@tanstack/react-query';
import { CalendarDays, ChevronDown, ChevronRight, FileText, Info, Search } from 'lucide-react';
import { useCallback, useState } from 'react';
import { Link } from 'react-router-dom';
import { useElchiParcelsQuery } from '../../../features/financeAccounts/api/accountsQueries';
import { money, moneyOrDash, signedMoney } from '../../../features/financeAccounts/lib/ledgerView';
import { parcelFromAwaiting, parcelsPage } from '../../../features/financeAccounts/lib/elchiView';
import type { ElchiParcel, ElchiParcelsPage, ElchiParcelsQuery, ParcelTab } from '../../../features/financeAccounts/model/accountTypes';
import { NotServed, Pairs, SkeletonRows } from '../../../features/financeAccounts/ui/parts';
import { isMissing, accountStyles as styles } from '../../../features/financeAccounts/ui/helpers';
import { getAwaitingItems } from '../../../features/financeReconciliation/api/reconciliationApi';
import { dayChip, fullDay, shortDay, weekday } from '../../../features/financeReconciliation/lib/reconView';
import type { AwaitingDay, DayEntry, RemittanceItemPage } from '../../../features/financeReconciliation/model/reconciliationTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { TONE_ICON } from '../../../shared/ui/StatusBadge/statusConfig';

const PAGE = 10;
const TABS: readonly ParcelTab[] = ['ALL', 'DELIVERED', 'REFUSED', 'LATE'];

/** «13.01, 10:12» */
const moment = (iso: string) => `${shortDay(tashkentDate(Date.parse(iso)))}, ${tashkentClock(Date.parse(iso))}`;

interface ParcelsProps {
  today: string;
  awaiting: readonly AwaitingDay[];
  finishedDays: readonly string[];
  phone: boolean;
  /** Pilot boshi: Elchi'da pul yo'q (holatlar «Bo‘sh»). */
  empty: boolean;
}

/**
 * Elchi'dagi posilkalar (yetkazilgan, puli o'tkazilmagan, rad etilganlari bilan): tablar, buyurtma/trek qidiruvi,
 * mahsulot va yakunlangan kun filtri, eskisi tepada; telefonda kartalar va «Yana 10 ta posilka». Taklif ro'yxati yo'q
 * bo'lsa — haqiqiy FE-19 kutilayotgan posilkalaridan (bugun yakunlanganlari kirmaydi, izohda aytiladi).
 */
export function ParcelsCard({ today, awaiting, finishedDays, phone, empty }: ParcelsProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<ParcelTab>('ALL');
  const [search, setSearch] = useState('');
  const [productId, setProductId] = useState('');
  const [finishedOn, setFinishedOn] = useState('');
  const [page, setPage] = useState(1);
  const [phoneLimit, setPhoneLimit] = useState(PAGE);
  const debounced = useDebouncedValue(search.trim(), 300);
  const query: ElchiParcelsQuery = {
    tab,
    search: debounced || undefined,
    productId: productId || undefined,
    finishedOn: finishedOn || undefined,
    page: phone ? 1 : page,
    limit: phone ? phoneLimit : PAGE,
  };
  const served = useElchiParcelsQuery(query);
  const missing = isMissing(served.data);
  // `combine` barqaror (today bo'yicha) — natija faqat ma'lumot o'zgarganda yangi bo'ladi.
  const combine = useCallback((results: Array<UseQueryResult<RemittanceItemPage>>) => ({
    rows: results.flatMap((result) => result.data?.items ?? []).map((item) => parcelFromAwaiting(item, today)).filter((row): row is ElchiParcel => row !== null),
    ready: results.every((result) => result.isSuccess),
    failed: results.find((result) => result.isError) ?? null,
  }), [today]);
  const real = useQueries({
    queries: (missing ? awaiting : []).map((day) => ({
      queryKey: ['finance-accounts', 'awaiting-items', day.day] as const,
      queryFn: ({ signal }: { signal: AbortSignal }) => getAwaitingItems({ day: day.day, page: 1, limit: 100 }, signal),
      staleTime: 60_000,
    })),
    combine,
  });
  const derived = missing && awaiting.length > 0 && real.ready;
  const data: ElchiParcelsPage | null = served.data && !isMissing(served.data) ? served.data : derived ? parcelsPage(real.rows, query) : null;

  const reset = () => { setPage(1); setPhoneLimit(PAGE); };
  const pick = (next: ParcelTab) => { setTab(next); reset(); };

  let body;
  if (empty && !data?.counts.ALL) {
    body = (
      <div className={styles.empty} data-testid="fac-elchi-parcels-empty">
        <h3>{t('fac.elchi.parcels.emptyTitle')}</h3>
        <p>{t('fac.elchi.parcels.emptyText')}</p>
      </div>
    );
  } else if (served.isError && !served.data) {
    body = <LoadError variant="row" title={t('fac.error.title')} error={served.error} onRetry={() => void served.refetch()} />;
  } else if (missing && real.failed) {
    body = <LoadError variant="row" title={t('fac.error.title')} error={real.failed.error} onRetry={() => void real.failed?.refetch()} />;
  } else if (missing && !awaiting.length) {
    body = <NotServed text={t('fac.notServed.parcels')} testId="fac-elchi-parcels-missing" />;
  } else if (!data) {
    body = <SkeletonRows rows={5} label={t('fac.loading.parcels')} />;
  } else if (!data.items.length) {
    body = <p className={styles.note} role="status">{t('fac.elchi.parcels.none')}</p>;
  } else if (phone) {
    body = (
      <ul className={styles.mobileList} data-testid="fac-elchi-parcels">
        {data.items.map((row) => (
          <li key={row.orderId} data-testid="fac-elchi-parcel">
            <Link className={styles.mobileItem} data-tone={row.state === 'LATE' ? 'danger' : undefined} to={trailLink(row.orderNumber)}>
              <span className={styles.mobileItemHead}>
                <strong>{row.orderNumber}</strong>
                <span><ParcelState row={row} /><ChevronRight aria-hidden className={styles.mobileChevron} /></span>
              </span>
              <span className={styles.mobileMeta}>{parcelSub(row, t)}</span>
              <span className={styles.mobileMeta}>{t('fac.elchi.parcels.finished', { at: moment(row.finishedAt), days: t('fac.elchi.days', { count: row.ageDays }) })}</span>
              <Pairs columns={3} items={[
                { label: t('fac.elchi.col.collected'), value: moneyOrDash(row.collected) },
                row.kind === 'REFUSED'
                  ? { label: t('fac.elchi.col.refusal'), value: money(row.refusalFee) }
                  : { label: t('fac.elchi.col.feeOnly'), value: moneyOrDash(row.elchiFee) },
                { label: t('fac.elchi.col.expected'), value: signedMoney(row.expected).replace(/^\+/, ''), sub: row.paid ? t('fac.elchi.parcels.paid', { amount: money(row.paid) }) : null },
              ]} />
            </Link>
          </li>
        ))}
      </ul>
    );
  } else {
    body = (
      <div className={styles.scroll}>
        <table className={`${styles.table} ${styles.parcelsTable}`} data-testid="fac-elchi-parcels">
          <caption className={styles.visuallyHidden}>{t('fac.elchi.parcels.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('fac.elchi.col.order')}</th>
              <th scope="col">{t('fac.elchi.col.finished')}</th>
              <th scope="col" data-align="right" className={styles.wideCol}>{t('fac.elchi.col.collected')}</th>
              <th scope="col" data-align="right">{t('fac.elchi.col.fee')}</th>
              <th scope="col" data-align="right">{t('fac.elchi.col.expected')}</th>
              <th scope="col">{t('fac.elchi.col.state')}</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((row) => (
              <tr key={row.orderId} data-tone={row.state === 'LATE' ? 'danger' : undefined} data-testid="fac-elchi-parcel">
                <td>
                  <span className={styles.cellStack}>
                    <Link className={styles.orderLink} to={trailLink(row.orderNumber)}>{row.orderNumber}</Link>
                    <span className={styles.cellSub}>{parcelSub(row, t)}</span>
                  </span>
                </td>
                <td><span className={styles.cellStack}><span className={styles.cellMain}>{moment(row.finishedAt)}</span><span className={styles.cellSub}>{t('fac.elchi.days', { count: row.ageDays })}</span></span></td>
                <td data-align="right" className={styles.wideCol}>{moneyOrDash(row.collected)}</td>
                <td data-align="right">{row.kind === 'REFUSED' ? t('fac.elchi.age.refusal', { amount: money(row.refusalFee) }) : moneyOrDash(row.elchiFee)}</td>
                <td data-align="right" data-strong>
                  <span className={styles.cellStack} data-align="right">
                    <span>{signedMoney(row.expected).replace(/^\+/, '')}</span>
                    {row.paid ? <span className={styles.cellSub}>{t('fac.elchi.parcels.paid', { amount: money(row.paid) })}</span> : null}
                  </span>
                </td>
                <td><ParcelState row={row} /></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }

  const productOptions = data?.products ?? [];
  return (
    <section className={styles.card} aria-labelledby="fac-parcels-h" data-testid="fac-elchi-parcels-card">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="fac-parcels-h">{t('fac.elchi.parcels.title')}</h2>
          <span>{phone ? t('fac.elchi.parcels.subPhone') : t('fac.elchi.parcels.sub')}</span>
        </div>
      </div>
      {empty && !data?.counts.ALL ? null : (
        <>
          <div className={styles.tabs} role="tablist" aria-label={t('fac.elchi.parcels.tabs')}>
            {TABS.map((value) => (
              <button key={value} type="button" role="tab" aria-selected={tab === value} className={styles.pill} onClick={() => pick(value)}>
                {t(`fac.elchi.tab.${value}`)}
                {data ? <span className={styles.count}>{data.counts[value]}</span> : null}
              </button>
            ))}
          </div>
          <div className={styles.filters}>
            <label className={styles.search} style={{ flex: '1 1 220px', maxWidth: phone ? undefined : 280 }}>
              <Search aria-hidden />
              <span className={styles.visuallyHidden}>{t('fac.elchi.parcels.searchLabel')}</span>
              <input type="search" value={search} maxLength={64} placeholder={t('fac.elchi.parcels.search')} onChange={(event) => { setSearch(event.target.value); reset(); }} />
            </label>
            <div className={styles.selectRow}>
            <label className={styles.select}>
              <span>{t('fac.elchi.parcels.product')}</span>
              <select value={productId} style={fitWidth(productOptions.find((product) => product.id === productId)?.name ?? t('fac.elchi.parcels.allProducts'))} onChange={(event) => { setProductId(event.target.value); reset(); }}>
                <option value="">{t('fac.elchi.parcels.allProducts')}</option>
                {productOptions.map((product) => <option key={product.id} value={product.id}>{product.name}</option>)}
              </select>
              <ChevronDown aria-hidden className={styles.selectChevron} />
            </label>
            <label className={styles.select}>
              <CalendarDays aria-hidden />
              <span>{t('fac.elchi.parcels.finishedOn')}</span>
              <select value={finishedOn} style={fitWidth(finishedOn ? fullDay(finishedOn) : t('fac.elchi.parcels.allDays'))} onChange={(event) => { setFinishedOn(event.target.value); reset(); }}>
                <option value="">{t('fac.elchi.parcels.allDays')}</option>
                {finishedDays.map((day) => <option key={day} value={day}>{fullDay(day)}</option>)}
              </select>
              <ChevronDown aria-hidden className={styles.selectChevron} />
            </label>
            </div>
          </div>
        </>
      )}
      {body}
      {data && data.total > 0 && phone && data.total > data.items.length ? (
        <div className={styles.more}>
          <button type="button" className={styles.button} disabled={served.isFetching || phoneLimit >= 100} onClick={() => setPhoneLimit((value) => Math.min(100, value + PAGE))} data-testid="fac-elchi-more">
            <ChevronDown aria-hidden />
            {t('fac.elchi.parcels.more', { count: Math.min(PAGE, data.total - data.items.length) })}
          </button>
          <p className={styles.note}>{t('fac.elchi.parcels.shown', { shown: data.items.length, total: data.total })}</p>
        </div>
      ) : null}
      {data && !phone && data.total > 0 ? (
        <Pager page={page} pageSize={PAGE} total={data.total} onPage={setPage} totalLabel={t('fac.elchi.parcels.range', { total: data.total })} />
      ) : null}
      {derived ? <p className={styles.noteIcon} data-testid="fac-elchi-parcels-derived"><Info aria-hidden /><span>{t('fac.elchi.parcels.derived')}</span></p> : null}
      {empty && !data?.counts.ALL ? null : <p className={styles.noteIcon}><Info aria-hidden /><span>{t('fac.elchi.parcels.note')}</span></p>}
    </section>
  );
}

/** Tanlangan qiymat kengligi (dizayn: «Mahsulot: Barchasi ˅» — eng uzun variantga cho'zilmaydi). */
const fitWidth = (label: string) => ({ width: `calc(${label.length}ch + 4px)` });

const trailLink = (number: string) => `/finance/accounts?bolim=izi&buyurtma=${encodeURIComponent(number)}`;

type Translate = ReturnType<typeof useTranslation>['t'];

function parcelSub(row: ElchiParcel, t: Translate): string {
  const parts = [row.productName ?? t('fac.elchi.parcels.noProduct')];
  if (row.kind === 'REFUSED') parts.push(t('fac.elchi.parcels.refused'));
  else if (row.deliveryPoint) parts.push(t(row.deliveryPoint === 'DOOR' ? 'fac.trail.point.door' : 'fac.trail.point.center'));
  if (row.state === 'LATE' && row.paid == null && row.kind === 'DELIVERED') parts.push(t('fac.elchi.parcels.notIncluded'));
  return parts.join(' · ');
}

function ParcelState({ row }: { row: ElchiParcel }) {
  const { t } = useTranslation();
  if (row.state === 'LATE') return <Badge tone="danger" icon={TONE_ICON.danger}>{t('fac.elchi.parcels.late', { days: t('fac.elchi.days', { count: row.ageDays }) })}</Badge>;
  if (row.state === 'PARTIAL') return <Badge tone="warning" icon={TONE_ICON.warning}>{t('frc.state.PARTIAL')}</Badge>;
  return <Badge tone="warning" icon={TONE_ICON.warning}>{t('frc.state.PENDING')}</Badge>;
}

const CHIP: Record<ReturnType<typeof dayChip>, { tone: BadgeTone; key: TranslationKey }> = {
  late: { tone: 'danger', key: 'frc.state.LATE' },
  diff: { tone: 'danger', key: 'frc.state.DIFF' },
  partial: { tone: 'warning', key: 'frc.state.PARTIAL' },
  pending: { tone: 'warning', key: 'frc.state.PENDING' },
  resolved: { tone: 'neutral', key: 'frc.state.RESOLVED' },
  matched: { tone: 'success', key: 'frc.state.MATCHED' },
  awaiting: { tone: 'warning', key: 'frc.state.AWAITING' },
  missed: { tone: 'danger', key: 'fac.elchi.history.missed' },
};

const HISTORY_STEP = 7;
/** Tarixda qizil qator (dizayn: «Farq bor» kuni). */
const DANGER_CHIPS = new Set<ReturnType<typeof dayChip>>(['diff', 'late', 'missed']);

interface HistoryProps {
  entries: readonly DayEntry[];
  phone: boolean;
  remitted: { since: string; orders: number } | null;
  derivedRemitted: { since: string; orders: number } | null;
  loading: boolean;
  error: unknown;
  onRetry: () => void;
  actBusy: boolean;
  onAct: () => void;
}

/**
 * O'tkazmalar tarixi (haqiqiy FE-19 kunlari va kutilayotgan kunlar): har kun bitta o'tkazma, yangisi tepada — posilka,
 * Elchi o'tkazgan, tizim kutgan, farq, sverka holati va «Sverkani ochish». «Oylik akt-sverka» — joriy oy PDF.
 */
export function HistoryCard({ entries, phone, remitted, derivedRemitted, loading, error, onRetry, actBusy, onAct }: HistoryProps) {
  const { t } = useTranslation();
  const [visible, setVisible] = useState(4);
  const shown = entries.slice(0, visible);
  const latestRemittance = entries.find((entry) => entry.kind === 'remittance')?.day ?? null;
  const footer = remitted ?? derivedRemitted;

  const sub = (entry: DayEntry) => {
    const week = t(`frc.weekday.${weekday(entry.day)}` as TranslationKey);
    if (entry.kind === 'awaiting') return `${week} · ${t(entry.data.missed ? 'fac.elchi.history.notCame' : 'fac.elchi.history.waiting')}`;
    if (entry.day === latestRemittance && entry.data.transferAt) return `${week} · ${t('fac.elchi.history.came', { time: tashkentClock(Date.parse(entry.data.transferAt)) })}`;
    return week;
  };
  const chip = (entry: DayEntry) => {
    const item = CHIP[dayChip(entry)];
    return <Badge tone={item.tone} icon={TONE_ICON[item.tone] ?? null}>{t(item.key)}</Badge>;
  };
  const numbers = (entry: DayEntry) => (entry.kind === 'awaiting'
    ? { orders: entry.data.orders, elchi: null, system: entry.data.expectedTotal, diff: null }
    : { orders: entry.data.orders, elchi: entry.data.elchiTotal, system: entry.data.systemTotal, diff: entry.data.openDiff });

  let body;
  if (error && !entries.length) body = <LoadError variant="row" title={t('fac.error.title')} error={error} onRetry={onRetry} />;
  else if (loading) body = <SkeletonRows rows={4} label={t('fac.loading.history')} />;
  else if (!entries.length) {
    body = (
      <div className={styles.empty} data-testid="fac-elchi-history-empty">
        <h3>{t('fac.elchi.history.emptyTitle')}</h3>
        <p>{t('fac.elchi.history.emptyText')}</p>
      </div>
    );
  } else if (phone) {
    body = (
      <ul className={styles.mobileList} data-testid="fac-elchi-history">
        {shown.map((entry) => {
          const row = numbers(entry);
          return (
            <li key={entry.day} data-testid="fac-elchi-history-row" data-day={entry.day}>
              <Link className={styles.mobileItem} data-tone={DANGER_CHIPS.has(dayChip(entry)) ? 'danger' : undefined} to={`/finance?kun=${encodeURIComponent(entry.day)}`} aria-label={`${t('fac.sverka.open')} — ${shortDay(entry.day)}`}>
                <span className={styles.mobileItemHead}><strong>{shortDay(entry.day)}</strong><span>{chip(entry)}<ChevronRight aria-hidden className={styles.mobileChevron} /></span></span>
                <span className={styles.mobileMeta}>{`${sub(entry)} · ${t('fac.elchi.history.parcels', { count: row.orders })}`}</span>
                <Pairs columns={3} items={[
                  { label: t('fac.elchi.col.elchiPaid'), value: row.elchi == null ? '—' : money(row.elchi) },
                  { label: t('fac.elchi.col.system'), value: money(row.system) },
                  { label: t('fac.elchi.col.diff'), value: row.diff == null ? '—' : signedMoney(row.diff).replace(/^\+/, ''), tone: row.diff ? 'danger' : undefined },
                ]} />
              </Link>
            </li>
          );
        })}
      </ul>
    );
  } else {
    body = (
      <div className={styles.scroll}>
        <table className={`${styles.table} ${styles.historyTable}`} data-testid="fac-elchi-history">
          <caption className={styles.visuallyHidden}>{t('fac.elchi.history.caption')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('fac.elchi.col.transfer')}</th>
              <th scope="col" data-align="right">{t('fac.elchi.col.parcels')}</th>
              <th scope="col" data-align="right">{t('fac.elchi.col.elchiPaid')}</th>
              <th scope="col" data-align="right">{t('fac.elchi.col.system')}</th>
              <th scope="col" data-align="right">{t('fac.elchi.col.diff')}</th>
              <th scope="col">{t('fac.elchi.col.sverka')}</th>
              <th scope="col" className={styles.wideCol}><span className={styles.visuallyHidden}>{t('fac.sverka.open')}</span></th>
            </tr>
          </thead>
          <tbody>
            {shown.map((entry) => {
              const row = numbers(entry);
              return (
                <tr key={entry.day} data-testid="fac-elchi-history-row" data-day={entry.day} data-tone={DANGER_CHIPS.has(dayChip(entry)) ? 'danger' : undefined}>
                  <td>
                    <span className={styles.cellStack}>
                      <span className={styles.cellMain}>
                        <span className={styles.wideOnly}>{shortDay(entry.day)}</span>
                        {/* Planshet: «Sverkani ochish» ustuni yo'q — kun o'zi havola (moliya-elchi-hisobi.planshet). */}
                        <Link className={`${styles.orderLink} ${styles.compactInline}`} to={`/finance?kun=${encodeURIComponent(entry.day)}`}>{shortDay(entry.day)}</Link>
                      </span>
                      <span className={styles.cellSub}>{sub(entry)}</span>
                    </span>
                  </td>
                  <td data-align="right">{row.orders}</td>
                  <td data-align="right" data-strong>{row.elchi == null ? <span className={styles.cellSub}>—</span> : money(row.elchi)}</td>
                  <td data-align="right">{money(row.system)}</td>
                  <td data-align="right">{row.diff == null ? <span className={styles.cellSub}>—</span> : <span className={row.diff ? styles.negative : undefined} style={{ fontWeight: row.diff ? 600 : undefined }}>{signedMoney(row.diff).replace(/^\+/, '')}</span>}</td>
                  <td>{chip(entry)}</td>
                  <td data-align="right" className={styles.wideCol}><Link className={styles.link} to={`/finance?kun=${encodeURIComponent(entry.day)}`}>{t('fac.sverka.open')}<ChevronRight aria-hidden /></Link></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  return (
    <section className={styles.card} aria-labelledby="fac-history-h" data-testid="fac-elchi-history-card">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="fac-history-h">{t('fac.elchi.history.title')}</h2>
          <span>{t('fac.elchi.history.sub')}</span>
        </div>
        {!phone && entries.length ? (
          <div className={styles.cardHeadEnd}>
            <button type="button" className={styles.link} disabled={actBusy} onClick={onAct} data-testid="fac-elchi-act">{t('fac.elchi.history.act')}<FileText aria-hidden /></button>
          </div>
        ) : null}
      </div>
      {body}
      {entries.length ? (
        <div className={styles.pagerRow} data-foot="history">
          {footer ? (
            <span className={styles.note} data-testid="fac-elchi-remitted">
              {remitted
                ? t('fac.elchi.history.since', { day: fullDay(footer.since.slice(0, 10)), count: footer.orders })
                : t('fac.elchi.history.sinceWindow', { day: fullDay(footer.since.slice(0, 10)), count: footer.orders })}
            </span>
          ) : <span />}
          <span className={styles.actions}>
            {phone ? <button type="button" className={styles.link} disabled={actBusy} onClick={onAct} data-testid="fac-elchi-act">{t('fac.elchi.history.act')}<FileText aria-hidden /></button> : null}
            {entries.length > visible
              ? <button type="button" className={styles.link} onClick={() => setVisible((value) => value + HISTORY_STEP)}>{t('fac.elchi.history.older')}<ChevronRight aria-hidden /></button>
              : <Link className={styles.link} to="/finance">{t('fac.elchi.history.older')}<ChevronRight aria-hidden /></Link>}
          </span>
        </div>
      ) : null}
    </section>
  );
}
