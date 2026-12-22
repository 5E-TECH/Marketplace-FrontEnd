import { App } from 'antd';
import { Info, ListChecks } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { FraudErrorBlock, FraudSpinner } from '../../../features/adminFraud/ui/FraudStates';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { useMinuteNow } from '../../../features/adminFraud/ui/useMinuteNow';
import { dayClock, duration, fullDayClock } from '../../../features/financeWithdrawals/lib/withdrawalText';
import {
  useApproveOperatorMutation,
  useOperatorApplicationQuery,
  useOperatorApplicationsQuery,
  useRejectOperatorMutation,
} from '../../../features/operatorMarket/api/operatorMarketQueries';
import { applicantName } from '../../../features/operatorMarket/lib/marketRules';
import { OPERATOR_APPLICATION_STATUSES, type OperatorApplication, type OperatorApplicationStatus, type OperatorRejectReason } from '../../../features/operatorMarket/model/operatorMarketTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { loadingCountText } from '../../../shared/lib/countText';
import { shortPersonName } from '../../../shared/lib/personName';
import { Pager } from '../../../shared/ui/Pager/Pager';
import se from '../../AdminSelfEmployedPage/AdminSelfEmployedPage.module.css';
import { ApproveMarketDialog, MarketAvatar, MarketChip, MarketDetail, RejectMarketDialog } from './OperatorMarketParts';

const QUEUE_LIMIT = 100;
const TABLE_LIMIT = 10;

/** Qaror (tasdiq yoki rad) — toast natija bilan; ariza allaqachon ko'rib chiqilgan (409) — server matni. */
function useMarketDecision(phone: boolean) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const approve = useApproveOperatorMutation();
  const reject = useRejectOperatorMutation();
  const [dialog, setDialog] = useState<{ kind: 'approve' | 'reject'; item: OperatorApplication } | null>(null);
  const placement = phone ? 'top' as const : 'bottomRight' as const;
  const fail = (error: unknown) => {
    setDialog(null);
    notification.error({ title: t('omk.adm.toast.error'), description: getApiErrorMessage(error), placement, duration: 6 });
  };
  return {
    dialog,
    open: (kind: 'approve' | 'reject', item: OperatorApplication) => setDialog({ kind, item }),
    close: () => setDialog(null),
    saving: approve.isPending || reject.isPending,
    approve: (item: OperatorApplication, onDone?: () => void) => approve.mutate(item.id, {
      onSuccess: () => {
        setDialog(null);
        notification.success({ title: t('omk.adm.toast.approved', { name: shortPersonName(applicantName(item)) }), description: t('omk.adm.toast.approvedText'), placement, duration: 5 });
        onDone?.();
      },
      onError: fail,
    }),
    reject: (item: OperatorApplication, reason: OperatorRejectReason, comment: string, onDone?: () => void) => reject.mutate({ id: item.id, reason, comment }, {
      onSuccess: () => {
        setDialog(null);
        notification.success({ title: t('omk.adm.toast.rejected', { name: shortPersonName(applicantName(item)) }), description: t('omk.adm.toast.rejectedText'), placement, duration: 5 });
        onDone?.();
      },
      onError: fail,
    }),
  };
}

type MarketDecision = ReturnType<typeof useMarketDecision>;

function MarketDialogs({ decision, onDone }: { decision: MarketDecision; onDone?: () => void }) {
  const { dialog } = decision;
  if (!dialog) return null;
  if (dialog.kind === 'approve') {
    return <ApproveMarketDialog item={dialog.item} saving={decision.saving} onClose={decision.close} onConfirm={() => decision.approve(dialog.item, onDone)} />;
  }
  return <RejectMarketDialog item={dialog.item} saving={decision.saving} onClose={decision.close} onConfirm={(reason, comment) => decision.reject(dialog.item, reason, comment, onDone)} />;
}

function Skeleton() {
  const { t } = useTranslation();
  return (
    <div className={se.skeleton} aria-busy>
      {[70, 84, 60, 76].map((width, index) => <span key={index} className={ui.bar} style={{ width: `${width}%` }} />)}
      <FraudSpinner>{t('omk.loading')}</FraudSpinner>
    </div>
  );
}

/** Server arizalarni hali bermaydi (404): halol izoh, soxta navbat yo'q; boshqa yorliqlar ishlayveradi. */
function MissingQueue() {
  const { t } = useTranslation();
  return (
    <section className={ui.card}>
      <div className={se.empty} data-testid="market-missing">
        <span className={ui.emptyIcon} aria-hidden><Info /></span>
        <h2>{t('omk.adm.missingTitle')}</h2>
        <p>{t('omk.adm.missingText')}</p>
      </div>
    </section>
  );
}

