import { KeyRound, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { CopyButton } from '../../../shared/ui/CopyButton/CopyButton';
import { Dialog, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import styles from './ShownOnceDialog.module.css';

interface ShownOnceDialogProps {
  open: boolean;
  title: string;
  subtitle: string;
  /** To'liq qiymat — faqat shu oynada (sir yoki API kalit). */
  value: string;
  copyLabel: string;
  warningTitle: string;
  warningText: string;
  /** «Sirni trekerga qo‘ydim», «Kalitni serverimga saqladim». */
  confirmLabel: string;
  onClose: () => void;
  testId?: string;
}

/**
 * «Bir marta ko'rsatiladi» oynasi (sotuvchi-postback-piksel 4, sotuvchi-api-kalitlar 2): qiymat to'liq, «Nusxa olish»,
 * ogohlantirish va tasdiq belgisi. Oyna yopilgach qiymat hech qayerda qolmaydi — backend uni qaytarmaydi.
 * «Tayyor» belgi qo'yilgach yoqiladi; «×» va fon bosish ham yopadi (qiymat baribir nusxalangan bo'lishi mumkin).
 */
export function ShownOnceDialog({ open, title, subtitle, value, copyLabel, warningTitle, warningText, confirmLabel, onClose, testId }: ShownOnceDialogProps) {
  const { t } = useTranslation();
  const [confirmed, setConfirmed] = useState(false);
  return (
    <Dialog
      open={open}
      title={title}
      description={subtitle}
      icon={<KeyRound />}
      tone="success"
      width={480}
      onClose={onClose}
      testId={testId}
      footer={<DialogPrimary shortcut={false} disabled={!confirmed} onClick={onClose}>{t('pb.once.done')}</DialogPrimary>}
    >
      <div className={styles.body}>
        <div className={styles.value}>
          <span data-testid="shown-once-value">{value}</span>
          <CopyButton text={value} label={t('pb.once.copy')} ariaLabel={copyLabel} successMessage={t('pb.once.copied')} size="sm" />
        </div>
        <div className={styles.warning} role="note">
          <TriangleAlert aria-hidden />
          <div>
            <p>{warningTitle}</p>
            <p>{warningText}</p>
          </div>
        </div>
        <label className={styles.confirm}>
          <CheckBox checked={confirmed} onChange={(event) => setConfirmed(event.target.checked)} />
          {confirmLabel}
        </label>
      </div>
    </Dialog>
  );
}
