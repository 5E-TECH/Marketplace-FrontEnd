import { App, Skeleton } from 'antd';
import { ChevronRight, CircleCheck, Info, LoaderCircle, Send, TriangleAlert, Unlink } from 'lucide-react';
import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { getApiErrorCode, getApiErrorMessage, getApiErrorStatus } from '../../../shared/api/apiError';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { tashkentDateTime } from '../../../shared/lib/tashkentTime';
import { Dialog, DialogCancel, DialogPrimary } from '../../../shared/ui/Dialog/Dialog';
import { LoadError } from '../../../shared/ui/LoadError/LoadError';
import { useTelegramConnectionQuery, useTelegramDisconnectMutation, useTelegramLinkMutation } from '../api/telegramQueries';
import { shouldPollLink, telegramHandle, telegramStatusChip, telegramView } from '../lib/telegramRules';
import type { TelegramConnection, TelegramLink } from '../model/telegramTypes';
import { TelegramLinkDialog } from './TelegramLinkDialog';
import s from './telegram.module.css';

interface TelegramCardProps {
  /** `profile` — profil sahifasidagi karta: pastda «Xabar turlari» sahifasiga havola. */
  variant: 'profile' | 'page';
  settingsPath?: string;
}

/**
 * «Telegram xabarlari» (FE-59, SOT-10; umumiy-bildirishnoma-sozlama №51): holat (ulanmagan, havola yoki QR, ulangan,
 * uzildi), «Telegramni ulash» — bir martalik havola oynasi, «Uzish» — tasdiq oynasi. Bot serverda o'chiq
 * (`available: false`) — ulash tugmasi yo'q, halol izoh. Havola oynasi ochiq turganda holat 3 soniyada so'raladi, ulangach
 * oyna o'zi yopiladi; oynaga qaytganda ham holat yangilanadi.
 */
export function TelegramCard({ variant, settingsPath }: TelegramCardProps) {
  const { t } = useTranslation();
  const { message } = App.useApp();
  const [link, setLink] = useState<TelegramLink | null>(null);
  const [confirming, setConfirming] = useState(false);
  const query = useTelegramConnectionQuery((data) => shouldPollLink(link, data, Date.now()));
  const linkMutation = useTelegramLinkMutation();
  const disconnect = useTelegramDisconnectMutation();
  const data = query.data;

  // Botda «Start» bosildi — holat «Ulangan»: oyna yopiladi (TC1, TC5). Holat render paytida moslanadi (React: «oldingi
  // renderdagi qiymatga qarab state ni moslash»), xabar esa effektda bir marta chiqadi.
  const connected = data?.status === 'ACTIVE';
  const [linkedNotice, setLinkedNotice] = useState<{ text: string } | null>(null);
  if (link && connected) {
    setLink(null);
    const handle = telegramHandle(data?.username ?? null);
    setLinkedNotice({ text: handle ? t('tg.linkedAs', { name: handle }) : t('tg.linked') });
  }
  useEffect(() => {
    if (linkedNotice) void message.success(linkedNotice.text);
  }, [linkedNotice, message]);

  const requestLink = () => {
    if (linkMutation.isPending) return;
    linkMutation.mutate(undefined, {
      onSuccess: setLink,
      onError: (error) => {
        const code = getApiErrorCode(error);
        if (code === 'TELEGRAM_NOT_CONFIGURED') {
          // Bot shu orada o'chirildi — karta «hali yoqilmagan» holatiga o'tadi.
          setLink(null);
          void query.refetch();
          void message.warning(t('tg.err.notConfigured'));
        } else if (code === 'TELEGRAM_UNAVAILABLE') {
          void message.error(t('tg.err.unavailable'));
        } else if (getApiErrorStatus(error) === 429) {
          void message.error(t('tg.err.rateLimited'));
        } else {
          void message.error(getApiErrorMessage(error));
        }
      },
    });
  };

  const confirmDisconnect = () => {
    disconnect.mutate(undefined, {
      onSuccess: () => {
        setConfirming(false);
        void message.success(t('tg.disconnected'));
      },
      onError: (error) => void message.error(getApiErrorMessage(error)),
    });
  };

  const chip = data ? telegramStatusChip(data) : null;
  const titleId = `tg-card-${variant}`;

  return (
    <section className={s.card} data-order="telegram" aria-labelledby={titleId} aria-busy={query.isPending || undefined} data-testid="tg-card" data-state={data ? telegramView(data) : query.isError ? 'error' : 'loading'}>
      <div className={s.head}>
        <span className={s.icon} aria-hidden><Send /></span>
        <div className={s.headText}>
          <h2 id={titleId}>{t('tg.card.title')}</h2>
          <p className={s.sub}>{t('tg.card.sub')}</p>
        </div>
        {chip ? (
          <span className={s.chip} data-tone={chip.tone} data-testid="tg-status">
            {chip.tone === 'success' ? <CircleCheck aria-hidden /> : null}
            {t(chip.key)}
          </span>
        ) : null}
      </div>

      {data ? (
        <CardBody data={data} requesting={linkMutation.isPending} onConnect={requestLink} onDisconnect={() => setConfirming(true)} />
      ) : query.isError ? (
        <LoadError variant="row" error={query.error} title={t('tg.loadFailed')} onRetry={() => void query.refetch()} />
      ) : (
        <Skeleton active title={false} paragraph={{ rows: 2 }} />
      )}

      {variant === 'profile' && settingsPath && data ? (
        <Link to={settingsPath} className={s.link} data-testid="tg-settings-link">
          {t('tg.card.settings', { on: data.topics.filter((topic) => topic.enabled).length, total: data.topics.length })}
          <ChevronRight aria-hidden />
        </Link>
      ) : null}

      <TelegramLinkDialog
        link={link}
        requesting={linkMutation.isPending}
        onRenew={requestLink}
        onClose={() => setLink(null)}
      />

      <Dialog
        open={confirming}
        title={t('tg.unlink.title')}
        description={t('tg.unlink.text')}
        icon={<Unlink />}
        tone="danger"
        locked={disconnect.isPending}
        onClose={() => setConfirming(false)}
        testId="tg-unlink-dialog"
        footer={
          <>
            <DialogCancel onClick={() => setConfirming(false)} disabled={disconnect.isPending}>{t('tg.unlink.cancel')}</DialogCancel>
            <DialogPrimary onClick={confirmDisconnect} saving={disconnect.isPending} savingLabel={t('tg.unlink.saving')} danger shortcut={false} icon={<Unlink />}>
              {t('tg.unlink.confirm')}
            </DialogPrimary>
          </>
        }
      >
        <p className={s.text}>{t('tg.unlink.body')}</p>
      </Dialog>
    </section>
  );
}

