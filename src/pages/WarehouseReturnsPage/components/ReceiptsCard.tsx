import { App } from 'antd';
import { CircleCheck, CircleDot, CircleX, Download, FileCheck, Hourglass, TriangleAlert, Truck } from 'lucide-react';
import { useId, useState } from 'react';
import { useCancelReceiptMutation, useFinishReceiptMutation } from '../../../features/returns/api/returnsQueries';
import { receiptCounts, receiptsSummary } from '../../../features/returns/lib/returnRules';
import type { ReceiptsDay, ReturnReceipt, StartReceiptInput } from '../../../features/returns/model/returnTypes';
import { getApiErrorMessage } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { useMediaQuery } from '../../../shared/lib/useMediaQuery';
import { tashkentClock, tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Badge } from '../../../shared/ui/Badge/Badge';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { PageActionBar } from '../../../shared/ui/PageActionBar/PageActionBar';
import shared from '../../WarehousePickingPage/WarehousePickingPage.module.css';
import styles from '../WarehouseReturnsPage.module.css';
import { NoticeBox } from './ScanNotice';

const clock = (iso: string) => tashkentClock(Date.parse(iso));

/** «Elchi kuryeridan qabul» — bugungi tashriflar (QQ aktlari), jami son va kelmagan posilka (taklif). */
export function ReceiptsCard({ day, onPrint }: { day: ReceiptsDay; onPrint: (receipt: ReturnReceipt) => void }) {
  const { t } = useTranslation();
  // Eng yangi tashrif tepada
  const visits = day.items.filter((item) => item.status !== 'CANCELLED' && item.status !== 'OPEN').sort((a, b) => Date.parse(b.arrivedAt) - Date.parse(a.arrivedAt));
  const summary = receiptsSummary(visits);
  return (
    <section className={shared.card} aria-labelledby="returns-receipts" data-testid="returns-receipts">
      <div className={shared.cardHead}>
        <div className={shared.cardTitle}>
          <h2 id="returns-receipts">{t('rtn.visits.title')}</h2>
          <span>{t(visits.length ? 'rtn.visits.sub' : 'rtn.visits.subEmpty')}</span>
        </div>
        {visits.length ? <div className={shared.chips}><Badge tone="neutral" icon={Truck}>{t('rtn.visits.count', { count: visits.length })}</Badge></div> : null}
      </div>
      {visits.length ? (
        <>
          <ul className={styles.visits} aria-label={t('rtn.visits.listAria')}>
            {visits.map((receipt) => {
              const counts = receiptCounts(receipt);
              const missing = receipt.lines.filter((line) => !line.scannedAt).map((line) => leadNumber(line.orderId));
              const missingText = missing.length ? t('rtn.visits.missing', { ids: missing.join(', ') }) : counts.missing > 0 ? t('rtn.visits.missingCount', { count: counts.missing }) : null;
              return (
                <li key={receipt.id}>
                  <span className={styles.visitMain}>
                    <span className={shared.iconCircle}><Truck aria-hidden /></span>
                    <span className={shared.stack}>
                      <span>{t('rtn.visits.visit', { id: receipt.id, time: clock(receipt.arrivedAt) })}</span>
                      <span>{[t('rtn.visits.counts', { expected: counts.expected, scanned: counts.scanned }), missingText].filter(Boolean).join(' · ')}</span>
                    </span>
                  </span>
                  <span className={styles.visitEnd}>
                    {receipt.status === 'SHORT' ? <Badge tone="danger" icon={CircleX}>{t('rtn.visits.short')}</Badge> : <Badge tone="success" icon={CircleCheck}>{t('rtn.visits.full')}</Badge>}
                    <button type="button" className={styles.actLink} aria-label={t('rtn.visits.actAria', { id: receipt.id })} onClick={() => onPrint(receipt)}>{t('rtn.visits.act')}<Download aria-hidden /></button>
                  </span>
                </li>
              );
            })}
          </ul>
          <div className={styles.summary}>
            <div><span>{t('rtn.visits.expected')}</span><strong>{summary.expected}</strong><span>{t('rtn.visits.count', { count: summary.visits })}</span></div>
            <div><span><i />{t('rtn.visits.accepted')}</span><strong>{summary.scanned}</strong><span>{t('rtn.visits.scanned')}</span></div>
            <div>
              <span><i data-kind="missing" />{t('rtn.visits.missingLabel')}</span>
              <strong data-tone={summary.missingCount ? 'danger' : undefined}>{summary.missingCount}</strong>
              <span>{summary.missing.length ? summary.missing.map((line) => `${leadNumber(line.orderId)} · ${line.receiptId}`).join(', ') : summary.missingCount ? visits.filter((item) => receiptCounts(item).missing > 0).map((item) => item.id).join(', ') : '—'}</span>
            </div>
          </div>
          {summary.missing.map((line) => {
            const receipt = visits.find((item) => item.id === line.receiptId);
            return (
              <NoticeBox key={`${line.receiptId}-${line.orderId}`} tone="warning" icon={<TriangleAlert aria-hidden />} title={t('rtn.visits.missingTitle', { id: leadNumber(line.orderId) })} role="note">
                {t('rtn.visits.missingText', { time: receipt ? clock(receipt.arrivedAt) : '—' })}
              </NoticeBox>
            );
          })}
          {/* Backend kelmaganlarni raqam bilan bermaydi (faqat kuryer hujjatidagi son) — har akt uchun bitta ogohlantirish. */}
          {visits.filter((item) => receiptCounts(item).missing > 0 && !item.lines.some((line) => !line.scannedAt)).map((item) => (
            <NoticeBox key={`${item.id}-count`} tone="warning" icon={<TriangleAlert aria-hidden />} title={t('rtn.visits.missingCountTitle', { id: item.id, count: receiptCounts(item).missing })} role="note">
              {item.courierNote ? t('rtn.visits.missingCountNote', { note: item.courierNote }) : t('rtn.visits.missingCountText')}
            </NoticeBox>
          ))}
        </>
      ) : (
        <div className={styles.emptyBlock}>
          <span className={shared.iconCircle}><Truck aria-hidden /></span>
          <p><strong>{t('rtn.visits.emptyTitle')}</strong>{t('rtn.visits.emptyText')}</p>
        </div>
      )}
    </section>
  );
}

