import { Check, CircleX, Download, EllipsisVertical, MessageSquareText, Pencil, ScanBarcode, Truck, X } from 'lucide-react';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import type { ShipmentCardView } from '../../../features/wholesalerCabinet/api/shipmentCardApi';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { StatusBadge } from '../../../shared/ui/StatusBadge/StatusBadge';
import type { CardStep, ShipmentPhase, StepState } from '../model/shipmentCard';
import styles from '../WholesalerShipmentPage.module.css';

export type CardAction = 'cancel' | 'edit' | 'sent' | 'dispute' | 'pdf';

const STATE_LABEL = {
  done: 'wc.shipCard.step.state.done',
  current: 'wc.shipCard.step.state.current',
  todo: 'wc.shipCard.step.state.todo',
  cancelled: 'wc.shipCard.step.state.cancelled',
} as const;

function Marker({ state }: { state: StepState }) {
  return (
    <span className={styles.marker} data-state={state} aria-hidden>
      {state === 'done' ? <Check strokeWidth={2.5} /> : state === 'cancelled' ? <X strokeWidth={2.5} /> : null}
    </span>
  );
}

/** «Postavka yo'li» (komponentlar-E §16): belgi, chiziq (bajarilgandan keyin to'q), nom va vaqt. Telefonda tik. */
export function ShipmentSteps({ steps }: { steps: readonly CardStep[] }) {
  const { t } = useTranslation();
  return (
    <ol className={styles.steps} aria-label={t('wc.shipCard.steps')}>
      {steps.map((step, index) => (
        <li key={step.key} aria-current={step.state === 'current' ? 'step' : undefined}>
          <span className={styles.track}>
            <Marker state={step.state} />
            {index < steps.length - 1 ? <span className={styles.connector} data-done={step.state === 'done' || undefined} aria-hidden /> : null}
          </span>
          <span className={styles.stepText}>
            <span className={styles.stepTitle} data-muted={step.state === 'todo' || undefined}>
              {step.title}
              <span className={cabinet.visuallyHidden}> — {t(STATE_LABEL[step.state])}</span>
            </span>
            <span className={styles.stepSub}>{step.sub}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

interface Props {
  shipment: ShipmentCardView;
  phase: ShipmentPhase;
  summary: string;
  steps: readonly CardStep[];
  editing: boolean;
  /** Ko'rinadigan amallar (desktop va planshet); telefonda — pastki panel va ⋯ varag'i. */
  actions: readonly CardAction[];
  pdfBusy: boolean;
  /** Telefonda ⋯ (tahrir va bekor) — faqat e'lon qilingan ariza. */
  phoneMenu: boolean;
  onAction: (action: CardAction) => void;
  onPhoneMenu: () => void;
}

/** Holat kartasi (optovik-postavka-karta): holat belgisi, qator, amallar va «Postavka yo'li». */
export function StatusCard({ shipment, phase, summary, steps, editing, actions, pdfBusy, phoneMenu, onAction, onPhoneMenu }: Props) {
  const { t } = useTranslation();
  const has = (action: CardAction) => actions.includes(action);
  const moreLabel = t('wc.shipCard.action.more', { number: shipment.number });
  return (
    <section className={styles.statusCard} aria-label={t('wc.shipCard.title', { number: shipment.number })} data-testid="shipment-status-card">
      <div className={styles.statusHead}>
        <div className={styles.statusInfo}>
          <div className={styles.badges}>
            <StatusBadge family="shipment" code={shipment.status} />
            {editing ? <Badge tone="neutral" icon={Pencil}>{t('wc.shipCard.editing')}</Badge> : null}
            {phase === 'receiving' ? <Badge tone="warning" icon={ScanBarcode}>{t('wc.shipCard.receiving')}</Badge> : null}
          </div>
          <p className={styles.summary}>{summary}</p>
        </div>
        {editing ? null : (
          <div className={styles.actions}>
            {phase === 'inTransit' ? <span className={styles.actLater}>{t('wc.shipCard.action.actLater')}</span> : null}
            {has('cancel') ? (
              <button type="button" className={`${cabinet.button} ${styles.dangerSoft}`} onClick={() => onAction('cancel')}>
                <CircleX aria-hidden />{t('wc.shipCard.action.cancel')}
              </button>
            ) : null}
            {has('edit') ? (
              <button type="button" className={cabinet.button} onClick={() => onAction('edit')}>
                <Pencil aria-hidden />{t('wc.shipCard.action.edit')}
              </button>
            ) : null}
            {has('sent') ? (
              <button type="button" className={cabinet.primary} onClick={() => onAction('sent')}>
                <Truck aria-hidden />{t('wc.shipCard.action.sent')}
              </button>
            ) : null}
            {has('dispute') ? (
              <button type="button" className={cabinet.button} onClick={() => onAction('dispute')}>
                <MessageSquareText aria-hidden />{t('wc.shipCard.action.dispute')}
              </button>
            ) : null}
            {has('pdf') ? (
              <button
                type="button"
                className={pdfBusy ? `${cabinet.primary} ${styles.primaryBusy}` : cabinet.primary}
                aria-busy={pdfBusy || undefined}
                aria-disabled={pdfBusy || undefined}
                onClick={() => { if (!pdfBusy) onAction('pdf'); }}
              >
                {pdfBusy ? <span className={styles.busySpinner} aria-hidden /> : <Download aria-hidden />}
                {t(pdfBusy ? 'wc.shipCard.action.pdfBusy' : 'wc.shipCard.action.pdf')}
              </button>
            ) : null}
          </div>
        )}
        {phoneMenu && !editing ? (
          <button type="button" className={styles.moreButton} aria-haspopup="menu" aria-label={moreLabel} title={moreLabel} onClick={onPhoneMenu}>
            <EllipsisVertical aria-hidden />
          </button>
        ) : null}
      </div>
      <ShipmentSteps steps={steps} />
    </section>
  );
}
