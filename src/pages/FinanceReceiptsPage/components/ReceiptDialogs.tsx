import { ArrowLeftRight, Info, Printer, ReceiptText, TriangleAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { amountDiff, goodsAmount } from '../../../features/financeReceipts/lib/receiptRules';
import type { FiscalReceipt } from '../../../features/financeReceipts/model/receiptTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { printPlainText } from '../../../shared/lib/printText';
import { tashkentDate, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel } from '../../../shared/ui/Dialog/Dialog';
import { ReceiptBadge } from './ReceiptBadge';
import { money, problemText, receiptName, receiptPlainText } from './receiptText';
import styles from '../FinanceReceiptsPage.module.css';
import dialog from '../../../shared/ui/Dialog/Dialog.module.css';

const PRINTABLE = new Set(['ISSUED', 'AMOUNT_MISMATCH']);

/**
 * «Chek CH-0184» (moliya-cheklar.holatlar §2): holat, chek qog'ozi (qatorlar, jami, to'lov, komitent, STIR, fiskal belgi),
 * buyurtma va kim chiqargani. Faqat o'qish; «Chop etish» — chek chiqqan bo'lsa (kutilmoqda va chek yo'q — yopiq).
 */
export function ReceiptViewDialog({ item, onClose }: { item: FiscalReceipt | null; onClose: () => void }) {
  const { t } = useTranslation();
  if (!item) return null;
  const printable = PRINTABLE.has(item.status);
  const total = item.receiptAmount ?? item.orderAmount;
  return (
    <Dialog
      open
      title={t('fck.view.title', { name: receiptName(item, t) })}
      description={t(`fck.view.sub.${item.status}`)}
      icon={<ReceiptText />}
      tone={item.status === 'ISSUED' ? 'success' : item.status === 'PENDING' ? 'warning' : 'danger'}
      width={480}
      onClose={onClose}
      testId="fck-view"
      footer={(
        <>
          <button
            type="button"
            className={`${dialog.button} ${dialog.secondary}`}
            disabled={!printable}
            onClick={() => printPlainText(t('fck.print.title', { number: receiptName(item, t) }), receiptPlainText(item, t))}
          >
            <Printer size={18} aria-hidden />
            {t('fck.view.print')}
          </button>
          <DialogCancel onClick={onClose}>{t('fck.view.close')}</DialogCancel>
        </>
      )}
    >
      <div className={styles.dialogStack}>
        <div><ReceiptBadge status={item.status} t={t} /></div>
        {item.status === 'NO_RECEIPT' ? (
          <p className={styles.dialogAlert} role="status" data-testid="fck-view-problem">
            <TriangleAlert aria-hidden />
            <span>{t('fck.view.problem', { what: problemText(item, t) })}</span>
          </p>
        ) : null}
        {item.status === 'ERROR' ? (
          <p className={styles.dialogAlert} role="status">
            <TriangleAlert aria-hidden />
            <span>{t('fck.view.error', { reason: item.errorMessage ?? '—' })}</span>
          </p>
        ) : null}
        <div className={styles.paper}>
          <div className={styles.paperHead}>
            <strong>{item.wholesalerName ?? '—'}</strong>
            <span>{t('fck.view.committent', { tin: item.wholesalerTin ?? '—' })}</span>
          </div>
          <dl className={styles.paperRows}>
            <div><dt>{t('fck.view.receipt', { name: receiptName(item, t) })}</dt><dd>{item.issuedAt ? tashkentDateTime(item.issuedAt) : '—'}</dd></div>
          </dl>
          <dl className={styles.paperRows}>
            {item.items.map((line) => (
              <div key={line.productId}><dt>{line.quantity > 1 ? `${line.name} × ${line.quantity}` : line.name}</dt><dd>{money(line.price * line.quantity)}</dd></div>
            ))}
            <div><dt>{t('fck.view.delivery', { type: item.deliveryType ? t(`fck.delivery.${item.deliveryType}`) : '' })}</dt><dd>{money(item.deliveryAmount)}</dd></div>
          </dl>
          <dl className={styles.paperRows}>
            <div data-strong><dt>{t('fck.view.total')}</dt><dd>{money(total)}</dd></div>
            <div><dt>{t('fck.view.payment')}</dt><dd>{item.paymentMethod ? t(`fck.payment.${item.paymentMethod}`) : '—'}</dd></div>
          </dl>
          <dl className={styles.paperRows}>
            <div><dt>{t('fck.view.wholesaler')}</dt><dd>{item.wholesalerName ?? '—'}</dd></div>
            <div><dt>{t('fck.view.wholesalerTin')}</dt><dd>{item.wholesalerTin ?? '—'}</dd></div>
            <div>
              <dt>{t('fck.view.fiscalSign')}</dt>
              <dd data-tone={item.fiscalSign ? undefined : 'warning'}>{item.fiscalSign ?? (item.status === 'PENDING' ? t('fck.view.waiting') : '—')}</dd>
            </div>
            {item.items.map((line) => (
              <div key={`mxik-${line.productId}`}>
                <dt>{t('fck.view.codes', { name: line.name })}</dt>
                <dd data-tone={line.mxikCode && line.packageCode ? undefined : 'danger'}>{[line.mxikCode ?? t('fck.view.noCode'), line.packageCode ?? t('fck.view.noCode')].join(' · ')}</dd>
              </div>
            ))}
          </dl>
          {item.receiptUrl ? <a className={styles.paperLink} href={item.receiptUrl} target="_blank" rel="noreferrer">{t('fck.view.link')}</a> : null}
        </div>
        <dl className={styles.facts}>
          <div><dt>{t('fck.view.order')}</dt><dd className={styles.orderLink}>{item.orderNumber}</dd></div>
          <div><dt>{t('fck.view.delivered')}</dt><dd>{tashkentDateTime(item.deliveredAt)}</dd></div>
          <div><dt>{t('fck.view.issuer')}</dt><dd>{item.issuer ? t(`fck.issuer.${item.issuer}`) : t('fck.view.notRequested')}</dd></div>
          <div><dt>{t('fck.view.orderAmount')}</dt><dd>{t('fck.sum', { amount: money(item.orderAmount) })}</dd></div>
        </dl>
        <p className={styles.readOnly}><Info aria-hidden /><span>{t('fck.view.readOnly')}</span></p>
      </div>
    </Dialog>
  );
}

/**
 * «Chek summasi farq qiladi» (moliya-cheklar.holatlar §5): buyurtmada (muhrlangan) va chekda (Elchi yig'gani), farq,
 * chek va sverka; «Sverkani ochish» — Elchi sverkasi (farq Elchi o'tkazmasida ham chiqadi, o'sha yerda hal qilinadi).
 */
export function MismatchDialog({ item, onClose }: { item: FiscalReceipt | null; onClose: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  if (!item) return null;
  const diff = amountDiff(item) ?? 0;
  const delivery = item.deliveryType ? t(`fck.delivery.${item.deliveryType}`) : '';
  return (
    <Dialog
      open
      title={t('fck.mismatch.title')}
      description={`${item.orderNumber} · ${item.items[0]?.name ?? ''}${delivery ? ` · ${delivery}` : ''}`}
      icon={<TriangleAlert />}
      tone="danger"
      width={480}
      onClose={onClose}
      testId="fck-mismatch"
      footer={(
        <>
          <DialogCancel onClick={onClose}>{t('fck.view.close')}</DialogCancel>
          <button type="button" className={`${dialog.button} ${dialog.primary}`} onClick={() => void navigate(`/finance?kun=${encodeURIComponent(tashkentDate(Date.parse(item.deliveredAt)))}`)}>
            <ArrowLeftRight size={18} aria-hidden />
            {t('fck.mismatch.sverka')}
          </button>
        </>
      )}
    >
      <div className={styles.dialogStack}>
        <div className={styles.compare}>
          <div>
            <span>{t('fck.mismatch.order')}</span>
            <strong>{money(item.orderAmount)} <small>{t('fck.som')}</small></strong>
            <span>{t('fck.mismatch.orderSub', { goods: money(goodsAmount(item)), delivery, amount: money(item.deliveryAmount) })}</span>
          </div>
          <div data-danger>
            <span>{t('fck.mismatch.receipt')}</span>
            <strong>{money(item.receiptAmount ?? 0)} <small>{t('fck.som')}</small></strong>
            <span>{item.issuedAt ? t('fck.mismatch.receiptSub', { when: tashkentDateTime(item.issuedAt) }) : '—'}</span>
          </div>
        </div>
        <dl className={styles.facts}>
          <div><dt>{t('fck.mismatch.diff')}</dt><dd data-testid="fck-mismatch-diff">{t('fck.sum', { amount: money(diff) })}</dd></div>
          <div><dt>{t('fck.mismatch.receiptRow')}</dt><dd>{t('fck.mismatch.receiptValue', { name: receiptName(item, t) })}</dd></div>
          <div><dt>{t('fck.mismatch.sverkaRow')}</dt><dd>{t('fck.mismatch.sverkaValue')}</dd></div>
        </dl>
        <p className={styles.readOnly}><ArrowLeftRight aria-hidden /><span>{t('fck.mismatch.note')}</span></p>
        <p className={styles.readOnly}><Info aria-hidden /><span>{t('fck.mismatch.fix')}</span></p>
      </div>
    </Dialog>
  );
}
