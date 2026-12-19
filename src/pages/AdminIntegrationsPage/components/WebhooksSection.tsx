import { Drawer } from 'antd';
import { Braces, ChevronLeft, ChevronRight, Search, Webhook, X } from 'lucide-react';
import { useMemo, type ReactNode } from 'react';
import { useWebhookPages, useWebhookQuery, useWebhooksQuery } from '../../../features/adminIntegrations/api/integrationQueries';
import { isRefreshEvent, orderIdFromSearch, PAGE_SIZE, prettyPayload, webhookKey, webhookResult, webhookTransition } from '../../../features/adminIntegrations/lib/integrationView';
import type { ElchiWebhook, WebhookCounts, WebhookResult } from '../../../features/adminIntegrations/model/integrationTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortTime } from '../../../shared/lib/dayTime';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { CopyButton } from '../../../shared/ui/CopyButton/CopyButton';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import styles from '../AdminIntegrationsPage.module.css';
import { rawStatus, webhookSubtitle, webhookTitle } from './labels';
import { CardHead, ElchiChip, EmptyBlock, OrderLink, ResultBadge, RowsSkeleton, WebhookOutcome, type T } from './parts';

export interface WebhookFilters {
  /** «Posilka:» maydoni — «L-1166» yoki «1166». */
  parcel: string;
  result: WebhookResult | '';
  page: number;
}

export interface OpenWebhook {
  eventId: string;
  rowId: string | null;
}

interface WebhooksSectionProps {
  phone: boolean;
  now: number;
  filters: WebhookFilters;
  onFilters: (patch: Partial<WebhookFilters>) => void;
  onOpen: (row: ElchiWebhook) => void;
}

const statusLabel = (t: T, status: string) => t(`status.order.${status}` as TranslationKey);

/** «hodisa 14:31» · «hodisa shu payt» (bir daqiqa ichida) · «Admin so‘rovi». */
function eventLine(row: ElchiWebhook, t: T, now: number): string {
  if (isRefreshEvent(row.eventId)) return t('itg.hook.adminRefreshShort');
  if (!row.occurredAt) return '';
  const lag = Math.abs(Date.parse(row.processedAt) - Date.parse(row.occurredAt));
  return lag < 60_000 ? t('itg.hook.eventNow') : t('itg.hook.eventAt', { time: shortTime(row.occurredAt, now) });
}

const CHIPS: ReadonlyArray<{ value: WebhookResult | ''; key: TranslationKey; count?: keyof WebhookCounts; proposed?: boolean }> = [
  { value: '', key: 'itg.chip.all' },
  { value: 'APPLIED', key: 'itg.chip.applied' },
  { value: 'DUPLICATE', key: 'itg.chip.duplicate', count: 'DUPLICATE', proposed: true },
  { value: 'REJECTED', key: 'itg.chip.rejected', count: 'REJECTED' },
  { value: 'UNKNOWN_PARCEL', key: 'itg.chip.unknown', count: 'UNKNOWN_PARCEL', proposed: true },
];

/**
 * «Webhook jurnali» (№161): natija chiplari, «Posilka:» qidiruvi (backend `orderId` parametri — TC2), jadval
 * (telefonda kartalar), «Oldingi / Keyingi». Qator bosilsa — tana oynasi (telefonda alohida sahifa).
 */
