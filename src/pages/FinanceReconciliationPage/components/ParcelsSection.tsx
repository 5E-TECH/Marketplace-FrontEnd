import { App } from 'antd';
import { ChevronDown, ChevronUp, Scale, Search } from 'lucide-react';
import { Fragment, useEffect, useId, useMemo, useState, type ReactNode } from 'react';
import {
  useAwaitingItemPages,
  useAwaitingItemsQuery,
  useReconciliationItemPages,
  useReconciliationItemsQuery,
  useResolveItemMutation,
} from '../../../features/financeReconciliation/api/reconciliationQueries';
import {
  allOpenLate,
  canResolveItem,
  feeDiffers,
  itemCollected,
  itemExpected,
  itemFee,
  ITEMS_PAGE,
  itemSverka,
  itemTransfer,
  kilograms,
  lateCoversOpen,
  money,
  moneyOrDash,
  shortDay,
  tariffExtra,
  type ItemSverka,
} from '../../../features/financeReconciliation/lib/reconView';
import type { DayEntry, ItemFilter, RemittanceItem, TariffNote } from '../../../features/financeReconciliation/model/reconciliationTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock, tashkentDate } from '../../../shared/lib/tashkentTime';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { Pager } from '../../../shared/ui/Pager/Pager';
import styles from '../FinanceReconciliationPage.module.css';
import { itemDescription, orderLabel } from './reconFormat';
import { Facts, ItemResult, ResolutionLine, ResolveForm } from './reconParts';

const LIMIT = ITEMS_PAGE;
type Tab = ItemFilter | 'ALL';

interface ParcelsSectionProps {
  entry: DayEntry;
  phone: boolean;
  canAct: boolean;
  me: { id: string; name: string } | undefined;
  tariff: TariffNote | null | undefined;
  /** Sahifadagi posilkalar — kun paneli o'tkazma vaqtini shulardan oladi (kun `transferAt` i `null` bo'lsa). */
  onItems: (items: RemittanceItem[]) => void;
}

/**
 * «Posilkalar» (moliya-sverka №3, TC1–TC2): holat tablari, qidiruv, jadval (telefonda kartalar), farq qatori qizil;
 * qator bosilsa «Nima farq qildi» va izoh formasi ochiladi. Kutilayotgan kunda — tizim kutgan summalar (`/awaiting/items`).
 */