function CardBody({ data, requesting, onConnect, onDisconnect }: { data: TelegramConnection; requesting: boolean; onConnect: () => void; onDisconnect: () => void }) {
  const { t } = useTranslation();
  const view = telegramView(data);
  const connectButton = (label: string) => (
    <button type="button" className={s.btnPrimary} onClick={onConnect} disabled={requesting} aria-busy={requesting || undefined} data-testid="tg-connect">
      {requesting ? <LoaderCircle className={s.spin} aria-hidden /> : <Send aria-hidden />}
      {label}
    </button>
  );

  if (view === 'active') {
    const handle = telegramHandle(data.username);
    return (
      <>
        <dl className={s.rows}>
          <div className={s.row}>
            <dt>{t('tg.row.account')}</dt>
            <dd data-testid="tg-username">{handle ?? t('tg.row.noUsername')}</dd>
          </div>
          <div className={s.row}>
            <dt>{t('tg.row.linkedAt')}</dt>
            <dd data-testid="tg-linked-at">{data.linkedAt ? tashkentDateTime(data.linkedAt) : '—'}</dd>
          </div>
        </dl>
        {data.available ? null : (
          <div className={s.banner} data-tone="warning" role="status" data-testid="tg-bot-off">
            <TriangleAlert aria-hidden />
            <div>
              <p className={s.bannerTitle}>{t('tg.botOff.title')}</p>
              <p className={s.bannerText}>{t('tg.botOff.text')}</p>
            </div>
          </div>
        )}
        <p className={s.note}>{t('tg.active.note')}</p>
        <div className={s.actions}>
          <button type="button" className={s.btn} data-tone="danger" onClick={onDisconnect} data-testid="tg-disconnect">
            <Unlink aria-hidden />
            {t('tg.disconnect')}
          </button>
        </div>
      </>
    );
  }

  if (view === 'unavailable') {
    return (
      <div className={s.banner} data-tone="info" role="status" data-testid="tg-unavailable">
        <Info aria-hidden />
        <div>
          <p className={s.bannerTitle}>{t('tg.unavailable.title')}</p>
          <p className={s.bannerText}>{t('tg.unavailable.text')}</p>
        </div>
      </div>
    );
  }

  if (view === 'disconnected') {
    const reason = data.disconnectReason ?? 'CABINET';
    return (
      <>
        <div className={s.banner} data-tone="warning" role="status" data-testid="tg-disconnected" data-reason={reason}>
          <TriangleAlert aria-hidden />
          <div>
            <p className={s.bannerTitle}>{t(`tg.reason.${reason}`)}</p>
            <p className={s.bannerText}>
              {data.disconnectedAt ? t('tg.reason.at', { time: tashkentDateTime(data.disconnectedAt) }) : null}
              {reason === 'BLOCKED' ? ` ${t('tg.reason.blockedHint')}` : ''}
            </p>
          </div>
        </div>
        <p className={s.text}>{t('tg.disconnected.text')}</p>
        <div className={s.actions}>{connectButton(t('tg.reconnect'))}</div>
      </>
    );
  }

  return (
    <>
      <p className={s.text}>{t('tg.notLinked.text')}</p>
      <div className={s.actions}>{connectButton(t('tg.connect'))}</div>
    </>
  );
}
