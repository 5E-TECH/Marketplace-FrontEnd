import { Drawer } from 'antd';
import { RefreshCw } from 'lucide-react';
import { useMemo, useState, type ReactNode } from 'react';
import { Navigate, useSearchParams } from 'react-router-dom';
import { useQueueLeadsQuery, useQueueOperatorsQuery, useRedListQuery } from '../../features/supervisor/api/supervisorQueries';
import { filterQueueView, isFreeOperator, splitQueue } from '../../features/supervisor/lib/queueView';
import { QUEUE_TABS, type QueueLead, type QueueOperator, type QueueTab } from '../../features/supervisor/model/supervisorTypes';
import { fromQueueLead } from '../../features/supervisor/model/transferView';
import { QueueTransferDialog } from '../../features/supervisor/ui/transfer/QueueTransferDialog';
import { QueueSectionTabs } from '../../features/leadDistribution/ui/QueueSectionTabs';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { leadNumber } from '../../shared/lib/leadNumber';
import { tashkentClock, tashkentDate } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { useNow } from '../../shared/lib/useNow';
import { LoadError } from '../../shared/ui/LoadError/LoadError';
import { usePageBack, usePageStatus, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { Pager } from '../../shared/ui/Pager/Pager';
import { PillSelect, type PillOption } from '../../shared/ui/PillSelect/PillSelect';
import { statusKey } from '../../shared/ui/StatusBadge/statusConfig';
import { GrowthBanner } from './components/GrowthBanner';
import { LeadDetail } from './components/LeadDetail';
import { OldestLead } from './components/OldestLead';
import { QueueCards } from './components/QueueCards';
import { QueueSummary } from './components/QueueSummary';
import { BookedTable, QueueTable, ScheduledTable, TableMessage } from './components/QueueTables';
import { useFreshLeads, useQueueGrowth } from './model/liveChanges';
import styles from './SupervisorQueuePage.module.css';

const SCHEDULED_PAGE = 10;
const LONG_PAGE = 50;
const QUEUE_STATUSES = ['CALLBACK', 'NEW'] as const;

const parseTab = (value: string | null): QueueTab => ((QUEUE_TABS as readonly string[]).includes(value ?? '') ? value as QueueTab : 'queue');

/** Mahsulot filtri variantlari — navbat, bron va rejalashtirilganlardagi mahsulotlar (nom bo'yicha). */
function productOptions(items: readonly QueueLead[] | undefined): Array<{ id: string; name: string }> {
  const seen = new Map<string, string>();
  for (const lead of items ?? []) if (lead.productId && !seen.has(lead.productId)) seen.set(lead.productId, lead.productName || lead.productId);
  return [...seen].map(([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name));
}

/**
 * «Navbat» (FE-11, nazoratchi-navbat): navbat hajmi va tartibi, eng eski yangi lid va qizil ro'yxat izohi, uch tab —
 * Navbatda / Bronda / Rejalashtirilgan (bugun), mahsulot, holat va operator filtrlari. Har 5 soniyada yangilanadi
 * (TC1: yangi lid 5 s ichida — «+N · 14:37» va qator ajratiladi). Lidni qo'lda berib bo'lmaydi — navbat tartibini
 * backend belgilaydi. Lid tafsiloti (`?lead=`) — desktop va planshetda o'ngdan panel, telefonda alohida sahifa;
 * «Operatorga o‘tkazish» — nazoratchi o'tkazish oynasi (FE-21); qizil ro'yxat — alohida sahifa (/supervisor/red-list).
 */
export default function SupervisorQueuePage() {
  const { t } = useTranslation();
  const now = useNow();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const tablet = useMediaQuery('(max-width: 1023.98px)') && !phone;
  const [params, setParams] = useSearchParams();
  const [transferLead, setTransferLead] = useState<QueueLead | null>(null);
  const leadsQuery = useQueueLeadsQuery();
  const operatorsQuery = useQueueOperatorsQuery();
  const redQuery = useRedListQuery();

  const items = leadsQuery.data?.items;
  const today = tashkentDate(now);
  const full = useMemo(() => (items ? splitQueue(items, today) : null), [items, today]);
  const operators = operatorsQuery.data ?? null;
  const operatorMap = useMemo(() => new Map<string, QueueOperator>((operators ?? []).map((item) => [item.operatorId, item])), [operators]);
  const bookedCount = useMemo(() => {
    const counts = new Map<string, number>();
    for (const lead of full?.booked ?? []) if (lead.operatorId) counts.set(lead.operatorId, (counts.get(lead.operatorId) ?? 0) + 1);
    return counts;
  }, [full]);
  const products = useMemo(() => productOptions(items), [items]);
  const queueIds = useMemo(() => full?.queue.map((lead) => lead.id) ?? null, [full]);
  const { isFresh, delta } = useFreshLeads(queueIds, now);
  const growth = useQueueGrowth(full ? full.queue.length : null, now);

  const tab = parseTab(params.get('tab'));
  const productId = params.get('product') ?? '';
  const statusParam = params.get('status') ?? '';
  const status = (QUEUE_STATUSES as readonly string[]).includes(statusParam) ? statusParam : '';
  const operatorId = params.get('operator') ?? '';
  const page = Math.max(1, Number(params.get('page')) || 1);

  const leadId = params.get('lead');
  const updatedAt = leadsQuery.dataUpdatedAt ? tashkentClock(leadsQuery.dataUpdatedAt) : null;
  // Planshetda yuqori qator tor — «Real vaqtda yangilanadi · 14:37» mazmun tepasida (nazoratchi-navbat.planshet);
  // telefondagi lid sahifasida holat qatori yo'q.
  const hideStatus = tablet || (phone && Boolean(leadId));
  usePageStatus(hideStatus ? null : t('nq.live'), hideStatus ? null : updatedAt);

  const update = (patch: Record<string, string | undefined>) => {
    const next = new URLSearchParams(window.location.search);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    if (!('page' in patch)) next.delete('page');
    setParams(next, { replace: true });
  };
  const keepPage = params.get('page') ?? undefined;
  const openLead = (id: string) => update({ lead: id, page: keepPage });
  const closeLead = () => update({ lead: undefined, page: keepPage });

  // Telefonda lid tafsiloti — alohida sahifa: yuqori qatorda «‹ Navbat» va lid raqami.
  const backParams = new URLSearchParams(params);
  backParams.delete('lead');
  const backQuery = backParams.toString();
  usePageBack(phone && leadId ? { path: `/supervisor${backQuery ? `?${backQuery}` : ''}`, label: t('nq.d.back') } : null);
  usePageTitle(phone && leadId ? leadNumber(leadId) : null);

  // ── Filtrlar: mahsulot uchala tab soniga ta'sir qiladi; holat — navbatga, operator — bron va rejalashtirilganga ──
  const view = full ? filterQueueView(full, productId || null) : null;
  const productName = products.find((item) => item.id === productId)?.name ?? productId;
  const all = t('nq.filter.all');
  const productPills: PillOption[] = [{ value: '', label: all }, ...products.map((item) => ({ value: item.id, label: item.name }))];
  if (productId && !products.some((item) => item.id === productId)) productPills.push({ value: productId, label: productName });
  const statusPills: PillOption[] = [{ value: '', label: all }, ...QUEUE_STATUSES.map((code) => ({ value: code, label: t(statusKey('lead', code)) }))];
  const operatorPills: PillOption[] = [{ value: '', label: all }, ...(operators ?? []).map((item) => ({ value: item.operatorId, label: item.name }))];

  const queueRows = (view?.queue ?? []).filter((lead) => !status || lead.status === status);
  const bookedRows = (view?.booked ?? []).filter((lead) => !operatorId || lead.operatorId === operatorId);
  const scheduledRows = (view?.scheduled ?? []).filter((lead) => !operatorId || lead.operatorId === operatorId);
  const rows = tab === 'queue' ? queueRows : tab === 'booked' ? bookedRows : scheduledRows;
  const pageSize = tab === 'scheduled' ? SCHEDULED_PAGE : LONG_PAGE;
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const current = Math.min(page, pages);
  // Telefonda sahifalash yo'q — «Yana N ta» keyingi qismni qo'shadi (`page` — nechta qism ko'rsatilgan).
  const pageRows = phone ? rows.slice(0, current * pageSize) : rows.slice((current - 1) * pageSize, current * pageSize);

  const loading = leadsQuery.isPending;
  const failed = leadsQuery.isError && !leadsQuery.data;
  const filtered = Boolean(productId || (tab === 'queue' ? status : operatorId));
  const resetFilters = () => update({ product: undefined, status: undefined, operator: undefined });

  // ── Bo'sh holatlar ──
  let message: ReactNode = null;
  if (failed) {
    message = <LoadError variant="row" error={leadsQuery.error} onRetry={() => void leadsQuery.refetch()} title={t('nq.error')} />;
  } else if (!loading && !rows.length) {
    const reset = <button type="button" className={styles.secondarySmall} onClick={resetFilters}>{t('nq.empty.reset')}</button>;
    if (filtered && productId && !(tab === 'queue' ? status : operatorId)) {
      message = <TableMessage title={t('nq.empty.product')} text={t('nq.empty.productText', { product: productName })} action={reset} />;
    } else if (filtered) {
      message = <TableMessage title={t('nq.empty.filtered')} text={t('nq.empty.filteredText')} action={reset} />;
    } else if (tab === 'queue') {
      const action = <button type="button" className={styles.secondarySmall} onClick={() => update({ tab: 'booked' })}>{t('nq.empty.queueLink')}</button>;
      message = <TableMessage title={t('nq.empty.queue')} text={t('nq.empty.queueText')} action={action} />;
    } else {
      message = <TableMessage title={t(`nq.empty.${tab}`)} text={t(`nq.empty.${tab}Text`)} />;
    }
  }

  const counts = { queue: view?.queue.length, booked: view?.booked.length, scheduled: view?.scheduled.length };
  const bookedOps = new Set((view?.booked ?? []).map((lead) => lead.operatorId).filter(Boolean)).size;
  const heading = tab === 'queue'
    ? { title: t('nq.order.queue'), text: t('nq.order.queueText') }
    : tab === 'booked'
      ? { title: t('nq.order.booked', { count: view?.booked.length ?? 0, operators: bookedOps }), text: t('nq.order.bookedText') }
      : { title: t(phone ? 'nq.order.scheduledShort' : 'nq.order.scheduled', { count: view?.scheduled.length ?? 0 }), text: t('nq.order.scheduledText') };

  const filterParts = [productId ? productName : null, tab === 'queue' && status ? t(statusKey('lead', status as (typeof QUEUE_STATUSES)[number])) : null].filter(Boolean);
  const caption = loading ? t('nq.caption.loading') : failed ? t('nq.caption.error') : tab === 'queue'
    ? (message && filtered ? t('nq.caption.empty') : filterParts.length ? t('nq.caption.queueFiltered', { filters: filterParts.join(', ') }) : t('nq.caption.queue'))
    : t(`nq.caption.${tab}`);
  const firstFiltered = tab === 'queue' && filtered && queueRows.length ? queueRows[0] : null;
  const tableProps = { now, caption, loading, message, onOpenLead: openLead, operators: operatorMap };
  const footKey = tab === 'queue' && phone ? 'nq.foot.queuePhone' as const : `nq.foot.${tab}` as const;

  const detailLead = leadId && full ? [...full.queue, ...full.booked, ...full.scheduled].find((lead) => lead.id === leadId) ?? null : null;
  const detail = leadId ? (
    <LeadDetail
      key={leadId}
      id={leadId}
      lead={detailLead}
      queueSize={full?.queue.length ?? 0}
      operators={operatorMap}
      now={now}
      onClose={closeLead}
      onTransfer={setTransferLead}
      page={phone}
    />
  ) : null;
  const overlays = (
    <>
      {transferLead ? (
        <QueueTransferDialog
          key={transferLead.id}
          lead={fromQueueLead(transferLead, now)}
          queueSize={full?.queue.length ?? redQuery.data?.queueSize ?? null}
          onClose={() => setTransferLead(null)}
        />
      ) : null}
    </>
  );

  // Eski havola (`?red=1` — M1 dagi qizil ro'yxat oynasi) — endi alohida sahifa.
  if (params.get('red') === '1') return <Navigate to="/supervisor/red-list" replace />;

  if (phone && detail) {
    return (
      <div className={styles.page}>
        {detail}
        {overlays}
      </div>
    );
  }

  const noFree = operators !== null && !operators.some(isFreeOperator);
  const pager = !phone && rows.length > pageSize ? (
    <div className={styles.pagerRow}>
      <Pager
        page={current}
        pageSize={pageSize}
        total={rows.length}
        totalLabel={t(tab === 'scheduled' ? 'nq.pagerTotal' : 'nq.pagerLeads', { total: rows.length })}
        onPage={(next) => update({ page: next > 1 ? String(next) : undefined })}
      />
    </div>
  ) : null;

  return (
    <div className={styles.page}>
      {/* «Navbat | Taqsimot» (FE-56, karkas-E: taqsimot rejimlari — Navbat ichidagi yorliq). */}
      <QueueSectionTabs current="queue" />
      {tablet && updatedAt ? (
        <p className={styles.liveLine} role="status"><RefreshCw aria-hidden />{t('nq.live')} · <strong>{updatedAt}</strong></p>
      ) : null}
      {growth && noFree && full ? (
        <GrowthBanner
          growth={growth}
          size={full.queue.length}
          operators={operators ?? []}
          redTotal={redQuery.data ? redQuery.data.items.length : null}
          now={now}
        />
      ) : null}
      <div className={styles.top}>
        <QueueSummary view={full} operators={operators} now={now} failed={failed} delta={delta} isFresh={isFresh} phone={phone} />
        <OldestLead queue={full?.queue ?? null} redTotal={redQuery.data ? redQuery.data.items.length : null} now={now} onOpenLead={openLead} />
      </div>

      <section className={`${styles.card} ${styles.order}`} aria-labelledby="nq-order">
        <div className={styles.orderHead}>
          <h2 id="nq-order">{heading.title}</h2>
          <p>{heading.text}</p>
        </div>
        <div className={styles.toolbar}>
          <div className={styles.tabs} role="tablist" aria-label={t('nq.tabs')}>
            {QUEUE_TABS.map((key) => (
              <button key={key} type="button" role="tab" className={styles.tab} aria-selected={tab === key} onClick={() => update({ tab: key === 'queue' ? undefined : key, status: undefined, operator: undefined })}>
                {t(`nq.tab.${key}`)}
                {counts[key] !== undefined ? <span className={styles.count}>{counts[key]}</span> : null}
              </button>
            ))}
          </div>
          <div className={styles.filters} role="search" aria-label={t('nq.filters')}>
            <PillSelect
              className={styles.pill}
              label={t('nq.filter.product')}
              value={productId}
              options={productPills}
              onChange={(value) => update({ product: value || undefined })}
              onClear={() => update({ product: undefined })}
              clearLabel={t('nq.filter.clear', { name: t('nq.filter.product') })}
            />
            {tab === 'queue' ? (
              <PillSelect className={styles.pill} label={t('nq.filter.status')} value={status} options={statusPills} onChange={(value) => update({ status: value || undefined })} />
            ) : (
              <PillSelect className={styles.pill} label={t('nq.filter.operator')} value={operatorId} options={operatorPills} onChange={(value) => update({ operator: value || undefined })} />
            )}
          </div>
        </div>

        {phone ? (
          <QueueCards
            tab={tab}
            rows={pageRows}
            total={rows.length}
            operators={operatorMap}
            bookedCount={bookedCount}
            now={now}
            loading={loading}
            message={message}
            isFresh={isFresh}
            onOpenLead={openLead}
            onMore={() => update({ page: String(current + 1) })}
          />
        ) : (
          <>
            {tab === 'queue' ? <QueueTable {...tableProps} rows={pageRows} isFresh={isFresh} compact={tablet} /> : null}
            {tab === 'booked' ? <BookedTable {...tableProps} rows={pageRows} bookedCount={bookedCount} compact={tablet} /> : null}
            {tab === 'scheduled' ? <ScheduledTable {...tableProps} rows={pageRows} compact={tablet} /> : null}
          </>
        )}

        {loading ? <p className={styles.loading} role="status"><span aria-hidden />{t('nq.loading')}</p> : null}
        {pager}
        <p className={styles.cardFoot}>
          {firstFiltered ? t('nq.foot.filtered', { id: leadNumber(firstFiltered.id), position: firstFiltered.queuePosition ?? 0 }) : t(footKey)}
        </p>
      </section>

      {!phone && detail ? (
        <Drawer
          open
          onClose={closeLead}
          size="min(480px, 100vw)"
          closable={false}
          rootClassName={styles.drawer}
          aria-label={t('nq.leadDetails', { id: leadNumber(leadId ?? '') })}
        >
          {detail}
        </Drawer>
      ) : null}
      {overlays}
    </div>
  );
}
