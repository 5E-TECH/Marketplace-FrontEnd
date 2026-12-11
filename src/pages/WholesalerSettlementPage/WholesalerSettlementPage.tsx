import { Check, ChevronLeft, CircleAlert, FileText, Lock, MessageSquareText, RefreshCw, X } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { fetchSettlementActPdf } from '../../features/wholesalerCabinet/api/paymentsApi';
import { useCabinetProductsQuery, useCabinetProfileQuery, useCabinetSettlementQuery } from '../../features/wholesalerCabinet/api/cabinetQueries';
import { PAYMENT_SECTIONS } from '../../features/wholesalerCabinet/lib/cabinetPaths';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { signedMoney } from '../../features/wholesalerCabinet/lib/moneyView';
import { accountTail, periodLabel } from '../../features/wholesalerCabinet/lib/panelStats';
import { actView, canRespond, payoutOf } from '../../features/wholesalerCabinet/lib/settlementView';
import { useActLine } from '../../features/wholesalerCabinet/lib/useActLine';
import type { CabinetSettlement, CabinetSettlementAct } from '../../features/wholesalerCabinet/model/cabinetTypes';
import cabinet from '../../features/wholesalerCabinet/ui/cabinet.module.css';
import { ActBadge } from '../../features/wholesalerCabinet/ui/settlement/ActBadge';
import { AcceptActDialog, DisputeActDialog } from '../../features/wholesalerCabinet/ui/settlement/ActResponseDialogs';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { tashkentDateTime, tashkentDay } from '../../shared/lib/tashkentTime';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { PrintDialog } from '../../shared/ui/PrintDialog/PrintDialog';
import { actSteps, type ActStep } from './model/actSteps';
import styles from './WholesalerSettlementPage.module.css';

const NOT_FOUND = new Set([403, 404]);

/**
 * Akt-sverka sahifasi (optovik-akt — chizilmagan; postavka kartasi va optovik-tolovlar uslubida): holat, «Akt yo'li»,
 * summa (moliya hisobi bilan bir xil — BE-33), akt qatorlari, javoblar (BE-46), rekvizitlar. PDF — backend
 * `GET /wholesaler/settlements/{id}/act.pdf` (hujjat ko'rinishi), qabul va e'tiroz — shu sahifada.
 */
export default function WholesalerSettlementPage() {
  const { settlementId = '' } = useParams();
  const { t } = useTranslation();
  const query = useCabinetSettlementQuery(settlementId);
  usePageTitle(query.data ? t('wp.card.title', { number: query.data.settlement.number }) : null);
  usePageBack({ path: PAYMENT_SECTIONS.acts, label: t('wp.card.back') });

  if (query.isPending) return <ActSkeleton />;
  if (!query.data) {
    if (NOT_FOUND.has(httpStatus(query.error) ?? 0)) return <ForbiddenAct />;
    return <ActError onRetry={() => void query.refetch()} retrying={query.isFetching} />;
  }
  return <ActPage act={query.data} />;
}

type OpenDialog = 'pdf' | 'accept' | 'dispute' | null;

