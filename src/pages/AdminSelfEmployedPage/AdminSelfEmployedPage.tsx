import { App } from 'antd';
import { Info, ListChecks, RefreshCw } from 'lucide-react';
import { useCallback, useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { FraudErrorBlock, FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { useMinuteNow } from '../../features/adminFraud/ui/useMinuteNow';
import { useWithdrawalsQuery } from '../../features/financeWithdrawals/api/withdrawalQueries';
import { PAGE_MAX, rawErrorCode } from '../../features/financeWithdrawals/api/withdrawalsApi';
import { dayClock, duration } from '../../features/financeWithdrawals/lib/withdrawalText';
import { money } from '../../features/financeWithdrawals/lib/withdrawalView';
import type { Withdrawal } from '../../features/financeWithdrawals/model/withdrawalTypes';
import { getSelfEmployedDocument, revealPinfl } from '../../features/selfEmployedReview/api/selfEmployedApi';
import {
  useApproveSelfEmployedMutation,
  useRejectSelfEmployedMutation,
  useSelfEmployedPageQuery,
  useSelfEmployedQuery,
  useSellerCountQuery,
} from '../../features/selfEmployedReview/api/selfEmployedQueries';
import type { RejectReason, ReviewStatus, SelfEmployedApplication } from '../../features/selfEmployedReview/model/selfEmployedTypes';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { rich } from '../../shared/i18n/richText';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { loadingCountText } from '../../shared/lib/countText';
import { shortPersonName } from '../../shared/lib/personName';
import { tashkentClock } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { Pager } from '../../shared/ui/Pager/Pager';
import { ApproveReviewDialog, RejectReviewDialog } from './components/ReviewDialogs';
import { ReviewDetail } from './components/ReviewDetail';
import { ReviewTable } from './components/ReviewTable';
import { ReviewAvatar, ReviewChip } from './components/reviewBits';
import { isLate, REVIEW_LIMIT_MS, useReviewEnv, type ReviewEnv } from './model/reviewEnv';
import styles from './AdminSelfEmployedPage.module.css';

const QUEUE_LIMIT = 100;
const TABLE_LIMIT = 10;
const BASE = '/admin/sellers/self-employed';
type View = Exclude<ReviewStatus, 'REVOKED'>;
const VIEWS: readonly View[] = ['PENDING', 'VERIFIED', 'REJECTED'];

/** Sotuvchining eng yangi pul yechish so'rovi (eng yangi 100 ta ichidan). */
function lastWithdrawalOf(items: readonly Withdrawal[], affiliateId: string): Withdrawal | null {
  return items.filter((item) => String(item.affiliateId) === affiliateId).sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt))[0] ?? null;
}

/** Qaror: tasdiq va rad — toast natija bilan; ism o'zgargan bo'lsa (409 NAME_CHANGED) — alohida matn. */
function useReviewDecision(phone: boolean) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const approve = useApproveSelfEmployedMutation();
  const reject = useRejectSelfEmployedMutation();
  const [dialog, setDialog] = useState<{ kind: 'approve' | 'reject'; item: SelfEmployedApplication } | null>(null);
  const [docBusy, setDocBusy] = useState(false);
  const placement = phone ? 'top' as const : 'bottomRight' as const;
  const fail = (title: string, error: unknown) => {
    setDialog(null);
    notification.error({ title, description: rawErrorCode(error) === 'NAME_CHANGED' ? t('jsh.toast.nameChanged') : getApiErrorMessage(error), placement, duration: 6 });
  };
  return {
    dialog,
    open: (kind: 'approve' | 'reject', item: SelfEmployedApplication) => setDialog({ kind, item }),
    close: () => setDialog(null),
    saving: approve.isPending || reject.isPending,
    docBusy,
    approve: (item: SelfEmployedApplication, onDone?: () => void) => approve.mutate(String(item.id), {
      onSuccess: () => {
        setDialog(null);
        notification.success({ title: t('jsh.toast.approved', { name: shortPersonName(item.fullName) }), description: t('jsh.toast.approvedText'), placement, duration: 5 });
        onDone?.();
      },
      onError: (error) => fail(t('jsh.toast.error'), error),
    }),
    reject: (item: SelfEmployedApplication, reason: RejectReason, comment: string, onDone?: () => void) => reject.mutate({ id: String(item.id), reason, comment }, {
      onSuccess: () => {
        setDialog(null);
        notification.success({ title: t('jsh.toast.rejected', { name: shortPersonName(item.fullName) }), description: t('jsh.toast.rejectedText'), placement, duration: 5 });
        onDone?.();
      },
      onError: (error) => fail(t('jsh.toast.error'), error),
    }),
    reveal: async (item: SelfEmployedApplication) => {
      try {
        return await revealPinfl(String(item.id));
      } catch (error) {
        notification.error({ title: t('jsh.toast.revealError'), description: getApiErrorMessage(error), placement, duration: 6 });
        throw error;
      }
    },
    openDocument: async (item: SelfEmployedApplication) => {
      // Oyna bosish paytida ochiladi (brauzer to'sig'i), fayl kelgach unga yoziladi.
      const tab = window.open('', '_blank');
      setDocBusy(true);
      try {
        const blob = await getSelfEmployedDocument(String(item.id));
        const url = URL.createObjectURL(blob);
        if (tab) tab.location.href = url;
        else window.open(url, '_blank');
        window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
      } catch (error) {
        tab?.close();
        notification.error({ title: t('jsh.toast.docError'), description: getApiErrorMessage(error), placement, duration: 6 });
      } finally {
        setDocBusy(false);
      }
    },
  };
}

