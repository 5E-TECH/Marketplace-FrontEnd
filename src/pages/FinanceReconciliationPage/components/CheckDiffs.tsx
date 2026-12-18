import { App } from 'antd';
import { Check, ChevronDown, CircleMinus, CircleX, CloudOff, Search } from 'lucide-react';
import { Fragment, useId, useState } from 'react';
import { useElchiCheckItemsQuery, useResolveCheckItemMutation } from '../../../features/financeReconciliation/api/reconciliationQueries';
import { elchiStatusKey, elchiSub, money, oursSub, reasonValues, sortReasons, type SideText } from '../../../features/financeReconciliation/lib/reconView';
import type { ElchiCheckItem, ElchiCheckItemState, ElchiCheckReason } from '../../../features/financeReconciliation/model/reconciliationTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { translations } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { countText } from '../../../shared/lib/countText';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { useDebouncedValue } from '../../../shared/lib/useDebouncedValue';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { Pager } from '../../../shared/ui/Pager/Pager';
import styles from '../FinanceReconciliationPage.module.css';
import { orderLabel, tKey } from './reconFormat';
import { Chip, Facts, ResolutionLine, ResolveForm } from './reconParts';

const LIMIT = 10;
type Tab = ElchiCheckItemState | 'ALL';

interface CheckDiffsProps {
  phone: boolean;
  canAct: boolean;
  me: { id: string; name: string } | undefined;
}

/** Yopilgan farq API da `RESOLVED`; eski javobda `DIFF` + `resolution` bo'lishi mumkin. */
const stateOf = (item: ElchiCheckItem): ElchiCheckItemState => (item.state === 'FAILED' ? 'FAILED' : item.resolution ? 'RESOLVED' : item.state);

/**
 * «Elchi bilan tekshiruv — farqlar» (moliya-sverka №4): oxirgi tugagan tekshiruvning farqlari; mos posilkalar faqat
 * sanaladi. Farq izoh bilan yopiladi (audit jurnaliga), keyingi tekshiruvda xuddi shu farq chiqsa izoh ko'chadi.
 */
