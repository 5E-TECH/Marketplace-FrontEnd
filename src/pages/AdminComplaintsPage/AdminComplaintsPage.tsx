import { Calendar, CircleCheck, History, ListFilter, ShieldAlert, X } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { usePeopleQuery } from '../../features/adminFraud/api/fraudQueries';
import { periodLabel, periodRange, type FraudPeriod } from '../../features/adminFraud/lib/fraudTime';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { useComplaintCountQuery, useComplaintQuery, useComplaintsQuery } from '../../features/complaints/api/complaintsQueries';
import { COMPLAINT_TABS, type ComplaintQuery, type ComplaintTab } from '../../features/complaints/model/complaintTypes';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { Dialog, DialogCancel, DialogPrimary } from '../../shared/ui/Dialog/Dialog';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { PillSelect } from '../../shared/ui/PillSelect/PillSelect';
import { ComplaintList, ComplaintListSkeleton } from './components/ComplaintList';
import { ComplaintPanel } from './components/ComplaintPanel';
import { useComplaintParams } from './model/complaintParams';
import styles from './AdminComplaintsPage.module.css';

const LIST_LIMIT = 100;

type T = ReturnType<typeof useTranslation>['t'];

function periodOptions(now: number, t: T) {
  return (['7', '30', 'all'] as const).map((value) => {
    const range = periodRange(value, now);
    return { value, label: range ? periodLabel(range) : t('cmp.filter.periodAll') };
  });
}

const tabLabel = (tab: ComplaintTab, t: T) => (tab === 'ALL' ? t('cmp.tab.ALL') : t(`cmp.status.${tab}`));

/** Tab sonlari: har holat uchun `limit=1` so'rovi (backend `counts` bermaydi — taklif); «Hammasi» — yig'indi. */
function useTabCounts(base: Omit<ComplaintQuery, 'status'>, enabled: boolean): Record<ComplaintTab, number> | null {
  const fresh = useComplaintCountQuery({ ...base, status: 'NEW' }, enabled);
  const review = useComplaintCountQuery({ ...base, status: 'IN_REVIEW' }, enabled);
  const closed = useComplaintCountQuery({ ...base, status: 'CLOSED' }, enabled);
  if (fresh.data === undefined || review.data === undefined || closed.data === undefined) return null;
  return { NEW: fresh.data, IN_REVIEW: review.data, CLOSED: closed.data, ALL: fresh.data + review.data + closed.data };
}

