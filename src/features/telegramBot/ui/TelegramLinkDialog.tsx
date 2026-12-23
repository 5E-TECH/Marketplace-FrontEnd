import { QRCode } from 'antd';
import { ExternalLink, LoaderCircle, RefreshCw, Send, TimerOff } from 'lucide-react';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentClock } from '../../../shared/lib/tashkentTime';
import { useNow } from '../../../shared/lib/useNow';
import { CopyButton } from '../../../shared/ui/CopyButton/CopyButton';
import { Dialog, DialogCancel, DialogHint } from '../../../shared/ui/Dialog/Dialog';
import { formatCountdown, linkSecondsLeft } from '../lib/telegramRules';
import type { TelegramLink } from '../model/telegramTypes';
import s from './telegram.module.css';

interface TelegramLinkDialogProps {
  link: TelegramLink | null;
  requesting: boolean;
  onRenew: () => void;
  onClose: () => void;
}

/**
 * «Ulash» oynasi (umumiy-bildirishnoma-sozlama: havola yoki QR): kompyuterda — QR kodni telefon bilan skanerlash,
 * telefonda — «Telegramni ochish» (deep-link). Havola bir martalik va 10 daqiqa: qolgan vaqt sanaladi, eskirsa — QR
 * xiralashadi va «Yangi havola». Botda «Start» bosilgach oynani karta yopadi (holat «Ulangan»).
 */
export function TelegramLinkDialog({ link, requesting, onRenew, onClose }: TelegramLinkDialogProps) {
  const { t } = useTranslation();
  return (
    <Dialog
      open={link !== null}
      title={t('tg.link.title')}
      description={t('tg.link.description')}
      icon={<Send />}
      width={560}
      onClose={onClose}
      testId="tg-link-dialog"
      footer={
        <>
          <DialogHint>{t('tg.link.private')}</DialogHint>
          <DialogCancel onClick={onClose}>{t('tg.link.close')}</DialogCancel>
        </>
      }
    >
      {link ? <LinkBody link={link} requesting={requesting} onRenew={onRenew} /> : null}
    </Dialog>
  );
}

function LinkBody({ link, requesting, onRenew }: { link: TelegramLink; requesting: boolean; onRenew: () => void }) {
  const { t } = useTranslation();
  const now = useNow();
  const left = linkSecondsLeft(link, now);
  const expired = left === 0;
  const renew = (
    <button type="button" className={s.btn} onClick={onRenew} disabled={requesting} aria-busy={requesting || undefined} data-testid="tg-link-renew">
      {requesting ? <LoaderCircle className={s.spin} aria-hidden /> : <RefreshCw aria-hidden />}
      {t('tg.link.renew')}
    </button>
  );

  return (
    <div className={s.linkBody} data-testid="tg-link" data-expired={expired || undefined}>
      <div className={s.qrBox} data-expired={expired || undefined} role="img" aria-label={t('tg.link.qrAria')} data-testid="tg-qr">
        <QRCode value={link.url} size={176} bordered={false} type="svg" color="#000000" bgColor="#ffffff" />
        {expired ? (
          <div className={s.qrExpired}>
            <TimerOff aria-hidden />
            {t('tg.link.expiredShort')}
          </div>
        ) : null}
      </div>
      <div className={s.linkSide}>
        <ol className={s.steps}>
          <li>{t('tg.link.step1')}</li>
          <li>{t('tg.link.step2')}</li>
          <li>{t('tg.link.step3')}</li>
        </ol>
        {expired ? (
          <div className={s.wait} data-expired role="status" data-testid="tg-link-expired">
            <span><TimerOff className={s.waitIcon} aria-hidden />{t('tg.link.expired')}</span>
            <span className={s.countdown}>{t('tg.link.expiredText')}</span>
          </div>
        ) : (
          <div className={s.wait} role="status" data-testid="tg-link-wait">
            <span><LoaderCircle className={s.spin} aria-hidden />{t('tg.link.waiting')}</span>
            <span className={s.countdown}>{t('tg.link.validUntil', { time: tashkentClock(Date.parse(link.expiresAt)), left: formatCountdown(left) })}</span>
          </div>
        )}
        <div className={s.actions}>
          {expired ? renew : (
            <>
              <a className={s.btnPrimary} href={link.url} target="_blank" rel="noopener noreferrer" data-testid="tg-open">
                <ExternalLink aria-hidden />
                {t('tg.link.open')}
              </a>
              <CopyButton text={link.url} label={t('tg.link.copy')} successMessage={t('tg.link.copied')} />
            </>
          )}
        </div>
      </div>
    </div>
  );
}
