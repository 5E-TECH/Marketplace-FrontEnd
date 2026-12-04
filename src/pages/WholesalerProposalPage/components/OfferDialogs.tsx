import { CircleCheck, CircleX, Send, TriangleAlert } from 'lucide-react';
import type { CabinetPricing } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import dialogStyles from '../../../shared/ui/Dialog/Dialog.module.css';
import { formatMoney } from '../../../shared/ui/MoneyText/formatMoney';
import { deliveryModeOf } from '../model/offerForm';
import styles from '../WholesalerProposalPage.module.css';

/** Tarifning bazaviy og'irligi (TZ: 3 kg gacha markazgacha bitta narx) — yuborish ro'yxatidagi izoh uchun. */
const BASE_WEIGHT_GRAMS = 3000;

export interface SubmitSummary {
  name: string;
  category: string;
  basePrice: number;
  weightGrams: number;
  images: number;
  certs: number;
  pricing: CabinetPricing | null;
}

/**
 * Yuborish (optovik-taklif 3.1, 3.4, 3.5): mahsulot va narx, tekshiruv ro'yxati, o'zgartirib bo'lmasligi haqida izoh.
 * Yuborilayotganda oyna yopilmaydi; server xatosida — qizil blok va «Qayta yuborish».
 */
export function SubmitDialog({ open, summary, sending, failure, onClose, onSend }: {
  open: boolean;
  summary: SubmitSummary | null;
  sending: boolean;
  failure: string | null;
  onClose: () => void;
  onSend: () => void;
}) {
  const { t } = useTranslation();
  const calc = summary?.pricing?.calculation ?? null;
  const mode = calc ? deliveryModeOf(calc) : null;
  const visible = calc && mode !== 'FREE' ? calc.delivery.visibleCenter : 0;
  const kg = summary ? String(Math.round(summary.weightGrams / 100) / 10) : '';
  const checks = summary ? [
    t('wc.offer.confirm.contract'),
    t('wc.offer.confirm.required'),
    summary.certs ? t('wc.offer.confirm.files', { images: summary.images, certs: summary.certs }) : t('wc.offer.confirm.filesNoCert', { images: summary.images }),
    t(summary.weightGrams <= BASE_WEIGHT_GRAMS ? 'wc.offer.confirm.weightBase' : 'wc.offer.confirm.weightExtra', { kg }),
  ] : [];
  return (
    <Dialog
      open={open}
      title={t('wc.offer.confirm.title')}
      description={t('wc.offer.confirm.sub')}
      icon={<Send size={20} />}
      locked={sending}
      onClose={onClose}
      testId="offer-submit-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={sending}>{t('wc.offer.confirm.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} saving={sending} savingLabel={t('wc.offer.confirm.sending')} onClick={onSend}>
            {t(failure ? 'wc.offer.confirm.retry' : 'wc.offer.confirm.send')}
          </DialogPrimary>
        </>
      )}
    >
      {summary ? (
        <div className={styles.dialogStack}>
          {failure ? (
            <div className={styles.dialogError} role="alert">
              <CircleX aria-hidden />
              <div>
                <p>{t('wc.offer.confirm.failTitle')}</p>
                <p>{failure}</p>
              </div>
            </div>
          ) : null}
          <dl className={styles.calcList}>
            <div>
              <dt>{t('wc.offer.confirm.product')}</dt>
              <dd>{summary.name}<span>{summary.category}</span></dd>
            </div>
            <div>
              <dt>{t('wc.offer.basePrice')}</dt>
              <dd>
                {t('wc.panel.sum', { amount: formatMoney(summary.basePrice) })}
                {calc ? (
                  <span>
                    {visible
                      ? t('wc.offer.confirm.priceSub', { price: formatMoney(calc.recommended), delivery: formatMoney(visible) })
                      : t('wc.offer.confirm.priceSubFree', { price: formatMoney(calc.recommended) })}
                  </span>
                ) : null}
              </dd>
            </div>
          </dl>
          <ul className={styles.checks}>
            {checks.map((line) => <li key={line}><CircleCheck aria-hidden /><span>{line}</span></li>)}
          </ul>
          <div className={styles.noteBox}><p>{t('wc.offer.confirm.note')}</p></div>
        </div>
      ) : null}
    </Dialog>
  );
}

/** Saqlamasdan chiqish (optovik-taklif 3.2): oxirgi saqlash vaqti, nima yo'qolishi; «Saqlab chiqish» — asosiy. */
export function LeaveDialog({ open, savedWhen, changes, onStay, onDiscard, onSave }: {
  open: boolean;
  savedWhen: string | null;
  changes: string;
  onStay: () => void;
  onDiscard: () => void;
  onSave: () => void;
}) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      title={t('wc.offer.leave.title')}
      description={savedWhen ? t('wc.offer.leave.sub', { when: savedWhen }) : t('wc.offer.leave.subNever')}
      icon={<TriangleAlert size={20} />}
      tone="warning"
      width={440}
      onClose={onStay}
      testId="offer-leave-dialog"
      footer={(
        <>
          <button type="button" className={`${dialogStyles.button} ${styles.discardButton}`} onClick={onDiscard}>{t('wc.offer.leave.discard')}</button>
          <DialogPrimary shortcut={false} onClick={onSave}>{t('wc.offer.leave.save')}</DialogPrimary>
        </>
      )}
    >
      <p className={styles.dialogText}>{t(savedWhen ? 'wc.offer.leave.text' : 'wc.offer.leave.textNever', { changes })}</p>
    </Dialog>
  );
}
