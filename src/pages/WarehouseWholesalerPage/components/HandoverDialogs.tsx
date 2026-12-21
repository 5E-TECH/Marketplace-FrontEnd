import { Ban, FilePlus, Info, PenLine, Printer } from 'lucide-react';
import { useId, useState } from 'react';
import type { WholesalerAct, WholesalerGroup, WholesalerLine } from '../../../features/returns/model/returnTypes';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { tashkentDay } from '../../../shared/lib/tashkentTime';
import { CheckBox, RadioDot } from '../../../shared/ui/CheckBox/CheckBox';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import shared from '../../WarehousePickingPage/WarehousePickingPage.module.css';
import styles from '../WarehouseWholesalerPage.module.css';

/** Backend bekor qilish sababi chegarasi (`WHOLESALER_RETURN_CANCEL_REASON_MAX`). */
const CANCEL_REASON_MAX = 500;

/** «Topshirish akti» (holatlar 1): optovikning brak qatorlari belgilanadi — akt yaratiladi va PDF chop etiladi. */
export function CreateActDialog({ group, saving, onClose, onCreate }: { group: WholesalerGroup; saving: boolean; onClose: () => void; onCreate: (lineIds: string[]) => void }) {
  const { t } = useTranslation();
  const [picked, setPicked] = useState<string[]>(() => group.lines.map((line) => line.id));
  const quantity = group.lines.filter((line) => picked.includes(line.id)).reduce((sum, line) => sum + line.quantity, 0);
  const toggle = (id: string) => setPicked((current) => (current.includes(id) ? current.filter((item) => item !== id) : [...current, id]));
  const lineSub = (line: WholesalerLine) => {
    if (line.source === 'INBOUND') return t('owh.create.lineInbound', { lot: line.lot ?? line.basis });
    if (line.source === 'LOT_RETURN') {
      return [t('owh.create.lineLotReturn', { id: line.basis }), line.pickupDate ? t('owh.reason.pickup', { date: tashkentDay(`${line.pickupDate}T12:00:00+05:00`) }) : null].filter(Boolean).join(' · ');
    }
    return [line.lot, line.basis, line.orderId ? leadNumber(line.orderId) : null].filter(Boolean).join(' · ');
  };
  return (
    <Dialog
      open
      title={t('owh.create.title')}
      description={t('owh.create.sub')}
      icon={<FilePlus />}
      width={520}
      locked={saving}
      onClose={onClose}
      testId="wholesaler-create-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('owh.dlg.cancel')}</DialogCancel>
          <DialogPrimary onClick={() => onCreate(picked)} disabled={!picked.length} saving={saving} savingLabel={t('owh.create.saving')} icon={<Printer aria-hidden />} shortcut={false}>{t('owh.create.submit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dlgBody}>
        <div className={styles.factsBox}>
          <dl className={shared.facts}>
            <div><dt>{t('owh.create.wholesaler')}</dt><dd>{group.wholesalerName}</dd></div>
            <div><dt>{t('owh.create.document')}</dt><dd>{t('owh.create.documentValue')}</dd></div>
            <div><dt>{t('owh.create.number')}</dt><dd><span className={shared.muted}>{t('owh.create.numberValue')}</span></dd></div>
          </dl>
        </div>
        <fieldset className={styles.choices}>
          <legend>{t('owh.create.lines', { count: quantity })}</legend>
          {group.lines.map((line) => {
            const checked = picked.includes(line.id);
            return (
              <label key={line.id} className={styles.choice} data-checked={checked || undefined}>
                <CheckBox checked={checked} onChange={() => toggle(line.id)} />
                <span className={styles.choiceText}>
                  <span>{t('owh.create.line', { product: line.productName, count: line.quantity })}</span>
                  <span>{lineSub(line)}</span>
                </span>
              </label>
            );
          })}
        </fieldset>
        <p className={styles.dlgNote}><Info aria-hidden /><span>{t('owh.create.who')}{t('owh.create.whoAdmin')}</span></p>
      </div>
    </Dialog>
  );
}

/**
 * «Topshirishni yakunlash» (holatlar 4): skan 4 / 4, vakil, e’tiroz va ikki nusxa imzosi.
 * Imzo belgilanmaguncha «Topshirildi» yopiq; e’tiroz bor bo‘lsa — matni majburiy (aktga yoziladi).
 */
export function FinishHandoverDialog({ act, scanned, representative, proxyNo, saving, onClose, onConfirm }: {
  act: WholesalerAct; scanned: number; representative: string; proxyNo: string; saving: boolean; onClose: () => void; onConfirm: (objection: string | null) => void;
}) {
  const { t } = useTranslation();
  const name = useId();
  const noteId = useId();
  const [objection, setObjection] = useState(false);
  const [note, setNote] = useState('');
  const [signed, setSigned] = useState(false);
  const expected = act.lines.reduce((sum, line) => sum + line.quantity, 0);
  const ready = signed && (!objection || note.trim().length > 0);
  return (
    <Dialog
      open
      title={t('owh.finish.title')}
      description={t('owh.finish.sub', { id: act.id, wholesaler: act.wholesalerName, scanned, total: expected })}
      icon={<PenLine />}
      width={480}
      locked={saving}
      onClose={onClose}
      testId="wholesaler-finish-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('owh.dlg.back')}</DialogCancel>
          <DialogPrimary onClick={() => onConfirm(objection ? note.trim() : null)} disabled={!ready} saving={saving} savingLabel={t('owh.finish.saving')} shortcut={false}>{t('owh.finish.submit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dlgBody}>
        <div className={styles.counters}>
          <div><span>{t('owh.finish.inAct')}</span><strong>{expected}</strong></div>
          <div><span>{t('owh.finish.scanned')}</span><strong>{scanned}</strong></div>
          <div><span>{t('owh.finish.diff')}</span><strong data-tone={expected - scanned ? 'danger' : undefined}>{expected - scanned}</strong></div>
          <div><span>{t('owh.finish.after')}</span><strong>0</strong></div>
        </div>
        <dl className={shared.facts}>
          <div><dt>{t('owh.fact.rep')}</dt><dd>{representative} · {t('owh.fact.proxy')} {proxyNo || <span className={shared.muted}>—</span>}</dd></div>
          <div>
            <dt>{t('owh.finish.out')}</dt>
            <dd>{act.lotReturnQuantity > 0 ? t('owh.finish.outMixed', { defect: act.defectQuantity, lot: act.lotReturnQuantity }) : t('owh.finish.outValue', { count: expected })}</dd>
          </div>
          <div><dt>{t('owh.finish.money')}</dt><dd>{t(act.lotReturnQuantity > 0 ? 'owh.finish.moneyMixed' : 'owh.finish.moneyValue')}</dd></div>
        </dl>
        <fieldset className={styles.choices}>
          <legend>{t('owh.finish.objection')}</legend>
          <label className={styles.choice} data-checked={!objection || undefined}>
            <RadioDot name={name} checked={!objection} onChange={() => setObjection(false)} />
            <span className={styles.choiceText}><span>{t('owh.finish.none')}</span><span>{t('owh.finish.noneSub')}</span></span>
          </label>
          <label className={styles.choice} data-checked={objection || undefined}>
            <RadioDot name={name} checked={objection} onChange={() => setObjection(true)} />
            <span className={styles.choiceText}><span>{t('owh.finish.some')}</span><span>{t('owh.finish.someSub')}</span></span>
          </label>
        </fieldset>
        {objection ? (
          <div>
            <label htmlFor={noteId} className={styles.fieldLabel}>{t('owh.finish.note')} <span aria-hidden className={styles.required}>*</span></label>
            <textarea id={noteId} className={styles.textarea} value={note} maxLength={1000} aria-required placeholder={t('owh.finish.notePlaceholder')} onChange={(event) => setNote(event.target.value)} data-testid="wholesaler-objection" />
          </div>
        ) : null}
        <label className={styles.signed}>
          <CheckBox checked={signed} onChange={(event) => setSigned(event.target.checked)} data-testid="wholesaler-signed" />
          <span className={styles.choiceText}><span>{t('owh.finish.signed')}</span><span>{t('owh.finish.signedSub')}</span></span>
        </label>
      </div>
    </Dialog>
  );
}

/**
 * Imzo kutayotgan aktni bekor qilish (vakil kelmadi, akt xato tuzildi): qatorlar yana «Topshirishga tayyor» ga
 * qaytadi, akt tarixda qoladi, optovik kabinetiga xabar boradi. Sabab ixtiyoriy (500 belgigacha).
 */
export function CancelActDialog({ act, saving, onClose, onConfirm }: { act: WholesalerAct; saving: boolean; onClose: () => void; onConfirm: (reason: string | null) => void }) {
  const { t } = useTranslation();
  const reasonId = useId();
  const [reason, setReason] = useState('');
  return (
    <Dialog
      open
      title={t('owh.cancel.title', { id: act.number })}
      description={t('owh.cancel.sub', { wholesaler: act.wholesalerName, count: act.totalQuantity })}
      icon={<Ban />}
      tone="danger"
      width={480}
      locked={saving}
      onClose={onClose}
      testId="wholesaler-cancel-dialog"
      footer={(
        <>
          <DialogCancel onClick={onClose} disabled={saving}>{t('owh.dlg.back')}</DialogCancel>
          <DialogPrimary danger onClick={() => onConfirm(reason.trim() || null)} saving={saving} savingLabel={t('owh.cancel.saving')} shortcut={false}>{t('owh.cancel.submit')}</DialogPrimary>
        </>
      )}
    >
      <div className={styles.dlgBody}>
        <p className={styles.dlgNote}><Info aria-hidden /><span>{t('owh.cancel.text')}</span></p>
        <div>
          <label htmlFor={reasonId} className={styles.fieldLabel}>{t('owh.cancel.reason')}</label>
          <textarea id={reasonId} className={styles.textarea} value={reason} maxLength={CANCEL_REASON_MAX} placeholder={t('owh.cancel.reasonPlaceholder')} onChange={(event) => setReason(event.target.value)} data-testid="wholesaler-cancel-reason" />
        </div>
      </div>
    </Dialog>
  );
}
