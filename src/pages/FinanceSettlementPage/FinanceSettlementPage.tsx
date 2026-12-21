import { App } from 'antd';
import { Banknote, Check, ChevronLeft, CircleAlert, FileSpreadsheet, FileText, Info, Lock, RefreshCw, Send } from 'lucide-react';
import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { FraudSpinner } from '../../features/adminFraud/ui/FraudStates';
import ui from '../../features/adminFraud/ui/fraudUi.module.css';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { fetchFinanceActPdf } from '../../features/financeSettlements/api/financeSettlementsApi';
import {
  useAnswerDisputeMutation,
  useFinanceActQuery,
  useSettlementSettingsQuery,
  useSettlementStatusQuery,
} from '../../features/financeSettlements/api/financeSettlementsQueries';
import { canMarkPaid, cleanServerMessage, COMMENT_MIN, periodChoices, SETTLEMENTS_PATH } from '../../features/financeSettlements/lib/financeSettlementView';
import { useStateLine } from '../../features/financeSettlements/lib/settlementResponse';
import type { FinanceAct, FinanceDispute } from '../../features/financeSettlements/model/financeSettlementTypes';
import { ResponseBadge, SettlementStateBadge } from '../../features/financeSettlements/ui/SettlementBadges';
import { AnswerField, BankFileDialog, MarkPaidDialog } from '../../features/financeSettlements/ui/SettlementDialogs';
import { useWholesalerLabel } from '../../features/financeSettlements/ui/useWholesalerLabel';
import { httpStatus } from '../../features/wholesalerCabinet/lib/httpStatus';
import { signedMoney } from '../../features/wholesalerCabinet/lib/moneyView';
import { periodLabel } from '../../features/wholesalerCabinet/lib/panelStats';
import { openDispute, payoutOf } from '../../features/wholesalerCabinet/lib/settlementView';
import { getApiErrorMessage } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { tashkentDateTime, tashkentDay } from '../../shared/lib/tashkentTime';
import { useMediaQuery } from '../../shared/lib/useMediaQuery';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import { usePageBack, usePageTitle } from '../../shared/ui/PageHeader/pageTitle';
import { PrintDialog } from '../../shared/ui/PrintDialog/PrintDialog';
import styles from './FinanceSettlementPage.module.css';

const NOT_FOUND = new Set([400, 404]);

/**
 * Optovik akti (FE-51; moliya-optovik-akt №225 — chizilmagan, optovik akt sahifasi va moliya uslubida): holat, summa
 * (optovik kabinetidagi bilan bir xil — `payoutOf`), akt qatorlari, e'tiroz va javob (shu yerda yoziladi), hujjat
 * sanalari, PDF, bank fayli va «To'landi». Tuzatish va to'lovni ushlash backendda yo'q — halol izoh, soxta tugma yo'q.
 */
export default function FinanceSettlementPage() {
  const { settlementId = '' } = useParams();
  const { t } = useTranslation();
  const query = useFinanceActQuery(settlementId);
  usePageTitle(query.data ? t('fws.act.title', { number: query.data.settlement.number }) : null);
  usePageBack({ path: SETTLEMENTS_PATH, label: t('fws.act.back') });

  if (query.isPending) {
    return (
      <section className={styles.stateCard} aria-busy data-testid="fws-act-loading">
        <FraudSpinner>{t('fws.act.loading')}</FraudSpinner>
      </section>
    );
  }
  if (!query.data) {
    const missing = NOT_FOUND.has(httpStatus(query.error) ?? 0);
    return (
      <section className={styles.stateCard} role="alert" data-testid={missing ? 'fws-act-missing' : 'fws-act-error'}>
        <span className={styles.stateIcon} data-tone={missing ? undefined : 'danger'} aria-hidden>{missing ? <Lock /> : <CircleAlert />}</span>
        <h2>{missing ? t('fws.act.missing') : t('fws.act.error')}</h2>
        <p>{missing ? t('fws.act.missingText') : getApiErrorMessage(query.error)}</p>
        <div className={styles.stateActions}>
          {missing ? null : (
            <button type="button" className={ui.btn} onClick={() => void query.refetch()} disabled={query.isFetching}><RefreshCw aria-hidden />{t('fr.error.retry')}</button>
          )}
          <Link className={`${ui.btn} ${ui.primary}`} to={SETTLEMENTS_PATH}><ChevronLeft aria-hidden />{t('fws.act.backList')}</Link>
        </div>
      </section>
    );
  }
  return <ActPage act={query.data} />;
}

type OpenDialog = 'pdf' | 'paid' | 'bank' | null;

