import { LogOut, TriangleAlert } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import gateStyles from '../../../features/wholesalerCabinet/ui/gate/gate.module.css';

/** «Ro‘yxatdan chiqasizmi?» (optovik-royxat §5): qoralama qoladi, shartnoma belgilari saqlanmaydi. */
export function LeaveDialog({ open, onStay, onLeave }: { open: boolean; onStay: () => void; onLeave: () => void }) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      title={t('wc.reg.leaveTitle')}
      description={t('wc.reg.leaveSub')}
      icon={<LogOut size={20} />}
      tone="neutral"
      onClose={onStay}
      footer={
        <>
          <DialogCancel onClick={onStay}>{t('wc.reg.stay')}</DialogCancel>
          <DialogPrimary shortcut={false} onClick={onLeave}>{t('wc.reg.leave')}</DialogPrimary>
        </>
      }
    >
      <p className={gateStyles.dialogText}>{t('wc.reg.leaveText')}</p>
      <div className={gateStyles.facts}>
        <dl>
          <div>
            <dt>{t('wc.reg.leaveSaved')}</dt>
            <dd>{t('wc.reg.leaveSavedValue')}</dd>
          </div>
          <div>
            <dt>{t('wc.reg.leaveNotSaved')}</dt>
            <dd>{t('wc.reg.leaveNotSavedValue')}</dd>
          </div>
        </dl>
      </div>
    </Dialog>
  );
}

interface TinTakenDialogProps {
  open: boolean;
  tin: string;
  name: string;
  /** Ro'yxatda hisob ochildi (yozuvsiz) — matn shunga qarab. */
  accountOpened: boolean;
  onFix: () => void;
  onContact: () => void;
  onClose?: () => void;
}

/** «STIR ro‘yxatda» (409): bitta STIR — bitta optovik. «STIR ni tuzatish» — kompaniya qadami. */
export function TinTakenDialog({ open, tin, name, accountOpened, onFix, onContact, onClose }: TinTakenDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={open}
      title={t('wc.reg.tinTakenTitle')}
      description={t('wc.reg.tinTakenSub')}
      icon={<TriangleAlert size={20} />}
      tone="warning"
      onClose={onClose ?? onFix}
      footer={
        <>
          <DialogCancel onClick={onContact}>{t('wc.reg.contactAdmin')}</DialogCancel>
          <DialogPrimary shortcut={false} onClick={onFix}>{t('wc.reg.fixTin')}</DialogPrimary>
        </>
      }
    >
      <div className={gateStyles.facts}>
        <dl>
          <div>
            <dt>{t('wc.reg.tin')}</dt>
            <dd>{tin}</dd>
          </div>
          <div>
            <dt>{t('wc.reg.step2')}</dt>
            <dd>{name}</dd>
          </div>
        </dl>
      </div>
      <p className={gateStyles.dialogText}>{t(accountOpened ? 'wc.reg.tinTakenText' : 'wc.reg.tinTakenTextNoAccount')}</p>
      <p className={gateStyles.factsNote}>{t('wc.reg.tinTakenHint', { contact: t('wc.gate.contact') })}</p>
    </Dialog>
  );
}