export function CheckDiffs({ phone, canAct, me }: CheckDiffsProps) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const searchId = useId();
  const [tab, setTab] = useState<Tab>('ALL');
  const [search, setSearch] = useState('');
  const query = useDebouncedValue(search.trim(), 300);
  const [page, setPage] = useState(1);
  const [shown, setShown] = useState(LIMIT);
  const [open, setOpen] = useState<string | null>(null);
  const [serverError, setServerError] = useState<string | null>(null);
  const resolve = useResolveCheckItemMutation();
  const list = useElchiCheckItemsQuery({ state: tab === 'ALL' ? undefined : tab, search: query || undefined, page: phone ? 1 : page, limit: phone ? shown : LIMIT });
  const run = list.data?.run ?? null;
  const rows = list.data?.items ?? [];
  const total = list.data?.total ?? 0;

  // Hali tekshiruv tugamagan bo'lsa bo'lim chiqmaydi (holatlar «Bo'sh»: faqat tekshiruv qatori).
  if (list.data && !run) return null;

  const status = (value: string | null) => {
    const key = elchiStatusKey(value);
    if (!key) return '—';
    const full = `frc.elchi.${key}`;
    return full in translations.uz ? t(tKey(full)) : value ?? '—';
  };
  const ours = (item: ElchiCheckItem) => t(tKey(`status.order.${item.orderStatus}`));
  const side = (text: SideText) => (text ? t(tKey(text.key), text.amount === undefined ? undefined : { amount: money(text.amount) }) : '—');
  const reasons = (item: ElchiCheckItem): Array<{ title: string; sub: string | null }> => {
    if (item.state === 'FAILED') return [{ title: t('frc.reason.FAILED'), sub: t('frc.reasonSub.FAILED') }];
    const sorted = sortReasons(item.reasons);
    return sorted.map((reason) => ({ title: t(tKey(`frc.reason.${reason}`)), sub: sorted.length === 1 ? reasonSub(item, reason) : null }));
  };
  const reasonSub = (item: ElchiCheckItem, reason: ElchiCheckReason) => {
    const amount = (value: number | null) => (value === null ? t('frc.reasonSub.notRecorded') : money(value));
    const values = reasonValues(item, reason);
    if (values) return t(tKey(`frc.reasonSub.${reason}`), { elchi: amount(values.elchi), ours: amount(values.ours) });
    if (reason === 'STATUS') return t('frc.reasonSub.STATUS', { elchi: status(item.elchiStatus), ours: ours(item) });
    if (reason === 'UNKNOWN_STATUS') return t('frc.reasonSub.UNKNOWN_STATUS', { status: item.elchiStatus ?? '—' });
    return t(tKey(`frc.reasonSub.${reason}`));
  };
  const oursText = (item: ElchiCheckItem) => ({ main: ours(item), sub: item.state === 'FAILED' ? '—' : side(oursSub(item)) });
  const elchiText = (item: ElchiCheckItem) => ({ main: item.state === 'FAILED' ? '—' : status(item.elchiStatus), sub: side(elchiSub(item)) });

  // Ro'yxat kelmagan (xato yoki yuklanmoqda) — sonlar noma'lum, «0» emas.
  const counts: Record<Tab, number | null> = run
    ? { ALL: run.diffCount + run.resolvedCount + run.failed, DIFF: run.diffCount, RESOLVED: run.resolvedCount, FAILED: run.failed }
    : { ALL: null, DIFF: null, RESOLVED: null, FAILED: null };
  const tabs: Array<{ key: Tab; label: string }> = [
    { key: 'ALL', label: t('frc.items.all') },
    { key: 'DIFF', label: t('frc.state.DIFF') },
    { key: 'RESOLVED', label: t('frc.state.RESOLVED') },
    { key: 'FAILED', label: t('frc.state.FAILED') },
  ];

  const submit = (item: ElchiCheckItem, comment: string) => {
    setServerError(null);
    resolve.mutate({ id: item.id, comment }, {
      onSuccess: () => {
        setOpen(null);
        notification.success({ title: t('frc.toast.resolved'), description: t('frc.toast.resolvedCheck', { order: orderLabel(item) }), placement: phone ? 'top' : 'bottomRight', duration: 5 });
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
    setOpen((value) => (value === id ? null : id));
  };

  const result = (item: ElchiCheckItem, regionId: string) => {
    const state = stateOf(item);
    if (state === 'FAILED') return <Chip tone="warning" icon={<CloudOff aria-hidden />}>{t('frc.state.FAILED')}</Chip>;
    if (state === 'RESOLVED') return <Chip tone="neutral" icon={<CircleMinus aria-hidden />}>{t('frc.state.RESOLVED')}</Chip>;
    return (
      <>
        <Chip tone="danger" icon={<CircleX aria-hidden />}>{t('frc.state.DIFF')}</Chip>
        {canAct ? (
          <button type="button" className={`${styles.button} ${phone ? styles.wide : styles.small}`} aria-expanded={open === item.id} aria-controls={regionId} onClick={() => toggle(item.id)}>
            <Check aria-hidden />{t('frc.diffs.close')}
          </button>
        ) : null}
      </>
    );
  };
  const form = (item: ElchiCheckItem) => {
    const why = reasons(item).map((reason) => reason.title).join(', ');
    const oursValue = oursText(item);
    const elchiValue = elchiText(item);
    return (
      <>
        <div className={styles.checkDetail}>
          <Facts rows={[
            { label: t('frc.diffs.reason'), value: why },
            { label: t('frc.diffs.ours'), value: [oursValue.main, oursValue.sub].filter((part) => part !== '—').join(' · ') || '—' },
            { label: t('frc.diffs.elchi'), value: [elchiValue.main, elchiValue.sub].filter((part) => part !== '—').join(' · ') || '—' },
          ]} />
        </div>
        <ResolveForm
          label={t('frc.diffs.formAria', { order: orderLabel(item) })}
          pending={resolve.isPending}
          serverError={serverError}
          phone={phone}
          onCancel={() => toggle(item.id)}
          onSubmit={(comment) => submit(item, comment)}
        />
      </>
    );
  };
  const describe = (item: ElchiCheckItem) => [item.productName, item.shipmentId].filter(Boolean).join(' · ');
  const emptyText = !run ? t('frc.diffs.noRun') : query ? t('frc.diffs.notFound', { query }) : t('frc.diffs.empty');

  const head = (
    <div className={phone ? styles.phoneHead : styles.diffsHead}>
      {phone ? (
        <div>
          <h2 id="frc-diffs-h">{t('frc.diffs.title')}</h2>
          {run ? <p>{t('frc.diffs.last', { time: tashkentDateTime(run.finishedAt ?? run.startedAt) })}</p> : null}
        </div>
      ) : (
        <div className={styles.diffsTitle}>
          <h2 id="frc-diffs-h">{t('frc.diffs.title')}</h2>
          {run ? <span>{t('frc.diffs.last', { time: tashkentDateTime(run.finishedAt ?? run.startedAt) })}</span> : null}
        </div>
      )}
      <div className={`${styles.search} ${phone ? '' : styles.diffsSearch}`}>
        <Search aria-hidden />
        <input
          id={searchId}
          type="search"
          value={search}
          aria-label={t('frc.diffs.searchAria')}
          placeholder={t('frc.diffs.search')}
          onChange={(event) => {
            setSearch(event.target.value);
            setPage(1);
            setShown(LIMIT);
          }}
        />
      </div>
      {phone ? <TabList tabs={tabs} counts={counts} tab={tab} label={t('frc.diffs.tabs')} onTab={(next) => { setTab(next); setPage(1); setShown(LIMIT); }} /> : null}
    </div>
  );

  if (phone) {
    const more = Math.min(LIMIT, total - rows.length);
    return (
      <section id="frc-diffs" className={`${styles.card} ${styles.diffs}`} aria-labelledby="frc-diffs-h" tabIndex={-1}>
        {head}
        {list.isError && !list.data ? (
          <div className={styles.phoneFoot}><LoadError variant="row" title={t('frc.check.loadError')} error={list.error} onRetry={() => void list.refetch()} /></div>
        ) : !list.data ? null : rows.length === 0 ? (
          <p className={styles.empty}>{emptyText}</p>
        ) : (
          <ul className={styles.cards} aria-label={t('frc.diffs.table')}>
            {rows.map((item) => {
              const regionId = `frc-check-${item.id}-m`;
              const state = stateOf(item);
              const oursValue = oursText(item);
              const elchiValue = elchiText(item);
              return (
                <li key={item.id}>
                  <div className={styles.checkCard} data-tone={state === 'DIFF' ? 'danger' : undefined}>
                    <span className={styles.cardTop}>
                      <span className={styles.cardNumber}>{orderLabel(item)}</span>
                      <span className={styles.cardState}>{state === 'DIFF' ? <Chip tone="danger" icon={<CircleX aria-hidden />}>{t('frc.state.DIFF')}</Chip> : result(item, regionId)}</span>
                    </span>
                    <span className={styles.cardSub}>{describe(item)}</span>
                    <span className={styles.stack}>
                      {reasons(item).map((reason) => (
                        <Fragment key={reason.title}>
                          <span className={styles.reason}>{reason.title}</span>
                          {reason.sub ? <span className={styles.stackSub}>{reason.sub}</span> : null}
                        </Fragment>
                      ))}
                    </span>
                    <span className={styles.grid}>
                      <span><span className={styles.gridLabel}>{t('frc.diffs.ours')}</span><span className={styles.gridValue}>{oursValue.main}<small>{oursValue.sub}</small></span></span>
                      <span><span className={styles.gridLabel}>{t('frc.diffs.elchi')}</span><span className={styles.gridValue}>{elchiValue.main}<small>{elchiValue.sub}</small></span></span>
                    </span>
                    {state === 'DIFF' && canAct ? (
                      <button type="button" className={`${styles.button} ${styles.wide}`} aria-expanded={open === item.id} aria-controls={regionId} onClick={() => toggle(item.id)}>
                        <Check aria-hidden />{t('frc.diffs.close')}
                      </button>
                    ) : null}
                  </div>
                  {open === item.id ? <div id={regionId} className={styles.cardDetail} role="region" aria-label={t('frc.diffs.formAria', { order: orderLabel(item) })}>{form(item)}</div> : null}
                  {item.resolution ? <ResolutionLine resolution={item.resolution} me={me} className={styles.cardResolution} /> : null}
                </li>
              );
            })}
          </ul>
        )}
        {list.data && total > rows.length ? (
          <div className={styles.moreBox}>
            <button type="button" className={`${styles.button} ${styles.wide}`} onClick={() => setShown((value) => value + LIMIT)} disabled={list.isFetching}>
              <ChevronDown aria-hidden />{t('frc.items.more', { count: more })}
            </button>
          </div>
        ) : null}
        <div className={styles.phoneFoot}><p className={styles.diffsNote}>{t('frc.diffs.note')}</p></div>
      </section>
    );
  }

  const columns = 6;
  return (
    <section id="frc-diffs" className={`${styles.card} ${styles.diffs}`} aria-labelledby="frc-diffs-h" tabIndex={-1} aria-busy={list.isFetching || undefined}>
      {head}
      <TabList tabs={tabs} counts={counts} tab={tab} label={t('frc.diffs.tabs')} onTab={(next) => { setTab(next); setPage(1); }} />
      <div className={styles.scroll}>
        <table className={`${styles.table} ${styles.diffsTable}`}>
          <caption className={styles.visuallyHidden}>{t('frc.diffs.table')}</caption>
          <thead>
            <tr>
              <th scope="col">{t('frc.diffs.order')}</th>
              <th scope="col">{t('frc.diffs.reason')}</th>
              <th scope="col" className={styles.colWide}>{t('frc.diffs.ours')}</th>
              <th scope="col" className={styles.colWide}>{t('frc.diffs.elchi')}</th>
              <th scope="col" className={styles.colNarrow}>{t('frc.diffs.oursElchi')}</th>
              <th scope="col" className={styles.natijaCol}>{t('frc.diffs.result')}</th>
            </tr>
          </thead>
          <tbody>
            {list.isError && !list.data ? (
              <tr><td colSpan={columns} className={styles.detailCell}><LoadError variant="row" title={t('frc.check.loadError')} error={list.error} onRetry={() => void list.refetch()} /></td></tr>
            ) : !list.data ? null : rows.length === 0 ? (
              <tr><td colSpan={columns} className={styles.empty}>{emptyText}</td></tr>
            ) : rows.map((item) => {
              const regionId = `frc-check-${item.id}`;
              const state = stateOf(item);
              const oursValue = oursText(item);
              const elchiValue = elchiText(item);
              return (
                <Fragment key={item.id}>
                  <tr data-tone={state === 'DIFF' ? 'danger' : undefined}>
                    <td>
                      <span className={styles.stack}>
                        <span className={styles.orderLine}><span className={styles.orderText}>{orderLabel(item)}</span></span>
                        <span className={styles.stackSub}>{describe(item)}</span>
                      </span>
                    </td>
                    <td>
                      <span className={styles.stack}>
                        {reasons(item).map((reason) => (
                          <Fragment key={reason.title}>
                            <span className={styles.reason}>{reason.title}</span>
                            {reason.sub ? <span className={styles.stackSub}>{reason.sub}</span> : null}
                          </Fragment>
                        ))}
                      </span>
                    </td>
                    <td className={styles.colWide}><span className={styles.stack}><span className={styles.side}>{oursValue.main}</span><span className={styles.stackSub}>{oursValue.sub}</span></span></td>
                    <td className={styles.colWide}><span className={styles.stack}><span className={styles.side}>{elchiValue.main}</span><span className={styles.stackSub}>{elchiValue.sub}</span></span></td>
                    <td className={styles.colNarrow}>
                      <span className={styles.stack}>
                        <span className={styles.reason}>{t('frc.diffs.ours')}: {oursValue.main}</span>
                        <span className={styles.stackSub}>{oursValue.sub}</span>
                        <span className={styles.reason}>{t('frc.diffs.elchi')}: {elchiValue.main}</span>
                        <span className={styles.stackSub}>{elchiValue.sub}</span>
                      </span>
                    </td>
                    <td><span className={styles.result}>{result(item, regionId)}</span></td>
                  </tr>
                  {open === item.id ? (
                    <tr id={regionId}>
                      <td colSpan={columns} className={styles.detailCell}><div className={styles.detail}>{form(item)}</div></td>
                    </tr>
                  ) : null}
                  {item.resolution ? (
                    <tr><td colSpan={columns} className={styles.resolvedCell}><ResolutionLine resolution={item.resolution} me={me} /></td></tr>
                  ) : null}
                </Fragment>
              );
            })}
          </tbody>
        </table>
      </div>
      {list.data && total > LIMIT ? (
        <div className={styles.pagerWrap}>
          <Pager page={page} pageSize={LIMIT} total={total} onPage={setPage} totalLabel={t('frc.items.totalLabel', { total })} />
        </div>
      ) : null}
      <p className={styles.diffsNote}>{t('frc.diffs.note')}</p>
    </section>
  );
}

function TabList({ tabs, counts, tab, label, onTab }: {
  tabs: ReadonlyArray<{ key: Tab; label: string }>;
  counts: Record<Tab, number | null>;
  tab: Tab;
  label: string;
  onTab: (tab: Tab) => void;
}) {
  return (
    <div className={styles.tabs} role="tablist" aria-label={label}>
      {tabs.map((item) => (
        <button key={item.key} type="button" role="tab" className={styles.pill} aria-selected={tab === item.key} onClick={() => onTab(item.key)}>
          {item.label}<span className={styles.count}>{countText(counts[item.key])}</span>
        </button>
      ))}
    </div>
  );
}
