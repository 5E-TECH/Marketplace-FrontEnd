import { CalendarDays, ChevronDown, Info, ListFilter, RefreshCw, Search, SlidersHorizontal } from 'lucide-react';
import { useId, useState, type ReactNode } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { FraudErrorBlock } from '../../features/adminFraud/ui/FraudStates';
import { SellersSectionTabs } from '../../features/adminSellers/ui/SellersSectionTabs';
import { useAdminRatingsQuery } from '../../features/sellerRating/api/ratingApi';
import { dayOptions, ratingParams } from '../../features/sellerRating/lib/ratingRules';
import { RATING_LEVELS, RATING_SANCTION_FILTERS, RATING_SORTS, type RatingLevel, type RatingSort } from '../../features/sellerRating/model/ratingTypes';
import { LEVEL_VIEW } from '../../features/sellerRating/ui/ratingView';
import { rich } from '../../shared/i18n/richText';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatCsvDate } from '../../shared/lib/csv';
import { useDebouncedValue } from '../../shared/lib/useDebouncedValue';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { tashkentClock, tashkentDateTime } from '../../shared/lib/tashkentTime';
import { Dialog, DialogCancel } from '../../shared/ui/Dialog/Dialog';
import { Pager } from '../../shared/ui/Pager/Pager';
import { PillSelect, type PillOption } from '../../shared/ui/PillSelect/PillSelect';
import { FilterEmpty, sellerPath } from '../AdminSellersPage/components/SellersList';
import list from '../AdminSellersPage/AdminSellersPage.module.css';
import { RatingCards, RatingTable } from './components/RatingList';
import { ThresholdsDialog } from './components/ThresholdsDialog';
import styles from './AdminSellerRatingPage.module.css';

const PAGE_SIZE = 10;
/** Karta nuqtasi: me'yorda — yashil, past — qizil, hisoblanmagan — kulrang. */
const DOT: Record<RatingLevel, string | undefined> = { OK: undefined, LOW: 'danger', NOT_RATED: undefined };

/**
 * Admin «Sotuvchi sifat reytingi» (FE-58, SOT-8; admin-sifat-reytingi №188 — taxta chizilmagan, karkas-E: «Sotuvchilar»
 * bo'limidagi tab; «Sotuvchilar» №150 sahifasi naqshida). Tanlangan kun (sukut — oxirgi hisoblangani) reytinglari:
 * holat kartalari, qidiruv, kun, ta'sir va saralash, jadval yoki telefon kartalari. «Chegaralar» — firibgarlik
 * sozlamasining sifat kalitlari: admin ko'radi, superadmin o'zgartiradi. Server reyting bermasa (404) — ochiq matn.
 */
