import { CircleCheck, CircleDot, Send, TriangleAlert } from 'lucide-react';
import type { ReactNode } from 'react';
import type { GradedReturn } from '../../../features/returns/model/returnTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import shared from '../../WarehousePickingPage/WarehousePickingPage.module.css';
import styles from '../WarehouseReturnsPage.module.css';

export type Notice =
  | { kind: 'graded'; code: string; row: GradedReturn }
  | { kind: 'product'; code: string; productName: string }
  | { kind: 'unknown'; code: string }
  | { kind: 'accepted' | 'duplicate' | 'notListed'; code: string; orderId: string | null; productName: string | null };

/** Ogohlantirish bloki (ombor-qaytganlar holatlar 2): sarlavha, matn, o'ngda ixtiyoriy tugma. */
export function NoticeBox({ tone, icon, title, children, action, role = 'status', testId }: {
  tone: 'warning' | 'danger' | 'success' | 'neutral'; icon: ReactNode; title: ReactNode; children?: ReactNode; action?: ReactNode; role?: 'status' | 'alert' | 'note'; testId?: string;
}) {
  return (
    <div className={styles.notice} data-tone={tone} role={role} data-testid={testId}>
      <div>
        {icon}
        <div>
          <p>{title}</p>
          {children ? <p>{children}</p> : null}
        </div>
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

/** Skan natijasi: saralangan, tovar kodi, ro'yxatda yo'q; qabul rejimida — qabul qilindi, takror, Elchi ro'yxatida yo'q. */
export function ScanNotice({ notice, onReport, reporting }: { notice: Notice; onReport: (code: string) => void; reporting: boolean }) {
  const { t } = useTranslation();
  const box = (tone: 'warning' | 'danger' | 'success' | 'neutral', title: ReactNode, text: ReactNode, action?: ReactNode) => (
    <div className={styles.scanNotice}>
      <NoticeBox tone={tone} icon={tone === 'success' ? <CircleCheck aria-hidden /> : tone === 'neutral' ? <CircleDot aria-hidden /> : <TriangleAlert aria-hidden />} title={title} action={action} role={tone === 'warning' || tone === 'danger' ? 'alert' : 'status'} testId="returns-notice">
        {text}
      </NoticeBox>
    </div>
  );
  switch (notice.kind) {
    case 'graded': {
      const { row } = notice;
      const grade = t(row.defective > 0 ? 'rtn.grade.defective' : 'rtn.grade.sellable');
      return box('neutral', t('rtn.notice.gradedTitle', { id: leadNumber(row.orderId) }), t('rtn.notice.gradedText', { grade, time: tashkentClock(Date.parse(row.inspectedAt)), by: row.inspectedBy ?? '—' }));
    }
    case 'product':
      return box('warning', t('rtn.notice.productTitle'), t('rtn.notice.productText', { code: notice.code, product: notice.productName }));
    case 'unknown':
      return box('warning', t('rtn.notice.unknownTitle', { code: notice.code }), t('rtn.notice.unknownText'), (
        <button type="button" className={shared.secondary} onClick={() => onReport(notice.code)} disabled={reporting}><Send aria-hidden />{t('rtn.notice.report')}</button>
      ));
    case 'accepted':
      return box('success', t('rtn.recv.acceptedTitle', { id: leadNumber(notice.orderId ?? notice.code) }), t('rtn.recv.acceptedText', { product: notice.productName ?? '' }));
    case 'duplicate':
      return box('neutral', t('rtn.recv.duplicateTitle', { id: leadNumber(notice.orderId ?? notice.code) }), t('rtn.recv.duplicateText'));
    default:
      // Dizayn (holatlar 2): ro'yxatda yo'q posilka — chetga qo'yiladi va shu yerdan adminga xabar beriladi.
      return box('warning', t('rtn.recv.notListedTitle', { code: notice.orderId ? leadNumber(notice.orderId) : notice.code }), t('rtn.recv.notListedText'), (
        <button type="button" className={shared.secondary} onClick={() => onReport(notice.code)} disabled={reporting}><Send aria-hidden />{t('rtn.notice.report')}</button>
      ));
  }
}