export function ParcelsSection({ entry, phone, canAct, me, tariff, onItems }: ParcelsSectionProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const searchId = useId();
  const awaiting = entry.kind === 'awaiting';
  const day = entry.kind === 'remittance' ? entry.data : null;
  // Hamma ochiq posilka kechikkan kunda — «Kechikkan» tabi ochiq (holatlar №5); aralash kunda — «Hammasi»: farq qatori
  // tepada va ochiq turadi (TC1–TC2).
  const [tab, setTab] = useState<Tab>(day && allOpenLate(day) ? 'LATE' : 'ALL');
  const [search, setSearch] = useState('');
  const query = useDebouncedValue(search.trim(), 300);
  const [page, setPage] = useState(1);
  // `undefined` — foydalanuvchi hali tanlamagan: farqli kunda birinchi farq qatori ochiq turadi (dizayn: «Nima farq
  // qildi» va izoh formasi ko'rinadi).
  const [expanded, setExpanded] = useState<string | null | undefined>(undefined);
  const [serverError, setServerError] = useState<string | null>(null);
  const resolve = useResolveItemMutation();

  // Kompyuter — sahifalar (Pager); telefon — «Yana 10 ta posilka» keyingi sahifani qo'shadi: `limit` doim 10
  // (backend `@Max(100)` — 100 dan ortiq posilkali kunda ham 400 bo'lmaydi).
  const filter = { day: entry.day, search: query || undefined };
  const state = tab === 'ALL' ? undefined : tab;
  const items = useReconciliationItemsQuery({ ...filter, page, limit: LIMIT, state }, !awaiting && !phone);
  const waiting = useAwaitingItemsQuery({ ...filter, page, limit: LIMIT }, awaiting && !phone);
  const itemPages = useReconciliationItemPages({ ...filter, state }, !awaiting && phone);
  const awaitingPages = useAwaitingItemPages(filter, awaiting && phone);
  const paged = awaiting ? awaitingPages : itemPages;
  const pagedData = useMemo(() => {
    const pages = paged.data?.pages;
    return pages ? { items: pages.flatMap((one) => one.items), total: pages.at(-1)?.total ?? 0 } : undefined;
  }, [paged.data]);
  const single = awaiting ? waiting : items;
  const current = phone
    ? { data: pagedData, isFetching: paged.isFetching, isError: paged.isError, error: paged.error, refetch: paged.refetch }
    : single;
  const rows = current.data?.items ?? [];
  const total = current.data?.total ?? 0;

  useEffect(() => {
    if (current.data) onItems(current.data.items);
  }, [current.data, onItems]);

  const openId = expanded === undefined ? (canAct ? rows.find((item) => itemSverka(item) === 'diff')?.id ?? null : null) : expanded;

  const changeTab = (next: Tab) => {
    setTab(next);
    setPage(1);
  };

  const tabs: Array<{ key: Tab; label: string; count: number }> = [];
  if (awaiting) {
    tabs.push({ key: 'ALL', label: t('frc.items.all'), count: entry.data.orders }, { key: 'PENDING', label: t('frc.state.PENDING'), count: entry.data.orders });
  } else if (day) {
    tabs.push({ key: 'ALL', label: t('frc.items.all'), count: day.orders });
    if (day.diffCount + day.resolvedCount > 0) {
      tabs.push({ key: 'DIFF', label: t('frc.state.DIFF'), count: day.diffCount }, { key: 'RESOLVED', label: t('frc.state.RESOLVED'), count: day.resolvedCount });
    }
    if ((day.lateCount ?? 0) > 0) tabs.push({ key: 'LATE', label: t('frc.state.LATE'), count: day.lateCount ?? 0 });
    // «Qisman» va «Kutilmoqda» faqat «Kechikkan» ularning hammasini qamrasa yashiriladi (holatlar №5:
    // partialCount + pendingCount === lateCount); aralash kunda kechikmagan qisman/kutilayotganlar o'z tabida.
    if (!lateCoversOpen(day)) {
      if ((day.partialCount ?? 0) > 0) tabs.push({ key: 'PARTIAL', label: t('frc.state.PARTIAL_TAB'), count: day.partialCount ?? 0 });
      if (day.pendingCount > 0) tabs.push({ key: 'PENDING', label: t('frc.state.PENDING'), count: day.pendingCount });
    }
    tabs.push({ key: 'MATCHED', label: t('frc.state.MATCHED'), count: day.matchedCount });
  }

  const submit = (item: RemittanceItem, comment: string) => {
    setServerError(null);
    resolve.mutate({ id: item.id, comment }, {
      onSuccess: () => {
        setExpanded(null);
        notification.success({
          title: t('frc.toast.resolved'),
          description: t('frc.toast.resolvedDay', { order: orderLabel(item), day: shortDay(entry.day) }),
          placement: phone ? 'top' : 'bottomRight',
          duration: 5,
        });
      },
      onError: (error) => {
        const message = getApiErrorMessage(error);
        setServerError(message);
        notification.error({ title: t('frc.toast.failed'), description: message, placement: phone ? 'top' : 'bottomRight' });
      },
    });
  };

  const toggle = (id: string) => {
    setServerError(null);
    setExpanded(openId === id ? null : id);
  };

  const lateMax = rows.reduce((max, item) => Math.max(max, item.lateDays ?? 0), 0);
  const describe = (item: RemittanceItem) => {
    const extra = awaiting && item.finishedAt ? tashkentClock(Date.parse(item.finishedAt))
      : (item.lateDays ?? 0) > 0 && item.finishedAt ? shortDay(tashkentDate(Date.parse(item.finishedAt))) : null;
    return itemDescription(item, (key: TranslationKey) => t(key), extra);
  };
  const footNote = awaiting ? t('frc.items.footAwaiting', { count: total })
    : tab === 'LATE' ? t('frc.items.footLate', { count: total, days: lateMax }) : null;

  const tabList = (
    <div className={styles.tabs} role="tablist" aria-label={t('frc.items.tabs')}>
      {tabs.map((item) => (
        <button key={item.key} type="button" role="tab" className={styles.pill} aria-selected={tab === item.key} onClick={() => changeTab(item.key)}>
          {item.label}<span className={styles.count}>{item.count}</span>
        </button>
      ))}
    </div>
  );
  const searchBox = (
    <div className={styles.search}>
      <Search aria-hidden />
      <input
        id={searchId}
        type="search"
        value={search}
        aria-label={t('frc.items.searchAria')}
        placeholder={t('frc.items.search')}
        onChange={(event) => {
          setSearch(event.target.value);
          setPage(1);
        }}
      />
    </div>
  );
  const emptyText = query ? t('frc.items.notFound', { query }) : t('frc.items.empty');

  const detail = (item: RemittanceItem, id: string) => (
    <>
      <Why item={item} tariff={tariff} />
      {canAct && canResolveItem(item) ? (
        <ResolveForm
          label={t('frc.form.aria', { order: orderLabel(item) })}
          pending={resolve.isPending}
          serverError={serverError}
          phone={phone}
          onCancel={() => toggle(id)}
          onSubmit={(comment) => submit(item, comment)}
        />
      ) : null}
    </>
  );

  if (phone) {
    const more = Math.min(LIMIT, total - rows.length);
    return (
      <section className={styles.items} aria-labelledby="frc-items-h" aria-busy={current.isFetching || undefined}>
        <div className={styles.phoneHead}>
          <div>
            <h2 id="frc-items-h">{t('frc.items.title')}</h2>
            <p>{awaiting ? t('frc.items.subPhoneAwaiting') : t('frc.items.subPhone')}</p>
          </div>
          {searchBox}
          {tabList}
        </div>
        {current.isError && !current.data ? (
          <div className={styles.phoneFoot}><LoadError variant="row" error={current.error} onRetry={() => void current.refetch()} /></div>
        ) : !current.data ? (
          <Skeleton phone />
        ) : rows.length === 0 ? (
          <p className={styles.empty}>{emptyText}</p>
        ) : (
          <ul className={styles.cards} aria-label={t('frc.items.table')}>
            {rows.map((item) => {
              const kind = awaiting ? 'pending' : itemSverka(item);
              const expandable = !awaiting && (kind === 'diff' || kind === 'partial');
              const open = expandable && openId === item.id;
              const regionId = `frc-item-${item.id}-m`;
              const text = describe(item);
              const body = (
                <span className={styles.cardBody}>
                  <span className={styles.cardTop}>
                    <span className={styles.cardNumber}>{orderLabel(item)}</span>
                    <span className={styles.cardState}>
                      <ItemResult item={item} kind={kind} awaiting={awaiting} phone />
                      {expandable ? open ? <ChevronUp aria-hidden /> : <ChevronDown aria-hidden /> : null}
                    </span>
                  </span>
                  <span className={styles.cardSub}>{[text.product, text.detail].filter(Boolean).join(' · ')}</span>
                  <AmountGrid item={item} kind={kind} awaiting={awaiting} />
                </span>
              );
              const tone = kind === 'diff' || kind === 'late' ? 'danger' : undefined;
              return (
                <li key={item.id}>
                  {expandable ? (
                    <button type="button" className={styles.cardRow} data-tone={tone} aria-expanded={open} aria-controls={regionId} aria-label={t(open ? 'frc.items.collapse' : 'frc.items.expand', { order: orderLabel(item) })} onClick={() => toggle(item.id)}>
                      {body}
                    </button>
                  ) : (
                    <div className={styles.cardRow} data-tone={tone}>{body}</div>
                  )}
                  {open ? (
                    <div id={regionId} className={styles.cardDetail} role="region" aria-label={t('frc.form.aria', { order: orderLabel(item) })}>{detail(item, item.id)}</div>
                  ) : null}
                  {item.resolution ? <ResolutionLine resolution={item.resolution} me={me} className={styles.cardResolution} /> : null}
                </li>
              );
            })}
          </ul>
        )}
        {current.data && total > 0 ? (
          <div className={styles.moreBox}>
            {more > 0 ? (
              <button type="button" className={`${styles.button} ${styles.wide}`} onClick={() => void paged.fetchNextPage()} disabled={current.isFetching}>
                <ChevronDown aria-hidden />{t('frc.items.more', { count: more })}
              </button>
            ) : null}
            <p role="status">{footNote && more <= 0 ? footNote : t('frc.items.shown', { shown: rows.length, total })}</p>
          </div>
        ) : null}
      </section>
    );
  }

  const columns = 7;
  return (
    <section className={styles.items} aria-labelledby="frc-items-h" aria-busy={current.isFetching || undefined}>
      <div className={styles.itemsHead}>
        <h2 id="frc-items-h">{t('frc.items.title')} <span>{awaiting ? t('frc.items.subAwaiting') : t('frc.items.sub')}</span></h2>
        {searchBox}
      </div>
      {tabList}
      <div className={styles.scroll}>
        <table className={`${styles.table} ${styles.parcels}`}>
          <caption className={styles.visuallyHidden}>{t('frc.items.table')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('frc.items.order')}</th>
              <th scope="col" className={styles.right}>{t('frc.totals.collected')}</th>
              <th scope="col" className={`${styles.right} ${styles.colWide}`}>{t('frc.totals.fee')}</th>
              <th scope="col" className={`${styles.right} ${styles.colWide}`}>{t('frc.totals.refusal')}</th>
              <th scope="col" className={`${styles.right} ${styles.colNarrow}`}>{t('frc.totals.feeRefusal')}</th>
              <th scope="col" className={styles.right}>{t('frc.totals.transfer')}</th>
              <th scope="col" className={styles.resultCol}>{t('frc.items.result')}</th>
            </tr>
          </thead>
          <tbody>
            {current.isError && !current.data ? (
              <tr><td colSpan={columns} className={styles.detailCell}><LoadError variant="row" error={current.error} onRetry={() => void current.refetch()} /></td></tr>
            ) : !current.data ? (
              <SkeletonRows columns={columns} />
            ) : rows.length === 0 ? (
              <tr><td colSpan={columns} className={styles.empty}>{emptyText}</td></tr>
            ) : rows.map((item) => {
              const kind = awaiting ? 'pending' : itemSverka(item);
              const expandable = !awaiting && (kind === 'diff' || kind === 'partial');
              const open = expandable && openId === item.id;
              const detailId = `frc-item-${item.id}`;
              const text = describe(item);
              const number = orderLabel(item);
              const tone = kind === 'diff' || kind === 'late' ? 'danger' : undefined;
              const refused = item.kind === 'REFUSED';
              return (
                <Fragment key={item.id}>
                  <tr data-tone={tone}>
                    <td>
                      <span className={styles.stack}>
                        <span className={styles.orderLine}>
                          {expandable ? (
                            <button type="button" className={styles.orderButton} aria-expanded={open} aria-controls={detailId} aria-label={t(open ? 'frc.items.collapse' : 'frc.items.expand', { order: number })} onClick={() => toggle(item.id)}>{number}</button>
                          ) : <span className={styles.orderText}>{number}</span>}
                          {text.product ? <span className={styles.productInline}> · <span className={styles.product}>{text.product}</span></span> : null}
                        </span>
                        <span className={styles.stackSub}>
                          {text.product ? <span className={styles.productSub}>{text.product}{text.detail ? ' · ' : ''}</span> : null}
                          {text.detail}
                        </span>
                      </span>
                    </td>
                    <td className={styles.right}>{moneyOrDash(itemCollected(item))}</td>
                    <td className={`${styles.right} ${styles.colWide}`}>{refused ? '—' : <Fee item={item} kind={kind} />}</td>
                    <td className={`${styles.right} ${styles.colWide}`}>{refused && item.refusalFee !== null ? money(item.refusalFee) : '—'}</td>
                    <td className={`${styles.right} ${styles.colNarrow}`}>{refused ? (item.refusalFee === null ? '—' : t('frc.items.rad', { amount: money(item.refusalFee) })) : <Fee item={item} kind={kind} />}</td>
                    <td className={`${styles.right} ${styles.strong}`}><Transfer item={item} kind={kind} awaiting={awaiting} /></td>
                    <td><ItemResult item={item} kind={kind} awaiting={awaiting} /></td>
                  </tr>
                  {open ? (
                    <tr id={detailId}>
                      <td colSpan={columns} className={styles.detailCell}><div className={styles.detail}>{detail(item, item.id)}</div></td>
                    </tr>
                  ) : null}
                  {item.resolution ? (
                    <tr>
                      <td colSpan={columns} className={styles.resolvedCell}><ResolutionLine resolution={item.resolution} me={me} /></td>
                    </tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {current.data && total > 0 ? (
        footNote && total <= LIMIT ? <p className={styles.foot}>{footNote}</p> : (
          <div className={styles.pagerWrap}>
            <Pager page={page} pageSize={LIMIT} total={total} onPage={setPage} totalLabel={t('frc.items.totalLabel', { total })} />
          </div>
        )
      ) : null}
    </section>
  );
}

/** Elchi haqi: tizimdagidan farq qilsa — «tizimda 40 000»; ochiq farqda qizil, hal qilinganda oddiy (holatlar №6). */
function Fee({ item, kind }: { item: RemittanceItem; kind: ItemSverka }) {
  const { t } = useTranslation();
  if (item.elchiFee === null) return <>{moneyOrDash(itemFee(item))}</>;
  if (!feeDiffers(item)) return <>{money(item.elchiFee)}</>;
  return (
    <span className={styles.stackEnd}>
      <span className={kind === 'diff' ? styles.dangerText : styles.stackMain}>{money(item.elchiFee)}</span>
      <span className={styles.stackSub}>{t('frc.items.system', { amount: money(item.systemElchiFee ?? 0) })}</span>
    </span>
  );
}

/** O'tkazma: farqda — qizil va «tizimda …», qisman / kutilmoqda / kechikkan — «kutilgan …». */
function Transfer({ item, kind, awaiting }: { item: RemittanceItem; kind: ItemSverka; awaiting: boolean }) {
  const { t } = useTranslation();
  const expected = itemExpected(item);
  if (awaiting) return <>{expected === null ? '—' : money(expected)}</>;
  const value = itemTransfer(item) ?? 0;
  if (kind === 'diff' && item.matchState !== 'PARTIAL') {
    return (
      <span className={styles.stackEnd}>
        <span className={styles.dangerText}>{money(value)}</span>
        {expected === null ? null : <span className={styles.stackSub}>{t('frc.items.system', { amount: money(expected) })}</span>}
      </span>
    );
  }
  if (kind === 'resolved' && expected !== null && expected !== value) {
    return (
      <span className={styles.stackEnd}>
        <span className={styles.stackMain}>{money(value)}</span>
        <span className={styles.stackSub}>{t('frc.items.system', { amount: money(expected) })}</span>
      </span>
    );
  }
  if ((kind === 'partial' || kind === 'pending' || kind === 'late') && expected !== null) {
    return (
      <span className={styles.stackEnd}>
        <span className={styles.stackMain}>{money(value)}</span>
        <span className={styles.stackSub}>{t('frc.items.expected', { amount: money(expected) })}</span>
      </span>
    );
  }
  return <>{money(value)}</>;
}

/** Telefon kartasidagi summalar: yig'ilgan, Elchi haqi (rad etilganda — rad to'lovi), o'tkazma. */
function AmountGrid({ item, kind, awaiting }: { item: RemittanceItem; kind: ItemSverka; awaiting: boolean }) {
  const { t } = useTranslation();
  const refused = item.kind === 'REFUSED';
  const expected = itemExpected(item);
  const transfer = awaiting ? expected : itemTransfer(item) ?? 0;
  const diffRow = kind === 'diff' && item.matchState !== 'PARTIAL';
  const cell = (label: string, value: ReactNode, sub?: string | null, red = false) => (
    <span key={label}>
      <span className={styles.gridLabel}>{label}</span>
      <span className={styles.gridValue}>
        {red ? <span className={styles.dangerText}>{value}</span> : value}
        {sub ? <small>{sub}</small> : null}
      </span>
    </span>
  );
  return (
    <span className={styles.grid} data-cols="3">
      {cell(t('frc.totals.collected'), moneyOrDash(itemCollected(item)))}
      {refused
        ? cell(t('frc.totals.refusal'), item.refusalFee === null ? '—' : money(item.refusalFee))
        : cell(t('frc.totals.fee'), moneyOrDash(itemFee(item)), feeDiffers(item) ? t('frc.items.system', { amount: money(item.systemElchiFee ?? 0) }) : null, feeDiffers(item) && kind === 'diff')}
      {cell(
        t('frc.totals.transfer'),
        transfer === null ? '—' : money(transfer),
        awaiting || expected === null ? null : diffRow || (kind === 'resolved' && expected !== transfer) ? t('frc.items.system', { amount: money(expected) }) : kind === 'partial' || kind === 'pending' || kind === 'late' ? t('frc.items.expected', { amount: money(expected) }) : null,
        diffRow,
      )}
    </span>
  );
}

/** «Nima farq qildi»: Elchi haqi (tarif va og'irlik bilan), yig'ilgan, rad to'lovi; boshqa holda — o'tkazma. */
function Why({ item, tariff }: { item: RemittanceItem; tariff: TariffNote | null | undefined }) {
  const { t } = useTranslation();
  const som = (value: number) => `${money(value)}\u00a0${t('frc.som')}`;
  const rows: Array<{ label: string; value: ReactNode }> = [];
  let sentence: string | null = null;
  if (feeDiffers(item) && item.elchiFee !== null && item.systemElchiFee !== null && item.systemElchiFee !== undefined) {
    const extra = item.elchiFee - item.systemElchiFee;
    rows.push({ label: t('frc.why.feeSystem'), value: som(item.systemElchiFee) });
    rows.push({ label: t('frc.why.feeElchi'), value: extra > 0 ? t('frc.why.feeExtra', { base: money(item.systemElchiFee), extra: money(extra) }) : som(item.elchiFee) });
    if (item.weightGrams !== null && item.weightGrams !== undefined) {
      rows.push({ label: t('frc.why.weight'), value: t('frc.why.kg', { value: kilograms(item.weightGrams) }) });
      const base = item.deliveryMode === 'DOOR' ? tariff?.door : item.deliveryMode === 'CENTER' ? tariff?.center : null;
      const over = tariff ? tariffExtra(tariff, item.weightGrams) : null;
      if (tariff && base !== null && base !== undefined && over !== null && tariff.baseWeightGrams !== null && tariff.perExtraKg !== null) {
        sentence = t('frc.why.tariff', {
          mode: t(item.deliveryMode === 'DOOR' ? 'frc.items.door' : 'frc.items.center'),
          base: money(base),
          weight: kilograms(tariff.baseWeightGrams),
          perKg: money(tariff.perExtraKg),
          kg: kilograms(item.weightGrams),
          verdict: over === 0 ? t('frc.why.noExtra') : t('frc.why.extra', { amount: money(over) }),
        });
      }
    }
  }
  if (item.systemCollected !== undefined && item.systemCollected !== null && item.collectedFromCustomer !== null && item.systemCollected !== item.collectedFromCustomer) {
    rows.push({ label: t('frc.why.collectedSystem'), value: som(item.systemCollected) }, { label: t('frc.why.collectedElchi'), value: som(item.collectedFromCustomer) });
  }
  if (item.kind === 'REFUSED' && item.systemRefusalFee !== undefined && item.systemRefusalFee !== null && item.refusalFee !== null && item.systemRefusalFee !== item.refusalFee) {
    rows.push({ label: t('frc.why.refusalSystem'), value: som(item.systemRefusalFee) }, { label: t('frc.why.refusalElchi'), value: som(item.refusalFee) });
  }
  if (!rows.length) {
    const expected = itemExpected(item);
    const transfer = itemTransfer(item);
    rows.push(
      { label: t('frc.why.transferSystem'), value: expected === null ? '—' : som(expected) },
      { label: t('frc.why.transferElchi'), value: transfer === null ? '—' : som(transfer) },
    );
  }
  return (
    <div className={styles.why}>
      <p className={styles.whyTitle}><Scale aria-hidden />{t('frc.why.title')}</p>
      <Facts rows={rows} />
      {sentence ? <p className={styles.whyNote}>{sentence}</p> : null}
    </div>
  );
}

function SkeletonRows({ columns }: { columns: number }) {
  const { t } = useTranslation();
  return (
    <>
      {[0, 1, 2].map((row) => (
        <tr key={row} aria-hidden={row > 0 || undefined}>
          {Array.from({ length: columns }, (_, index) => (
            <td key={index} className={index === 2 || index === 3 ? styles.colWide : index === 4 ? styles.colNarrow : undefined}>
              {row === 0 && index === 0 ? <span className={styles.visuallyHidden}>{t('frc.items.loading')}</span> : null}
              <span className={styles.skeleton} />
            </td>
          ))}
        </tr>
      ))}
    </>
  );
}

function Skeleton({ phone }: { phone: boolean }) {
  const { t } = useTranslation();
  return (
    <div className={styles.skeletonBlock} role="status" aria-label={t('frc.items.loading')} data-phone={phone || undefined}>
      <span className={styles.skeleton} style={{ width: '60%' }} />
      <span className={styles.skeleton} style={{ width: '85%' }} />
      <span className={styles.skeleton} style={{ width: '70%' }} />
    </div>
  );
}
