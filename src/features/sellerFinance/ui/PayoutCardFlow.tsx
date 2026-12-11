import { CircleX, CreditCard, ExternalLink, Info, LoaderCircle, Plus, RefreshCw, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { cardLast4, cardSystemName } from '../lib/withdrawalMath';
import type { PayoutCard, Withdrawal } from '../model/sellerFinanceTypes';
import styles from './payoutCard.module.css';
import type { PayoutCardFlow } from './usePayoutCardFlow';

const dayOnly = (iso: string) => tashkentDateTime(iso).slice(0, 10);

/** Karta plitkasi (sotuvchi-karta): tizim, oxirgi 4 raqam, qo'shilgan sana; oynada — «Hozirgi karta · qo‘shilgan …». */
function CardTile({ card, invalid, sub, testId = 'payout-card' }: { card: PayoutCard; invalid?: boolean; sub?: string; testId?: string }) {
  const { t } = useTranslation();
  return (
    <div className={styles.tile} data-testid={testId}>
      <span className={styles.tileTop}>
        <span className={styles.system}><CreditCard aria-hidden />{cardSystemName(card) ?? '—'}</span>
        {invalid ? <span className={styles.invalidChip}><CircleX aria-hidden />{t('sfin.card.invalid')}</span> : null}
      </span>
      <span className={styles.digits}>···· {cardLast4(card.mask)}</span>
      <span className={styles.added}>{sub ?? t('sfin.card.added', { date: dayOnly(card.boundAt) })}</span>
    </div>
  );
}

function Note({ tone, title, children }: { tone: 'danger' | 'info'; title: string; children: ReactNode }) {
  const Icon = tone === 'danger' ? CircleX : Info;
  return (
    <div className={styles.note} data-tone={tone} role={tone === 'danger' ? 'alert' : 'note'}>
      <Icon aria-hidden />
      <div><p className={styles.noteTitle}>{title}</p><p className={styles.noteText}>{children}</p></div>
    </div>
  );
}

/**
 * «To‘lov kartasi» bloki (sotuvchi-karta 1-bo'lim): yo'q, tekshirilmoqda, qo'shilgan, provayder xatosi, yaroqsiz
 * (oxirgi to'lov shu kartaga o'tmagan), pilot (kartani ulash o'chiq — moliya qo'lda o'tkazadi).
 */
export function PayoutCardBlock({ flow, withdrawals, title, privacy, text }: {
  flow: PayoutCardFlow;
  withdrawals: readonly Withdrawal[];
  title: string;
  privacy: string;
  text: string;
}) {
  const { t } = useTranslation();
  const { card, info, phase } = flow;
  const pilot = info?.enabled === false;
  // Yaroqsiz: shu kartaga oxirgi to'lov o'tmagan va undan keyin to'langani yo'q (MOL-6).
  const lastOnCard = card ? withdrawals.find((item) => item.cardMask === card.mask && (item.status === 'PAID' || item.status === 'FAILED')) : undefined;
  const invalid = Boolean(card && lastOnCard?.status === 'FAILED' && Date.parse(lastOnCard.failedAt ?? lastOnCard.createdAt) >= Date.parse(card.boundAt));

  let body: ReactNode;
  let action: ReactNode;
  if (flow.loading) {
    body = <span className={styles.skeleton} aria-label={t('sfin.loading')} />;
    action = null;
  } else if (phase === 'waiting' || phase === 'opening') {
    body = (
      <>
        <div className={styles.checking} role="status">
          <p className={styles.checkingTitle}><LoaderCircle className={styles.spin} aria-hidden />{t('sfin.card.checkingTitle')}</p>
          <p className={styles.small}>{t('sfin.card.checkingText')}</p>
          <span className={styles.skeleton} />
        </div>
        <p className={styles.text}>{text}</p>
      </>
    );
    action = <button type="button" className={styles.button} disabled>{t('sfin.card.waiting')}</button>;
  } else if (phase === 'error') {
    body = (
      <>
        <Note tone="danger" title={t('sfin.card.errorTitle')}>{t('sfin.card.errorText')}</Note>
        <p className={styles.small}>{privacy}</p>
      </>
    );
    action = <button type="button" className={styles.button} onClick={flow.openDialog}><RefreshCw aria-hidden />{t('sfin.card.retry')}</button>;
  } else if (card) {
    body = (
      <>
        <CardTile card={card} invalid={invalid} />
        {invalid ? (
          <div className={styles.note} data-tone="danger" role="alert">
            <TriangleAlert aria-hidden />
            <div>
              <p className={styles.noteTitle}>{t('sfin.card.invalidTitle')}</p>
              <p className={styles.noteText}>{t('sfin.card.invalidText', { reason: lastOnCard?.failReason ?? '—' })}</p>
            </div>
          </div>
        ) : (
          <>
            <p className={styles.text}>{text}</p>
            <p className={styles.small}>{privacy}</p>
          </>
        )}
      </>
    );
    action = pilot ? null : (
      <button type="button" className={invalid ? styles.primary : styles.button} onClick={flow.openDialog}>{t('sfin.card.replace')}</button>
    );
  } else {
    body = (
      <>
        <div className={styles.empty}>
          <span className={styles.emptyIcon} aria-hidden><CreditCard /></span>
          <p className={styles.emptyTitle}>{t('sfin.card.noneTitle')}</p>
          <p className={styles.small}>{pilot ? t('sfin.card.noneTextPilot') : t('sfin.card.noneText')}</p>
        </div>
        {pilot ? <Note tone="info" title={t('sfin.card.pilotTitle')}>{t('sfin.card.pilotText')}</Note> : <p className={styles.small}>{privacy}</p>}
      </>
    );
    action = <button type="button" className={styles.button} onClick={flow.openDialog}><Plus aria-hidden />{t('sfin.card.add')}</button>;
  }

  return (
    <section className={styles.block} aria-labelledby="payout-card-title" data-testid="payout-card-block">
      <h2 id="payout-card-title" className={styles.title}>{title}</h2>
      {body}
      {action}
      <PayoutCardDialog flow={flow} privacy={privacy} />
    </section>
  );
}

/** «Karta qo‘shish» / «Kartani almashtirish» oynasi (sotuvchi-karta 2–3-bo'limlar). */
export function PayoutCardDialog({ flow, privacy }: { flow: PayoutCardFlow; privacy: string }) {
  const { t } = useTranslation();
  const { card, info, phase } = flow;
  const pilot = info?.enabled === false;
  const replacing = Boolean(card);
  const waiting = phase === 'waiting';
  const steps = [
    { title: t('sfin.cardDlg.step1'), sub: t('sfin.cardDlg.step1Sub') },
    { title: t('sfin.cardDlg.step2'), sub: t('sfin.cardDlg.step2Sub') },
    { title: t('sfin.cardDlg.step3'), sub: t('sfin.cardDlg.step3Sub') },
  ];

  let footer: ReactNode;
  if (waiting) footer = <DialogPrimary onClick={flow.closeDialog} shortcut={false}>{t('sfin.close')}</DialogPrimary>;
  else {
    footer = (
      <>
        <DialogCancel onClick={flow.closeDialog} disabled={phase === 'opening'}>{t('sfin.confirm.cancel')}</DialogCancel>
        <DialogPrimary
          onClick={flow.start}
          disabled={pilot}
          saving={phase === 'opening'}
          savingLabel={t('sfin.cardDlg.opening')}
          icon={phase === 'error' ? <RefreshCw size={18} aria-hidden /> : undefined}
          shortcut={false}
        >
          {pilot ? t('sfin.cardDlg.continue') : phase === 'error' ? t('sfin.card.retry') : <>{t('sfin.cardDlg.go')}<ExternalLink size={16} aria-hidden /></>}
        </DialogPrimary>
      </>
    );
  }

  return (
    <Dialog
      open={flow.open}
      title={replacing ? t('sfin.cardDlg.replaceTitle') : t('sfin.cardDlg.addTitle')}
      description={t('sfin.cardDlg.sub')}
      icon={<CreditCard />}
      tone="neutral"
      locked={phase === 'opening'}
      onClose={flow.closeDialog}
      testId="payout-card-dialog"
      footer={footer}
    >
      {waiting ? (
        <div className={styles.waiting} role="status">
          <LoaderCircle className={styles.spinLarge} aria-hidden />
          <p className={styles.emptyTitle}>{t('sfin.cardDlg.waitTitle')}</p>
          <p className={styles.small}>{t('sfin.cardDlg.waitText')}</p>
        </div>
      ) : (
        <div className={styles.dialogBody}>
          {phase === 'error' ? <Note tone="danger" title={t('sfin.card.errorTitle')}>{t('sfin.card.errorText')}</Note> : null}
          {card && !pilot ? (
            <>
              <CardTile card={card} sub={t('sfin.cardDlg.current', { date: dayOnly(card.boundAt) })} testId="payout-card-current" />
              <p className={styles.small}>{t('sfin.cardDlg.replaceNote', { last4: cardLast4(card.mask) })}</p>
            </>
          ) : null}
          <p className={styles.accepted}>{t('sfin.cardDlg.accepted')}<span className={styles.chip}>Uzcard</span><span className={styles.chip}>Humo</span></p>
          {pilot ? <Note tone="info" title={t('sfin.card.pilotTitle')}>{t('sfin.cardDlg.pilotError')}</Note> : null}
          {pilot || phase === 'error' ? null : (
            <ol className={styles.steps}>
              {steps.map((step, index) => (
                <li key={step.title}>
                  <span className={styles.stepNo} aria-hidden>{index + 1}</span>
                  <span><span className={styles.stepTitle}>{step.title}</span><span className={styles.small}>{step.sub}</span></span>
                </li>
              ))}
            </ol>
          )}
          <p className={styles.small}>{privacy}</p>
        </div>
      )}
    </Dialog>
  );
}