/** Telefon: «Filtrlar» varag'i — sotuvchi va davr. */
function FilterSheet({ seller, period, sellers, now, onApply, onClose }: {
  seller: string;
  period: FraudPeriod;
  sellers: { value: string; label: string }[];
  now: number;
  onApply: (seller: string, period: FraudPeriod) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [nextSeller, setSeller] = useState(seller);
  const [nextPeriod, setPeriod] = useState<FraudPeriod>(period);
  return (
    <Dialog
      open
      title={t('cmp.filters')}
      icon={<ListFilter />}
      onClose={onClose}
      testId="complaint-filter-sheet"
      footer={(
        <>
          <DialogCancel onClick={() => { onApply('', 'all'); onClose(); }}>{t('cmp.filters.reset')}</DialogCancel>
          <DialogPrimary onClick={() => { onApply(nextSeller, nextPeriod); onClose(); }} shortcut={false}>{t('cmp.filters.done')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.sheetBody}>
        <PillSelect label={t('cmp.filter.seller')} value={nextSeller} onChange={setSeller} options={sellers} className={styles.pill} />
        <PillSelect label={t('cmp.filter.period')} value={nextPeriod} onChange={(value) => setPeriod(value as FraudPeriod)} options={periodOptions(now, t)} icon={Calendar} className={styles.pill} />
      </div>
    </Dialog>
  );
}

/** Telefon: shikoyat — alohida sahifa (`/admin/complaints/:id`), sarlavha «Shikoyat #15». */
function PhoneComplaint({ id, now }: { id: string; now: number }) {
  const { t } = useTranslation();
  const detail = useComplaintQuery(id).data;
  usePageTitle(detail ? t('cmp.panel.title', { id: detail.id }) : null);
  return (
    <div className={styles.page} data-layout="phone">
      <ComplaintPanel id={id} layout="phone" now={now} />
    </div>
  );
}

/**
 * «Mijoz shikoyatlari» (FE-47; backend `/admin/complaints`, taxta chizilmagan — firibgarlik markazi namunasida):
 * holat tablari va sonlari, sotuvchi va davr filtrlari, ro'yxat + shikoyat kartasi (mijoz aytgani, lid va buyurtma,
 * qaror: ko'rib chiqishga olish, chora yoki «Chorasiz» va izoh bilan yopish). Desktopda ro'yxat va karta bitta oq
 * kartada, planshetda ketma-ket, telefonda ro'yxat — shikoyat alohida sahifada.
 */
export default function AdminComplaintsPage() {
  const { complaintId: routeId } = useParams();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const now = useMinuteNow();
  if (phone && routeId) return <PhoneComplaint id={routeId} now={now} />;
  return <ComplaintsBoard routeId={routeId ?? null} phone={phone} now={now} />;
}

function ComplaintsBoard({ routeId, phone, now }: { routeId: string | null; phone: boolean; now: number }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const { status, seller, period, id, update } = useComplaintParams();
  const range = useMemo(() => periodRange(period, now), [period, now]);
  usePageTitle(t('cmp.page.title'));
  usePageBack(routeId ? 'none' : null);

  const base: Omit<ComplaintQuery, 'status'> = { affiliateId: seller || undefined, from: range?.from, to: range?.to };
  const listQuery = useComplaintsQuery({ ...base, status: status === 'ALL' ? undefined : status, page: 1, limit: LIST_LIMIT });
  const counts = useTabCounts(base, true);
  const people = usePeopleQuery('AFFILIATE');
  const [filtersOpen, setFiltersOpen] = useState(false);
  const data = listQuery.data;
  const items = useMemo(() => data?.items ?? [], [data]);

  const sellerOptions = useMemo(() => {
    const known = new Map((people.data ?? []).map((person) => [person.id, person.name]));
    // Ro'yxatdagi sotuvchilar ham tanlovda (100 tadan keyingi sotuvchi ham ko'rinsin).
    for (const item of items) if (item.affiliateId && !known.has(item.affiliateId)) known.set(item.affiliateId, item.affiliateName ?? `#${item.affiliateId}`);
    if (seller && !known.has(seller)) known.set(seller, `#${seller}`);
    return [{ value: '', label: t('cmp.filter.all') }, ...[...known].map(([value, label]) => ({ value, label }))];
  }, [people.data, items, seller, t]);
  const sellerName = sellerOptions.find((option) => option.value === seller)?.label ?? seller;

  const selectedId = phone ? null : id ?? routeId ?? items[0]?.id ?? null;
  const select = (next: string) => {
    if (routeId) void navigate({ pathname: '/admin/complaints', search: window.location.search }, { replace: true });
    update({ id: next });
  };
  const hrefOf = (next: string) => (phone
    ? `/admin/complaints/${encodeURIComponent(next)}`
    : `/admin/complaints?${new URLSearchParams({ ...Object.fromEntries(new URLSearchParams(window.location.search)), id: next }).toString()}`);
  const activeFilters = (seller ? 1 : 0) + (period !== 'all' ? 1 : 0);
  const periodText = range ? periodLabel(range) : t('cmp.filter.periodAll');

  const statusTabs = (
    <div role="tablist" aria-label={t('cmp.states')} className={styles.stateTabs}>
      {COMPLAINT_TABS.map((key) => (
        <button
          key={key}
          type="button"
          role="tab"
          aria-selected={key === status}
          className={styles.stateTab}
          onClick={() => update({ status: key, id: null })}
          data-testid={`complaint-tab-${key}`}
        >
          {tabLabel(key, t)}
          {counts && !listQuery.isError ? <span className={styles.count}>{counts[key]}</span> : null}
        </button>
      ))}
    </div>
  );
  const desktopFilters = (
    <div className={styles.filters}>
      <PillSelect label={t('cmp.filter.seller')} value={seller} onChange={(value) => update({ seller: value || null, id: null })} options={sellerOptions} onClear={() => update({ seller: null, id: null })} clearLabel={t('cmp.filter.clearSeller')} className={styles.pill} />
      <PillSelect
        label={t('cmp.filter.period')}
        value={period === 'all' ? '' : period}
        onChange={(value) => update({ period: value || 'all', id: null })}
        options={periodOptions(now, t).map((option) => (option.value === 'all' ? { ...option, value: '' } : option))}
        icon={Calendar}
        onClear={() => update({ period: 'all', id: null })}
        clearLabel={t('cmp.filter.clearPeriod')}
        className={styles.pill}
      />
    </div>
  );

  let board;
  if (listQuery.isPending) {
    board = (
      <>
        <FraudSpinner>{t('cmp.loading')}</FraudSpinner>
        <div className={styles.board} data-phone={phone || undefined}>
          <ComplaintListSkeleton tab={status} />
        </div>
      </>
    );
  } else if (listQuery.isError) {
    board = (
      <section className={ui.card} aria-labelledby="complaint-list-error" data-testid="complaint-list-error">
        <div className={ui.cardTitle}><h2 id="complaint-list-error">{t('cmp.error.list.heading')}</h2></div>
        <FraudErrorBlock title={t('cmp.error.list.title')} text={t('cmp.error.list.text')} error={listQuery.error} onRetry={() => void listQuery.refetch()} retrying={listQuery.isFetching} />
      </section>
    );
  } else if (!items.length && !selectedId) {
    const newEmpty = status === 'NEW' && !activeFilters;
    board = (
      <section className={`${ui.card} ${styles.emptyCard}`} data-testid="complaint-empty">
        <div className={ui.empty}>
          <span className={ui.emptyIcon} aria-hidden><CircleCheck /></span>
          <h3>{newEmpty ? t('cmp.empty.NEW.title') : t('cmp.empty.other.title')}</h3>
          <p>{newEmpty ? t('cmp.empty.NEW.text') : t('cmp.empty.other.text')}</p>
          {newEmpty ? (
            <button type="button" className={ui.btn} onClick={() => update({ status: 'CLOSED' })}><History aria-hidden />{t('cmp.empty.NEW.action')}</button>
          ) : (
            <button type="button" className={ui.btn} onClick={() => update({ seller: null, period: 'all', status: 'ALL', id: null })}>{t('cmp.empty.other.action')}</button>
          )}
        </div>
      </section>
    );
  } else {
    board = (
      <div className={styles.board} data-phone={phone || undefined}>
        {items.length || !phone ? (
          <ComplaintList
            items={items}
            tab={status}
            selectedId={selectedId}
            phone={phone}
            now={now}
            total={counts?.[status] ?? data?.total ?? items.length}
            more={(data?.total ?? 0) > items.length}
            onSelect={select}
            hrefOf={hrefOf}
          />
        ) : null}
        {!phone && selectedId ? <ComplaintPanel key={selectedId} id={selectedId} layout="desktop" now={now} onAct={() => { if (!id) update({ id: selectedId }); }} /> : null}
      </div>
    );
  }

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined} data-testid="complaints-page">
      <div className={styles.top}>
        <p className={styles.lead}>{t('cmp.page.sub')}</p>
        <Link to="/admin/fraud" className={`${ui.btn} ${styles.fraudLink}`}><ShieldAlert aria-hidden />{t('cmp.page.fraud')}</Link>
      </div>
      {phone ? (
        <div className={styles.phoneTop}>
          {statusTabs}
          <div className={styles.phoneFilters}>
            <button type="button" className={styles.filterButton} aria-haspopup="dialog" aria-expanded={filtersOpen} onClick={() => setFiltersOpen(true)}>
              <ListFilter aria-hidden />
              {t('cmp.filters')}
              {activeFilters ? <span className={styles.filterCount}>{activeFilters}</span> : null}
            </button>
          </div>
          {activeFilters ? (
            <div className={styles.chips}>
              {seller ? (
                <span className={styles.chip}>
                  {sellerName}
                  <button type="button" aria-label={t('cmp.filter.removeSeller')} onClick={() => update({ seller: null })}><X aria-hidden /></button>
                </span>
              ) : null}
              {period !== 'all' ? (
                <span className={styles.chip}>
                  {periodText}
                  <button type="button" aria-label={t('cmp.filter.removePeriod')} onClick={() => update({ period: 'all' })}><X aria-hidden /></button>
                </span>
              ) : null}
            </div>
          ) : null}
        </div>
      ) : (
        <div className={styles.toolbar}>
          {statusTabs}
          {desktopFilters}
        </div>
      )}
      {board}
      {filtersOpen ? (
        <FilterSheet
          seller={seller}
          period={period}
          sellers={sellerOptions}
          now={now}
          onApply={(nextSeller, nextPeriod) => update({ seller: nextSeller || null, period: nextPeriod, id: null })}
          onClose={() => setFiltersOpen(false)}
        />
      ) : null}
    </div>
  );
}