function ActPage({ act }: { act: FinanceAct }) {
  const { t } = useTranslation();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const role = useCurrentUserQuery().data?.role;
  const canAct = role === 'FINANCE' || role === 'SUPERADMIN';
  const label = useWholesalerLabel();
  const stateLine = useStateLine();
  const settings = useSettlementSettingsQuery();
  const ready = useSettlementStatusQuery('READY');
  const exported = useSettlementStatusQuery('EXPORTED');
  const [dialog, setDialog] = useState<OpenDialog>(null);
  const { settlement } = act;
  const { items, ...summary } = settlement;
  const wholesaler = label(settlement.wholesalerId, (summary as { wholesalerName?: string | null }).wholesalerName);
  const period = periodLabel(settlement.periodStart, settlement.periodEnd);
  const payout = payoutOf(settlement);
  const sum = (value: number) => t('fws.sum', { amount: formatMoney(value) });
  const quantity = items.reduce((total, item) => total + (item.quantity ?? 0), 0);
  const payable = [...(ready.data?.items ?? []), ...(exported.data?.items ?? [])];

  return (
    <div className={styles.page} data-testid="fws-act" data-status={settlement.status}>
      <section className={styles.statusCard} aria-label={t('fws.act.title', { number: settlement.number })}>
        <div className={styles.statusInfo}>
          <div className={styles.badges}>
            <SettlementStateBadge status={settlement.status} />
            <ResponseBadge act={act} compact />
          </div>
          <p className={styles.summary}><strong>{wholesaler}</strong> · {period} · {stateLine(settlement)}</p>
        </div>
        <div className={styles.actions}>
          <button type="button" className={styles.button} onClick={() => setDialog('pdf')} data-testid="fws-act-pdf"><FileText aria-hidden />{t('fws.act.pdf')}</button>
          {canAct && settlement.status === 'READY' ? (
            <button type="button" className={styles.button} onClick={() => setDialog('bank')} data-testid="fws-act-bank"><FileSpreadsheet aria-hidden />{t('fws.action.bankFile')}</button>
          ) : null}
          {canAct && canMarkPaid(settlement) ? (
            <button type="button" className={`${styles.button} ${styles.primary}`} onClick={() => setDialog('paid')} data-testid="fws-act-paid"><Banknote aria-hidden />{t('fws.exported.mark')}</button>
          ) : null}
        </div>
        {canAct && settlement.status === 'READY' ? <p className={styles.hint}><Info aria-hidden />{t('fws.act.bankHint')}</p> : null}
      </section>

      <div className={styles.columns}>
        <div className={styles.column}>
          <section className={styles.card} aria-labelledby="fws-sum-title" data-testid="fws-act-sum">
            <div className={styles.cardHead}><h2 id="fws-sum-title">{t('fws.act.sum.title')}</h2><span>{t('fws.act.sum.sub')}</span></div>
            <dl className={styles.facts}>
              <div><dt>{t('fws.act.sum.items')}</dt><dd data-testid="fws-act-items-sum">{sum(settlement.totalAmount)}</dd></div>
              <div><dt>{t('fws.act.sum.debt')}</dt><dd>{settlement.debtDeducted ? t('fws.sum', { amount: signedMoney(-settlement.debtDeducted) }) : '—'}</dd></div>
              {settlement.exportedTotal !== null ? <div><dt>{t('fws.act.sum.frozen')}</dt><dd>{sum(settlement.exportedTotal)}</dd></div> : null}
              <div className={styles.total}>
                <dt>{t(settlement.status === 'PAID' ? 'fws.act.sum.paidOut' : 'fws.act.sum.payout')}</dt>
                <dd data-testid="fws-act-payout">{sum(payout)}</dd>
              </div>
              {act.acceptedAt && act.acceptedAmount !== null ? <div><dt>{t('fws.act.sum.accepted')}</dt><dd>{sum(act.acceptedAmount)}</dd></div> : null}
            </dl>
          </section>

          <section className={styles.card} aria-labelledby="fws-items-title" data-testid="fws-act-items">
            <div className={styles.cardHead}><h2 id="fws-items-title">{t('fws.act.items.title')}</h2><span>{t('fws.act.items.sub', { count: formatMoney(settlement.itemsCount) })}</span></div>
            {!items.length ? <p className={styles.note}>{t('fws.act.items.empty')}</p> : phone ? (
              <ul className={styles.itemList}>
                {items.map((item, index) => (
                  <li key={`${item.orderId}-${item.productId ?? ''}-${index}`}>
                    <span className={styles.itemTop}><span className={styles.code}>{item.orderId}</span><strong>{sum(item.amount)}</strong></span>
                    <span className={styles.sub}>
                      {[item.productId ? t('fws.act.items.product', { id: item.productId }) : '—', item.quantity === null ? null : t('fws.act.items.qty', { count: formatMoney(item.quantity) }), tashkentDay(item.deliveredAt)].filter(Boolean).join(' · ')}
                    </span>
                  </li>
                ))}
                <li className={styles.itemTotal}><span>{t('fws.act.items.total')}</span><strong>{sum(settlement.totalAmount)}</strong></li>
              </ul>
            ) : (
              <div className={`${ui.tableWrap} ${styles.tableWrap}`}>
                <table className={ui.table}>
                  <caption>{t('fws.act.items.caption')}</caption>
                  <thead>
                    <tr>
                      <th scope="col">{t('fws.act.items.col.order')}</th>
                      <th scope="col">{t('fws.act.items.col.product')}</th>
                      <th scope="col" data-num>{t('fws.act.items.col.qty')}</th>
                      <th scope="col">{t('fws.act.items.col.delivered')}</th>
                      <th scope="col" data-num>{t('fws.act.items.col.amount')}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {items.map((item, index) => (
                      <tr key={`${item.orderId}-${item.productId ?? ''}-${index}`}>
                        <td className={styles.code}>{item.orderId}</td>
                        <td>{item.productId ? t('fws.act.items.product', { id: item.productId }) : '—'}</td>
                        <td data-num>{item.quantity === null ? '—' : formatMoney(item.quantity)}</td>
                        <td>{tashkentDay(item.deliveredAt)}</td>
                        <td data-num>{sum(item.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                  <tfoot>
                    <tr>
                      <td colSpan={2}><strong>{t('fws.act.items.total')}</strong></td>
                      <td data-num><strong>{formatMoney(quantity)}</strong></td>
                      <td />
                      <td data-num><strong data-testid="fws-act-items-total">{sum(settlement.totalAmount)}</strong></td>
                    </tr>
                  </tfoot>
                </table>
              </div>
            )}
          </section>
        </div>

        <div className={styles.column}>
          <Thread act={act} canAnswer={canAct} />
          <section className={styles.card} aria-labelledby="fws-doc-title" data-testid="fws-act-doc">
            <div className={styles.cardHead}><h2 id="fws-doc-title">{t('fws.act.doc.title')}</h2></div>
            <dl className={ui.pairs}>
              <div><dt>{t('fws.act.doc.wholesaler')}</dt><dd>{wholesaler}</dd></div>
              <div><dt>{t('fws.act.doc.created')}</dt><dd>{tashkentDateTime(settlement.createdAt)}</dd></div>
              <div><dt>{t('fws.act.doc.exported')}</dt><dd>{settlement.exportedAt ? tashkentDateTime(settlement.exportedAt) : <span className={styles.muted}>{t('fws.act.doc.notYet')}</span>}</dd></div>
              <div><dt>{t('fws.act.doc.paid')}</dt><dd>{settlement.paidAt ? tashkentDateTime(settlement.paidAt) : <span className={styles.muted}>{t('fws.act.doc.notYet')}</span>}</dd></div>
              {settlement.paidBy ? <div><dt>{t('fws.act.doc.paidBy')}</dt><dd>{t('fws.act.doc.staff', { id: settlement.paidBy })}</dd></div> : null}
              <div><dt>{t('fws.act.doc.window')}</dt><dd>{t('fws.settings.days', { days: settlement.returnWindowDays })}</dd></div>
            </dl>
          </section>
          <section className={`${styles.card} ${styles.fix}`} aria-labelledby="fws-fix-title" data-testid="fws-act-fix">
            <div className={styles.cardHead}><h2 id="fws-fix-title">{t('fws.act.fix.title')}</h2></div>
            <p className={styles.note}>{t('fws.act.fix.text')}</p>
          </section>
        </div>
      </div>

      {dialog === 'pdf' ? (
        <PrintDialog
          open
          title={t('fws.act.pdfTitle', { number: settlement.number })}
          description={t('fws.act.pdfSub', { period, wholesaler })}
          load={() => fetchFinanceActPdf(settlement)}
          facts={[
            [t('fws.act.pdfFacts.period'), period],
            [t('fws.act.pdfFacts.payout'), sum(payout)],
            [t('fws.act.pdfFacts.state'), t(`wp.act.state.${settlement.status}`)],
          ]}
          previewCaption={t('fws.act.pdfCaption')}
          onClose={() => setDialog(null)}
          testId="fws-pdf-dialog"
        />
      ) : null}
      <MarkPaidDialog settlement={dialog === 'paid' ? summary : null} wholesaler={wholesaler} onClose={() => setDialog(null)} />
      {dialog === 'bank' ? (
        <BankFileDialog
          open
          periods={periodChoices(payable.length ? payable : [settlement])}
          initialPeriod={settlement.periodEnd}
          items={payable}
          settings={settings.data}
          exportedCount={(periodEnd) => (exported.isFetching ? null : (exported.data?.items ?? []).filter((item) => item.periodEnd === periodEnd).length)}
          onClose={() => setDialog(null)}
        />
      ) : null}
    </div>
  );
}

/** «E'tiroz va javoblar» (BE-46): har e'tiroz va moliya javobi; ochiq e'tirozga javob shu yerda yoziladi. */
function Thread({ act, canAnswer }: { act: FinanceAct; canAnswer: boolean }) {
  const { t } = useTranslation();
  const open = openDispute(act);
  const empty = !act.disputes.length && !act.acceptedAt;
  return (
    <section className={styles.card} aria-labelledby="fws-thread-title" data-testid="fws-act-thread">
      <div className={styles.cardHead}><h2 id="fws-thread-title">{t('fws.act.thread.title')}</h2><span>{t('fws.act.thread.sub')}</span></div>
      {empty ? <p className={styles.note}>{t('fws.act.thread.none')}</p> : (
        <ul className={styles.thread}>
          {act.disputes.map((dispute) => (
            <li key={dispute.id} data-testid="fws-thread-item" data-status={dispute.status}>
              <div className={styles.message} data-tone={dispute.status === 'OPEN' ? 'warning' : 'neutral'}>
                <p className={styles.messageMeta}>{t('fws.act.thread.dispute', { when: tashkentDateTime(dispute.createdAt) })}</p>
                <p className={styles.messageText}>{dispute.comment}</p>
              </div>
              {dispute.answer ? (
                <div className={styles.message} data-tone="info" data-testid="fws-thread-answer">
                  <p className={styles.messageMeta}>{t('fws.act.thread.answer', { when: dispute.answeredAt ? tashkentDateTime(dispute.answeredAt) : '—' })}</p>
                  <p className={styles.messageText}>{dispute.answer}</p>
                </div>
              ) : canAnswer && open?.id === dispute.id ? null : <p className={styles.note}>{t('fws.act.thread.waiting')}</p>}
            </li>
          ))}
          {act.acceptedAt ? (
            <li>
              <p className={styles.accepted}><Check aria-hidden />{t('fws.act.thread.accepted', { when: tashkentDateTime(act.acceptedAt), amount: formatMoney(act.acceptedAmount ?? payoutOf(act.settlement)) })}</p>
            </li>
          ) : null}
        </ul>
      )}
      {open && canAnswer ? <ReplyForm dispute={open} /> : null}
    </section>
  );
}

/** Javob formasi: 3–2000 belgi; yuborilgach akt qayta so'raladi (javob ro'yxatda chiqadi). 409 — server matni. */
function ReplyForm({ dispute }: { dispute: FinanceDispute }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const answer = useAnswerDisputeMutation();
  const [comment, setComment] = useState('');
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const submit = () => {
    setTried(true);
    setFailure(null);
    const trimmed = comment.trim();
    if (trimmed.length < COMMENT_MIN) return;
    answer.mutate({ id: dispute.id, comment: trimmed }, {
      onSuccess: () => {
        notification.success({ title: t('fws.answer.done'), description: t('fws.answer.doneText', { number: dispute.settlementNumber }), placement: phone ? 'top' : 'bottomRight', duration: 5 });
        setComment('');
        setTried(false);
      },
      onError: (error) => {
        const text = cleanServerMessage(getApiErrorMessage(error));
        setFailure(text);
        // 409: boshqa xodim javob bergan — akt yangilanib forma yopiladi, xabar yo'qolmasin
        notification.error({ title: t('fws.answer.failed'), description: text, placement: phone ? 'top' : 'bottomRight', duration: 8 });
      },
    });
  };
  return (
    <div className={styles.reply} data-testid="fws-reply">
      <AnswerField value={comment} onChange={setComment} invalid={tried && comment.trim().length < COMMENT_MIN} />
      <p className={styles.note}>{t('fws.answer.note')}</p>
      {failure ? <div className={ui.alert} role="alert"><CircleAlert aria-hidden /><p><strong>{t('fws.answer.failed')}.</strong> {failure}</p></div> : null}
      <button type="button" className={`${styles.button} ${styles.primary}`} onClick={submit} disabled={answer.isPending} aria-busy={answer.isPending || undefined} data-testid="fws-reply-send">
        <Send aria-hidden />{answer.isPending ? t('fws.answer.sending') : t('fws.answer.send')}
      </button>
    </div>
  );
}