export function WebhooksSection({ phone, now, filters, onFilters, onOpen }: WebhooksSectionProps) {
  const { t } = useTranslation();
  const parcel = useDebouncedValue(filters.parcel, 300);
  const orderId = orderIdFromSearch(parcel) ?? undefined;
  const invalid = Boolean(parcel.trim()) && !orderId;
  const base = { orderId, result: filters.result || undefined };
  const query = useWebhooksQuery({ ...base, page: filters.page, limit: PAGE_SIZE }, !phone && !invalid);
  const pages = useWebhookPages(base, phone && !invalid);
  const last = phone ? pages.data?.pages[pages.data.pages.length - 1] : query.data;
  const rows = useMemo(() => (phone ? pages.data?.pages.flatMap((item) => item.items) ?? [] : query.data?.items ?? []), [phone, pages.data, query.data]);
  const counts = last?.counts ?? null;
  const unsupported = last?.unsupported ?? false;
  const total = last?.total ?? 0;
  const failed = phone ? pages.isError && !pages.data : query.isError && !query.data;
  const loading = !invalid && (phone ? pages.isPending : query.isPending);

  const chips = CHIPS.filter((chip) => !chip.proposed || (counts && chip.count && counts[chip.count] !== undefined) || filters.result === chip.value);
  const parcelPill = (
    <div className={styles.textPill}>
      <label htmlFor="itg-hook-parcel">{t('itg.hook.parcel')}</label>
      <input
        id="itg-hook-parcel"
        type="search"
        inputMode="text"
        autoComplete="off"
        placeholder={t('itg.hook.parcelAll')}
        value={filters.parcel}
        onChange={(event) => onFilters({ parcel: event.target.value, page: 1 })}
      />
      {filters.parcel ? <button type="button" aria-label={t('itg.hook.parcelClear')} title={t('itg.hook.parcelClear')} onClick={() => onFilters({ parcel: '', page: 1 })}><X aria-hidden /></button> : null}
    </div>
  );
  const chipRow = (
    <div className={styles.chips} role="group" aria-label={t('itg.hook.resultFilter')}>
      {chips.map((chip) => {
        const count = chip.count && counts ? counts[chip.count] : undefined;
        return (
          <button key={chip.value || 'all'} type="button" className={styles.pill} aria-pressed={filters.result === chip.value} onClick={() => onFilters({ result: chip.value, page: 1 })}>
            {t(chip.key)}
            {count !== undefined ? <span className={styles.count}>{count}</span> : null}
          </button>
        );
      })}
    </div>
  );

  const open = (row: ElchiWebhook) => onOpen(row);
  let content: ReactNode;
  if (invalid) {
    content = <EmptyBlock icon={<Search />} title={t('itg.hook.badParcel')} text={t('itg.hook.badParcelText')} testId="webhooks-empty" />;
  } else if (failed) {
    content = <LoadError variant="row" error={phone ? pages.error : query.error} onRetry={() => void (phone ? pages.refetch() : query.refetch())} />;
  } else if (loading) {
    content = <RowsSkeleton rows={5} />;
  } else if (unsupported) {
    content = <EmptyBlock icon={<Webhook />} title={t('itg.hook.unsupported')} text={t('itg.hook.unsupportedText')} testId="webhooks-unsupported" />;
  } else if (!rows.length) {
    content = orderId || filters.result
      ? <EmptyBlock icon={<Search />} title={t('itg.hook.filterEmpty')} text={orderId ? t('itg.hook.filterEmptyOrder', { order: leadNumber(orderId) }) : t('itg.hook.filterEmptyText')} action={<button type="button" className={styles.button} onClick={() => onFilters({ parcel: '', result: '', page: 1 })}>{t('itg.filters.clear')}</button>} testId="webhooks-empty" />
      : <EmptyBlock icon={<Webhook />} title={t('itg.hook.empty')} text={t('itg.hook.emptyText')} testId="webhooks-empty" />;
  } else if (phone) {
    content = (
      <ul className={styles.list} aria-label={t('itg.hook.title')}>
        {rows.map((row) => (
          <li key={webhookKey(row)} className={styles.listItem} data-tone={webhookResult(row.result) === 'REJECTED' || webhookResult(row.result) === 'UNKNOWN_PARCEL' ? 'attention' : undefined}>
            <button type="button" className={styles.listButton} aria-label={t('itg.hook.openAria', { order: row.orderId ? leadNumber(row.orderId) : rawStatus(row), time: shortTime(row.processedAt, now) })} onClick={() => open(row)}>
              <span className={styles.listBody}>
                <span className={styles.listTop}>
                  <strong>{shortTime(row.processedAt, now)} · {row.orderId ? leadNumber(row.orderId) : row.externalOrderId ?? '—'}</strong>
                  <span className={styles.listBadges}><ResultBadge result={row.result} /></span>
                </span>
                <span className={styles.listLine}><ElchiChip status={rawStatus(row)} /><span>{eventLine(row, t, now)}</span></span>
                <span className={styles.listName}><WebhookOutcome row={row} now={now} compact /></span>
              </span>
              <ChevronRight aria-hidden />
            </button>
          </li>
        ))}
      </ul>
    );
  } else {
    content = (
      <div className={styles.tableScroll}>
        <table className={styles.table} data-testid="webhooks-table">
          <caption className={styles.visuallyHidden}>{t('itg.hook.caption')}</caption>
          <thead>
            <tr>
              <th scope="col" style={{ width: 110 }}>{t('itg.col.received')}</th>
              <th scope="col">{t('itg.col.parcel')}</th>
              <th scope="col">{t('itg.col.elchiStatus')}</th>
              <th scope="col">{t('itg.col.ours')}</th>
              <th scope="col">{t('itg.col.result')}</th>
              <th scope="col" className={styles.menuCell}><span className={styles.visuallyHidden}>{t('itg.col.body')}</span></th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => {
              const result = webhookResult(row.result);
              return (
                <tr key={webhookKey(row)} data-tone={result === 'REJECTED' || result === 'UNKNOWN_PARCEL' ? 'attention' : undefined} data-event={row.eventId}>
                  <td><span className={styles.cellStrong}>{shortTime(row.processedAt, now)}</span></td>
                  <td>{row.orderId ? <OrderLink orderId={row.orderId} /> : <span className={styles.stack}><span className={styles.cellMain}>{row.externalOrderId ?? '—'}</span><span className={styles.cellSub}>{t('itg.hook.notOurs')}</span></span>}</td>
                  <td><span className={styles.stack}><ElchiChip status={rawStatus(row)} /><span className={styles.cellSub}>{eventLine(row, t, now)}</span></span></td>
                  <td><WebhookOutcome row={row} now={now} /></td>
                  <td><ResultBadge result={row.result} /></td>
                  <td className={styles.menuCell}>
                    <button type="button" className={styles.iconButton} aria-haspopup="dialog" aria-label={t('itg.hook.bodyAria', { order: row.orderId ? leadNumber(row.orderId) : rawStatus(row), time: shortTime(row.processedAt, now) })} title={t('itg.hook.body')} onClick={() => open(row)}><Braces aria-hidden /></button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    );
  }

  const from = rows.length ? (filters.page - 1) * PAGE_SIZE + 1 : 0;
  const to = (filters.page - 1) * PAGE_SIZE + rows.length;
  return (
    <section className={`${styles.card} ${styles.flushCard}`} aria-labelledby="itg-w-h" id="itg-webhooks" tabIndex={-1}>
      <div className={styles.cardPad} style={phone ? undefined : { display: 'contents' }}>
        <CardHead id="itg-w-h" title={t('itg.hook.title')} sub={t('itg.hook.sub')} tools={phone ? undefined : parcelPill} />
        {chipRow}
        {phone ? parcelPill : null}
      </div>
      {content}
      {phone ? (
        rows.length ? (
          <div className={styles.more}>
            {pages.hasNextPage ? (
              <button type="button" className={`${styles.button} ${styles.large} ${styles.wide}`} disabled={pages.isFetchingNextPage} onClick={() => void pages.fetchNextPage()}>
                {t('itg.hook.more', { count: Math.min(PAGE_SIZE, total - rows.length) })}
              </button>
            ) : null}
            <p role="status">{t('itg.hook.shown', { shown: rows.length, total })}</p>
          </div>
        ) : null
      ) : rows.length ? (
        <div className={styles.pagerRow}>
          <span><strong>{from}–{to}</strong>{t('itg.hook.pagerSuffix', { total })}</span>
          <div className={styles.pagerButtons}>
            <button type="button" className={styles.button} disabled={filters.page <= 1} onClick={() => onFilters({ page: filters.page - 1 })}><ChevronLeft aria-hidden />{t('itg.hook.prev')}</button>
            <button type="button" className={styles.button} disabled={to >= total} onClick={() => onFilters({ page: filters.page + 1 })}>{t('itg.hook.next')}<ChevronRight aria-hidden /></button>
          </div>
        </div>
      ) : null}
      <p className={styles.foot}>{t('itg.hook.foot')}</p>
    </section>
  );
}

/** Natija izohi (tana oynasi): nima bo'ldi va nega. */
function explanation(row: ElchiWebhook, t: T, now: number): string {
  const result = webhookResult(row.result);
  const order = row.orderId ? leadNumber(row.orderId) : '—';
  const occurred = row.occurredAt ? shortTime(row.occurredAt, now) : '—';
  if (isRefreshEvent(row.eventId)) return t('itg.why.refresh');
  if (result === 'DUPLICATE') return t('itg.why.duplicate', { time: row.duplicateOf ? shortTime(row.duplicateOf, now) : '—' });
  if (result === 'UNKNOWN_PARCEL') return t('itg.why.unknown', { id: row.externalOrderId ?? '—' });
  const transition = webhookTransition(row);
  if (transition.kind === 'rejected') {
    return t('itg.why.rejected', { order, from: statusLabel(t, transition.from), to: statusLabel(t, transition.to), time: occurred, status: rawStatus(row) });
  }
  if (transition.kind === 'changed') {
    return transition.via.length
      ? t('itg.why.appliedVia', { to: statusLabel(t, transition.to), steps: transition.via.map((step) => statusLabel(t, step)).join(' → ') })
      : t('itg.why.applied', { to: statusLabel(t, transition.to) });
  }
  if (result === 'IGNORED') return t('itg.why.ignored');
  return transition.at ? t('itg.why.noopAt', { status: statusLabel(t, transition.at) }) : t('itg.why.noop');
}

/** «14.01.2027, 13:44:06» — soniyalar vaqt zonasiga bog'liq emas (Toshkent — butun soat siljishi). */
function withSeconds(value: string): string {
  const at = Date.parse(value);
  return Number.isNaN(at) ? '—' : `${tashkentDateTime(at)}:${new Date(at).toISOString().slice(17, 19)}`;
}

/** Tana oynasi va telefon sahifasining umumiy mazmuni: faktlar, natija izohi, sirsiz JSON. */
export function WebhookDetailBody({ row, now }: { row: ElchiWebhook; now: number }) {
  const { t } = useTranslation();
  const refresh = isRefreshEvent(row.eventId);
  const json = prettyPayload(row.payload);
  return (
    <>
      <dl className={styles.facts}>
        <dt>{t('itg.hook.receivedAt')}</dt>
        <dd>{withSeconds(row.processedAt)}</dd>
        <dt>{t('itg.hook.occurredAt')}</dt>
        <dd>{row.occurredAt ? tashkentDateTime(row.occurredAt) : '—'}</dd>
        <dt>{t('itg.hook.signature')}</dt>
        <dd>{refresh ? t('itg.hook.signatureNone') : t('itg.hook.signatureOk')}</dd>
        <dt>{t('itg.hook.ourAnswer')}</dt>
        <dd>{refresh ? t('itg.hook.answerRefresh') : t('itg.hook.answer', { code: row.responseCode ?? 201 })}</dd>
        <dt>{t('itg.hook.eventId')}</dt>
        <dd><span className={styles.code}>{row.eventId}</span></dd>
      </dl>
      <div className={styles.stack}>
        <p className={styles.sectionLabel}>{t('itg.col.result')}</p>
        <div className={styles.badges}><ResultBadge result={row.result} /></div>
        <p className={styles.cellMain}>{explanation(row, t, now)}</p>
        {row.detail ? <p className={styles.cellSub}>{t('itg.hook.backendDetail', { detail: row.detail })}</p> : null}
      </div>
      <div className={styles.stack}>
        <p className={styles.sectionLabel}>{t('itg.hook.bodyTitle')}</p>
        <pre className={styles.json} data-testid="webhook-json" tabIndex={0}>{json}</pre>
        <p className={styles.cellSub}>{t('itg.hook.moneyNote')}</p>
      </div>
    </>
  );
}


/** Kompyuter va planshet: o'ng tomondagi oyna (560 px). `row` ro'yxatdan keladi; havola orqali ochilsa — so'rov. */
export function WebhookDrawer({ open, row: listed, now, onClose }: { open: OpenWebhook | null; row: ElchiWebhook | null; now: number; onClose: () => void }) {
  const { t } = useTranslation();
  const fetched = useWebhookQuery(listed ? null : open?.eventId ?? null, open?.rowId ?? null);
  const row = listed ?? fetched.data ?? null;
  return (
    <Drawer open={Boolean(open)} onClose={onClose} size="min(560px, 100vw)" closable={false} rootClassName={styles.drawer} aria-labelledby="itg-hook-title" destroyOnHidden>
      <div className={styles.drawerHead}>
        <div>
          <h3 id="itg-hook-title">{row ? webhookTitle(row, t) : t('itg.hook.body')}</h3>
          {row ? <p>{webhookSubtitle(row, t)}</p> : null}
        </div>
        <button type="button" className={styles.iconButton} aria-label={t('dialog.close')} title={t('dialog.close')} onClick={onClose}><X aria-hidden /></button>
      </div>
      <div className={styles.drawerBody} data-testid="webhook-detail">
        {row ? <WebhookDetailBody row={row} now={now} /> : fetched.isError ? <LoadError variant="row" error={fetched.error} onRetry={() => void fetched.refetch()} /> : fetched.isPending ? <RowsSkeleton rows={4} /> : <EmptyBlock icon={<Webhook />} title={t('itg.hook.notFound')} />}
      </div>
      <div className={styles.drawerFoot}>
        {row ? <CopyButton text={prettyPayload(row.payload)} label={t('itg.hook.copy')} /> : null}
        <button type="button" className={`${styles.button} ${styles.primary}`} onClick={onClose}>{t('dialog.close')}</button>
      </div>
    </Drawer>
  );
}
