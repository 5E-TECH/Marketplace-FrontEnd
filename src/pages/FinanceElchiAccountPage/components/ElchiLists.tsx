import { CalendarDays, ChevronDown, ChevronRight, FileText, Info, Search } from 'lucide-react';
import { useState } from 'react';
import { Link } from 'react-router-dom';
import { useElchiParcelsQuery } from '../../../features/financeAccounts/api/accountsQueries';
import { money, moneyOrDash, signedMoney } from '../../../features/financeAccounts/lib/ledgerView';
import type { AgeBucketKey, ElchiAwaiting, ElchiParcel, ElchiParcelsQuery } from '../../../features/financeAccounts/model/accountTypes';
import { Pairs, SkeletonRows } from '../../../features/financeAccounts/ui/parts';
import { accountStyles as styles } from '../../../features/financeAccounts/ui/helpers';
import { dayChip, fullDay, shortDay, weekday } from '../../../features/financeReconciliation/lib/reconView';
import type { DayEntry } from '../../../features/financeReconciliation/model/reconciliationTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { Badge, type BadgeTone } from '../../../shared/ui/Badge/Badge';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { Pager } from '../../../shared/ui/Pager/Pager';
import { TONE_ICON } from '../../../shared/ui/StatusBadge/statusConfig';

const PAGE = 10;
/** Backend sahifa chegarasi: tabdagi posilkalar shundan oshmasa — bitta so'rovda hammasi (mahsulot va kun filtri ekranda). */
const FULL = 100;
type ParcelTab = 'ALL' | AgeBucketKey;
const TABS: readonly ParcelTab[] = ['ALL', 'D0_2', 'D3_7', 'D8_PLUS'];

/** «13.01, 10:12» */
const moment = (iso: string) => `${shortDay(tashkentDate(Date.parse(iso)))}, ${tashkentClock(Date.parse(iso))}`;

interface ParcelsProps {
  awaiting: ElchiAwaiting | null;
  phone: boolean;
  /** Pilot boshi: Elchi'da pul yo'q (holatlar «Bo‘sh»). */
  empty: boolean;
}

/**
 * Elchi'dan puli kelmagan posilkalar (backend `elchi-account/parcels`, eskisi tepada): yosh guruhi tablari (3 kundan
 * oshgani — kechikkan), buyurtma/trek aniq qidiruvi; mahsulot va yakunlangan kun filtri — tabdagi posilkalar bitta
 * sahifaga sig'sa (≤ 100) ekranda, aks holda o'chiq (server bu filtrlarni bermaydi). Telefonda kartalar va «Yana 10 ta».
 */