/** Qabul rejimi (holatlar 1): Elchi ro'yxati, skanerlangan va qolgan posilkalar; yakunlash — akt 2 nusxa. */
export function ReceivingCard({ receipt, onPrint }: { receipt: ReturnReceipt; onPrint: (receipt: ReturnReceipt) => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const phone = useMediaQuery('(max-width: 767.98px)');
  const cancel = useCancelReceiptMutation();
  const [finishing, setFinishing] = useState(false);
  const counts = receiptCounts(receipt);
  const left = receipt.lines.filter((line) => !line.scannedAt);

  const onCancel = () => {
    cancel.mutateAsync(receipt.id).catch((error: unknown) => notification.error({ title: t('rtn.recv.cancelError'), description: getApiErrorMessage(error), placement: phone ? 'top' : 'bottomRight', duration: 0 }));
  };
  const finishButton = (
    <button type="button" className={shared.primary} data-size="large" disabled={!counts.scanned} onClick={() => setFinishing(true)} data-testid="receipt-finish">
      <FileCheck aria-hidden />{t('rtn.recv.finish')}
    </button>
  );
  // Backend: faqat skansiz akt bekor qilinadi (qabul qilingan posilka qaydi o'chmaydi) — skan bo'lsa tugma yo'q.
  const cancelButton = counts.scanned ? null : <button type="button" className={shared.secondary} onClick={onCancel} disabled={cancel.isPending}>{t('rtn.dlg.cancel')}</button>;

  return (
    <section className={shared.card} aria-labelledby="returns-receiving" data-testid="returns-receiving">
      <div className={shared.cardHead}>
        <div className={shared.cardTitle}>
          <h2 id="returns-receiving">{t('rtn.recv.title', { id: receipt.id })}</h2>
          <span>{t('rtn.recv.sub', { time: clock(receipt.arrivedAt) })} <span className={styles.placeholder}>{receipt.elchiListNo ?? t('rtn.recv.listTbd')}</span></span>
        </div>
        <div className={shared.chips}><Badge tone="warning" icon={Hourglass}>{t('rtn.recv.open')}</Badge></div>
      </div>
      <div className={styles.summary}>
        <div><span>{t('rtn.visits.expected')}</span><strong>{counts.expected}</strong><span>{t('rtn.recv.courierDoc')}</span></div>
        <div><span><i />{t('rtn.recv.scanned')}</span><strong data-testid="receipt-scanned">{counts.scanned}</strong><span>{t('rtn.recv.parcels')}</span></div>
        <div><span><i data-kind="left" />{t('rtn.recv.left')}</span><strong>{counts.missing}</strong><span>{left.map((line) => leadNumber(line.orderId)).join(', ') || (receipt.expectedCount ? t('rtn.recv.leftCount', { count: counts.missing }) : t('rtn.recv.noExpected'))}</span></div>
      </div>
      <div className={styles.bar} role="img" aria-label={t('rtn.recv.barAria', { expected: counts.expected, scanned: counts.scanned })}>
        {counts.scanned ? <span data-kind="scanned" style={{ flex: `${counts.scanned} 1 0px` }} /> : null}
        {counts.missing ? <span style={{ flex: `${counts.missing} 1 0px` }} /> : null}
      </div>
      <ul className={styles.receiptLines} aria-label={t('rtn.recv.linesAria')}>
        {receipt.lines.map((line) => (
          <li key={line.orderId} data-state={line.scannedAt ? 'scanned' : undefined}>
            {line.scannedAt ? <CircleCheck aria-hidden /> : <CircleDot aria-hidden />}
            <span className={`${shared.stack} ${styles.stackGrow}`}>
              <span>{`${leadNumber(line.orderId)} · ${line.productName}`}</span>
              <span>{line.scannedAt ? [line.barcode, t('rtn.recv.scanAt', { time: clock(line.scannedAt) })].filter(Boolean).join(' · ') : t('rtn.recv.waiting')}</span>
            </span>
          </li>
        ))}
      </ul>
      <div className={styles.receiptFoot}>
        {phone ? null : <>{finishButton}{cancelButton}</>}
        <p>{t('rtn.recv.footHint')}</p>
      </div>
      {phone ? <PageActionBar>{cancelButton}{finishButton}</PageActionBar> : null}
      {finishing ? <FinishReceiptDialog receipt={receipt} onClose={() => setFinishing(false)} onDone={(done) => { setFinishing(false); onPrint(done); }} /> : null}
    </section>
  );
}

/** «Elchi'dan qabulni yakunlash»: to'liq — «Yakunlash va chop etish»; yetishmasa — kuryer izohi va «Yetishmaydi deb yakunlash». */
function FinishReceiptDialog({ receipt, onClose, onDone }: { receipt: ReturnReceipt; onClose: () => void; onDone: (receipt: ReturnReceipt) => void }) {
  const { t } = useTranslation();
  const { notification } = App.useApp();
  const finish = useFinishReceiptMutation();
  const noteId = useId();
  const [agreed, setAgreed] = useState(false);
  const [note, setNote] = useState('');
  const counts = receiptCounts(receipt);
  const short = counts.missing > 0;
  const missing = receipt.lines.filter((line) => !line.scannedAt);
  const accepted = receipt.lines.filter((line) => line.scannedAt).map((line) => leadNumber(line.orderId));
  // Backend: kuryer ro'yxatidagidan kam bo'lsa kuryer izohi majburiy (3 belgidan).
  const noteMissing = short && note.trim().length < 3;

  const submit = () => {
    finish.mutateAsync({ id: receipt.id, note: note.trim() || undefined })
      .then((done) => {
        notification.success({ title: t('rtn.recv.done', { id: done.id }), description: t('rtn.recv.doneText', { count: counts.scanned }), placement: 'bottomRight', duration: 5 });
        onDone(done);
      })
      .catch((error: unknown) => notification.error({ title: t('rtn.recv.finishError'), description: getApiErrorMessage(error), placement: 'bottomRight', duration: 0 }));
  };

  return (
    <Dialog
      open
      title={t('rtn.recv.finishTitle')}
      description={short ? t('rtn.recv.finishShortSub', { id: receipt.id, time: clock(receipt.arrivedAt), expected: counts.expected, scanned: counts.scanned }) : t('rtn.recv.finishFullSub', { id: receipt.id, scanned: counts.scanned, expected: counts.expected })}
      icon={<FileCheck />}
      tone={short ? 'warning' : 'action'}
      width={520}
      locked={finish.isPending}
      onClose={onClose}
      testId="receipt-finish-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={finish.isPending}>{t(short ? 'rtn.recv.recount' : 'rtn.dlg.back')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={!agreed || noteMissing} saving={finish.isPending} savingLabel={t('rtn.save.saving')} shortcut={false} icon={<FileCheck aria-hidden />}>
            {t(short ? 'rtn.recv.finishShort' : 'rtn.recv.finishFull')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.dlgBody}>
        <div className={styles.counters}>
          <div><span>{t('rtn.visits.expected')}</span><strong>{counts.expected}</strong></div>
          <div><span>{t('rtn.visits.accepted')}</span><strong>{counts.scanned}</strong></div>
          <div><span>{t('rtn.visits.missingLabel')}</span><strong data-tone={short ? 'danger' : undefined}>{counts.missing}</strong></div>
          <div><span>{t('rtn.recv.toSort')}</span><strong>{counts.scanned}</strong></div>
        </div>
        {short ? (
          <>
            {missing.length ? missing.map((line) => (
              <NoticeBox key={line.orderId} tone="danger" icon={<TriangleAlert aria-hidden />} title={t('rtn.recv.missingTitle', { id: leadNumber(line.orderId), product: line.productName })} role="note">
                {t('rtn.recv.missingText')}
              </NoticeBox>
            )) : (
              <NoticeBox tone="danger" icon={<TriangleAlert aria-hidden />} title={t('rtn.recv.missingCountTitle', { count: counts.missing, expected: counts.expected })} role="note">
                {t('rtn.recv.missingText')}
              </NoticeBox>
            )}
            <div>
              <div className={styles.noteHead}><label htmlFor={noteId}>{t('rtn.recv.courierNote')}</label><span>{t('rtn.recv.courierNoteHint')}</span></div>
              <textarea id={noteId} className={styles.textarea} value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} />
            </div>
          </>
        ) : (
          <div className={styles.dlgBox}>
            <dl className={shared.facts}>
              <div><dt>{t('rtn.recv.act')}</dt><dd>{`${receipt.id} · ${tashkentDateTime(receipt.arrivedAt)}`}</dd></div>
              <div><dt>{t('rtn.recv.gave')}</dt><dd><span className={styles.placeholder}>{t('rtn.recv.courierTbd')}</span></dd></div>
              <div><dt>{t('rtn.recv.orders')}</dt><dd>{accepted.join(', ')}</dd></div>
            </dl>
          </div>
        )}
        <label className={styles.consent}>
          <input type="checkbox" checked={agreed} onChange={(event) => setAgreed(event.target.checked)} />
          <span>{t('rtn.recv.agree')}<span>{t(short ? 'rtn.recv.agreeShort' : 'rtn.recv.agreeHint')}</span></span>
        </label>
      </div>
    </Dialog>
  );
}

