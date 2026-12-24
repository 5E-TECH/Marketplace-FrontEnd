import { useQueryClient } from '@tanstack/react-query';
import axios from 'axios';
import { App, Skeleton } from 'antd';
import { ArrowRight, ChevronRight, CircleX, Coffee, Headset, Inbox, Phone, Power, Search, Timer } from 'lucide-react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { useAppSelector } from '../../app/store/hooks';
import { selectAuthUser } from '../../features/auth/model/authSlice';
import type { OperatorLead } from '../../features/operator/api/operatorApi';
import {
  DEFAULT_MAX_BOOKINGS,
  operatorKeys,
  useConfirmOrderMutation,
  useLeadCardQuery,
  useOperatorAttemptsQuery,
  useOperatorLeadsQuery,
  useOperatorStateMutation,
  useOperatorStateQuery,
  useOperatorStatsQuery,
  useQueueSummaryQuery,
  useSubmitLeadResultMutation,
  useTakeNextLeadMutation,
} from '../../features/operator/api/operatorQueries';
import { clock, durationLabel, outcomeLabel, rejectLabel, statusLabel } from '../../features/operator/lib/leadFormat';
import { BOOKING_MINUTES, isNoAnswer } from '../../features/operator/lib/leadRules';
import { isMultiItem } from '../../features/operator/lib/orderLines';
import { opensAfterDuplicate, withClosedDuplicates } from '../../features/operator/lib/linkedLeads';
import { isRemoteOpen, MOBILE_MISSING_HOLD_MS, OPERATOR_MOBILE_MISSING, REMOTE_ACCESS_DENIED } from '../../features/operator/lib/remoteWork';
import { forgetLeadCall } from '../../features/operator/model/useLeadCall';
import { useRemoteMode, useRemoteRefusalWatcher } from '../../features/operator/model/useRemoteMode';
import { OperatorPhoneStub } from '../../features/operator/ui/OperatorPhoneStub';
import { useOptionalSoftphone } from '../../features/operator/softphone/softphoneContext';
import { useNow } from '../../shared/lib/useNow';
import type { LeadCard, LeadResultAccepted, LeadResultInput, LeadStatus, OperatorAttemptItem } from '../../features/operator/model/operatorTypes';
import { useCurrentUserQuery } from '../../features/auth/api/useCurrentUserQuery';
import { getApiErrorCode, getApiErrorFields, getApiErrorMessage, getApiRequestId, isSessionEnded } from '../../shared/api/apiError';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { formatMinutes } from '../../shared/lib/duration';
import { tashkentDate, tashkentDateTime } from '../../shared/lib/tashkentTime';
import { shortPersonName } from '../../shared/lib/personName';
import { formatMoney } from '../../shared/ui/MoneyText/formatMoney';
import { ActiveLead, type ConfirmOrderRequest, type OrderDone } from './ActiveLead';
import { LinkFailedCard, LinkLostBanner, MicStateCard, PlayButton, type MicGate } from './CallInfo';
import { RecordingDialog, type RecordingTarget } from './RecordingDialog';
import { HelpDialog } from './HelpDialog';
import { QueueColumn, TodayStatsList } from './QueueColumn';
import { DevicePill, SupervisorPhoneStrip, SupervisorStrip, useRedLeadToast, WorkRules } from './SupervisorDesk';
import { useRedListQuery } from '../../features/supervisor/api/supervisorQueries';
import deskStyles from './SupervisorDesk.module.css';
import {
  RemoteGrantedCard,
  RemoteInfoCard,
  RemoteLoading,
  RemoteNoCallCard,
  RemoteOnlineFooter,
  RemoteStatusRow,
  type RemoteDevice,
} from './RemoteParts';
import { confirmBlocked, RESULT_TILES, type DialogChoice, type ResultChoice } from './resultChoices';
import styles from './OperatorWorkspace.module.css';
import { StatusBadge } from '../../shared/ui/StatusBadge/StatusBadge';
import { leadNumber } from '../../shared/lib/leadNumber';

/** Ochiq lid sahifadan chiqib qaytganda ham ochiq turadi — natijasiz yopilmaydi. */
const ACTIVE_KEY = 'elchi.operator.activeLead';
const readActive = () => {
  try { return window.sessionStorage.getItem(ACTIVE_KEY); } catch { return null; }
};
const storeActive = (id: string | null) => {
  try {
    if (id) window.sessionStorage.setItem(ACTIVE_KEY, id);
    else window.sessionStorage.removeItem(ACTIVE_KEY);
  } catch { /* xususiy oyna — faqat xotirada */ }
};

/** BE-141 taklifi (fe-108 §5): 409 `LINKED_LEAD_CONFIRMED` javobidagi tasdiqlangan bog'langan lid ID si. */
const confirmedLeadOf = (error: unknown): string | null => {
  const data: unknown = axios.isAxiosError(error) ? error.response?.data : null;
  const value: unknown = typeof data === 'object' && data !== null && 'confirmedLeadId' in data ? data.confirmedLeadId : null;
  return typeof value === 'string' && value ? value : null;
};

const isTyping = (target: EventTarget | null) =>
  target instanceof HTMLElement && (target.isContentEditable || ['INPUT', 'TEXTAREA', 'SELECT'].includes(target.tagName));

/** «Bugungi urinishlarim» — natija ustuni: urinish natijasi qaysi holatga olib kelgan. */
const ATTEMPT_STATUS: Record<OperatorAttemptItem['outcome'], LeadStatus> = {
  CONFIRMED: 'CONFIRMED', REJECTED: 'REJECTED', INVALID: 'INVALID', DUPLICATE: 'MERGED',
  CALL_LATER: 'CALLBACK', THINKING: 'CALLBACK', NO_ANSWER: 'CALLBACK', BUSY: 'CALLBACK', PHONE_OFF: 'CALLBACK',
};

