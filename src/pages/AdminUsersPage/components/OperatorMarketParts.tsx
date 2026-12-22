import { CircleCheck, CircleX, Clock } from 'lucide-react';
import { useId, useState } from 'react';
import ui from '../../../features/adminFraud/ui/fraudUi.module.css';
import { duration, fullDayClock } from '../../../features/financeWithdrawals/lib/withdrawalText';
import { applicantName } from '../../../features/operatorMarket/lib/marketRules';
import { OPERATOR_REJECT_REASONS, type OperatorApplication, type OperatorRejectReason } from '../../../features/operatorMarket/model/operatorMarketTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatUzPhone } from '../../../shared/lib/phone';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { CheckBox } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { initials } from '../../../shared/lib/initials';
import se from '../../AdminSelfEmployedPage/AdminSelfEmployedPage.module.css';

const CHECKS = ['omk.adm.check.pinfl', 'omk.adm.check.certificate', 'omk.adm.check.bank'] as const;
const COMMENT_MAX = 500;

export function MarketAvatar({ name, large = false }: { name: string; large?: boolean }) {
  return <span className={se.avatar} data-size={large ? 'large' : undefined} aria-hidden>{initials(name)}</span>;
}

/** Holat belgisi: Ko‘rib chiqilmoqda, Qabul qilindi, Rad etildi. */
export function MarketChip({ status }: { status: OperatorApplication['status'] }) {
  const { t } = useTranslation();
  if (status === 'APPROVED') return <Badge tone="success" icon={CircleCheck}>{t('omk.adm.state.APPROVED')}</Badge>;
  if (status === 'REJECTED') return <Badge tone="danger" icon={CircleX}>{t('omk.adm.state.REJECTED')}</Badge>;
  return <Badge tone="warning" icon={Clock}>{t('omk.adm.state.PENDING')}</Badge>;
}

/**
 * Tanlangan ariza (JShShIR tekshiruvi sahifasi ko'rinishida): operator, kutish vaqti, yuborgan ma'lumoti, tekshiruv
 * ro'yxati (3 band belgilanmaguncha «Tasdiqlash» o'chiq) va qaror. Qaror qabul qilingan arizada — sabab va kim.
 */