/**
 * «Elchi’dan qabul»ni boshlash: kuryer hujjatidagi ro'yxat raqami va posilkalar soni (ikkalasi ixtiyoriy, backend
 * `CreateReturnReceiptDto`). Son berilsa — yakunlashda kam kelgani «Yetishmaydi» bo'ladi va kuryer izohi so'raladi.
 * Taxtada bu oyna chizilmagan (ro'yxat manbai — EQ-06) — E uslubidagi oyna [taklif].
 */
export function StartReceiptDialog({ saving, onClose, onStart }: { saving: boolean; onClose: () => void; onStart: (input: StartReceiptInput) => void }) {
  const { t } = useTranslation();
  const listId = useId();
  const countId = useId();
  const [listNo, setListNo] = useState('');
  const [count, setCount] = useState('');
  const value = count.trim() ? Number(count) : null;
  const invalid = value !== null && (!Number.isInteger(value) || value < 1 || value > 1000);
  const submit = () => {
    if (invalid || saving) return;
    onStart({ elchiListNo: listNo.trim() || undefined, expectedCount: value ?? undefined });
  };

  return (
    <Dialog
      open
      title={t('rtn.start.title')}
      description={t('rtn.start.sub')}
      icon={<Truck />}
      tone="action"
      width={480}
      locked={saving}
      onClose={onClose}
      testId="receipt-start-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('rtn.dlg.back')}</DialogCancel>
          <DialogPrimary onClick={submit} disabled={invalid} saving={saving} savingLabel={t('rtn.save.saving')} shortcut={false} icon={<Truck aria-hidden />}>
            {t('rtn.start.submit')}
          </DialogPrimary>
        </>
      )}
    >
      <div className={styles.dlgBody}>
        <div>
          <div className={styles.noteHead}><label htmlFor={countId}>{t('rtn.start.count')}</label><span>{t('rtn.start.optional')}</span></div>
          <input
            id={countId}
            className={styles.input}
            inputMode="numeric"
            value={count}
            maxLength={4}
            aria-invalid={invalid || undefined}
            aria-describedby={`${countId}-hint`}
            onChange={(event) => setCount(event.target.value.replace(/\D/g, ''))}
            onKeyDown={(event) => { if (event.key === 'Enter') submit(); }}
            data-testid="receipt-start-count"
          />
          <p id={`${countId}-hint`} className={styles.hint} data-tone={invalid ? 'danger' : undefined}>{t(invalid ? 'rtn.start.countInvalid' : 'rtn.start.countHint')}</p>
        </div>
        <div>
          <div className={styles.noteHead}><label htmlFor={listId}>{t('rtn.start.listNo')}</label><span>{t('rtn.start.optional')}</span></div>
          <input id={listId} className={styles.input} value={listNo} maxLength={60} onChange={(event) => setListNo(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') submit(); }} data-testid="receipt-start-list" />
        </div>
      </div>
    </Dialog>
  );
}