/**
 * Operator «Ish joyi» (FE-08; operator-bosh, operator-lid-kartasi, operator-natija): navbat paneli,
 * lid kartasi va «Natija va buyurtma», pastda summa qatori. «Keyingi lid» javobi kartani darhol
 * ochadi (OPR-2: 1 soniyada); natijasiz lid yopilmaydi.
 *
 * Nazoratchi ham shu sahifada lid oladi (FE-32, nazoratchi-ish-joyi): navbat, bron va natija qoidalari bir xil (server
 * rolga qaramaydi); ustida «Nazorat» qatori, «Oflayn» — kuzatish rejimi, pastda «Bugun — siz» va qisqa qoidalar.
 */
export default function OperatorHomePage() {
  const { t } = useTranslation();
  const authUser = useAppSelector(selectAuthUser);
  const supervisor = authUser?.role === 'SUPERVISOR';
  const selfId = authUser ? String(authUser.id) : null;
  const { message, notification } = App.useApp();
  const queryClient = useQueryClient();
  // FE-50 (DZ-11, BE-78): kompyuter — ish joyi o'zgarmaydi; telefon va planshet — server ruxsat bergandagina (aks holda
  // tushuntirish).
  const { device, gate } = useRemoteMode();
  const phone = device === 'PHONE';
  const remoteOpen = isRemoteOpen(gate);
  const remoteDevice: RemoteDevice | null = remoteOpen && device !== 'DESKTOP' ? device : null;
  useRemoteRefusalWatcher(device);
  const now = useNow();
  const today = tashkentDate(now);

  const stateQuery = useOperatorStateQuery();
  const stateMutation = useOperatorStateMutation();
  const leads = useOperatorLeadsQuery();
  const queue = useQueueSummaryQuery();
  const stats = useOperatorStatsQuery(today, today);
  const attempts = useOperatorAttemptsQuery(today, today);
  const takeNext = useTakeNextLeadMutation();
  // Nazoratchi: qizil ro'yxat (Nazorat qatori, menyu va yuqori qator bilan bitta so'rov).
  const redList = useRedListQuery(supervisor);
  const submitResult = useSubmitLeadResultMutation();
  const confirmOrder = useConfirmOrderMutation();

  // `since` — tanlangan vaqt: undan oldingi ro'yxat javobi «lid yo'q» deb hisoblanmaydi.
  const [active, setActive] = useState<{ id: string | null; since: number }>(() => ({ id: readActive(), since: 0 }));
  const activeId = active.id;
  const [selected, setSelected] = useState<'CONFIRMED' | 'NO_ANSWER' | null>(null);
  const [dialog, setDialog] = useState<DialogChoice | null>(null);
  // FE-108 (BE-141 taklifi): «Takror» oynasida oldindan tanlangan asosiy lid (kartadagi «Mijoz shuni tanladi»).
  const [duplicateTarget, setDuplicateTarget] = useState<string | null>(null);
  const [productOpen, setProductOpen] = useState(false);
  const [helpOpen, setHelpOpen] = useState(false);
  const [resultError, setResultError] = useState<string | null>(null);
  const [nextError, setNextError] = useState<{ at: number; requestId: string | null } | null>(null);
  // Ish joyi yopilganda (5, 6, 30-kadrlar) oxirgi lid: buyurtma yoki natija saqlandi.
  // BE-78: telefondan «Keyingi lid» 409 `OPERATOR_MOBILE_MISSING` — mobil raqam yo'q; tugma bir daqiqa o'chiq turadi.
  const [mobileMissingAt, setMobileMissingAt] = useState<number | null>(null);
  const warned = useRef<string | null>(null);
  const expired = useRef<string | null>(null);
  const primaryRef = useRef<(() => void) | null>(null);
  // FE-10: F3 — qo'ng'iroq / tugatish / qayta ulanish; tizim aniqlagan natija bo'lsa qolgan plitkalar yopiq.
  const callRef = useRef<(() => void) | null>(null);
  const detectedRef = useRef<LeadResultInput['outcome'] | null>(null);
  // FE-29: «Qo'shimcha taklif» oynasi ochiq — sahifa tezkor tugmalari ishlamaydi (oynaning o'z Ctrl+Enter i bor).
  const upsellModalRef = useRef(false);
  const softphone = useOptionalSoftphone();
  const telephony = Boolean(softphone?.enabled);
  // Brauzer softfoni: mikrofonsiz lid berilmaydi (umumiy-qurilma-ruxsatlari 1–3) — aks holda bron bekorga ketadi.
  const micState = telephony && softphone?.device === 'BROWSER' ? softphone.mic.state : null;
  const micGate: MicGate | null = micState === 'denied' || micState === 'unsupported' || micState === 'missing' || micState === 'requesting' ? micState : null;
  // Softfon telefoniya serveriga ulanmadi (operator-bosh 13) — lid berilmaydi, aks holda bron bekorga ketadi.
  const linkFailed = micState !== null && softphone?.link === 'failed';

  const card = useLeadCardQuery(activeId);
  // Buyurtma yaratildi (FE-09, 20-kadr): karta «Tasdiqlandi» holatida ochiq qoladi — bron va «yo'qoldi» qoidalari endi yo'q.
  const [done, setDone] = useState<OrderDone | null>(null);
  const bookedLeftRaw = !done && card.data?.id === activeId && card.data?.bookedUntil ? Date.parse(card.data.bookedUntil) - now : null;
  // Lid endi bu operatorda emas: bron tugagan, server 404 qaytargan yoki ro'yxatdan chiqqan (boshqa tab).
  const gone = Boolean(activeId) && !done && (
    (card.isError && getApiErrorCode(card.error) === 'NOT_FOUND')
    || (bookedLeftRaw !== null && bookedLeftRaw <= 0)
    || (leads.data !== undefined && leads.dataUpdatedAt >= active.since && !leads.data.some((lead) => lead.id === activeId))
  );
  const activeCard = done?.card ?? (activeId && !gone && card.data?.id === activeId ? card.data : null);
  const me = shortPersonName(useCurrentUserQuery().data?.name ?? '');
  const state = stateQuery.data?.state ?? 'OFFLINE';
  const max = stateQuery.data?.maxBookings ?? DEFAULT_MAX_BOOKINGS;
  const mine = leads.data ?? [];
  const bookings = mine.filter((lead) => lead.status === 'BOOKED').sort((a, b) => (a.bookedUntil ?? '').localeCompare(b.bookedUntil ?? ''));
  const callbacks = mine
    .filter((lead): lead is OperatorLead & { callbackAt: string } => lead.status === 'CALLBACK' && Boolean(lead.callbackAt))
    .sort((a, b) => a.callbackAt.localeCompare(b.callbackAt));
  const saving = submitResult.isPending || confirmOrder.isPending;

  const resetConfirm = confirmOrder.reset;
  const setActiveId = useCallback((id: string | null) => {
    storeActive(id);
    setActive({ id, since: Date.now() });
    setSelected(null);
    setDialog(null);
    setDuplicateTarget(null);
    setProductOpen(false);
    setResultError(null);
    setDone(null);
    resetConfirm();
  }, [resetConfirm]);
  // Telefonda buyurtma saqlangach (suhbat tugagan) karta yopiladi — navbat ko'rinadi (operator-masofaviy 21).
  const closeDone = useCallback(() => setActiveId(null), [setActiveId]);

  // Ochiq lid yo'qoldi: bron tugadi yoki lid boshqa joyda yopildi — karta yopiladi, bir marta xabar.
  const goneLead = gone && card.data?.id === activeId ? card.data : null;
  useEffect(() => {
    if (!gone || !activeId || expired.current === activeId) return;
    expired.current = activeId;
    storeActive(null);
    void queryClient.invalidateQueries({ queryKey: operatorKeys.leads });
    const label = goneLead ? `${leadNumber(goneLead.id)} · ${goneLead.customerName}. ` : '';
    notification.warning({ title: t(bookedLeftRaw !== null && bookedLeftRaw <= 0 ? 'opw.bookingEnded' : 'opw.cardGone'), description: `${label}${t('opw.bookingEndedText')}`, placement: 'bottomRight', duration: 6 });
  }, [activeId, bookedLeftRaw, gone, goneLead, notification, queryClient, t]);

  // Bron tugashiga 1 daqiqa qolganda ogohlantirish (operator-lid-kartasi 1).
  useEffect(() => {
    if (!activeCard || bookedLeftRaw === null || bookedLeftRaw > 60_000 || warned.current === activeCard.id) return;
    warned.current = activeCard.id;
    notification.warning({ title: t('opw.bookingMinuteLeft'), description: t('opw.bookingMinuteLeftText', { lead: `${leadNumber(activeCard.id)} · ${activeCard.customerName}` }), placement: 'bottomRight', duration: 6 });
  }, [activeCard, bookedLeftRaw, notification, t]);

  // Sahifani yopish ogohlantirishi (operator-karkas 5): natijasiz ochiq lid bor bo'lsa brauzer so'raydi.
  // Kartadagi «Qo‘ng‘iroq qilish» (`tel:`) bosilganda Chromium ham `beforeunload` chiqaradi, lekin sahifa
  // joyida qoladi (qo‘ng‘iroq oynasi ochiladi) — shu havoladan keyingi 1 soniyada so'ralmaydi.
  useEffect(() => {
    if (!activeCard || done) return;
    let telUntil = 0;
    const onClick = (event: MouseEvent) => {
      if (event.target instanceof Element && event.target.closest('a[href^="tel:"]')) telUntil = Date.now() + 1000;
    };
    const warn = (event: BeforeUnloadEvent) => {
      if (Date.now() < telUntil) return;
      event.preventDefault();
      event.returnValue = t('opw.leaveWarning');
    };
    document.addEventListener('click', onClick, true);
    window.addEventListener('beforeunload', warn);
    return () => {
      document.removeEventListener('click', onClick, true);
      window.removeEventListener('beforeunload', warn);
    };
  }, [activeCard, done, t]);

  const goOnline = () => stateMutation.mutate('ONLINE', {
    onError: (error) => {
      if (!isSessionEnded(error)) void message.error(`${t('operator.stateFailed')}: ${getApiErrorMessage(error)}`);
    },
  });

  const leastLeft = bookings[0];
  let blockedReason: string | null = null;
  // Masofadan: telefoniya ulanmagan yoki server mobil raqam yo'qligini aytdi (409 `OPERATOR_MOBILE_MISSING`) — lid
  // berilmaydi (36-kadr). Mobil raqamni operator API si bermaydi — bilish faqat «Keyingi lid» javobidan.
  const mobileMissing = mobileMissingAt !== null && now - mobileMissingAt < MOBILE_MISSING_HOLD_MS;
  // FE-106 (BE-139 taklifi `phoneReveal`): telefoniyasiz rejimda operator mijozga o'z telefonidan qo'ng'iroq qiladi — server
  // qo'ng'irog'isiz ham lid olinadi (mobil raqam talabi — server 409 si — o'zgarmaydi).
  const remoteNoCall = remoteOpen && (!(stateQuery.data?.callEnabled || stateQuery.data?.phoneReveal) || mobileMissing);
  if (state === 'OFFLINE') blockedReason = t(supervisor ? 'nzw.reasonOffline' : 'opw.reasonOffline');
  else if (state === 'BREAK') blockedReason = t('opw.reasonBreak');
  else if (remoteNoCall) blockedReason = t('orw.reason.noCall');
  else if (bookings.length >= max) blockedReason = t('opw.reasonLimit', { max });
  else if (micGate) blockedReason = t(micGate === 'missing' ? 'osp.reason.missing' : micGate === 'requesting' ? 'osp.reason.asking' : 'osp.reason.denied');
  else if (linkFailed) blockedReason = t('osp.reason.link');
  else if (queue.data && queue.data.newLeads + queue.data.dueCallbacks === 0) blockedReason = t(remoteOpen ? 'orw.reason.empty' : 'opw.reasonEmpty');
  const blockedTone = blockedReason && (micGate || linkFailed) && state === 'ONLINE' && bookings.length < max
    ? (micGate === 'missing' ? 'warning' as const : micGate === 'requesting' ? 'info' as const : 'danger' as const)
    : undefined;

  const requireResultFirst = () => {
    void message.warning(t('opw.reasonFirstResult'));
    document.getElementById('lead-result')?.querySelector<HTMLButtonElement>('button:not([disabled])')?.focus();
  };

  const onNext = () => {
    if (takeNext.isPending) return;
    if (activeCard && !done) return requireResultFirst();
    if (blockedReason) return;
    // Ruxsat hali so'ralmagan: avval tushuntirish, «Davom etish» → brauzer so'rovi → ruxsat berilsa lid olinadi.
    if (micState === 'prompt' && softphone) return softphone.askMic(bookNext);
    bookNext();
  };

  const bookNext = () => {
    setNextError(null);
    takeNext.mutate(undefined, {
      onSuccess: (lead) => setActiveId(lead.id),
      onError: (error) => {
        const code = getApiErrorCode(error);
        // FE-50 (BE-78): telefondan ruxsat yo'q — holat yangilanadi, sahifa o'zi yopiladi; mobil raqam yo'q — «Qo‘ng‘iroq
        // ulanmagan» kartasi, «Keyingi lid» o'chadi.
        if (code === REMOTE_ACCESS_DENIED) {
          void queryClient.invalidateQueries({ queryKey: operatorKeys.state });
          return;
        }
        if (code === OPERATOR_MOBILE_MISSING) {
          setMobileMissingAt(Date.now());
          void message.info(getApiErrorMessage(error));
          return;
        }
        if (code === 'OPERATOR_ON_BREAK' || code === 'OPERATOR_OFFLINE' || code === 'BOOKING_LIMIT_REACHED' || code === 'LEAD_QUEUE_EMPTY') {
          void queryClient.invalidateQueries({ queryKey: operatorKeys.all });
          void message.info(getApiErrorMessage(error));
          return;
        }
        setNextError({ at: Date.now(), requestId: getApiRequestId(error) });
      },
    });
  };

  const onOpen = (id: string) => {
    if (id === activeId) return;
    if (activeCard && !done) return requireResultFirst();
    setActiveId(id);
  };

  const savedToast = (result: LeadResultAccepted, outcome: LeadResultInput['outcome']) => {
    const lead = activeCard ? `${leadNumber(activeCard.id)} · ${activeCard.customerName}` : leadNumber(result.leadId);
    let title = t('opw.saved');
    let description: string;
    if (result.status === 'NO_CONTACT') {
      title = t('opw.savedClosed');
      description = t('opw.savedNoContact', { lead });
    } else if (result.status === 'CALLBACK' && result.nextAttemptAt) {
      description = isNoAnswer(outcome)
        ? t('opw.savedRetry', { lead, time: tashkentDateTime(result.nextAttemptAt) })
        : t('opw.savedCallback', { lead, time: tashkentDateTime(result.nextAttemptAt) });
    } else {
      description = t('opw.savedStatus', { lead, status: statusLabel(result.status, t) });
    }
    notification.success({ title, description, placement: 'bottomRight', duration: 4 });
  };

  const onResultError = (error: unknown, inDialog: boolean) => {
    // BE-141 taklifi (fe-108 §5): mijoz bog'langan boshqa arizasini tasdiqlagan — bu lid server tomonidan «Takror» bilan
    // yopilgan; karta yopiladi, ro'yxatlar yangilanadi.
    if (getApiErrorCode(error) === 'LINKED_LEAD_CONFIRMED') {
      const lead = activeCard ? `${leadNumber(activeCard.id)} · ${activeCard.customerName}` : '';
      const confirmed = confirmedLeadOf(error);
      setActiveId(null);
      void queryClient.invalidateQueries({ queryKey: operatorKeys.leads });
      notification.warning({
        title: t('obl.goneTitle'),
        description: confirmed && lead ? t('obl.goneText', { lead, confirmed: leadNumber(confirmed) }) : getApiErrorMessage(error),
        placement: 'bottomRight',
        duration: 6,
      });
      return;
    }
    if (getApiErrorCode(error) === 'NOT_FOUND') {
      setActiveId(null);
      void queryClient.invalidateQueries({ queryKey: operatorKeys.leads });
      notification.warning({ title: t('opw.cardGone'), description: t('opw.cardGoneText'), placement: 'bottomRight' });
      return;
    }
    setResultError(getApiErrorMessage(error));
    if (!inDialog) notification.error({ title: t('opw.saveFailed'), description: t('opw.saveFailedText'), placement: 'bottomRight' });
  };

  const onSubmit = (input: LeadResultInput) => {
    if (!activeCard) return;
    setResultError(null);
    const inDialog = dialog !== null;
    // FE-108 (BE-141 taklifi): «Takror» — mijoz tanlagan bog'langan ariza shu operatorda bronda bo'lsa, o'sha karta ochiladi.
    const next = input.outcome === 'DUPLICATE' ? opensAfterDuplicate(activeCard, input.duplicateOfLeadId) : null;
    const from = `${leadNumber(activeCard.id)} · ${activeCard.customerName}`;
    submitResult.mutate({ id: activeCard.id, input }, {
      onSuccess: (result) => {
        forgetLeadCall();
        if (next) {
          notification.success({ title: t('opw.saved'), description: t('obl.savedOpened', { from, status: statusLabel(result.status, t), to: leadNumber(next) }), placement: 'bottomRight', duration: 6 });
          setActiveId(next);
          return;
        }
        savedToast(result, input.outcome);
        setActiveId(null);
      },
      onError: (error) => onResultError(error, inDialog),
    });
  };

  /**
   * «Buyurtmani tasdiqlash» (FE-09): manzil (tasdiq yoki tuzatish) va natija. Muvaffaqiyatda karta ochiq qoladi —
   * «Buyurtma yaratildi»; maydon xatosi, «manzil tasdiqlanmadi» va «band qilinmadi» formada ko'rinadi.
   */
  const onConfirmOrder = (request: ConfirmOrderRequest) => {
    if (!activeCard || done || confirmBlocked(activeCard)) return;
    setResultError(null);
    confirmOrder.mutate({ card: activeCard, address: request.address, quantity: request.quantity, comment: request.comment }, {
      onSuccess: ({ result, card: saved }) => {
        const at = Date.now();
        const iso = new Date(at).toISOString();
        const confirmed: LeadCard = withClosedDuplicates({
          ...saved,
          status: result.status,
          quantity: request.quantity,
          bookedUntil: null,
          attempts: [...saved.attempts, { at: iso, operatorName: me, outcome: 'CONFIRMED', comment: request.comment || null }],
          history: [...saved.history, { at: iso, fromStatus: saved.status, toStatus: result.status, actor: me, note: request.comment || null }],
        }, result.closedAsDuplicate);
        storeActive(null);
        forgetLeadCall();
        setDone({ ...request, card: confirmed, result, at });
        const price = request.price;
        const fee = price ? (price.deliveryFee === 0 ? t('opo.free') : formatMoney(price.deliveryFee)) : null;
        notification.success({
          title: t('opo.doneTitle'),
          description: [
            t(isMultiItem(saved) ? 'opm.toastText' : 'opo.toastText', { lead: leadNumber(saved.id), name: saved.customerName, sum: price ? `${formatMoney(price.subtotal)} + ${fee} ${t('money.currency')}` : '—' }),
            // FE-108 (BE-141 taklifi): server «Takror» bilan yopgan bog'langan arizalar.
            ...(result.closedAsDuplicate?.length ? [t('obl.closedOnConfirm', { leads: result.closedAsDuplicate.map((id) => leadNumber(id)).join(', ') })] : []),
          ].join(' '),
          placement: 'bottomRight',
          duration: 6,
        });
      },
      onError: (error) => {
        const code = getApiErrorCode(error);
        // Forma o'zi ko'rsatadi (maydon ostida yoki ogohlantirish) — umumiy xabar shart emas.
        if (code === 'ADDRESS_NOT_CONFIRMED' || code === 'OUT_OF_STOCK' || (code === 'VALIDATION_ERROR' && getApiErrorFields(error).length)) {
          if (code === 'OUT_OF_STOCK') void queryClient.invalidateQueries({ queryKey: operatorKeys.product(activeCard.id) });
          return;
        }
        // BE-45 `checkBeforeConfirm` (409): qo'shimcha tovar qoldig'i yetmaydi, sotuvdan chiqqan yoki narxi yangilandi —
        // forma sababi bilan ko'rsatadi; karta (yangi narx) va taklif qayta so'raladi.
        if (code === 'CONFLICT' && isMultiItem(activeCard)) {
          void queryClient.invalidateQueries({ queryKey: operatorKeys.lead(activeCard.id), exact: true });
          void queryClient.invalidateQueries({ queryKey: operatorKeys.upsell(activeCard.id) });
          return;
        }
        onResultError(error, false);
      },
    });
  };

  const choose = (choice: ResultChoice) => {
    if (!activeCard || saving || done) return;
    // Telefoniyada javobsiz natijani faqat tizim beradi; aniqlangach boshqa natija tanlanmaydi (TEL-4).
    if (telephony && (choice === 'NO_ANSWER' || detectedRef.current)) return;
    setResultError(null);
    if (choice === 'CONFIRMED') {
      if (!confirmBlocked(activeCard) && selected !== 'NO_ANSWER') setSelected('CONFIRMED');
      return;
    }
    if (choice === 'NO_ANSWER') {
      setSelected((current) => (current === 'NO_ANSWER' ? null : 'NO_ANSWER'));
      return;
    }
    if (selected === 'NO_ANSWER') return;
    setDuplicateTarget(null);
    setDialog(choice);
  };

  // FE-108: kartadagi «Mijoz shuni tanladi» — shu lidni «Takror» bilan yopish oynasi, asosiy lid oldindan tanlangan.
  const chooseLinked = (leadId: string) => {
    if (!activeCard || saving || done || selected === 'NO_ANSWER') return;
    if (telephony && detectedRef.current) return;
    setResultError(null);
    setDuplicateTarget(leadId);
    setDialog('DUPLICATE');
  };

  // Qizil ro'yxatga yangi lid tushsa — toast (faqat nazoratchi, faol lid ochiq bo'lmaganda).
  useRedLeadToast(supervisor ? redList.data : undefined, Boolean(activeCard && !done) || phone);

  // Tezkor tugmalar (operator-yordam): F2, Alt + 1…7, Ctrl+Enter, «?». Matn yozilayotganda faqat F2 va Ctrl+Enter.
  const modalOpen = dialog !== null || helpOpen;
  const hotkeys = useRef({ onNext, choose, modalOpen });
  useLayoutEffect(() => {
    hotkeys.current = { onNext, choose, modalOpen };
  });
  useEffect(() => {
    if (phone) return;
    const onKey = (event: KeyboardEvent) => {
      if (hotkeys.current.modalOpen || upsellModalRef.current || event.defaultPrevented) return;
      if (event.key === 'F2') {
        event.preventDefault();
        hotkeys.current.onNext();
        return;
      }
      if (event.key === 'F3' && callRef.current) {
        event.preventDefault();
        callRef.current();
        return;
      }
      if ((event.ctrlKey || event.metaKey) && event.key === 'Enter') {
        event.preventDefault();
        primaryRef.current?.();
        return;
      }
      if (isTyping(event.target)) return;
      if (event.altKey && /^Digit[1-7]$/.test(event.code)) {
        const tile = RESULT_TILES.find((item) => item.key === Number(event.code.slice(5)));
        if (tile) {
          event.preventDefault();
          hotkeys.current.choose(tile.choice);
        }
      } else if (event.key === '?' && !event.ctrlKey && !event.altKey) {
        event.preventDefault();
        setHelpOpen(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [phone]);

  const todaySection = (
    <section className={styles.phoneToday} aria-labelledby="operator-today-title">
      <div className={styles.todayHead}>
        <h2 id="operator-today-title">{t(supervisor ? 'nzw.todayTitle' : 'opw.todayTitle')}</h2>
        {supervisor ? <span className={styles.todayLive}>{t('nzw.realtime')}</span> : null}
      </div>
      <TodayStatsList stats={stats.data} bonus={!supervisor} />
    </section>
  );

  if (gate === 'blocked') {
    // Ruxsatsiz telefon va planshet (karkas-E 4.7; operator-masofaviy 1, 29): ish joyi ochilmaydi — faol bron haqida
    // eslatma, admin ruxsati yo'li, holat (bu qurilmadan o'zgarmaydi) va bugungi natija. Nazoratchi (FE-32,
    // nazoratchi-ish-joyi.mobil): faqat telefonda; masofaviy ruxsat yo'q — ruxsat qatori o'rniga «Nazorat» qatori.
    // BE-78: server ruxsatsiz operatorning telefon/planshetdagi so'rovlarini rad etadi (403) — bron, holat va «Bugun»
    // kelmasa ko'rsatilmaydi (soxta «0» yo'q), faqat «Ish joyi faqat kompyuterda» kartasi qoladi.
    const live = bookings[0];
    return (
      <OperatorPhoneStub
        tablet={device === 'TABLET'}
        cardTestId="desktop-only"
        text={supervisor ? t('shell.desktopOnlyText') : undefined}
        permit={!supervisor}
        note={t(supervisor ? 'nzw.phoneNote' : device === 'TABLET' ? 'orw.blocked.noteTablet' : 'opo.phoneStateNote')}
        before={live ? (
          <div className={styles.phoneNote} role="note">
            <Headset aria-hidden />
            <div>
              <p>{t('opo.phoneActiveTitle')}</p>
              <p>{t('opo.phoneActiveText', { lead: `${live.customerName} · ${leadNumber(live.id)}`, until: clock(live.bookedUntil ?? '') })}</p>
            </div>
          </div>
        ) : null}
      >
        {supervisor ? <SupervisorPhoneStrip queue={queue.data} selfId={selfId} /> : null}
        {stats.isError && !stats.data ? null : todaySection}
      </OperatorPhoneStub>
    );
  }

  if (gate === 'loading') {
    return <div className={styles.phonePage}><RemoteLoading /></div>;
  }

  const queueColumn = (
    <QueueColumn
      bookings={bookings}
      callbacks={callbacks}
      max={max}
      activeId={activeCard?.id ?? null}
      queue={queue.data}
      stats={stats.data}
      blockedReason={blockedReason}
      blockedTone={blockedTone}
      nextWaiting={micGate === 'requesting'}
      nextPending={takeNext.isPending}
      nextFailed={nextError !== null}
      onNext={onNext}
      onOpen={onOpen}
      supervisor={supervisor}
    />
  );

  // Masofadan ishlash tepasidagi eslatma: qo'ng'iroq ulanmagan yoki mobil raqam yo'q (36-kadr).
  const remoteNotes = remoteDevice && remoteNoCall ? <RemoteNoCallCard /> : null;

  if (activeCard) {
    return (
      <>
        {remoteDevice === 'PHONE' ? <RemoteStatusRow /> : null}
        <ActiveLead
          key={activeCard.id}
          card={activeCard}
          queue={queueColumn}
          selected={selected}
          dialog={dialog}
          productOpen={productOpen}
          saving={saving}
          error={resultError}
          onChoose={choose}
          onCloseDialog={() => { setDialog(null); setDuplicateTarget(null); setResultError(null); }}
          onProductOpen={setProductOpen}
          onHelp={() => setHelpOpen(true)}
          onSubmit={onSubmit}
          onConfirmOrder={onConfirmOrder}
          confirmError={confirmOrder.error}
          done={done}
          primaryRef={primaryRef}
          callRef={callRef}
          detectedRef={detectedRef}
          modalRef={upsellModalRef}
          remote={remoteDevice}
          top={remoteNotes}
          onDoneClose={closeDone}
          duplicateTarget={duplicateTarget}
          onChooseLinked={chooseLinked}
        />
        <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
      </>
    );
  }

  const emptyQueue = queue.data !== undefined && queue.data.newLeads + queue.data.dueCallbacks === 0;

  if (remoteDevice === 'PHONE') {
    // Telefon (operator-masofaviy.mobil): «Oflayn» — ruxsat berildi kartasi va «Onlayn bo'lish» (2-kadr); aks holda
    // navbat, rejalashtirilgan qo'ng'iroqlar va «Bugun» bir ustunda (3-kadr), kerak bo'lsa holat kartasi.
    let phoneBlock: ReactNode = null;
    if (activeId && card.isPending) {
      phoneBlock = <div className={`${styles.panel} ${styles.idle}`} aria-busy="true" aria-label={t('opw.cardLoading')}><Skeleton active title paragraph={{ rows: 6 }} /></div>;
    } else if (state === 'BREAK') {
      const since = stateQuery.data?.since ? Date.parse(stateQuery.data.since) : null;
      phoneBlock = (
        <section className={`${styles.panel} ${styles.idle}`} aria-label={t('opw.breakTitle')}>
          <StateBlock icon={<Coffee />} tone="warning" title={since ? t('opw.breakTitleSince', { duration: formatMinutes(t, (now - since) / 60_000) }) : t('opw.breakTitle')} text={t('opw.breakText')}>
            <button type="button" className={styles.primaryButton} disabled={stateMutation.isPending} onClick={goOnline}><Power aria-hidden />{t('opw.backToWork')}</button>
          </StateBlock>
        </section>
      );
    } else if (emptyQueue && !remoteNoCall) {
      phoneBlock = <RemoteInfoCard icon={<Inbox />} title={t('opw.emptyTitle')} text={t('orw.empty.text')} testId="remote-empty" />;
    }
    return (
      <>
        <RemoteStatusRow />
        <div className={styles.page} data-remote="PHONE">
          <div className={styles.workspace} data-active="idle">
            <div className={styles.remoteTop}>{remoteNotes}</div>
            {state === 'OFFLINE' ? (
              <>
                <RemoteGrantedCard device="PHONE" max={max} reveal={Boolean(stateQuery.data?.phoneReveal && !stateQuery.data.callEnabled)} />
                {todaySection}
              </>
            ) : (
              <>
                {queueColumn}
                {phoneBlock}
              </>
            )}
          </div>
          {state === 'OFFLINE' ? <RemoteOnlineFooter disabled={stateMutation.isPending} onOnline={goOnline} /> : null}
        </div>
      </>
    );
  }

  let stateBlock: ReactNode;
  let withAttempts = false;
  if (activeId && card.isPending) {
    stateBlock = <div className={styles.state} aria-busy="true" aria-label={t('opw.cardLoading')}><Skeleton active title paragraph={{ rows: 6 }} /></div>;
  } else if (state === 'OFFLINE') {
    // Nazoratchi: kuzatish rejimi (nazoratchi-ish-joyi.holatlar 1) — urinishlar va qoidalar ham ko'rinadi.
    withAttempts = supervisor;
    stateBlock = (
      <StateBlock icon={<Power />} title={t(supervisor ? 'nzw.offlineTitle' : 'opw.offlineTitle')} text={t(supervisor ? 'nzw.offlineText' : 'opw.offlineText')}>
        <button type="button" className={styles.primaryButton} disabled={stateMutation.isPending} onClick={goOnline}><Power aria-hidden />{t('opw.goOnline')}</button>
      </StateBlock>
    );
  } else if (state === 'BREAK') {
    const since = stateQuery.data?.since ? Date.parse(stateQuery.data.since) : null;
    withAttempts = supervisor;
    stateBlock = (
      <StateBlock
        icon={<Coffee />}
        tone="warning"
        title={since ? t('opw.breakTitleSince', { duration: formatMinutes(t, (now - since) / 60_000) }) : t('opw.breakTitle')}
        text={`${since ? `${t('opw.breakSince', { time: clock(since) })} ` : ''}${t(supervisor ? 'nzw.breakText' : 'opw.breakText')}`}
      >
        <button type="button" className={styles.primaryButton} disabled={stateMutation.isPending} onClick={goOnline}><Power aria-hidden />{t('opw.backToWork')}</button>
      </StateBlock>
    );
  } else if (bookings.length >= max && leastLeft) {
    const label = `${leadNumber(leastLeft.id)} · ${leastLeft.customerName}`;
    stateBlock = (
      <StateBlock
        icon={<Timer />}
        tone="warning"
        title={t('opw.limitTitle', { count: bookings.length })}
        text={t('opw.limitText', { max, lead: label, time: durationLabel(Math.max(0, Date.parse(leastLeft.bookedUntil ?? '') - now), t) })}
      >
        <button type="button" className={styles.primaryButton} onClick={() => onOpen(leastLeft.id)}><ArrowRight aria-hidden />{t('opw.openLead', { lead: label })}</button>
      </StateBlock>
    );
  } else if (micGate && softphone) {
    withAttempts = true;
    stateBlock = <MicStateCard gate={micGate} onRecheck={() => void softphone.mic.recheck()} />;
  } else if (linkFailed && softphone) {
    withAttempts = true;
    stateBlock = <LinkFailedCard at={softphone.linkChangedAt} code={softphone.linkError} onReconnect={softphone.reconnect} />;
  } else if (emptyQueue) {
    withAttempts = true;
    stateBlock = <StateBlock icon={<Inbox />} title={t('opw.emptyTitle')} text={t('opw.emptyText')} />;
  } else if (supervisor) {
    withAttempts = true;
    stateBlock = (
      <StateBlock
        icon={<Phone />}
        title={t('opw.idleTitle')}
        text={<><span className={deskStyles.wideOnly}>{t('nzw.idleBeforeWide')}</span><span className={deskStyles.narrowOnly}>{t('nzw.idleBeforeNarrow')}</span> <kbd className={styles.kbd}>F2</kbd> {t('nzw.idleAfter')}</>}
      >
        <DevicePill softphone={softphone} />
      </StateBlock>
    );
  } else {
    withAttempts = true;
    stateBlock = (
      <StateBlock icon={<Headset />} title={t('opw.idleTitle')} text={<>{t('opw.idleTextBefore')} <kbd className={styles.kbd}>F2</kbd> {t('opw.idleTextAfter')}</>} />
    );
  }

  return (
    <div className={styles.page} data-remote={remoteDevice ?? undefined}>
      <div className={styles.workspace} data-active="idle">
        {softphone?.link === 'reconnecting' ? <LinkLostBanner stoppedAt={null} /> : null}
        {supervisor ? <SupervisorStrip queue={queue.data} selfId={selfId} /> : null}
        {remoteDevice ? <div className={styles.remoteTop}>{remoteNotes}</div> : null}
        {queueColumn}
        <section className={`${styles.panel} ${styles.idle}`} aria-label={t('opw.idleTitle')}>
          {nextError ? (
            <div className={styles.errorBox} role="alert">
              <CircleX aria-hidden />
              <div>
                <strong>{t('opw.nextFailedTitle')}</strong>
                <p>{t(supervisor ? 'nzw.nextFailedText' : 'opw.nextFailedText')}</p>
                <small>{t('opw.errorNumber', { code: nextError.requestId ?? '—', time: clock(nextError.at) })}</small>
              </div>
            </div>
          ) : null}
          {stateBlock}
          {withAttempts ? <TodayAttempts items={attempts.data?.items} total={attempts.data?.total} supervisor={supervisor} /> : null}
          {supervisor && withAttempts ? <WorkRules minutes={BOOKING_MINUTES} max={max} telephony={telephony} onHelp={() => setHelpOpen(true)} /> : null}
        </section>
      </div>
      <HelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} />
    </div>
  );
}

function StateBlock({ icon, tone, title, text, children }: { icon: ReactNode; tone?: 'warning'; title: string; text: ReactNode; children?: ReactNode }) {
  return (
    <div className={styles.state}>
      <span className={styles.stateIcon} data-tone={tone} aria-hidden>{icon}</span>
      <h2>{title}</h2>
      <p>{text}</p>
      {children}
    </div>
  );
}

/**
 * «Bugungi urinishlarim · oxirgi 10 tasi, jami N» (operator-bosh). Yozuvlarni tinglash — FE-10. Nazoratchida (FE-32):
 * «· N», havola — «Qo'ng'iroq yozuvlari», bo'sh bo'lsa jadval sarlavhasi ostida izoh (nazoratchi-ish-joyi).
 */
function TodayAttempts({ items, total, supervisor = false }: { items: OperatorAttemptItem[] | undefined; total: number | undefined; supervisor?: boolean }) {
  const { t } = useTranslation();
  const me = useCurrentUserQuery().data;
  // ▶ (TC4): «Qo'ng'iroq yozuvi» oynasi — havola shu paytda so'raladi, tinglash audit jurnaliga yoziladi.
  const [listen, setListen] = useState<RecordingTarget | null>(null);
  if (!items) return null;
  const withRecordings = items.some((item) => item.call);
  return (
    <>
      <div className={styles.idleDivider} />
      <div className={styles.attemptsSection}>
        <div className={styles.sectionHead}>
          <h2>{t('opw.todayAttempts')} <span>{t(supervisor ? 'nzw.attemptsCount' : 'opw.todayAttemptsCount', { total: total ?? items.length })}</span></h2>
          {supervisor ? (
            <Link to="/supervisor/recordings" className={styles.textLink}>{t('nzw.recordings')}<ChevronRight size={16} aria-hidden /></Link>
          ) : (
            <Link to="/operator/calls" className={styles.textLink}>{t('opw.myCalls')}<ChevronRight size={16} aria-hidden /></Link>
          )}
        </div>
        {items.length || supervisor ? (
          <div className={styles.tableWrap}>
            <table className={styles.table}>
              <caption className={styles.srOnly}>{t('opw.todayAttemptsCaption')}</caption>
              <thead>
                <tr>
                  <th scope="col">{t('opw.col.time')}</th>
                  <th scope="col">{t('opw.col.lead')}</th>
                  <th scope="col">{t('opw.col.customer')}</th>
                  <th scope="col">{t('opw.col.result')}</th>
                  <th scope="col" className={styles.numeric}>{t('opw.col.talk')}</th>
                  {withRecordings ? <th scope="col" className={styles.cellPlay}><span className={styles.srOnly}>{t('osp.rec.col')}</span></th> : null}
                </tr>
              </thead>
              <tbody>
                {!items.length ? (
                  <tr className={deskStyles.attemptsEmptyRow}>
                    <td colSpan={5} className={deskStyles.attemptsEmptyCell}>
                      <div className={deskStyles.attemptsEmpty}>
                        <span className={deskStyles.attemptsEmptyIcon} aria-hidden><Search /></span>
                        <span className={deskStyles.attemptsEmptyText}><strong>{t('nzw.attemptsEmptyTitle')}</strong><span>{t('nzw.attemptsEmptyText')}</span></span>
                      </div>
                    </td>
                  </tr>
                ) : null}
                {items.map((item, index) => {
                  let detail: string | null = null;
                  if (item.outcome === 'REJECTED' && item.rejectReason) detail = `«${rejectLabel(item.rejectReason, t)}»`;
                  else if ((item.outcome === 'CALL_LATER' || item.outcome === 'THINKING') && item.nextAttemptAt) {
                    const when = tashkentDate(Date.parse(item.nextAttemptAt)) === tashkentDate() ? clock(item.nextAttemptAt) : `${t('opw.tomorrowLower')} ${clock(item.nextAttemptAt)}`;
                    detail = `«${outcomeLabel(item.outcome, t)}» · ${when}`;
                  } else if (isNoAnswer(item.outcome)) detail = `${outcomeLabel(item.outcome, t)}${item.nextAttemptAt ? ` · ${clock(item.nextAttemptAt)}` : ''}`;
                  const label = t('osp.rec.playLead', { lead: leadNumber(item.leadId) });
                  const open = () => item.call && setListen({
                    callId: item.call.id,
                    leadId: item.leadId,
                    customerName: item.customerName,
                    operatorName: me ? shortPersonName(me.name) : '',
                    startedAt: item.at,
                    durationSeconds: item.call.durationSeconds ?? item.durationSeconds,
                    description: t('osp.rec.todayDesc', { time: clock(item.at), outcome: outcomeLabel(item.outcome, t) }),
                  });
                  return (
                    <tr key={`${item.leadId}-${item.at}-${index}`}>
                      <td className={styles.cellTime}>{clock(item.at)}</td>
                      <td className={styles.cellStrong}>{leadNumber(item.leadId)}</td>
                      <td><span className={styles.cellStrong}>{item.customerName}</span><span className={styles.cellSub}>{item.productName}</span></td>
                      <td><span className={styles.cellResult}><StatusBadge family="lead" code={ATTEMPT_STATUS[item.outcome]} titlePrefix={t('opw.statusTitle')} />{detail ? <span>{detail}</span> : null}</span></td>
                      <td className={styles.numeric}>{item.durationSeconds != null ? `${String(Math.floor(item.durationSeconds / 60)).padStart(2, '0')}:${String(item.durationSeconds % 60).padStart(2, '0')}` : '—'}</td>
                      {withRecordings ? (
                        <td className={styles.cellPlay}>
                          {item.call?.recording === 'READY' ? <PlayButton label={label} onClick={open} /> : null}
                        </td>
                      ) : null}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className={styles.emptyBox}>{t('opw.todayAttemptsEmpty')}</p>
        )}
      </div>
      {listen ? <RecordingDialog target={listen} onClose={() => setListen(null)} /> : null}
    </>
  );
}