/** Telefon: ariza — ichki sahifa («‹ Operator bozori», sarlavha va havolani `AdminUsersPage` beradi), `?tab=market&ariza=ID`. */
function PhoneApplication({ id, onBack }: { id: string; onBack: () => void }) {
  const { t } = useTranslation();
  const now = useMinuteNow();
  const query = useOperatorApplicationQuery(id);
  const decision = useMarketDecision(true);
  const item = query.data ?? null;
  return (
    <div className={se.page} data-layout="phone">
      {query.isError ? (
        <section className={ui.card}>
          <FraudErrorBlock title={t('omk.adm.error.title')} text={t('omk.adm.error.text')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        </section>
      ) : item ? (
        <MarketDetail key={item.id} item={item} now={now} saving={decision.saving} onApprove={() => decision.open('approve', item)} onReject={() => decision.open('reject', item)} />
      ) : (
        <section className={ui.card} aria-busy><Skeleton /></section>
      )}
      <MarketDialogs decision={decision} onDone={onBack} />
    </div>
  );
}

/**
 * «Operator bozori» (FE-57; sahifalar-royxati №190 `admin-operator-bozori`, karkas-E «Foydalanuvchilar» yorlig'i):
 * YaTT operator arizalari — navbat (eskisi tepada), tanlangan ariza (ma'lumot, tekshiruv ro'yxati, tasdiq yoki rad),
 * qabul qilingan va rad etilganlar jadvali. «JShShIR tekshiruvi» (FE-20) sahifasi ko'rinishida. Admin va superadmin.
 */
export function OperatorMarketTab({ phone }: { phone: boolean }) {
  const { t } = useTranslation();
  const now = useMinuteNow();
  const [params, setParams] = useSearchParams();
  const view = (OPERATOR_APPLICATION_STATUSES as readonly string[]).includes(params.get('holat') ?? '') ? params.get('holat') as OperatorApplicationStatus : 'PENDING';
  const page = Math.max(1, Number(params.get('sahifa')) || 1);
  const wanted = params.get('ariza');
  const update = (patch: Record<string, string | null>) => setParams((current) => {
    const next = new URLSearchParams(current);
    for (const [key, value] of Object.entries(patch)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    return next;
  }, { replace: true });

  const queue = useOperatorApplicationsQuery({ status: 'PENDING', page: 1, limit: QUEUE_LIMIT });
  const missing = queue.data === null;
  const table = useOperatorApplicationsQuery({ status: view === 'PENDING' ? 'APPROVED' : view, page, limit: TABLE_LIMIT }, view !== 'PENDING' && !missing);
  const decision = useMarketDecision(phone);

  const counts = queue.data?.counts ?? null;
  const items = useMemo(() => [...(queue.data?.items ?? [])].sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt)), [queue.data]);

  if (phone && wanted) return <PhoneApplication id={wanted} onBack={() => update({ ariza: null })} />;

  const selected = phone ? null : items.find((item) => item.id === wanted) ?? items[0] ?? null;
  const select = (item: OperatorApplication) => update({ ariza: item.id });

  const cardSub = (value: OperatorApplicationStatus) => {
    if (value === 'APPROVED') return t('omk.adm.card.APPROVEDSub');
    if (value === 'REJECTED') return t('omk.adm.card.REJECTEDSub');
    return counts?.PENDING ? t('omk.adm.card.PENDINGSub') : t('omk.adm.card.PENDINGNone');
  };

  const info = (
    <div className={se.info} role="note">
      <Info aria-hidden />
      <div>
        <p>{t('omk.adm.info.title')}</p>
        <p>{t('omk.adm.info.text')}</p>
      </div>
    </div>
  );

  const cards = (
    <div className={se.cards} role="group" aria-label={t('omk.adm.filter')}>
      {OPERATOR_APPLICATION_STATUSES.map((value) => (
        <button key={value} type="button" className={se.countCard} aria-pressed={view === value} disabled={missing} onClick={() => update({ holat: value === 'PENDING' ? null : value, sahifa: null, ariza: null })} data-testid={`market-card-${value}`}>
          <span className={se.countLabel}><span className={se.dot} data-tone={value === 'PENDING' ? 'warning' : value === 'APPROVED' ? 'success' : 'danger'} aria-hidden />{t(`omk.adm.card.${value}`)}</span>
          <span className={se.countValue}>{missing ? '—' : loadingCountText(counts?.[value], queue.isError)}</span>
          <span className={se.countSub}>{counts ? cardSub(value) : ' '}</span>
        </button>
      ))}
    </div>
  );

  let body;
  if (missing) {
    body = <MissingQueue />;
  } else if (view !== 'PENDING') {
    body = (
      <section className={se.tableCard} aria-labelledby="market-table-title">
        <div className={se.tableHead}>
          <h2 id="market-table-title">{view === 'APPROVED' ? t('omk.adm.approvedTitle', { count: loadingCountText(counts?.APPROVED, queue.isError) }) : t('omk.adm.rejectedTitle', { count: loadingCountText(counts?.REJECTED, queue.isError) })}</h2>
          <p>{view === 'APPROVED' ? t('omk.adm.approvedSub') : t('omk.adm.rejectedSub')}</p>
        </div>
        {table.isError && !table.data ? (
          <FraudErrorBlock title={t('omk.adm.error.title')} text={t('omk.adm.error.text')} error={table.error} onRetry={() => void table.refetch()} retrying={table.isFetching} />
        ) : !table.data ? <Skeleton /> : table.data.items.length ? (
          <>
            <div className={ui.tableWrap}>
              <table className={ui.table} data-testid={`market-table-${view}`}>
                <caption>{view === 'APPROVED' ? t('omk.adm.approvedTable') : t('omk.adm.rejectedTable')}</caption>
                <thead>
                  <tr>
                    <th scope="col">{t('omk.adm.col.operator')}</th>
                    <th scope="col">{t('omk.adm.col.status')}</th>
                    <th scope="col">{t('omk.adm.col.decided')}</th>
                    <th scope="col">{t('omk.adm.col.by')}</th>
                    <th scope="col">{view === 'APPROVED' ? t('omk.adm.col.contract') : t('omk.adm.col.reason')}</th>
                  </tr>
                </thead>
                <tbody>
                  {table.data.items.map((item) => (
                    <tr key={item.id}>
                      <td><span className={se.who}><MarketAvatar name={applicantName(item)} />{shortPersonName(applicantName(item))}</span></td>
                      <td><MarketChip status={item.status} /></td>
                      <td>{item.decidedAt ? fullDayClock(item.decidedAt) : '—'}</td>
                      <td>{item.decidedBy ?? '—'}</td>
                      {view === 'APPROVED' ? (
                        <td>{item.contractVersion ? t('omk.facts.contractValue', { version: item.contractVersion }) : '—'}</td>
                      ) : (
                        <td className={se.reasonCell}>
                          <strong>{item.rejectReason ? t(`omk.reason.${item.rejectReason}`) : '—'}</strong>
                          {item.rejectComment ? <span>{item.rejectComment}</span> : null}
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <Pager page={page} pageSize={TABLE_LIMIT} total={table.data.total} onPage={(value) => update({ sahifa: String(value) })} totalLabel={t('omk.hist.total', { total: table.data.total })} compact />
          </>
        ) : <p className={se.small}>{t('omk.adm.emptyList')}</p>}
      </section>
    );
  } else if (queue.isError && !queue.data) {
    body = (
      <section className={ui.card}>
        <FraudErrorBlock title={t('omk.adm.error.title')} text={t('omk.adm.error.text')} error={queue.error} onRetry={() => void queue.refetch()} retrying={queue.isFetching} testId="market-error" />
      </section>
    );
  } else if (!queue.data) {
    body = <section className={ui.card}><Skeleton /></section>;
  } else if (!items.length) {
    body = (
      <section className={ui.card}>
        <div className={se.empty} data-testid="market-empty">
          <span className={ui.emptyIcon} aria-hidden><ListChecks /></span>
          <h2>{t('omk.adm.empty.title')}</h2>
          <p>{t('omk.adm.empty.text')}</p>
          <button type="button" className={ui.btn} onClick={() => update({ holat: 'APPROVED', sahifa: null, ariza: null })}>{t('omk.adm.empty.action')}</button>
        </div>
      </section>
    );
  } else {
    body = (
      <section className={se.queueBoard} aria-label={t('omk.adm.queue')}>
        <div className={se.queue}>
          <div className={se.queueHead}>
            <h2 id="market-queue-title">{t('omk.adm.queueTitle', { count: counts?.PENDING ?? items.length })}</h2>
            <p>{t('omk.adm.queueSub')}</p>
          </div>
          <ul className={se.queueList} aria-labelledby="market-queue-title" data-testid="market-queue">
            {items.map((item) => {
              const name = shortPersonName(applicantName(item));
              const current = selected?.id === item.id;
              return (
                <li key={item.id}>
                  <a
                    href={`/admin/users?tab=market&ariza=${encodeURIComponent(item.id)}`}
                    className={se.queueItem}
                    aria-current={current || undefined}
                    onClick={(event) => { event.preventDefault(); select(item); }}
                    data-testid={`market-item-${item.id}`}
                  >
                    <span className={se.queueTop}>
                      <span className={se.queueWho}>{phone ? null : <MarketAvatar name={applicantName(item)} />}<span className={se.queueName}>{name}</span></span>
                      <MarketChip status={item.status} />
                    </span>
                    <span className={se.small}>{t('omk.adm.queueSent', { time: dayClock(item.submittedAt), waited: duration(Math.max(0, now - Date.parse(item.submittedAt)), t) })}</span>
                    {item.resubmissions > 0 ? <span className={se.small}>{t('omk.adm.detail.resubmittedValue', { count: item.resubmissions })}</span> : null}
                  </a>
                </li>
              );
            })}
          </ul>
          <p className={se.queueFoot}>{t('omk.adm.queueFoot')}</p>
        </div>
        {selected ? <MarketDetail key={selected.id} item={selected} now={now} saving={decision.saving} onApprove={() => decision.open('approve', selected)} onReject={() => decision.open('reject', selected)} /> : null}
      </section>
    );
  }

  return (
    <div className={se.page} data-layout={phone ? 'phone' : undefined} data-testid="operator-market">
      {info}
      {cards}
      {body}
      <MarketDialogs decision={decision} onDone={() => update({ ariza: null })} />
    </div>
  );
}