export function MarketDetail({ item, now, saving, onApprove, onReject }: { item: OperatorApplication; now: number; saving: boolean; onApprove: () => void; onReject: () => void }) {
  const { t } = useTranslation();
  const [checked, setChecked] = useState<ReadonlySet<number>>(() => new Set());
  const pending = item.status === 'PENDING';
  const name = applicantName(item);
  const { details } = item;
  const allChecked = checked.size === CHECKS.length;
  const toggle = (index: number, value: boolean) => setChecked((current) => {
    const next = new Set(current);
    if (value) next.add(index);
    else next.delete(index);
    return next;
  });
  return (
    <div className={se.detail} role="region" aria-labelledby={`market-${item.id}`} data-testid="market-detail">
      <div className={se.detailHead}>
        <MarketAvatar name={name} large />
        <div>
          <div className={se.detailTitle}>
            <h2 id={`market-${item.id}`}>{name}</h2>
            <MarketChip status={item.status} />
          </div>
          <p>{t('omk.adm.detail.sub', { phone: formatUzPhone(item.phone), date: fullDayClock(item.submittedAt) })}</p>
        </div>
      </div>

      <dl className={se.facts}>
        <div><dt>{t('omk.facts.pinfl')}</dt><dd data-testid="market-pinfl">{details.pinfl}</dd></div>
        <div><dt>{t('omk.facts.tin')}</dt><dd>{details.tin}</dd></div>
        {pending ? (
          <div><dt>{t('omk.adm.detail.waiting')}</dt><dd>{duration(Math.max(0, now - Date.parse(item.submittedAt)), t)}</dd></div>
        ) : (
          <div><dt>{t('omk.adm.detail.decided')}</dt><dd>{item.decidedAt ? t('omk.adm.detail.decidedValue', { who: item.decidedBy ?? '—', date: fullDayClock(item.decidedAt) }) : '—'}</dd></div>
        )}
      </dl>

      {item.status === 'REJECTED' && (item.rejectReason || item.rejectComment) ? (
        <div className={se.decided} data-testid="market-decided">
          <p>{t('omk.adm.detail.reason')}</p>
          <p>{item.rejectReason ? t(`omk.reason.${item.rejectReason}`) : ''}{item.rejectComment ? `. ${item.rejectComment}` : ''}</p>
        </div>
      ) : null}

      <div className={se.columns}>
        <div>
          <p className={se.label}>{t('omk.adm.detail.sent')}</p>
          <dl className={se.sent}>
            <div><dt>{t('omk.facts.name')}</dt><dd>{name}</dd></div>
            <div><dt>{t('omk.facts.certificate')}</dt><dd>{t('omk.facts.certificateValue', { number: details.certificateNumber, date: details.certificateDate.split('-').reverse().join('.') })}</dd></div>
            <div><dt>{t('omk.facts.bank')}</dt><dd>{t('omk.facts.bankValue', { bank: details.bankName, mfo: details.bankMfo })}</dd></div>
            <div><dt>{t('omk.facts.account')}</dt><dd>{details.bankAccount.replace(/(\d{4})(?=\d)/g, '$1 ')}</dd></div>
            <div><dt>{t('omk.facts.contract')}</dt><dd>{item.contractVersion ? t('omk.facts.contractValue', { version: item.contractVersion }) : '—'}</dd></div>
            {item.resubmissions > 0 ? <div><dt>{t('omk.adm.detail.resubmitted')}</dt><dd>{t('omk.adm.detail.resubmittedValue', { count: item.resubmissions })}</dd></div> : null}
          </dl>
        </div>
        {pending ? (
          <div>
            <p className={se.label}>{t('omk.adm.check.title')}</p>
            <ul className={se.checklist} data-testid="market-checklist">
              {CHECKS.map((key, index) => (
                <li key={key}>
                  <CheckBox id={`market-check-${item.id}-${index}`} checked={checked.has(index)} onChange={(event) => toggle(index, event.target.checked)} />
                  <label htmlFor={`market-check-${item.id}-${index}`}>{t(key)}</label>
                </li>
              ))}
            </ul>
            {!allChecked ? <p className={se.checkHint}>{t('omk.adm.check.hint')}</p> : null}
          </div>
        ) : null}
      </div>

      {pending ? (
        <div className={se.foot}>
          <p>{t('omk.adm.foot')}</p>
          <div className={se.footActions}>
            <button type="button" className={`${ui.btn} ${ui.dangerSoft}`} disabled={saving} onClick={onReject} data-testid="market-reject">
              <CircleX aria-hidden />
              {t('omk.adm.reject')}
            </button>
            <button type="button" className={`${ui.btn} ${ui.primary}`} disabled={!allChecked || saving} onClick={onApprove} data-testid="market-approve">
              <CircleCheck aria-hidden />
              {t('omk.adm.approve')}
            </button>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DialogBox({ item, line }: { item: OperatorApplication; line: string }) {
  const { t } = useTranslation();
  return (
    <div className={se.dlgBox}>
      <strong>{t('omk.adm.dlg.box', { name: applicantName(item), tin: item.details.tin })}</strong>
      <span>{line}</span>
    </div>
  );
}

/** Tasdiqlash: ish joyi ochiladi, haq yoziladi, pul yechish — tasdiqdan keyin. */
export function ApproveMarketDialog({ item, saving, onClose, onConfirm }: { item: OperatorApplication; saving: boolean; onClose: () => void; onConfirm: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      open
      title={t('omk.adm.dlg.approveTitle')}
      description={t('omk.adm.dlg.approveText')}
      icon={<CircleCheck />}
      tone="success"
      width={460}
      locked={saving}
      onClose={onClose}
      testId="market-approve-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('omk.cancel')}</DialogCancel>
          <DialogPrimary onClick={onConfirm} saving={saving} savingLabel={t('omk.saving')} icon={<CircleCheck />} shortcut={false}>{t('omk.adm.approve')}</DialogPrimary>
        </>
      )}
    >
      <div className={se.dlgBody}>
        <DialogBox item={item} line={t('omk.adm.dlg.sentAt', { date: fullDayClock(item.submittedAt) })} />
        <ul className={se.dlgList}>
          <li>{t('omk.adm.dlg.approveOpen')}</li>
          <li>{t('omk.adm.dlg.approveFee')}</li>
          <li>{t('omk.adm.dlg.approveNotify')}</li>
        </ul>
      </div>
    </Dialog>
  );
}

/** Rad etish: sabab va operatorga izoh — ikkalasi majburiy; operator tuzatib qayta yuboradi. */
export function RejectMarketDialog({ item, saving, onClose, onConfirm }: { item: OperatorApplication; saving: boolean; onClose: () => void; onConfirm: (reason: OperatorRejectReason, comment: string) => void }) {
  const { t } = useTranslation();
  const [reason, setReason] = useState<OperatorRejectReason | ''>('');
  const [comment, setComment] = useState('');
  const [touched, setTouched] = useState(false);
  const reasonId = useId();
  const commentId = useId();
  const reasonError = touched && !reason;
  const commentError = touched && !comment.trim();
  const submit = () => {
    setTouched(true);
    if (!reason || !comment.trim() || saving) return;
    onConfirm(reason, comment.trim());
  };
  return (
    <Dialog
      open
      title={t('omk.adm.dlg.rejectTitle')}
      description={t('omk.adm.dlg.rejectText')}
      icon={<CircleX />}
      tone="danger"
      width={480}
      locked={saving}
      onClose={onClose}
      testId="market-reject-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('omk.cancel')}</DialogCancel>
          <DialogPrimary onClick={submit} saving={saving} savingLabel={t('omk.saving')} danger shortcut={false}>{t('omk.adm.reject')}</DialogPrimary>
        </>
      )}
    >
      <div className={se.dlgBody}>
        <DialogBox item={item} line={t('omk.adm.dlg.sentAt', { date: fullDayClock(item.submittedAt) })} />
        <div className={ui.field}>
          <div className={ui.labelRow}>
            <label htmlFor={reasonId}>{t('omk.adm.dlg.reason')} <span className={ui.required} aria-hidden>*</span></label>
          </div>
          <select id={reasonId} className={se.select} value={reason} aria-required aria-invalid={reasonError || undefined} onChange={(event) => setReason(event.target.value as OperatorRejectReason | '')} data-testid="market-reject-reason">
            <option value="">{t('omk.adm.dlg.reasonPlaceholder')}</option>
            {OPERATOR_REJECT_REASONS.map((value) => <option key={value} value={value}>{t(`omk.reason.${value}`)}</option>)}
          </select>
          {reasonError ? <p className={ui.fieldError} role="alert"><CircleX aria-hidden /><span>{t('omk.adm.dlg.reasonRequired')}</span></p> : null}
        </div>
        <div className={ui.field}>
          <div className={ui.labelRow}>
            <label htmlFor={commentId}>{t('omk.adm.dlg.comment')} <span className={ui.required} aria-hidden>*</span></label>
          </div>
          <textarea id={commentId} className={ui.textarea} data-tall value={comment} maxLength={COMMENT_MAX} placeholder={t('omk.adm.dlg.commentPlaceholder')} aria-required aria-invalid={commentError || undefined} onChange={(event) => setComment(event.target.value)} data-testid="market-reject-comment" />
          {commentError ? <p className={ui.fieldError} role="alert"><CircleX aria-hidden /><span>{t('omk.adm.dlg.commentRequired')}</span></p> : null}
        </div>
        <ul className={se.dlgList}>
          <li>{t('omk.adm.dlg.rejectClosed')}</li>
          <li>{t('omk.adm.dlg.rejectResend')}</li>
        </ul>
      </div>
    </Dialog>
  );
}