export default function AdminSellerRatingPage() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const tablet = useMediaQuery('(max-width: 1399.98px)');
  const role = useCurrentUserQuery().data?.role;
  const [params, setParams] = useSearchParams();
  const [openedAt] = useState(() => Date.now());
  const [limitsOpen, setLimitsOpen] = useState(false);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [phoneLimit, setPhoneLimit] = useState(PAGE_SIZE);
  const searchId = useId();

  const search = params.get('q') ?? '';
  const debounced = useDebouncedValue(search.trim(), 300);
  const { date, level, sanction, sort } = ratingParams(params);
  const pageSize = Number(params.get('qatorlar')) === 25 ? 25 : PAGE_SIZE;
  const page = Math.max(1, Number(params.get('sahifa')) || 1);

  const query = useAdminRatingsQuery({
    date,
    level,
    sanction,
    search: debounced || undefined,
    sort,
    page: phone ? 1 : page,
    limit: phone ? phoneLimit : pageSize,
  });
  const result = query.data;
  const data = result?.available ? result.data : null;
  const missing = result?.available === false;
  const rows = data?.items ?? [];
  const total = data?.total ?? 0;
  const counts = data?.counts ?? null;

  const update = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('sahifa' in patch)) {
      next.delete('sahifa');
      setPhoneLimit(PAGE_SIZE);
    }
    setParams(next, { replace: true });
  };
  const clearFilters = () => update({ q: null, tasir: null });

  const days = dayOptions(data?.latest ?? null, 30);
  const dayOptionsList: PillOption[] = days.length
    ? days.map((day, index) => ({ value: index === 0 ? '' : day, label: index === 0 ? t('srt.admin.dayLatest', { date: formatCsvDate(day) }) : formatCsvDate(day) }))
    : [{ value: '', label: t('srt.admin.dayNone') }];
  if (date && !days.includes(date)) dayOptionsList.push({ value: date, label: formatCsvDate(date) });
  const sanctionOptions: PillOption[] = [{ value: '', label: t('sel.filter.all') }, ...RATING_SANCTION_FILTERS.map((value) => ({ value, label: t(`srt.sanction.${value}`) }))];
  const sortOptions: PillOption[] = RATING_SORTS.map((value) => ({ value, label: t(`srt.sort.${value}`) }));
  const setSort = (next: RatingSort) => update({ saralash: next === 'level' ? null : next });
  const setDay = (value: string) => update({ kun: value && value !== data?.latest ? value : null });

  const filtered = Boolean(debounced || sanction);
  const dayText = data?.date ? formatCsvDate(data.date) : date ? formatCsvDate(date) : null;
  const title = level
    ? t('srt.admin.titleLevel', { level: t(LEVEL_VIEW[level].key), count: total })
    : t('srt.admin.titleAll', { count: total });
  const sub = [
    dayText ? t('srt.admin.subDay', { date: dayText }) : null,
    data ? t('srt.admin.subWindow', { days: data.rules.windowDays }) : null,
    debounced ? t('sel.table.subSearch', { query: debounced }) : null,
    t(`srt.sub.${sort}`),
  ].filter(Boolean).join(' · ');

  const refresh = (
    <span className={list.refresh} data-testid="ratings-computed">
      <RefreshCw aria-hidden />
      <span>
        {data?.computedAt
          ? rich(t('srt.admin.computed'), { time: <strong>{tashkentDateTime(data.computedAt)}</strong> })
          : rich(t('sel.refresh'), { time: <strong>{tashkentClock(query.dataUpdatedAt || openedAt)}</strong> })}
      </span>
    </span>
  );
  const limitsButton = (
    <button type="button" className={list.outlineButton} onClick={() => setLimitsOpen(true)} data-testid="rating-limits-open">
      <SlidersHorizontal aria-hidden />
      {t('srt.admin.limits')}
    </button>
  );

  const countCards = (
    <div className={styles.counts} role="group" aria-label={t('srt.admin.countAria')} data-testid="ratings-counts">
      <button type="button" className={list.countCard} aria-pressed={!level} onClick={() => update({ holat: null })} data-testid="ratings-count-ALL">
        <span className={list.countLabel}>{t('sel.count.all')}</span>
        <span className={list.countValue}>{counts ? counts.ALL : '—'}</span>
        <span className={list.countSub}>{t('srt.admin.countAllSub')}</span>
      </button>
      {RATING_LEVELS.map((value) => (
        <button key={value} type="button" className={list.countCard} aria-pressed={level === value} onClick={() => update({ holat: level === value ? null : value })} data-testid={`ratings-count-${value}`}>
          <span className={list.countLabel}>
            <span className={`${list.dot} ${value === 'NOT_RATED' ? styles.dotMuted : ''}`} data-tone={DOT[value]} aria-hidden />
            {t(LEVEL_VIEW[value].key)}
          </span>
          <span className={list.countValue}>{counts ? counts[value] : '—'}</span>
          <span className={list.countSub}>{t(`srt.admin.countSub.${value}`)}</span>
        </button>
      ))}
    </div>
  );

  const searchBox = (
    <span className={list.search}>
      <Search aria-hidden />
      <label htmlFor={searchId} className={list.visuallyHidden}>{t('sel.search.aria')}</label>
      <input id={searchId} type="search" value={search} placeholder={t(phone ? 'sel.search.phone' : 'sel.search')} onChange={(event) => update({ q: event.target.value || null })} data-testid="ratings-search" />
    </span>
  );
  const dayPill = <PillSelect label={t('srt.admin.day')} value={date && date !== data?.latest ? date : ''} onChange={setDay} options={dayOptionsList} icon={CalendarDays} disabled={!days.length} />;
  const sanctionPill = <PillSelect label={t('srt.col.sanction')} value={sanction ?? ''} onChange={(value) => update({ tasir: value || null })} options={sanctionOptions} onClear={sanction ? () => update({ tasir: null }) : undefined} clearLabel={t('srt.admin.sanctionClear')} />;

  const emptyNode = <FilterEmpty search={debounced} onClear={clearFilters} />;
  const body = (): ReactNode => {
    if (query.isError && !result) {
      return <FraudErrorBlock title={t('srt.admin.errorTitle')} text={t('srt.admin.errorText')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} testId="ratings-error" />;
    }
    if (!result) return <div className={list.loading} role="status" aria-label={t('sel.loading')}><span /><span /><span /></div>;
    if (missing) {
      return (
        <div className={styles.note} role="note" data-testid="ratings-missing">
          <Info aria-hidden />
          <div>
            <p>{t('srt.admin.missing')}</p>
            <p>{t('srt.admin.missingSub')}</p>
          </div>
        </div>
      );
    }
    if (data && !data.computedAt) {
      return (
        <div className={styles.note} role="note" data-testid="ratings-not-computed">
          <Info aria-hidden />
          <div>
            <p>{t('srt.admin.notComputed', { date: dayText ?? '—' })}</p>
            <p>{t('srt.admin.notComputedSub', { time: tashkentDateTime(data.nextCalcAt) })}</p>
          </div>
        </div>
      );
    }
    if (phone) {
      return (
        <>
          <RatingCards rows={rows} empty={emptyNode} />
          {rows.length && total > rows.length ? (
            <div className={list.more}>
              <button type="button" className={list.moreButton} onClick={() => setPhoneLimit((limit) => Math.min(100, limit + PAGE_SIZE))} disabled={query.isFetching} data-testid="ratings-more">
                <ChevronDown aria-hidden />
                {t('sel.more', { count: Math.min(PAGE_SIZE, total - rows.length) })}
              </button>
              <p>{t('sel.shown', { shown: rows.length, total })}</p>
            </div>
          ) : null}
        </>
      );
    }
    return (
      <>
        <RatingTable rows={rows} sort={sort} tablet={tablet} empty={emptyNode} onSort={setSort} onOpen={(row) => void navigate(sellerPath(row.affiliateId))} />
        {total ? (
          <Pager
            page={page}
            pageSize={pageSize}
            total={total}
            sizes={[10, 25]}
            onPage={(next) => update({ sahifa: next > 1 ? String(next) : null })}
            onPageSize={tablet ? undefined : (size) => update({ qatorlar: size === PAGE_SIZE ? null : String(size) })}
            totalLabel={t('srt.admin.pager', { total })}
          />
        ) : null}
      </>
    );
  };

  const footnote = data ? (
    <p className={list.footnote} data-testid="ratings-foot">
      {t('srt.admin.foot', {
        days: data.rules.windowDays,
        valid: data.rules.validPercent,
        confirm: data.rules.confirmPercent,
        sale: data.rules.salePercent,
        min: data.rules.minLeads,
        time: data.rules.calcTime,
      })}
    </p>
  ) : null;
  const filterCount = [sanction, date].filter(Boolean).length + (sort === 'level' ? 0 : 1);

  return (
    <div className={`${list.page} ${styles.page}`} data-layout={phone ? 'phone' : tablet ? 'tablet' : 'desktop'} data-testid="ratings-page">
      <div className={list.top}>
        <SellersSectionTabs current="rating" />
        {phone ? null : <span className={styles.topActions}>{limitsButton}</span>}
      </div>
      {phone ? <div className={list.phoneTop}>{refresh}{limitsButton}</div> : null}
      {missing ? null : countCards}
      {phone && !missing ? (
        <div className={list.phoneFilters} role="search" aria-label={t('sel.filters')}>
          {searchBox}
          <button type="button" className={list.filtersButton} aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)} data-testid="ratings-filters">
            <ListFilter aria-hidden />
            {t('sel.filters')}
            {filterCount ? <span className={list.filtersCount}>{filterCount}</span> : null}
          </button>
        </div>
      ) : null}
      <section className={list.panel} aria-labelledby="ratings-title" data-testid="ratings-panel">
        <div className={list.panelHead}>
          <div className={list.panelTitle}>
            <h2 id="ratings-title">{missing ? t('srt.admin.title') : title}</h2>
            {missing ? null : <p>{sub}</p>}
          </div>
          {phone || missing ? null : refresh}
        </div>
        {phone || missing ? null : (
          <div className={list.filters} role="search" aria-label={t('sel.filters')}>
            {searchBox}
            {dayPill}
            {sanctionPill}
            {tablet ? <PillSelect label={t('sel.filter.sort')} value={sort} onChange={(value) => setSort(value as RatingSort)} options={sortOptions} /> : null}
            {filtered ? <button type="button" className={list.ghostButton} onClick={clearFilters}>{t('sel.filter.clear')}</button> : null}
          </div>
        )}
        {body()}
        {phone ? null : footnote}
      </section>
      {phone ? footnote : null}
      <Dialog
        open={filtersOpen}
        onClose={() => setFiltersOpen(false)}
        title={t('sel.filters')}
        description={t('srt.admin.filtersSub')}
        icon={<ListFilter />}
        footer={(
          <>
            <DialogCancel onClick={() => update({ kun: null, tasir: null, saralash: null })}>{t('sel.filter.clearShort')}</DialogCancel>
            <button type="button" className={list.sheetPrimary} onClick={() => setFiltersOpen(false)}>{t('sel.filters.show', { count: total })}</button>
          </>
        )}
      >
        <SheetSelect label={t('srt.admin.day')} value={date && date !== data?.latest ? date : ''} options={dayOptionsList} onChange={setDay} />
        <SheetSelect label={t('srt.col.sanction')} value={sanction ?? ''} options={sanctionOptions} onChange={(value) => update({ tasir: value || null })} />
        <SheetSelect label={t('sel.filter.sort')} value={sort} options={sortOptions} onChange={(value) => setSort(value as RatingSort)} />
      </Dialog>
      <ThresholdsDialog open={limitsOpen} editable={role === 'SUPERADMIN'} rules={data?.rules ?? null} onClose={() => setLimitsOpen(false)} />
    </div>
  );
}

function SheetSelect({ label, value, options, onChange }: { label: string; value: string; options: readonly PillOption[]; onChange: (value: string) => void }) {
  const id = useId();
  return (
    <div className={list.sheetField}>
      <label htmlFor={id} className={list.sheetLabel}>{label}</label>
      <span className={list.sheetSelect}>
        <select id={id} value={value} onChange={(event) => onChange(event.target.value)}>
          {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
        </select>
        <ChevronDown aria-hidden />
      </span>
    </div>
  );
}
