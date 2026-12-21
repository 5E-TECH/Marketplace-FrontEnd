import type { MeasureView } from '../../../features/sellerQuality/lib/sellerQualityLogic';
import type { QualityThresholds, SellerStreamQuality } from '../../../features/sellerQuality/model/sellerQualityTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel } from '../../../shared/ui/Dialog/Dialog';
import { actionLabel, dialogTarget, evidenceText, measureLook, termText, todoText } from '../model/qualityText';
import styles from '../AffiliateQualityPage.module.css';
import { MeasureBadge } from './MeasuresCard';

interface MeasureDialogProps {
  measure: MeasureView | null;
  thresholds: QualityThresholds;
  phone: boolean;
  /** Chora qo'llangan sahifaning hozirgi sifati (server `streams`). */
  stream: SellerStreamQuality | null;
  productName: string | null;
  onClose: () => void;
}

/**
 * Tafsilot (sotuvchi-sifat-choralar.holatlar 6): chora, sahifa, qachon, kim (admin ismi va ID si berilmaydi —
 * «Platforma»), muddat, dalil (admin qarori matni) va «Nima qilish kerak». Telefonda — pastdan varaq.
 * «E’tiroz bildirish» yo'q: tartibi hali belgilanmagan.
 */
export function MeasureDialog({ measure, thresholds, phone, stream, productName, onClose }: MeasureDialogProps) {
  const { t } = useTranslation();
  if (!measure) return null;
  const { tone, icon: Icon } = measureLook(measure.action);
  const page = measure.streamCode ? [measure.streamCode, productName].filter(Boolean).join(' · ') : null;
  return (
    <Dialog
      open
      title={t('sq.dlg.title', { action: actionLabel(t, measure.action), target: dialogTarget(t, measure) })}
      icon={<Icon size={20} />}
      tone={tone}
      width={520}
      onClose={onClose}
      testId="sq-measure-dialog"
      footer={<DialogCancel onClick={onClose}>{t('sq.dlg.close')}</DialogCancel>}
    >
      <div className={`${styles.dialogBody} ${phone ? styles.dialogPhone : ''}`}>
        <dl className={styles.pairs}>
          {phone ? null : <div><dt>{t('sq.dlg.measure')}</dt><dd><MeasureBadge measure={measure} /></dd></div>}
          {page && !phone ? <div><dt>{t('sq.dlg.page')}</dt><dd>{page}</dd></div> : null}
          {measure.leadId ? <div><dt>{t('sq.dlg.lead')}</dt><dd>L-{measure.leadId}</dd></div> : null}
          <div><dt>{t('sq.dlg.when')}</dt><dd>{tashkentDateTime(measure.createdAt)}</dd></div>
          <div><dt>{t('sq.dlg.who')}</dt><dd>{t('sq.dlg.byPlatform')}</dd></div>
          <div><dt>{t('sq.dlg.term')}</dt><dd>{termText(t, measure, thresholds.feeHoldMaxDays)}</dd></div>
        </dl>
        <div className={styles.evidence}><p data-testid="sq-dialog-evidence">{t('sq.dlg.evidence', { text: evidenceText(measure) })}</p></div>
        <p className={styles.todo}>{todoText(t, measure, thresholds, phone, stream)}</p>
      </div>
    </Dialog>
  );
}