type ReviewDecision = ReturnType<typeof useReviewDecision>;

/** Tanlangan so'rov: to'liq ariza (balans, hujjat vaqti) yuklanguncha ro'yxatdagi qator ko'rinadi. */
function DetailPanel({ item, env, decision, oldest, withdrawals }: { item: SelfEmployedApplication; env: ReviewEnv; decision: ReviewDecision; oldest: boolean; withdrawals: readonly Withdrawal[] }) {
  const detail = useSelfEmployedQuery(String(item.id)).data;
  return (
    <ReviewDetail
      key={String(item.id)}
      item={item}
      detail={detail && String(detail.id) === String(item.id) ? detail : undefined}
      env={env}
      oldest={oldest}
      lastWithdrawal={lastWithdrawalOf(withdrawals, String(item.affiliateId))}
      saving={decision.saving}
      onReveal={() => decision.reveal(item)}
      onOpenDocument={() => void decision.openDocument(item)}
      documentBusy={decision.docBusy}
      onApprove={() => decision.open('approve', item)}
      onReject={() => decision.open('reject', item)}
    />
  );
}

function ReviewDialogs({ decision, onDone }: { decision: ReviewDecision; onDone?: () => void }) {
  const { dialog } = decision;
  const detail = useSelfEmployedQuery(dialog ? String(dialog.item.id) : null).data;
  if (!dialog) return null;
  if (dialog.kind === 'approve') {
    return (
      <ApproveReviewDialog
        item={dialog.item}
        saving={decision.saving}
        onClose={decision.close}
        available={detail?.available ?? dialog.item.available ?? null}
        onConfirm={() => decision.approve(dialog.item, onDone)}
      />
    );
  }
  return <RejectReviewDialog item={dialog.item} saving={decision.saving} onClose={decision.close} onConfirm={(reason, comment) => decision.reject(dialog.item, reason, comment, onDone)} />;
}

function Skeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.skeleton} aria-busy>
      {[70, 84, 60, 76].map((width, index) => <span key={index} className={ui.bar} style={{ width: `${width}%` }} />)}
      <FraudSpinner>{t('jsh.loading')}</FraudSpinner>
    </div>
  );
}

/** Telefon (R8): so'rov — alohida sahifa, «Orqaga: JShShIR tekshiruvi». */
function PhoneReviewPage({ id }: { id: string }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const now = useMinuteNow();
  const env = useReviewEnv(now);
  const query = useSelfEmployedQuery(id);
  const withdrawals = useWithdrawalsQuery({ page: 1, limit: PAGE_MAX });
  const decision = useReviewDecision(true);
  const item = query.data ?? null;
  usePageBack({ path: BASE, label: t('jsh.back') });
  usePageTitle(item ? shortPersonName(item.fullName) : t('jsh.title'));
  return (
    <div className={styles.page} data-layout="phone">
      {query.isError ? (
        <section className={ui.card}>
          <FraudErrorBlock title={t('jsh.error.title')} text={t('jsh.detail.missing')} error={query.error} onRetry={() => void query.refetch()} retrying={query.isFetching} />
        </section>
      ) : item ? (
        <ReviewDetail
          item={item}
          detail={query.data}
          env={env}
          oldest={false}
          lastWithdrawal={lastWithdrawalOf(withdrawals.data?.items ?? [], String(item.affiliateId))}
          saving={decision.saving}
          onReveal={() => decision.reveal(item)}
          onOpenDocument={() => void decision.openDocument(item)}
          documentBusy={decision.docBusy}
          onApprove={() => decision.open('approve', item)}
          onReject={() => decision.open('reject', item)}
        />
      ) : (
        <section className={ui.card} aria-busy aria-label={t('jsh.detail.loading')}><Skeleton /></section>
      )}
      <ReviewDialogs decision={decision} onDone={() => void navigate(BASE)} />
    </div>
  );
}

