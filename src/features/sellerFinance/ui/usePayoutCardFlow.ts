import { App } from 'antd';
import { useEffect, useRef, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { usePhoneActionBar } from '../../../shared/ui/PageActionBar/usePhoneActionBar';
import { useCreatePayoutCardSessionMutation, usePayoutCardQuery } from '../api/sellerFinanceQueries';
import { cardLabel } from '../lib/withdrawalMath';
import { cardSessionFailure } from '../lib/withdrawalErrors';
import type { PayoutCard } from '../model/sellerFinanceTypes';

/** Provayderdan qaytish belgisi (PAYOUT_RETURN_URL = `/profile?karta=qaytdi`, taklif §6). */
export const PAYOUT_RETURN_PARAM = 'karta';
/** Provayder javobini kutish chegarasi: sessiya muddati bo'lmasa — 10 daqiqa. */
const WAIT_LIMIT_MS = 10 * 60_000;
/** Provayderdan qaytganda shu oraliqda qo'shilgan karta yangi deb olinadi. */
const RETURN_WINDOW_MS = 15 * 60_000;

type Phase = 'idle' | 'opening' | 'waiting' | 'error';

/**
 * Karta qo'shish oqimi (sotuvchi-karta, BE-32): sessiya → provayder sahifasi yangi oynada → kutish (karta so'rovi 3 s da) →
 * yangi karta kelgach toast. To'liq raqam bizga hech qachon kelmaydi — faqat niqob (BE-32 TC3, FE-07 TC5).
 */
export function usePayoutCardFlow() {
  const { t } = useTranslation();
  const { notification, message } = App.useApp();
  const phone = usePhoneActionBar();
  const [params, setParams] = useSearchParams();
  // Provayderdan qaytdi (sahifa yangidan ochiladi): javob kelguncha kutamiz; karta oxirgi 15 daqiqada qo'shilgan bo'lsa — tayyor.
  const returned = params.has(PAYOUT_RETURN_PARAM);
  const [phase, setPhase] = useState<Phase>(() => (returned ? 'waiting' : 'idle'));
  const [since, setSince] = useState(() => (returned ? Date.now() - RETURN_WINDOW_MS : 0));
  const [open, setOpen] = useState(false);
  const [bound, setBound] = useState<PayoutCard | null>(null);
  const notified = useRef<string | null>(null);
  const query = usePayoutCardQuery(phase === 'waiting');
  const session = useCreatePayoutCardSessionMutation();
  const card = query.data?.card ?? null;

  // Belgi manzildan olinadi — sahifa qayta yuklansa yana kutmaydi.
  useEffect(() => {
    if (!returned) return;
    setParams((current) => {
      const next = new URLSearchParams(current);
      next.delete(PAYOUT_RETURN_PARAM);
      return next;
    }, { replace: true });
  }, [returned, setParams]);

  // Yangi karta keldi — kutish tugaydi, oyna yopiladi (holat render paytida moslanadi, effekt kerak emas).
  if (phase === 'waiting' && card && Date.parse(card.boundAt) >= since) {
    setPhase('idle');
    setOpen(false);
    setBound(card);
  }

  // Toast bir marta (sotuvchi-karta 2-bo'lim «Natija»).
  useEffect(() => {
    if (!bound || notified.current === bound.boundAt) return;
    notified.current = bound.boundAt;
    notification.success({
      key: 'payout-card',
      title: t('sfin.cardToast.title'),
      description: t('sfin.cardToast.text', { card: cardLabel(bound) }),
      placement: phone ? 'top' : 'bottomRight',
      duration: 6,
    });
  }, [bound, notification, phone, t]);

  // Javob kelmadi — karta saqlanmadi (provayder xatosi holati).
  useEffect(() => {
    if (phase !== 'waiting') return undefined;
    const timer = window.setTimeout(() => setPhase('error'), WAIT_LIMIT_MS);
    return () => window.clearTimeout(timer);
  }, [phase]);

  const start = () => {
    // Oyna bosish paytida ochiladi (keyin ochilsa brauzer to'sadi); manzil sessiya kelgach qo'yiladi.
    const tab = window.open('about:blank', '_blank');
    if (tab) tab.opener = null;
    setPhase('opening');
    session.mutate(undefined, {
      onSuccess: ({ url }) => {
        setSince(Date.now());
        setPhase('waiting');
        if (tab) tab.location.href = url;
        else window.location.assign(url);
      },
      onError: (error) => {
        tab?.close();
        const failure = cardSessionFailure(error);
        if (failure === 'NOT_CONFIGURED') {
          setPhase('idle');
          void query.refetch();
          void message.warning(t('sfin.cardDlg.pilotError'));
        } else if (failure === 'RATE_LIMITED') {
          setPhase('idle');
          void message.warning(t('sfin.cardDlg.rateLimited'));
        } else setPhase('error');
      },
    });
  };

  return {
    info: query.data,
    card,
    loading: query.isPending,
    phase,
    open,
    openDialog: () => {
      if (phase === 'error') setPhase('idle');
      setOpen(true);
    },
    closeDialog: () => {
      setOpen(false);
      if (phase === 'error') setPhase('idle');
    },
    start,
  };
}

export type PayoutCardFlow = ReturnType<typeof usePayoutCardFlow>;