function ActPage({ act }: { act: CabinetSettlementAct }) {
  const { t } = useTranslation();
  const line = useActLine();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const profile = useCabinetProfileQuery();
  const products = useCabinetProductsQuery();
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const { settlement } = act;
  // Ro'yxat kartasi (`items`siz) — qabul va e'tiroz oynalari uchun.
  const { items, ...summary } = settlement;
  const listItem: CabinetSettlement = summary;
  const view = actView(settlement, act);
  const respond = canRespond(settlement, act);
  const payout = payoutOf(settlement);
  const period = periodLabel(settlement.periodStart, settlement.periodEnd);
  const sum = (value: number) => t('wp.sum', { amount: formatMoney(value) });
  const productName = (id: string | null) => {
    if (!id) return t('wp.dash');
    return products.data?.find((item) => item.id === id)?.name ?? id;
  };
  const steps = actSteps(t, act);
  const quantity = items.reduce((total, item) => total + (item.quantity ?? 0), 0);

  const actions = (
    <div className={styles.actions}>
      {respond ? (
        <button type="button" className={cabinet.button} onClick={() => setDialog('dispute')} data-testid="act-dispute">
          <MessageSquareText aria-hidden />{t('wp.act.dispute')}
        </button>
      ) : null}
      <button type="button" className={respond ? cabinet.button : cabinet.primary} onClick={() => setDialog('pdf')} data-testid="act-pdf">
        <FileText aria-hidden />{t('wp.card.pdf')}
      </button>
      {respond ? (
        <button type="button" className={cabinet.primary} onClick={() => setDialog('accept')} data-testid="act-accept">
          <Check aria-hidden />{t('wp.act.acceptShort')}
        </button>
      ) : null}
    </div>
  );

  return (
    <div className={styles.page} data-testid="settlement-page" data-view={view}>
      <section className={styles.statusCard} aria-label={t('wp.card.title', { number: settlement.number })}>
        <div className={styles.statusHead}>
          <div className={styles.statusInfo}>
            <div className={styles.badges}><ActBadge view={view} /></div>
            <p className={styles.summary}>{line(listItem, act, view)}</p>
          </div>
          {actions}
        </div>
        <Steps steps={steps} />
      </section>

      <div className={styles.columns}>
        <div className={styles.left}>
          <section className={cabinet.card} aria-labelledby="act-sum-title" data-testid="act-sum">
            <div className={styles.sectionHead}>
              <div className={styles.sectionTitle}><h2 id="act-sum-title">{t('wp.card.sum.title')}</h2><span>{t('wp.card.sum.sub')}</span></div>
            </div>
            <dl className={styles.facts}>
              <div><dt>{t('wp.card.sum.items')}</dt><dd data-testid="act-sum-items">{sum(settlement.totalAmount)}</dd></div>
              <div>
                <dt>{t('wp.card.sum.debt')}</dt>
                <dd>{settlement.debtDeducted ? t('wp.sum', { amount: signedMoney(-settlement.debtDeducted) }) : t('wp.dash')}</dd>
              </div>
              {settlement.exportedTotal !== null ? (
                <div><dt>{t('wp.card.sum.frozen')}</dt><dd>{sum(settlement.exportedTotal)}</dd></div>
              ) : null}
              <div className={styles.total}>
                <dt>{t(settlement.status === 'PAID' ? 'wp.act.paidOut' : 'wp.card.sum.payout')}</dt>
                <dd data-testid="act-sum-payout">{sum(payout)}</dd>
              </div>
              {act.acceptedAt && act.acceptedAmount !== null ? (
                <div><dt>{t('wp.card.sum.accepted')}</dt><dd>{sum(act.acceptedAmount)}</dd></div>
              ) : null}
            </dl>
          </section>

          <section className={cabinet.card} aria-labelledby="act-items-title" data-testid="act-items">
            <div className={styles.sectionHead}>
              <div className={styles.sectionTitle}>
                <h2 id="act-items-title">{t('wp.card.items.title')}</h2>
                <span>{t('wp.card.items.sub', { count: formatMoney(settlement.itemsCount) })}</span>
              </div>
            </div>
            {items.length === 0 ? (
              <p className={styles.note}>{t('wp.card.items.empty')}</p>
            ) : phone ? (
              <ul className={styles.itemList}>
                {items.map((item) => (
                  <li key={`${item.orderId}-${item.productId ?? ''}`}>
                    <span className={styles.itemTop}><span className={styles.itemOrder}>{item.orderId}</span><span className={styles.itemAmount}>{sum(item.amount)}</span></span>
                    <span className={styles.itemSub}>{[productName(item.productId), item.quantity === null ? null : t('wp.card.items.qty', { count: formatMoney(item.quantity) }), tashkentDay(item.deliveredAt)].filter(Boolean).join(' · ')}</span>
                  </li>
                ))}
                <li className={styles.itemTotal}><span>{t('wp.card.items.total')}</span><span>{sum(settlement.totalAmount)}</span></li>
              </ul>
            ) : (
              <div className={cabinet.tableWrap}>
                <table className={cabinet.table}>
                  <caption className={cabinet.visuallyHidden}>{t('wp.card.items.caption')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('wp.card.items.col.order')}</th>
                      <th scope="col">{t('wp.card.items.col.product')}</th>
                      <th scope="col" data-end>{t('wp.card.items.col.qty')}</th>
                      <th scope="col">{t('wp.card.items.col.delivered')}</th>
                      <th scope="col" data-end>{t('wp.card.items.col.amount')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item) => (
                      <tr key={`${item.orderId}-${item.productId ?? ''}`}>
                        <td className={styles.code}>{item.orderId}</td>
                        <td>{productName(item.productId)}</td>
                        <td data-end>{item.quantity === null ? t('wp.dash') : formatMoney(item.quantity)}</td>
                        <td>{tashkentDay(item.deliveredAt)}</td>
                        <td data-end>{sum(item.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2}>{t('wp.card.items.total')}</td>
                      <td data-end>{formatMoney(quantity)}</td>
                      <td />
                      <td data-end data-testid="act-items-total">{sum(settlement.totalAmount)}</td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </div>

        <div className={styles.right}>
          <Thread act={act} />
          <section className={cabinet.card} aria-labelledby="act-req-title">
            <div className={styles.sectionHead}><div className={styles.sectionTitle}><h2 id="act-req-title">{t('wp.card.req.title')}</h2></div></div>
            <dl className={styles.facts}>
              <div><dt>{t('wp.card.req.bank')}</dt><dd>{profile.data?.bankName || t('wp.dash')}</dd></div>
              <div><dt>{t('wp.card.req.account')}</dt><dd>{profile.data?.bankAccount ? `···· ${accountTail(profile.data.bankAccount)}` : t('wp.dash')}</dd></div>
              <div>
                <dt>{t('wp.card.req.contract')}</dt>
                <dd>{profile.data?.contractNumber ? t('wp.card.req.contractValue', { number: profile.data.contractNumber, date: profile.data.contractDate ? tashkentDay(profile.data.contractDate) : t('wp.dash') }) : t('wp.dash')}</dd>
              </div>
              <div><dt>{t('wp.card.req.window')}</dt><dd>{t('wp.card.req.windowValue', { days: settlement.returnWindowDays })}</dd></div>
            </dl>
          </section>
        </div>
      </div>

      <PrintDialog
        open={dialog === 'pdf'}
        title={t('wp.card.pdfTitle', { number: settlement.number })}
        description={t('wp.card.pdfSub', { period, wholesaler: profile.data?.name ?? t('wp.dash') })}
        load={() => fetchSettlementActPdf(settlement)}
        facts={[
          [t('wp.card.pdfFacts.period'), period],
          [t('wp.card.pdfFacts.payout'), sum(payout)],
          [t('wp.card.pdfFacts.state'), t(`wp.act.state.${view}`)],
        ]}
        previewCaption={t('wp.card.pdfCaption')}
        onClose={() => setDialog(null)}
        testId="act-pdf-dialog"
      />
      <AcceptActDialog settlement={dialog === 'accept' ? listItem : null} onClose={() => setDialog(null)} />
      <DisputeActDialog settlement={dialog === 'dispute' ? listItem : null} onClose={() => setDialog(null)} />
    </div>
  );
}

/** «Akt yo'li» — postavka kartasidagi bosqichlar uslubi (komponentlar-E §16). */
function Steps({ steps }: { steps: readonly ActStep[] }) {
  const { t } = useTranslation();
  return (
    <ol className={styles.steps} aria-label={t('wp.card.steps')} data-testid="act-steps">
      {steps.map((step, index) => (
        <li key={step.key} aria-current={step.state === 'current' ? 'step' : undefined} data-state={step.state}>
          <span className={styles.track}>
            <span className={styles.marker} data-state={step.state} aria-hidden>
              {step.state === 'done' ? <Check strokeWidth={2.5} /> : step.state === 'cancelled' ? <X strokeWidth={2.5} /> : null}
            </span>
            {index < steps.length - 1 ? <span className={styles.connector} data-done={step.state === 'done' || undefined} aria-hidden /> : null}
          </span>
          <span className={styles.stepText}>
            <span className={styles.stepTitle} data-muted={step.state === 'todo' || undefined}>
              {step.title}
              <span className={cabinet.visuallyHidden}> — {t(`wp.card.state.${step.state}`)}</span>
            </span>
            <span className={styles.stepSub}>{step.sub}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** «Javoblar»: e'tirozlar va moliya javoblari (BE-46), qabul qatori. */
function Thread({ act }: { act: CabinetSettlementAct }) {
  const { t } = useTranslation();
  const empty = act.disputes.length === 0 && !act.acceptedAt;
  return (
    <section className={cabinet.card} aria-labelledby="act-thread-title" data-testid="act-thread">
      <div className={styles.sectionHead}>
        <div className={styles.sectionTitle}><h2 id="act-thread-title">{t('wp.card.thread.title')}</h2><span>{t('wp.card.thread.sub')}</span></div>
      </div>
      {empty ? <p className={styles.note}>{t('wp.card.thread.none')}</p> : (
        <ul className={styles.thread}>
          {act.disputes.map((dispute) => (
            <li key={dispute.id} data-testid="act-dispute-item">
              <div className={styles.message} data-tone={dispute.status === 'OPEN' ? 'warning' : 'neutral'}>
                <p className={styles.messageMeta}>{t('wp.card.thread.yours', { when: tashkentDateTime(dispute.createdAt) })}</p>
                <p className={styles.messageText}>{dispute.comment}</p>
              </div>
              {dispute.answer ? (
                <div className={styles.message} data-tone="info">
                  <p className={styles.messageMeta}>{t('wp.card.thread.answer', { when: dispute.answeredAt ? tashkentDateTime(dispute.answeredAt) : t('wp.dash') })}</p>
                  <p className={styles.messageText}>{dispute.answer}</p>
                </div>
              ) : <p className={styles.note}>{t('wp.card.thread.waiting')}</p>}
            </li>
          ))}
          {act.acceptedAt ? (
            <li>
              <p className={styles.accepted}>
                <Check aria-hidden />
                {t('wp.card.thread.accepted', { when: tashkentDateTime(act.acceptedAt), amount: formatMoney(act.acceptedAmount ?? payoutOf(act.settlement)) })}
              </p>
            </li>
          ) : null}
        </ul>
      )}
    </section>
  );
}

function ActSkeleton() {
  const { t } = useTranslation();
  return (
    <div className={styles.page} aria-busy data-testid="settlement-loading">
      <div className={styles.skeleton}>
        <div><span className={`${cabinet.skeleton} ${styles.skelPill}`} /></div>
        <span className={`${cabinet.skeleton} ${styles.skelLine}`} />
        <div className={styles.skelSteps} aria-hidden>
          <span className={cabinet.skeleton} />
          <span className={cabinet.skeleton} />
          <span className={cabinet.skeleton} />
          <span className={cabinet.skeleton} />
        </div>
        <p className={styles.loading} role="status"><span className={styles.busySpinner} aria-hidden />{t('wp.card.loading')}</p>
      </div>
    </div>
  );
}

/** Boshqa optovik akti yoki yo'q akt (backend 403/404). */
function ForbiddenAct() {
  const { t } = useTranslation();
  return (
    <section className={styles.stateCard} data-testid="settlement-forbidden">
      <div className={styles.stateBody}>
        <span className={styles.stateIcon} aria-hidden><Lock /></span>
        <p className={styles.stateLabel}>{t('wp.card.state.label')}</p>
        <h2>{t('wp.card.forbidden')}</h2>
        <p className={styles.stateText}>{t('wp.card.forbiddenText')}</p>
        <div className={styles.stateActions}>
          <Link className={cabinet.primary} to={PAYMENT_SECTIONS.acts}><ChevronLeft aria-hidden />{t('wp.card.back')}</Link>
        </div>
      </div>
    </section>
  );
}

function ActError({ onRetry, retrying }: { onRetry: () => void; retrying: boolean }) {
  const { t } = useTranslation();
  return (
    <section className={styles.stateCard} role="alert" data-testid="settlement-error">
      <div className={styles.stateBody}>
        <span className={styles.stateIcon} data-tone="danger" aria-hidden><CircleAlert /></span>
        <p className={styles.stateLabel}>{t('wp.card.state.label')}</p>
        <h2>{t('wp.card.error')}</h2>
        <p className={styles.stateText}>{t('wp.card.errorText')}</p>
        <div className={styles.stateActions}>
          <button type="button" className={cabinet.primary} onClick={onRetry} disabled={retrying} aria-busy={retrying || undefined}>
            <RefreshCw aria-hidden />{t('wp.card.retry')}
          </button>
        </div>
      </div>
    </section>
  );
}
