import { Banknote, ReceiptText, Undo2 } from 'lucide-react';
import type { ReactNode } from 'react';
import { CodeBadge } from '../../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { dayOf, dayTimeOf, money, signedMoney } from '../../../features/sellerFinance/lib/financeFormat';
import { cardLabel } from '../../../features/sellerFinance/lib/withdrawalMath';
import type { BalanceMovement } from '../../../features/sellerFinance/model/sellerFinanceTypes';
import styles from '../AffiliateBalancePage.module.css';
import { MovementBadge, NoteBox } from './financeParts';

function Row({ label, children }: { label: string; children: ReactNode }) {
  return <div><dt>{label}</dt><dd>{children}</dd></div>;
}

/** Bosqich qatori (komponentlar-E §16): bajarildi — navy nuqta, keyingisi — kulrang halqa. */
function Steps({ steps }: { steps: { title: string; sub: string; done: boolean }[] }) {
  return (
    <ol className={styles.timeline}>
      {steps.map((step, index) => (
        <li key={step.title} data-state={step.done ? 'done' : 'todo'}>
          <span className={styles.tlDotWrap}><span className={styles.tlDot} aria-hidden /></span>
          {index < steps.length - 1 ? <span className={styles.tlLine} data-done={(step.done && steps[index + 1].done) || undefined} aria-hidden /> : null}
          <span className={styles.tlText}>
            <span className={styles.tlTitle}>{step.title}</span>
            <span className={styles.tlSub}>{step.sub}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/**
 * Yozuv tafsiloti (sotuvchi-balans 4-bo'lim): haq — asosiy haq va ustama hisobi, ushlab turilgan → mavjud;
 * teskari yozuv — asl va teskari yozuv, mavjud manfiy bo'lsa izoh; pul yechish — summa, soliq va karta.
 */
export function MovementDetailDialog({ movement, available, onClose, onOpenWithdrawal }: {
  movement: BalanceMovement;
  available: number | null;
  onClose: () => void;
  onOpenWithdrawal?: () => void;
}) {
  const { t } = useTranslation();
  const som = (value: number) => t('sfin.money', { amount: money(value) });
  const signed = (value: number) => t('sfin.money', { amount: signedMoney(value) });
  const title = `${movement.kind === 'WITHDRAWAL' ? t('sfin.entry.withdrawal') : movement.leadId ?? '—'} · ${signed(movement.amount)}`;
  let description: string;
  let hint: string | null = null;
  let body: ReactNode;

  if (movement.kind === 'REVERSAL') {
    description = t('sfin.detail.reversalSub', { time: dayTimeOf(movement.at) });
    hint = t('sfin.detail.reversalHint');
    body = (
      <>
        <dl className={styles.detailList}>
          <Row label={t('sfin.detail.lead')}>{movement.leadId ?? '—'}</Row>
          {movement.originalAmount !== null && movement.originalAt ? <Row label={t('sfin.detail.original')}>{`${signed(movement.originalAmount)} · ${dayTimeOf(movement.originalAt)}`}</Row> : null}
          <Row label={t('sfin.detail.reversal')}>{`${signed(movement.amount)} · ${dayTimeOf(movement.at)}`}</Row>
        </dl>
        <Steps steps={[
          ...(movement.originalAt && movement.originalAmount !== null ? [{ title: t('sfin.detail.tlDelivered'), sub: `${dayTimeOf(movement.originalAt)} · ${signed(movement.originalAmount)}`, done: true }] : []),
          { title: t('sfin.detail.tlReturned'), sub: `${dayTimeOf(movement.at)} · ${signed(movement.amount)}`, done: true },
        ]} />
        {available !== null && available < 0 ? <NoteBox tone="danger" title={t('sfin.detail.negative', { amount: money(available) })}>{t('sfin.detail.negativeText')}</NoteBox> : null}
      </>
    );
  } else if (movement.kind === 'WITHDRAWAL') {
    description = [movement.cardMask ? cardLabel({ mask: movement.cardMask, system: null }) : null, dayTimeOf(movement.at)].filter(Boolean).join(' · ');
    body = (
      <dl className={styles.detailSums}>
        <div><dt>{t('sfin.summary.requested')}</dt><dd>{som(Math.abs(movement.amount))}</dd></div>
        <div><dt>{t('sfin.col.tax', { percent: 1 })}</dt><dd>{'−'}{som(movement.taxAmount ?? 0)}</dd></div>
        <div data-total><dt>{t('sfin.col.net')}</dt><dd>{som(movement.netAmount ?? 0)}</dd></div>
      </dl>
    );
  } else {
    const held = movement.state === 'HOLD';
    const markup = movement.markup ?? 0;
    const diff = movement.pagePrice !== null && movement.approvedPrice !== null ? movement.pagePrice - movement.approvedPrice : null;
    description = t('sfin.detail.feeSub', { time: dayTimeOf(movement.at) });
    hint = held ? t('sfin.detail.holdHint') : movement.state === 'AVAILABLE' ? t('sfin.detail.availableHint') : movement.reason;
    body = (
      <>
        <dl className={styles.detailList}>
          <Row label={t('sfin.detail.lead')}>{movement.leadId ?? '—'}</Row>
          {movement.streamCode ? <Row label={t('sfin.detail.stream')}><CodeBadge>{movement.streamCode}</CodeBadge></Row> : null}
          {movement.productName ? <Row label={t('sfin.detail.product')}>{movement.productName}</Row> : null}
          {markup > 0 && movement.pagePrice !== null ? <Row label={t('sfin.detail.pagePrice')}>{som(movement.pagePrice)}</Row> : null}
          {movement.baseFee !== null ? <Row label={t('sfin.detail.baseFee')}>{som(movement.baseFee)}</Row> : null}
          {markup > 0 && diff !== null && movement.pagePrice !== null && movement.approvedPrice !== null ? (
            <>
              <Row label={t('sfin.detail.markup')}>{t('sfin.detail.markupCalc', { page: money(movement.pagePrice), approved: money(movement.approvedPrice), diff: money(diff) })}</Row>
              <Row label={t('sfin.detail.share', { percent: Math.round((markup / diff) * 100) })}>{signed(markup)}</Row>
            </>
          ) : null}
          <div data-total><dt>{t('sfin.detail.totalFee')}</dt><dd>{signed(movement.amount)}</dd></div>
        </dl>
        {movement.kind === 'FEE' ? (
          <Steps steps={[
            { title: t('sfin.detail.tlDelivered'), sub: dayTimeOf(movement.at), done: true },
            { title: t('sfin.detail.tlHold'), sub: held ? t('sfin.detail.tlHoldSince', { time: dayTimeOf(movement.at) }) : dayTimeOf(movement.at), done: true },
            { title: t('sfin.detail.tlAvailable'), sub: movement.releasedAt ? t('sfin.detail.tlAvailableAt', { date: dayOf(movement.releasedAt) }) : t('sfin.detail.tlAvailableWait'), done: Boolean(movement.releasedAt) },
          ]} />
        ) : null}
        {movement.kind === 'FEE' ? <p className={styles.small}>{t('sfin.detail.returnNote')}</p> : null}
      </>
    );
  }

  const Icon = movement.kind === 'WITHDRAWAL' ? Banknote : movement.kind === 'REVERSAL' ? Undo2 : ReceiptText;
  return (
    <Dialog
      open
      title={title}
      description={description}
      icon={<Icon />}
      tone={movement.kind === 'REVERSAL' ? 'danger' : movement.kind === 'WITHDRAWAL' ? 'success' : 'neutral'}
      onClose={onClose}
      testId="movement-detail"
      footer={onOpenWithdrawal ? (
        <>
          <DialogCancel onClick={onClose}>{t('sfin.close')}</DialogCancel>
          <DialogPrimary onClick={onOpenWithdrawal} shortcut={false}>{t('sfin.toast.view')}</DialogPrimary>
        </>
      ) : <DialogPrimary onClick={onClose} shortcut={false}>{t('sfin.close')}</DialogPrimary>}
    >
      <div className={styles.detailBody}>
        <div className={styles.statusChips} data-inline>
          <MovementBadge state={movement.state} />
          {hint ? <span className={styles.statusSub}>{hint}</span> : null}
        </div>
        {body}
      </div>
    </Dialog>
  );
}
