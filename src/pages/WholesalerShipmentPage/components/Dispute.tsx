import { CircleX, Clock4, MessageSquareText, Reply, Send, Upload, X } from 'lucide-react';
import { useId, useRef, useState } from 'react';
import type { ShipmentCardView, ShipmentDispute } from '../../../features/wholesalerCabinet/api/shipmentCardApi';
import { useShipmentDisputeMutation } from '../../../features/wholesalerCabinet/api/shipmentCardQueries';
import { httpStatus } from '../../../features/wholesalerCabinet/lib/httpStatus';
import cabinet from '../../../features/wholesalerCabinet/ui/cabinet.module.css';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { shortPersonName } from '../../../shared/lib/personName';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { acceptDisputeFiles, DISPUTE_FILE_TYPES } from '../model/shipmentCard';
import styles from '../WholesalerShipmentPage.module.css';
import { SectionHead } from './ActSection';

const MAX_TEXT = 1000;

interface DialogProps {
  shipment: ShipmentCardView;
  open: boolean;
  onClose: () => void;
  onDone: (dispute: ShipmentDispute) => void;
}

/**
 * «Qabul aktiga e'tiroz» (holatlar 4, taklif): omborchi izohi, e'tiroz matni va ilova (rasm yoki PDF). Backendda yo'l
 * hali yo'q — 404/405 da tushunarli matn.
 */
export function DisputeDialog({ shipment, open, onClose, onDone }: DialogProps) {
  const { t } = useTranslation();
  const send = useShipmentDisputeMutation();
  const ids = { text: useId(), files: useId() };
  const input = useRef<HTMLInputElement>(null);
  const [text, setText] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [fileError, setFileError] = useState(false);
  const [tried, setTried] = useState(false);
  const [failure, setFailure] = useState<string | null>(null);
  const textError = tried && !text.trim() ? t('wc.shipCard.dispute.textError') : null;
  const receiver = shipment.receivedBy?.name ? shortPersonName(shipment.receivedBy.name) : '—';
  const actAt = shipment.actAt ?? shipment.receivedAt;

  const reset = () => {
    setText('');
    setFiles([]);
    setFileError(false);
    setTried(false);
    setFailure(null);
  };
  const close = () => {
    if (send.isPending) return;
    reset();
    onClose();
  };
  const submit = () => {
    setTried(true);
    setFailure(null);
    if (!text.trim()) return;
    send.mutate({ id: shipment.id, text: text.trim(), files }, {
      onSuccess: (dispute) => {
        reset();
        onDone(dispute);
      },
      onError: (error) => {
        const status = httpStatus(error);
        setFailure(status === 404 || status === 405 ? t('wc.shipCard.dispute.unsupported') : getApiErrorMessage(error));
      },
    });
  };
  const addFiles = (list: FileList | null) => {
    if (!list) return;
    const next = acceptDisputeFiles(files, Array.from(list));
    setFiles(next.files);
    setFileError(next.rejected);
  };

  return (
    <Dialog
      open={open}
      title={t('wc.shipCard.dispute.title')}
      description={t('wc.shipCard.dispute.sub', { number: shipment.number, declared: shipment.declared, accepted: shipment.accepted, defect: shipment.defect })}
      icon={<MessageSquareText size={20} />}
      tone="neutral"
      width={480}
      locked={send.isPending}
      onClose={close}
      testId="shipment-dispute-dialog"
      footer={
        <>
          <DialogCancel onClick={close} disabled={send.isPending}>{t('wc.shipCard.dispute.cancel')}</DialogCancel>
          <DialogPrimary shortcut={false} icon={<Send size={18} aria-hidden />} saving={send.isPending} savingLabel={t('wc.shipCard.dispute.sending')} onClick={submit}>
            {t('wc.shipCard.dispute.send')}
          </DialogPrimary>
        </>
      }
    >
      <div className={styles.dialogStack}>
        {shipment.receiveComment ? (
          <div className={styles.quote}>
            <p>«{shipment.receiveComment}»</p>
            <p>{t('wc.shipCard.dispute.quoteBy', { name: receiver, time: actAt ? tashkentDateTime(actAt) : '—' })}</p>
          </div>
        ) : null}
        <div>
          <div className={styles.labelRow}><label htmlFor={ids.text}>{t('wc.shipCard.dispute.text')}</label></div>
          <textarea
            id={ids.text}
            className={styles.textarea}
            value={text}
            maxLength={MAX_TEXT}
            aria-required
            aria-invalid={textError ? true : undefined}
            aria-describedby={textError ? `${ids.text}-e` : undefined}
            onChange={(event) => setText(event.target.value)}
          />
          {textError ? <p className={styles.fieldError} id={`${ids.text}-e`}><CircleX aria-hidden />{textError}</p> : null}
        </div>
        <div>
          <input
            ref={input}
            id={ids.files}
            type="file"
            multiple
            accept={DISPUTE_FILE_TYPES.join(',')}
            className={cabinet.visuallyHidden}
            tabIndex={-1}
            aria-hidden
            onChange={(event) => {
              addFiles(event.target.files);
              event.target.value = '';
            }}
          />
          <button type="button" className={cabinet.smallButton} aria-describedby={fileError ? `${ids.files}-h` : undefined} title={t('wc.shipCard.dispute.fileHint')} onClick={() => input.current?.click()} disabled={send.isPending}>
            <Upload aria-hidden />{t('wc.shipCard.dispute.attach')}
          </button>
          {files.length ? (
            <ul className={styles.files}>
              {files.map((file, index) => (
                <li key={`${file.name}-${index}`}>
                  <span>{file.name}</span>
                  <button type="button" aria-label={t('wc.shipCard.dispute.removeFile', { name: file.name })} onClick={() => setFiles(files.filter((_, at) => at !== index))}>
                    <X aria-hidden />
                  </button>
                </li>
              ))}
            </ul>
          ) : null}
          {fileError ? <p className={styles.fieldError} id={`${ids.files}-h`} role="alert"><CircleX aria-hidden />{t('wc.shipCard.dispute.fileError')}</p> : null}
        </div>
        <p className={styles.note}>
          {t('wc.shipCard.dispute.note')} <span className={cabinet.tbd}>{t('wc.shipCard.dispute.tbd')}</span>.
        </p>
        {failure ? <div className={cabinet.errorBlock} role="alert"><strong>{t('wc.shipCard.dispute.failed')}</strong><p>{failure}</p></div> : null}
      </div>
    </Dialog>
  );
}

