import { CalendarX } from 'lucide-react';
import { useState } from 'react';
import { commentReady, type FraudScheduledGroup } from '../../../features/fraudSettings/lib/fraudRules';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortOptionalName } from '../../../shared/lib/personName';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { ChangeList } from './FraudBits';
import { CommentField, SaveError } from './FraudSaveDialog';
import styles from './FraudSection.module.css';

/**
 * «Rejalashtirilgan o‘zgarish bekor qilinsinmi?» (P-SA1 narx 7): joriy qiymatlar ishlashda davom etadi. Izoh
 * majburiy (backend `CancelFraudSettingDto`: 3–500) — audit yozuviga tushadi; xatoda oyna ochiq, izoh joyida.
 */
export function FraudCancelDialog({ group, cancelling, error, onClose, onConfirm }: {
  group: FraudScheduledGroup;
  cancelling: boolean;
  error: unknown;
  onClose: () => void;
  onConfirm: (comment: string) => void;
}) {
  const { t } = useTranslation();
  const [comment, setComment] = useState('');
  const ready = commentReady(comment);
  return (
    <Dialog
      open
      title={t('fs.cx.title')}
      description={t('fs.cx.desc', { name: shortOptionalName(group.changedByName) ?? '—', at: tashkentDateTime(group.createdAt) })}
      icon={<CalendarX />}
      tone="danger"
      width={440}
      locked={cancelling}
      onClose={onClose}
      testId="fraud-cancel-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={cancelling}>{t('fs.cx.back')}</DialogCancel>
          <DialogPrimary onClick={() => { if (ready && !cancelling) onConfirm(comment.trim()); }} disabled={!ready} saving={cancelling} savingLabel={t('fs.cx.cancelling')} shortcut={false} danger>{t('fs.cx.confirm')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.cancelBody}>
        {error ? <SaveError error={error} title={t('fs.cx.failed')} /> : null}
        <ChangeList changes={group.changes} />
        <p className={styles.cancelText}>{t('fs.cx.text', { at: tashkentDateTime(group.effectiveFrom) })}</p>
        <CommentField id="fraud-cancel-comment" value={comment} onChange={setComment} disabled={cancelling} placeholder={t('fs.cx.commentPlaceholder')} />
      </div>
    </Dialog>
  );
}