/**
 * «JShShIR tekshiruvi» (FE-20, T01:471, admin-jshshir): navbat (eskisi tepada, 24 soatlik muddat), tanlangan so'rov
 * (JShShIR, hujjat, tekshiruv ro'yxati, qaror), tasdiqlangan va rad etilganlar jadvali. Admin va moliya ochadi;
 * qarorni moliya (va superadmin) qabul qiladi — admin faqat ko'radi.
 */
function ReviewBoard({ phone, routeId }: { phone: boolean; routeId: string | null }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const now = useMinuteNow();
  const env = useReviewEnv(now);
  const [params, setParams] = useSearchParams();
  const view = (VIEWS as readonly string[]).includes(params.get('holat') ?? '') ? params.get('holat') as View : 'PENDING';
  const page = Math.max(1, Number(params.get('sahifa')) || 1);
  const wanted = params.get('id') ?? routeId;
  usePageBack(env.isAdmin ? 'none' : { path: '/finance/withdrawals', label: t('jsh.backFinance') });

  const update = useCallback((patch: Record<string, string | null>) => {
    setParams((current) => {
      const next = new URLSearchParams(current);
      for (const [key, value] of Object.entries(patch)) {
        if (value) next.set(key, value);
        else next.delete(key);
      }
      return next;
    }, { replace: true });
  }, [setParams]);

  const queue = useSelfEmployedPageQuery({ status: 'PENDING', page: 1, limit: QUEUE_LIMIT });
  const table = useSelfEmployedPageQuery({ status: view === 'PENDING' ? 'VERIFIED' : view, page, limit: TABLE_LIMIT });
  const withdrawals = useWithdrawalsQuery({ page: 1, limit: PAGE_MAX });
  const sellers = useSellerCountQuery(env.isAdmin);
  const decision = useReviewDecision(phone);

  const counts = queue.data?.counts ?? null;
  const items = useMemo(() => [...(queue.data?.items ?? [])].sort((a, b) => Date.parse(a.submittedAt) - Date.parse(b.submittedAt)), [queue.data]);
  const late = items.filter((item) => isLate(item, now)).length;
  const selected = phone ? null : items.find((item) => String(item.id) === wanted) ?? items[0] ?? null;
  const select = (item: SelfEmployedApplication) => {
    if (phone) {
      void navigate(`${BASE}/${encodeURIComponent(String(item.id))}`);
      return;
    }
    if (routeId) void navigate(`${BASE}?id=${encodeURIComponent(String(item.id))}`, { replace: true });
    else update({ id: String(item.id) });
  };

  const tabs = (
    <div className={styles.top}>
      <div className={styles.tabs} role="tablist" aria-label={t('jsh.tabs')}>
        {env.isAdmin ? (
          <button type="button" role="tab" aria-selected={false} className={styles.tab} onClick={() => void navigate('/admin/sellers')}>
            {t('jsh.tab.sellers')}
            {sellers.data !== undefined ? <span>{sellers.data}</span> : null}
          </button>
        ) : null}
        <button type="button" role="tab" aria-selected className={styles.tab}>
          {t('jsh.tab.review')}
          {counts ? <span>{counts.PENDING}</span> : null}
        </button>
        {env.isAdmin ? (
          <button type="button" role="tab" aria-selected={false} className={styles.tab} onClick={() => void navigate('/admin/sellers/pages')}>{t('jsh.tab.pages')}</button>
        ) : null}
        {env.isAdmin ? (
          <button type="button" role="tab" aria-selected={false} className={styles.tab} onClick={() => void navigate('/admin/sellers/broadcasts')}>{t('sel.tab.broadcasts')}</button>
        ) : null}
        {env.isAdmin ? (
          <button type="button" role="tab" aria-selected={false} className={styles.tab} onClick={() => void navigate('/admin/sellers/academy')}>{t('sel.tab.academy')}</button>
        ) : null}
        {env.isAdmin ? (
          <button type="button" role="tab" aria-selected={false} className={styles.tab} onClick={() => void navigate('/admin/sellers/rating')}>{t('sel.tab.rating')}</button>
        ) : null}
      </div>
      <span className={styles.refresh}>
        <RefreshCw aria-hidden />
        <span>{rich(t('jsh.refresh'), { time: <strong>{tashkentClock(queue.dataUpdatedAt || now)}</strong> })}</span>
      </span>
    </div>
  );

  const missing = counts?.NOT_SUBMITTED;
  const info = (
    <div className={styles.info} role="note">
      <Info aria-hidden />
      <div>
        <p>{t('jsh.info.title')}</p>
        <p>{t('jsh.info.text')}{missing != null ? ` ${t('jsh.info.missing', { count: missing })}` : ''}</p>
        {env.isAdmin ? <Link to="/admin/sellers">{t('jsh.info.link')}</Link> : null}
      </div>
    </div>
  );

  const cardSub = (value: View) => {
    if (value === 'VERIFIED') return t('jsh.card.VERIFIEDSub');
    if (value === 'REJECTED') return t('jsh.card.REJECTEDSub');
    if (!counts?.PENDING) return t('jsh.card.PENDINGNone');
    return late ? t('jsh.card.PENDINGSub', { waiting: counts.PENDING - late, overdue: late }) : t('jsh.card.PENDINGSubOk', { waiting: counts.PENDING });
  };
  const cards = (
    <div className={styles.cards} role="group" aria-label={t('jsh.filter')}>
      {VIEWS.map((value) => (
        <button
          key={value}
          type="button"
          className={styles.countCard}
          aria-pressed={view === value}
          onClick={() => update({ holat: value === 'PENDING' ? null : value, sahifa: null, id: null })}
          data-testid={`review-card-${value}`}
        >
          <span className={styles.countLabel}><span className={styles.dot} data-tone={value === 'PENDING' ? 'warning' : value === 'VERIFIED' ? 'success' : 'danger'} aria-hidden />{t(`jsh.card.${value}`)}</span>
          <span className={styles.countValue}>{loadingCountText(counts?.[value], queue.isError)}</span>
          <span className={styles.countSub}>{counts ? cardSub(value) : ' '}</span>
        </button>
      ))}
    </div>
  );

  let body;
  if (view !== 'PENDING') {
    body = (
      <section className={styles.tableCard} aria-labelledby="review-table-title">
        <div className={styles.tableHead}>
          <h2 id="review-table-title">{view === 'VERIFIED' ? t('jsh.verified.title', { count: loadingCountText(counts?.VERIFIED, queue.isError) }) : t('jsh.rejected.title', { count: loadingCountText(counts?.REJECTED, queue.isError) })}</h2>
          <p>{view === 'VERIFIED' ? t('jsh.verified.sub') : t('jsh.rejected.sub')}</p>
        </div>
        {table.isError && !table.data ? (
          <FraudErrorBlock title={t('jsh.error.title')} text={t('jsh.error.text')} error={table.error} onRetry={() => void table.refetch()} retrying={table.isFetching} />
        ) : !table.data ? <Skeleton /> : table.data.items.length ? (
          <>
            <ReviewTable view={view} items={table.data.items} env={env} withdrawals={withdrawals.data?.items ?? []} />
            <Pager page={page} pageSize={TABLE_LIMIT} total={table.data.total} onPage={(value) => update({ sahifa: String(value) })} totalLabel={t('jsh.pager', { total: table.data.total })} compact />
          </>
        ) : <p className={styles.small}>{t('jsh.empty.list')}</p>}
      </section>
    );
  } else if (queue.isError && !queue.data) {
    body = (
      <section className={ui.card}>
        <FraudErrorBlock title={t('jsh.error.title')} text={t('jsh.error.text')} error={queue.error} onRetry={() => void queue.refetch()} retrying={queue.isFetching} testId="review-error" />
      </section>
    );
  } else if (!queue.data) {
    body = <section className={ui.card}><Skeleton /></section>;
  } else if (!items.length) {
    body = (
      <section className={ui.card}>
        <div className={styles.empty} data-testid="review-empty">
          <span className={ui.emptyIcon} aria-hidden><ListChecks /></span>
          <h2>{t('jsh.empty.title')}</h2>
          <p>{t('jsh.empty.text')}</p>
          <button type="button" className={ui.btn} onClick={() => update({ holat: 'VERIFIED', sahifa: null, id: null })}>{t('jsh.empty.action')}</button>
        </div>
      </section>
    );
  } else {
    body = (
      <section className={styles.queueBoard} aria-label={t('jsh.queue')}>
        <div className={styles.queue}>
          <div className={styles.queueHead}>
            <h2 id="review-queue-title">{t('jsh.queue.title', { count: counts?.PENDING ?? items.length })}</h2>
            <p>{t('jsh.queue.sub')}</p>
          </div>
          <ul className={styles.queueList} aria-labelledby="review-queue-title" data-testid="review-queue">
            {items.map((item) => {
              const waited = now - Date.parse(item.submittedAt);
              const overdue = isLate(item, now);
              const current = selected && String(selected.id) === String(item.id);
              const name = shortPersonName(item.fullName);
              return (
                <li key={item.id}>
                  <Link
                    to={phone ? `${BASE}/${encodeURIComponent(String(item.id))}` : `${BASE}?id=${encodeURIComponent(String(item.id))}`}
                    className={styles.queueItem}
                    aria-current={current || undefined}
                    aria-label={t('jsh.queue.open', { name, status: overdue ? t('jsh.state.overdue') : t('jsh.state.PENDING') })}
                    onClick={(event) => { event.preventDefault(); select(item); }}
                    data-testid={`review-item-${item.id}`}
                  >
                    {phone ? (
                      // Telefon: avatar yo‘q, qolgan vaqt yirik qatorda, «mavjud» summa o‘ngda
                      <>
                        <span className={styles.queueTop}>
                          <span className={styles.queueName}>{name}</span>
                          <ReviewChip item={item} now={now} />
                        </span>
                        <span className={styles.queueLeft} data-danger={overdue || undefined}>
                          {overdue
                            ? t('jsh.queue.late', { late: duration(waited - REVIEW_LIMIT_MS, t) })
                            : t('jsh.queue.left', { left: duration(REVIEW_LIMIT_MS - waited, t) })}
                        </span>
                        <span className={styles.queueBottom}>
                          <span className={styles.small}>{t('jsh.queue.sent', { time: dayClock(item.submittedAt) })}</span>
                          {item.available ? (
                            <span className={styles.queueSum}><span>{t('jsh.queue.availableLabel')} </span>{t('jsh.queue.sum', { amount: money(item.available) })}</span>
                          ) : null}
                        </span>
                      </>
                    ) : (
                      <>
                        <span className={styles.queueTop}>
                          <span className={styles.queueWho}><ReviewAvatar name={item.fullName} />{name}</span>
                          <ReviewChip item={item} now={now} />
                        </span>
                        <span className={styles.small}>
                          {t('jsh.queue.sent', { time: dayClock(item.submittedAt) })}
                          {overdue ? null : ` · ${t('jsh.queue.left', { left: duration(REVIEW_LIMIT_MS - waited, t) })}`}
                        </span>
                        {overdue ? <span className={styles.small} data-danger>{t('jsh.queue.late', { late: duration(waited - REVIEW_LIMIT_MS, t) })}</span> : null}
                        {item.available ? <span className={styles.small}>{t('jsh.queue.available', { amount: money(item.available) })}</span> : null}
                      </>
                    )}
                  </Link>
                </li>
              );
            })}
          </ul>
          <p className={styles.queueFoot}>{t('jsh.queue.foot')}</p>
        </div>
        {selected ? <DetailPanel item={selected} env={env} decision={decision} oldest={String(items[0].id) === String(selected.id)} withdrawals={withdrawals.data?.items ?? []} /> : null}
      </section>
    );
  }

  return (
    <div className={styles.page} data-layout={phone ? 'phone' : undefined}>
      {tabs}
      {info}
      {cards}
      {body}
      <ReviewDialogs decision={decision} />
    </div>
  );
}

export default function AdminSelfEmployedPage() {
  const { applicationId } = useParams();
  const phone = useMediaQuery('(max-width: 767.98px)');
  if (phone && applicationId) return <PhoneReviewPage id={applicationId} />;
  return <ReviewBoard phone={phone} routeId={applicationId ?? null} />;
}