export function ParcelsCard({ awaiting, phone, empty }: ParcelsProps) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<ParcelTab>('ALL');
  const [search, setSearch] = useState('');
  const [product, setProduct] = useState('');
  const [finishedOn, setFinishedOn] = useState('');
  const [page, setPage] = useState(1);
  const [phoneLimit, setPhoneLimit] = useState(PAGE);
  const debounced = useDebouncedValue(search.trim(), 300);
  const countOf = (value: ParcelTab) => (value === 'ALL' ? awaiting?.count ?? null : awaiting?.buckets.find((row) => row.bucket === value)?.count ?? null);
  const tabCount = countOf(tab);
  const complete = tabCount !== null && tabCount <= FULL;
  const size = phone ? phoneLimit : PAGE;
  const query: ElchiParcelsQuery = {
    bucket: tab === 'ALL' ? undefined : tab,
    search: debounced || undefined,
    page: complete ? 1 : phone ? 1 : page,
    limit: complete ? FULL : size,
  };
  const served = useElchiParcelsQuery(query, awaiting !== null);
  const all = served.data?.items ?? null;
  const filtered = all && complete ? all.filter((row) => (!product || row.productName === product) && (!finishedOn || row.finishedOn === finishedOn)) : all;
  const total = complete ? filtered?.length ?? 0 : served.data?.total ?? 0;
  const items = filtered ? (complete ? filtered.slice(phone ? 0 : (page - 1) * PAGE, phone ? phoneLimit : page * PAGE) : filtered) : null;
  const products = complete && all ? [...new Set(all.map((row) => row.productName).filter((name): name is string => Boolean(name)))].sort() : [];
  const days = complete && all ? [...new Set(all.map((row) => row.finishedOn))].sort().reverse() : [];

  const reset = () => { setPage(1); setPhoneLimit(PAGE); };
  const pick = (next: ParcelTab) => { setTab(next); reset(); };

  let body;
  if (empty && !awaiting?.count) {
    body = (
      <div className={styles.empty} data-testid="fac-elchi-parcels-empty">
        <h3>{t('fac.elchi.parcels.emptyTitle')}</h3>
        <p>{t('fac.elchi.parcels.emptyText')}</p>
      </div>
    );
  } else if (served.isError && !served.data) {
    body = <LoadError variant="row" title={t('fac.error.title')} error={served.error} onRetry={() => void served.refetch()} />;
  } else if (!items) {
    body = <SkeletonRows rows={5} label={t('fac.loading.parcels')} />;
  } else if (!items.length) {
    body = <p className={styles.note} role="status">{t('fac.elchi.parcels.none')}</p>;
  } else if (phone) {
    body = (
      <ul className={styles.mobileList} data-testid="fac-elchi-parcels">
        {items.map((row) => (
          <li key={row.orderId} data-testid="fac-elchi-parcel">
            <Link className={styles.mobileItem} data-tone={row.lateDays !== null ? 'danger' : undefined} to={trailLink(row)}>
              <span className={styles.mobileItemHead}>
                <strong>{numberOf(row)}</strong>
                <span><ParcelState row={row} /><ChevronRight aria-hidden className={styles.mobileChevron} /></span>
              </span>
              <span className={styles.mobileMeta}>{parcelSub(row, t)}</span>
              <span className={styles.mobileMeta}>{t('fac.elchi.parcels.finished', { at: moment(row.finishedAt), days: t('fac.elchi.days', { count: row.ageDays }) })}</span>
              <Pairs columns={3} items={[
                { label: t('fac.elchi.col.collected'), value: moneyOrDash(row.systemCollected) },
                { label: t('fac.elchi.col.feeOnly'), value: moneyOrDash(row.systemElchiFee) },
                { label: t('fac.elchi.col.expected'), value: money(row.remaining), sub: row.paidAmount ? t('fac.elchi.parcels.paidOf', { paid: money(row.paidAmount), expected: money(row.expectedAmount) }) : null },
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
            {items.map((row) => (
              <tr key={row.orderId} data-tone={row.lateDays !== null ? 'danger' : undefined} data-testid="fac-elchi-parcel">
                <td>
                  <span className={styles.cellStack}>
                    <Link className={styles.orderLink} to={trailLink(row)}>{numberOf(row)}</Link>
                    <span className={styles.cellSub}>{parcelSub(row, t)}</span>
                  </span>
                </td>
                <td><span className={styles.cellStack}><span className={styles.cellMain}>{moment(row.finishedAt)}</span><span className={styles.cellSub}>{t('fac.elchi.days', { count: row.ageDays })}</span></span></td>
                <td data-align="right" className={styles.wideCol}>{moneyOrDash(row.systemCollected)}</td>
                <td data-align="right">{moneyOrDash(row.systemElchiFee)}</td>
                <td data-align="right" data-strong>
                  <span className={styles.cellStack} data-align="right">
                    <span>{money(row.remaining)}</span>
                    {row.paidAmount ? <span className={styles.cellSub}>{t('fac.elchi.parcels.paidOf', { paid: money(row.paidAmount), expected: money(row.expectedAmount) })}</span> : null}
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

  const filtersOff = !complete;
  return (
    <section className={styles.card} aria-labelledby="fac-parcels-h" data-testid="fac-elchi-parcels-card">
      <div className={styles.cardHead}>
        <div className={styles.cardTitle}>
          <h2 id="fac-parcels-h">{t('fac.elchi.parcels.title')}</h2>
          <span>{phone ? t('fac.elchi.parcels.subPhone') : t('fac.elchi.parcels.sub')}</span>
        </div>
      </div>
      {empty && !awaiting?.count ? null : (
        <>
          <div className={styles.tabs} role="tablist" aria-label={t('fac.elchi.parcels.tabs')}>
            {TABS.map((value) => (
              <button key={value} type="button" role="tab" aria-selected={tab === value} className={styles.pill} onClick={() => pick(value)} data-testid={`fac-elchi-tab-${value}`}>
                {t(`fac.elchi.tab.${value}`)}
                {countOf(value) !== null ? <span className={styles.count}>{countOf(value)}</span> : null}
              </button>
            ))}
          </div>
          <div className={styles.filters}>
            <label className={styles.search} style={{ flex: '1 1 220px', maxWidth: phone ? undefined : 280 }}>
              <Search aria-hidden />
              <span className={styles.visuallyHidden}>{t('fac.elchi.parcels.searchLabel')}</span>
              <input type="search" value={search} maxLength={64} placeholder={t('fac.elchi.parcels.search')} onChange={(event) => { setSearch(event.target.value); reset(); }} data-testid="fac-elchi-search" />
            </label>
            <div className={styles.selectRow}>
            <label className={styles.select} title={filtersOff ? t('fac.elchi.parcels.filtersOff') : undefined}>
              <span>{t('fac.elchi.parcels.product')}</span>
              <select value={product} disabled={filtersOff} style={fitWidth(product || t('fac.elchi.parcels.allProducts'))} onChange={(event) => { setProduct(event.target.value); reset(); }} data-testid="fac-elchi-product">
                <option value="">{t('fac.elchi.parcels.allProducts')}</option>
                {products.map((name) => <option key={name} value={name}>{name}</option>)}
              </select>
              <ChevronDown aria-hidden className={styles.selectChevron} />
            </label>
            <label className={styles.select} title={filtersOff ? t('fac.elchi.parcels.filtersOff') : undefined}>
              <CalendarDays aria-hidden />
              <span>{t('fac.elchi.parcels.finishedOn')}</span>
              <select value={finishedOn} disabled={filtersOff} style={fitWidth(finishedOn ? fullDay(finishedOn) : t('fac.elchi.parcels.allDays'))} onChange={(event) => { setFinishedOn(event.target.value); reset(); }} data-testid="fac-elchi-day">
                <option value="">{t('fac.elchi.parcels.allDays')}</option>
                {days.map((day) => <option key={day} value={day}>{fullDay(day)}</option>)}
              </select>
              <ChevronDown aria-hidden className={styles.selectChevron} />
            </label>
            </div>
          </div>
        </>
      )}
      {body}
      {items && total > 0 && phone && total > items.length ? (
        <div className={styles.more}>
          <button type="button" className={styles.button} disabled={served.isFetching || phoneLimit >= FULL} onClick={() => setPhoneLimit((value) => Math.min(FULL, value + PAGE))} data-testid="fac-elchi-more">
            <ChevronDown aria-hidden />
            {t('fac.elchi.parcels.more', { count: Math.min(PAGE, total - items.length) })}
          </button>
          <p className={styles.note}>{t('fac.elchi.parcels.shown', { shown: items.length, total })}</p>
        </div>
      ) : null}
      {items && !phone && total > 0 ? (
        <Pager page={page} pageSize={PAGE} total={total} onPage={setPage} totalLabel={t('fac.elchi.parcels.range', { total })} />
      ) : null}
      {filtersOff && awaiting?.count ? <p className={styles.noteIcon} data-testid="fac-elchi-filters-off"><Info aria-hidden /><span>{t('fac.elchi.parcels.filtersOff')}</span></p> : null}
      {empty && !awaiting?.count ? null : <p className={styles.noteIcon}><Info aria-hidden /><span>{t('fac.elchi.parcels.note')}</span></p>}
    </section>
  );
}

/** Tanlangan qiymat kengligi (dizayn: «Mahsulot: Barchasi ˅» — eng uzun variantga cho'zilmaydi). */
const fitWidth = (label: string) => ({ width: `calc(${label.length}ch + 4px)` });

const numberOf = (row: ElchiParcel) => row.orderNumber ?? leadNumber(row.orderId);
const trailLink = (row: ElchiParcel) => `/finance/accounts?bolim=izi&buyurtma=${encodeURIComponent(numberOf(row))}`;

type Translate = ReturnType<typeof useTranslation>['t'];

function parcelSub(row: ElchiParcel, t: Translate): string {
  const parts = [row.productName ?? t('fac.elchi.parcels.noProduct')];
  if (row.deliveryMode) parts.push(t(row.deliveryMode === 'DOOR' ? 'fac.trail.point.door' : 'fac.trail.point.center'));
  if (row.state === 'NOT_REPORTED') parts.push(t('fac.elchi.parcels.notIncluded'));
  return parts.join(' · ');
}

function ParcelState({ row }: { row: ElchiParcel }) {
  const { t } = useTranslation();
  if (row.lateDays !== null) return <Badge tone="danger" icon={TONE_ICON.danger}>{t('fac.elchi.parcels.late', { days: t('fac.elchi.days', { count: row.lateDays }) })}</Badge>;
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