/** Yuborilgan e'tiroz va javob (holatlar 4): «Javob kutilmoqda» yoki «Javob keldi», akt sonlari o'zgarmaydi. */
export function DisputeSection({ shipment, dispute }: { shipment: ShipmentCardView; dispute: ShipmentDispute }) {
  const { t } = useTranslation();
  const answer = dispute.answer;
  const author = answer?.author;
  const authorName = [author?.name ? shortPersonName(author.name) : null, author?.role ? t(`wc.shipCard.role.${author.role}`) : null].filter(Boolean).join(', ') || '—';
  const counts = { declared: shipment.declared, accepted: shipment.accepted, defect: shipment.defect };
  return (
    <section className={cabinet.card} data-testid="shipment-dispute">
      <SectionHead
        title={t('wc.shipCard.dispute.title')}
        sub={t(answer ? 'wc.shipCard.dispute.subAnswered' : 'wc.shipCard.dispute.subSent')}
        badge={answer
          ? <Badge tone="success" icon={Reply}>{t('wc.shipCard.dispute.answered')}</Badge>
          : <Badge tone="warning" icon={Clock4}>{t('wc.shipCard.dispute.waiting')}</Badge>}
      />
      <div className={styles.thread} data-tone="warning">
        <MessageSquareText aria-hidden />
        <div>
          <p className={styles.threadTitle}>{t('wc.shipCard.dispute.yours', { time: tashkentDateTime(dispute.createdAt) })}</p>
          <p className={styles.threadText}>«{dispute.text}»</p>
          {dispute.attachments.length ? <p className={styles.threadMeta}>{t('wc.shipCard.dispute.yourFiles', { names: dispute.attachments.join(', ') })}</p> : null}
          {answer ? null : (
            <p className={styles.threadMeta}>{t('wc.shipCard.dispute.waitingText')} <span className={cabinet.tbd}>{t('wc.shipCard.dispute.tbd')}</span></p>
          )}
        </div>
      </div>
      {answer ? (
        <div className={styles.thread} data-tone="neutral">
          <Reply aria-hidden />
          <div>
            <p className={styles.threadTitle}>{t('wc.shipCard.dispute.answerBy', { name: authorName, time: answer.at ? tashkentDateTime(answer.at) : '—' })}</p>
            <p className={styles.threadText}>«{answer.text}»</p>
            <p className={styles.threadMeta}>
              {t(answer.actChanged ? 'wc.shipCard.dispute.actChanged' : 'wc.shipCard.dispute.actSame', counts)}
              {answer.attachments ? t('wc.shipCard.dispute.files', { count: answer.attachments }) : null}
            </p>
          </div>
        </div>
      ) : null}
    </section>
  );
}
