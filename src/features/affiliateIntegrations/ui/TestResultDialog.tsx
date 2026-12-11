import { CircleCheck, TriangleAlert } from 'lucide-react';
import { useNavigate } from 'react-router-dom';
import { useDeliveryDetailQuery } from '../api/integrationsQueries';
import type { PostbackTestResult } from '../model/integrationTypes';
import { DeliveryDetails } from './DeliveryDetails';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';

interface TestResultDialogProps {
  test: PostbackTestResult;
  code: string;
  journalLink: string;
  retesting: boolean;
  onRetest: () => void;
  onClose: () => void;
}

/** «Sinov natijasi» (sotuvchi-postback-piksel 2 va sotuvchi-sahifa-sozlash holatlari, 560): yuborildi — «Jurnalni ochish / Tayyor»; qabul qilinmadi — «Yopish / Qayta sinash». */
export function TestResultDialog({ test, code, journalLink, retesting, onRetest, onClose }: TestResultDialogProps) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const detail = useDeliveryDetailQuery('postback', test.id);
  const sent = test.status === 'SENT';
  return (
    <Dialog
      open
      title={sent ? t('pb.testDialog.sent') : t('pb.testDialog.failed')}
      description={`${code} · ${tashkentDateTime(test.createdAt)}`}
      icon={sent ? <CircleCheck /> : <TriangleAlert />}
      tone={sent ? 'success' : 'warning'}
      width={560}
      onClose={onClose}
      testId="test-result-dialog"
      footer={sent ? (
        <>
          <DialogCancel onClick={() => { onClose(); void navigate(journalLink); }}>{t('pb.testDialog.journal')}</DialogCancel>
          <DialogPrimary shortcut={false} onClick={onClose}>{t('pb.once.done')}</DialogPrimary>
        </>
      ) : (
        <>
          <DialogCancel onClick={onClose}>{t('pb.close')}</DialogCancel>
          <DialogPrimary shortcut={false} saving={retesting} savingLabel={t('pb.test.sending')} onClick={onRetest}>{t('pb.testDialog.retry')}</DialogPrimary>
        </>
      )}
    >
      <DeliveryDetails
        row={test}
        detail={detail.data ?? null}
        detailState={detail.isPending ? 'loading' : detail.data ? 'ready' : 'missing'}
        fallbackUrl={test.url}
        fallbackBody={test.responseBody}
      />
    </Dialog>
  );
}
