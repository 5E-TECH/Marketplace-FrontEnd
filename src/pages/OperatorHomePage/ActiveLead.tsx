import { useQueryClient } from '@tanstack/react-query';
import { App } from 'antd';
import axios from 'axios';
import { CircleCheck, CircleX, LoaderCircle, RefreshCw } from 'lucide-react';
import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { LeadAddressInput } from '../../features/operator/api/operatorApi';
import {
  isMissingEndpoint,
  operatorKeys,
  useLeadProductQuery,
  useLeadQuoteQuery,
  useLeadUpsellQuery,
  useRemoveLeadItemMutation,
  useUpdateLeadItemMutation,
} from '../../features/operator/api/operatorQueries';
import { callClock, isCallLive } from '../../features/operator/lib/callRules';
import { isLineFailure, useLeadCall } from '../../features/operator/model/useLeadCall';
import { callAction } from '../../features/operator/softphone/callAction';
import { useOptionalSoftphone } from '../../features/operator/softphone/softphoneContext';
import { addressFromLead, addressLine } from '../../features/address/lib/addressValue';
import { clock, sum } from '../../features/operator/lib/leadFormat';
import { BASE_WEIGHT_GRAMS, isMultiItem, linesKey, orderLines, overStock, upsellView, type OrderLine } from '../../features/operator/lib/orderLines';
import { kgLabel, orderBlock, type OrderBlock, type QuoteState } from '../../features/operator/lib/orderRules';
import type { LeadCard, LeadPrice, LeadResultAccepted, LeadResultInput } from '../../features/operator/model/operatorTypes';
import { getApiErrorCode, getApiErrorFields, getApiErrorMessage } from '../../shared/api/apiError';
import type { TranslationKey } from '../../shared/i18n/translations';
import { useTranslation } from '../../shared/i18n/useTranslation';
import { useNow } from '../../shared/lib/useNow';
import { CallControls, SystemResult } from './CallControls';
import { CallSection, LinkLostBanner } from './CallInfo';
import { LeadCardView } from './LeadCardView';
import { OrderDoneCard } from './OrderDoneCard';
import { OrderForm, type OrderAlert, type OrderDraft, type OrderFieldErrors } from './OrderForm';
import { UpsellBlock, type UpsellBlockState } from './OrderLines';
import { UpsellDialog } from './UpsellDialog';
import { OperatorComplaint } from './OperatorComplaint';
import { useSentComplaints } from '../../features/complaints/api/complaintsQueries';
import { ProductDrawer } from './ProductDrawer';
import { ResultDialog } from './ResultDialog';
import { ResultPanel, type NoAnswerDraft } from './ResultPanel';
import { CallResultSheet, RemotePhoneFooter, RemoteStageCard, type RemoteDevice } from './RemoteParts';
import { confirmBlocked, type DialogChoice, type ResultChoice } from './resultChoices';
import styles from './OperatorWorkspace.module.css';
import { leadNumber } from '../../shared/lib/leadNumber';

/** «Buyurtmani tasdiqlash» so'rovi: manzil formadagidek, miqdor va izoh; summa — ko'rsatilgan server summasi. */
export interface ConfirmOrderRequest {
  address: LeadAddressInput;
  quantity: number;
  comment: string;
  price: LeadPrice | null;
  available: number | null;
}

/** Buyurtma yaratildi (20-kadr): kartani, natijani va o'sha paytdagi summani ushlab turadi. */
export interface OrderDone extends ConfirmOrderRequest {
  card: LeadCard;
  result: LeadResultAccepted;
  at: number;
}

interface ActiveLeadProps {
  card: LeadCard;
  queue: ReactNode;
  selected: 'CONFIRMED' | 'NO_ANSWER' | null;
  dialog: DialogChoice | null;
  productOpen: boolean;
  saving: boolean;
  error: string | null;
  /** «Buyurtmani tasdiqlash» xatosi — maydon xatolari, «manzil tasdiqlanmadi», «band qilinmadi». */
  confirmError: unknown;
  done: OrderDone | null;
  onChoose: (choice: ResultChoice) => void;
  onCloseDialog: () => void;
  onProductOpen: (open: boolean) => void;
  onHelp: () => void;
  onSubmit: (input: LeadResultInput) => void;
  onConfirmOrder: (request: ConfirmOrderRequest) => void;
  /** Pastki asosiy tugma uchun — sahifa Ctrl+Enter ni shu orqali chaqiradi. */
  primaryRef: { current: (() => void) | null };
  /** F3 (FE-10): qo'ng'iroq, tugatish yoki qayta ulanish — telefoniya yoqilganda. */
  callRef: { current: (() => void) | null };
  /** Tizim aniqlagan natija (TEL-4) — sahifa qolgan plitkalarni (Alt + raqam) yopadi. */
  detectedRef: { current: LeadResultInput['outcome'] | null };
  /** FE-29: «Qo'shimcha taklif» oynasi ochiq — sahifa tezkor tugmalari (F2, Alt + raqam, Ctrl+Enter) ishlamaydi. */
  modalRef: { current: boolean };
  /**
   * FE-50 (DZ-11, BE-78): telefon yoki planshetdan masofadan ishlash — qo'ng'iroq provayder orqali operatorning mobil
   * raqamiga, mijoz raqami `****4567`, qo'ng'iroq tugagach natija varag'i o'zi ochiladi. `null` — kompyuter.
   */
  remote?: RemoteDevice | null;
  /** Ish joyi tepasidagi eslatma («Qo‘ng‘iroq ulanmagan»). */
  top?: ReactNode;
  /** Telefonda buyurtma saqlangach (suhbat tugagan bo'lsa) karta yopiladi — 21-kadr. */
  onDoneClose?: () => void;
  /** FE-108 (BE-141 taklifi): «Takror» oynasida oldindan tanlangan asosiy lid — kartadagi «Mijoz shuni tanladi». */
  duplicateTarget?: string | null;
  /** FE-108: kartadagi bog'langan ariza qatorida «Mijoz shuni tanladi». */
  onChooseLinked?: (leadId: string) => void;
}

/** Server maydoni → forma maydoni (`details[].field`, BE-38). */
const FIELD_OF: Record<string, keyof OrderFieldErrors> = { regionSoato: 'region', districtSoato: 'district', addressLine: 'street', whereDeliver: 'whereDeliver' };

const availableOf = (error: unknown): number | null => {
  const data: unknown = axios.isAxiosError(error) ? error.response?.data : null;
  const value: unknown = typeof data === 'object' && data !== null && 'available' in data ? data.available : null;
  return typeof value === 'number' ? value : null;
};

/**
 * Faol lid (operator-lid-kartasi, operator-buyurtma-formasi): navbat | lid kartasi | «Natija va buyurtma», pastda
 * doimiy qator — mijozga aytiladigan summa (server hisobi) va asosiy amal. Shakl holati shu lidga tegishli.
 */
export function ActiveLead({ card, queue, selected: chosen, dialog, productOpen, saving, error, confirmError, done, onChoose, onCloseDialog, onProductOpen, onHelp, onSubmit, onConfirmOrder, primaryRef, callRef, detectedRef, modalRef, remote = null, top = null, onDoneClose, duplicateTarget = null, onChooseLinked }: ActiveLeadProps) {
  const { t } = useTranslation();
  const now = useNow();
  const { message, notification } = App.useApp();
  const queryClient = useQueryClient();
  // Telefoniya (FE-10, BE-15 `callEnabled`): qo'ng'iroq tizim orqali, «javob bermadi / band / o'chiq» — server aniqlaydi.
  const softphone = useOptionalSoftphone();
  const telephony = Boolean(softphone?.enabled) && !done;
  const failedToast = useRef<string | null>(null);
  const call = useLeadCall(card.id, {
    enabled: Boolean(softphone?.enabled),
    device: softphone?.device ?? 'DESK',
    onStartError: (startError) => {
      if (isLineFailure(startError)) return;
      if (getApiErrorCode(startError) === 'TELEPHONY_NOT_CONFIGURED') void queryClient.invalidateQueries({ queryKey: operatorKeys.state });
      void message.error(getApiErrorMessage(startError));
    },
  });
  const detected = telephony ? call.detected : null;
  // Buyurtma yaratilgach ham suhbat davom etsa — panel «Tugatish» bilan qoladi.
  const showCall = Boolean(softphone?.enabled) && (!done || isCallLive(call.call));
  // Tizim aniqlagan natija tanlangan plitkaning o'rnini oladi (operator-natija 10-kadr).
  const selected = detected ? 'NO_ANSWER' : chosen;

  // «Qo'ng'iroq ulanmadi» toasti (18-kadr) — yopilguncha turadi; yangi qo'ng'iroqda yopiladi.
  const failedKey = call.phase === 'failed' ? call.call?.id ?? 'start' : null;
  useEffect(() => {
    // Masofadan ishlashda sabab ish joyi tepasidagi eslatmada (11, 12-kadrlar) — toast yo'q.
    if (remote || !failedKey || failedToast.current === failedKey) return;
    failedToast.current = failedKey;
    notification.error({ key: 'call-failed', title: t('osp.failed'), description: t('osp.failedToast'), placement: 'bottomRight', duration: 0 });
  }, [failedKey, notification, remote, t]);
  useEffect(() => () => notification.destroy('call-failed'), [notification]);

  const f3 = () => {
    if (!softphone || !showCall) return;
    const action = callAction(call, softphone);
    if (action === 'start') {
      const begin = () => {
        notification.destroy('call-failed');
        failedToast.current = null;
        softphone.expectCall();
        call.start();
      };
      // Brauzer softfoni, ruxsat hali so'ralmagan — avval tushuntirish oynasi (so'rov faqat operator amali bilan).
      if (softphone.device === 'BROWSER' && softphone.mic.state === 'prompt') softphone.askMic(begin);
      else begin();
    } else if (action === 'hangup') {
      call.hangup();
      softphone.hangupMedia();
    } else if (action === 'reconnect') {
      softphone.reconnect();
    }
  };
  useEffect(() => {
    callRef.current = showCall ? f3 : null;
    detectedRef.current = detected;
  });
  useEffect(() => () => {
    callRef.current = null;
    detectedRef.current = null;
  }, [callRef, detectedRef]);
  // Suhbat paytida «Ovoz sozlamasi»da qurilma almashtirilmaydi (27-kadr).
  const live = isCallLive(call.call);
  const setInCall = softphone?.setInCall;
  useEffect(() => {
    setInCall?.(live);
    return () => setInCall?.(false);
  }, [live, setInCall]);
  // «Suhbat 01:12 da to'xtadi» (16-kadr): aloqa uzilgan paytdagi suhbat vaqti.
  const answeredAt = call.call?.answeredAt ? Date.parse(call.call.answeredAt) : null;
  const lostAt = softphone?.link === 'reconnecting' ? softphone.linkChangedAt : null;
  const stoppedAt = lostAt !== null && answeredAt !== null && live ? callClock(Math.max(0, Math.round((lostAt - answeredAt) / 1000))) : null;
  const original = useMemo(() => (card.address ? addressFromLead(card.address) : null), [card.address]);
  const originalWhere = card.address?.whereDeliver ?? null;
  const [order, setOrder] = useState<OrderDraft>(() => ({
    address: addressFromLead(card.address),
    whereDeliver: card.address?.whereDeliver ?? card.price?.whereDeliver ?? 'CENTER',
    quantity: card.quantity,
    comment: '',
  }));
  const [noAnswer, setNoAnswer] = useState<NoAnswerDraft>({ outcome: 'NO_ANSWER', comment: '' });
  // Xato ko'rsatilgach operator formani o'zgartirsa — xato yopiladi (yangi urinish).
  const [dismissed, setDismissed] = useState<unknown>(null);
  const product = useLeadProductQuery(card.id, selected === 'CONFIRMED' || productOpen);
  const blocked = confirmBlocked(card);

  // FE-29 (BE-34, BE-45): ko'p tovarli lidda `price` — butun posilka, `card.quantity` — birinchi qator soni.
  const multi = isMultiItem(card);
  const lineSignature = linesKey(card);
  const changed = !card.price || order.quantity !== (multi ? card.quantity : card.price.quantity) || order.whereDeliver !== card.price.whereDeliver;
  const quote = useLeadQuoteQuery(card.id, order.quantity, order.whereDeliver, changed && !done, card.price, lineSignature);
  const price = done ? done.price : changed ? quote.data ?? null : card.price;

  // Qo'shimcha taklif (EQ-14 «M2», BE-45): faqat buyurtma formasi ochiq va lid bronda bo'lsa.
  const upsellOn = selected === 'CONFIRMED' && !done && !blocked && card.status === 'BOOKED';
  const upsell = useLeadUpsellQuery(card.id, upsellOn);
  const removeItem = useRemoveLeadItemMutation(card.id);
  const updateItem = useUpdateLeadItemMutation(card.id);
  const [linesLocked, setLinesLocked] = useState(false);
  const [upsellOpen, setUpsellOpen] = useState(false);
  const linesBusy = removeItem.isPending || updateItem.isPending;
  const lines = orderLines(card, order.quantity, product.data, upsell.data?.pair);
  const upsellState: UpsellBlockState | null = !upsellOn ? null
    : upsell.isPending ? { kind: 'loading' }
      : upsell.isError ? (isMissingEndpoint(upsell.error) ? null : { kind: 'failed' })
        : upsellView(upsell.data, card.items);
  const hasUpsellLine = card.items.some((item) => item.upsell);
  const pair = upsellOpen && upsellOn ? upsell.data?.pair ?? null : null;
  // FE-47: «Mijoz shikoyati» oynasi — ochiq paytda tezkor tugmalar (F2, Alt+raqam, Ctrl+Enter) ishlamaydi.
  const [complaintOpen, setComplaintOpen] = useState(false);
  const sentComplaints = useSentComplaints(card.id);
  useEffect(() => {
    modalRef.current = pair !== null || complaintOpen;
  });
  useEffect(() => () => {
    modalRef.current = false;
  }, [modalRef]);

  const quoteState: QuoteState = linesBusy ? 'pending' : !changed ? (card.price ? 'ready' : 'failed')
    : quote.isError || (quote.isSuccess && !quote.isPlaceholderData && quote.data === null) ? 'failed'
      : quote.isFetching || quote.isPlaceholderData ? 'pending' : 'ready';
  const available = product.data?.available ?? null;
  const baseBlock = selected === 'CONFIRMED' ? orderBlock({ address: order.address, quantity: order.quantity, available, quote: quoteState }) : null;
  // Ko'p tovarli lid: boshqa qator soni qoldiqdan ko'p (qoldiq suhbat paytida kamaygan) — tasdiqlash yopiq.
  const block: OrderBlock | null = selected === 'CONFIRMED' && multi && (baseBlock === null || baseBlock === 'quote') && overStock(lines) ? 'stock' : baseBlock;

  const shownError = confirmError && confirmError !== dismissed ? confirmError : null;
  const code = shownError ? getApiErrorCode(shownError) : null;
  const fieldErrors: OrderFieldErrors = {};
  if (code === 'VALIDATION_ERROR') {
    for (const field of getApiErrorFields(shownError)) {
      const key = FIELD_OF[field];
      if (key) fieldErrors[key] = t(key === 'region' ? 'opo.fieldRegion' : key === 'district' ? 'opo.fieldDistrict' : key === 'street' ? 'address.streetRequired' : 'opo.noDoor');
    }
  }
  const left = code === 'OUT_OF_STOCK' ? availableOf(shownError) : null;
  const alert: OrderAlert | null = code === 'ADDRESS_NOT_CONFIRMED'
    ? { title: t('opo.addressRejectedTitle'), text: t('opo.addressRejectedText') }
    : code === 'OUT_OF_STOCK'
      ? { title: t('opo.reserveTitle'), text: left ? t('opo.reserveShort', { count: left }) : t('opo.reserveRace') }
      // BE-45: qo'shimcha tovar sotuvdan chiqqan, qoldig'i yetmaydi yoki narxi o'zgargan — server sababi bilan.
      : code === 'CONFLICT' && multi
        ? { title: t('opm.conflictTitle'), text: getApiErrorMessage(shownError) }
        : null;

  // Band qilinmasa — qoldiq qayta so'raladi (oxirgi dona boshqa buyurtmaga ketgan).
  const refetchProduct = product.refetch;
  useEffect(() => {
    if (code === 'OUT_OF_STOCK') void refetchProduct();
  }, [code, refetchProduct, shownError]);

  const updateOrder = (patch: Partial<OrderDraft>) => {
    setOrder((current) => ({ ...current, ...patch }));
    if (confirmError) setDismissed(confirmError);
  };

  // Qator amallari: javob — yangi karta (qatorlar va posilka narxi). Taklif §2 yo'q (404/405) — son tugmalari yopiladi.
  const onLineQuantity = (line: OrderLine, quantity: number) => {
    if (!line.itemId || linesBusy) return;
    if (confirmError) setDismissed(confirmError);
    updateItem.mutate({ itemId: line.itemId, quantity }, {
      onError: (lineError) => {
        if (isMissingEndpoint(lineError)) setLinesLocked(true);
        else void message.error(getApiErrorMessage(lineError));
      },
    });
  };
  const onRemoveLine = (line: OrderLine) => {
    if (!line.itemId || linesBusy) return;
    if (confirmError) setDismissed(confirmError);
    removeItem.mutate(line.itemId, { onError: (lineError) => void message.error(getApiErrorMessage(lineError)) });
  };

  const confirmable = selected === 'CONFIRMED' && !blocked && !block && !done;
  const primary = () => {
    if (saving || done) return;
    if (detected) {
      const comment = noAnswer.comment.trim();
      onSubmit({ outcome: detected, ...(comment ? { comment } : {}) });
    } else if (selected === 'NO_ANSWER') {
      const comment = noAnswer.comment.trim();
      onSubmit({ outcome: noAnswer.outcome, ...(comment ? { comment } : {}) });
    } else if (confirmable && order.address.regionSoato && order.address.districtSoato) {
      setDismissed(null);
      onConfirmOrder({
        address: { regionSoato: order.address.regionSoato, districtSoato: order.address.districtSoato, addressLine: addressLine(order.address), whereDeliver: order.whereDeliver },
        quantity: order.quantity,
        comment: order.comment.trim(),
        price,
        available,
      });
    }
  };
  useEffect(() => {
    primaryRef.current = primary;
  });

  const primaryLabel: TranslationKey = selected === 'NO_ANSWER' ? 'opw.confirmResult' : 'opw.confirmOrder';
  const primaryEnabled = selected === 'NO_ANSWER' || confirmable;
  const whereLabel = t(`opw.whereDeliver.${price?.whereDeliver ?? order.whereDeliver}` as TranslationKey);
  // Ko'p tovarli posilkada formula yo'q (backend `parcelPrice`) — 3 kg dan og'irligi jami og'irlikdan.
  const heavyGrams = price?.weightGrams == null ? null
    : price.deliveryFormula ? (price.weightGrams > price.deliveryFormula.baseWeightGrams ? price.weightGrams : null)
      : multi && price.weightGrams > BASE_WEIGHT_GRAMS ? price.weightGrams : null;
  const deliveryLabel = heavyGrams !== null ? t('opo.sumDeliveryKg', { where: whereLabel, kg: kgLabel(heavyGrams) }) : t('opw.sumDelivery', { where: whereLabel });
  // Tugma ostidagi sabab: desktopda to'liq (2, 3, 14-kadrlar), planshetda qisqa (23, 25). «Qoldiq yo'q» — ogohlantirish
  // o'zi tushuntiradi (19); «summa hisoblanmadi» — desktopda xato qatori yetarli (17), planshetda sabab ham (25).
  const reasonLong = block && block !== 'quote' && block !== 'outOfStock' ? t(`opo.block.${block}` as TranslationKey)
    : card.blacklistRejections && confirmable ? t('opo.prepayNote')
      // operator-upsell.holatlar 2: qo'shimcha tovar bilan — bitta buyurtma.
      : hasUpsellLine && confirmable ? t(card.items.length > 2 ? 'opm.allInOne' : 'opm.bothInOne') : null;
  // Planshet (operator-softfon 29–33, operator-natija.planshet): natija tanlanmaguncha tasdiqlash o'chiq — sababi tugma ostida.
  const reasonShort = block && block !== 'outOfStock' ? t(`opo.blockShort.${block}` as TranslationKey) : !primaryEnabled && !block ? t('opw.onlyConfirmed') : null;
  const reason = reasonLong ?? reasonShort;
  const quoteFailed = selected === 'CONFIRMED' && !blocked && quoteState === 'failed';

  // FE-50 (DZ-11 3-qaror, TC3): masofadan ishlashda qo'ng'iroq tugagach natija varag'i o'zi ochiladi — har qo'ng'iroqqa
  // bir marta; yopilsa skriptga qaytiladi, natija pastki tugma yoki plitkalardan kiritiladi.
  const [sheetSeen, setSheetSeen] = useState<string | null>(null);
  const endedCallId = remote && showCall && !done && !live && call.call && (call.phase === 'ended' || call.phase === 'detected') ? call.call.id : null;
  const sheetOpen = endedCallId !== null && sheetSeen !== endedCallId && dialog === null && !productOpen && pair === null && (!saving || Boolean(detected));
  const closeSheet = () => setSheetSeen(endedCallId);
  const pickFromSheet = (choice: 'CONFIRMED' | DialogChoice) => {
    closeSheet();
    onChoose(choice);
    if (choice === 'CONFIRMED') window.setTimeout(() => document.getElementById('lead-result')?.scrollIntoView({ block: 'start', behavior: 'smooth' }), 0);
  };
  // Telefonda buyurtma saqlangach karta yopiladi, navbat ko'rinadi (21-kadr); suhbat davom etsa — tugagach.
  useEffect(() => {
    if (remote === 'PHONE' && done && !live) onDoneClose?.();
  }, [done, live, onDoneClose, remote]);

  const doneStatus = done ? (
    <div className={styles.doneStatus} role="status" data-testid="order-done-status">
      <CircleCheck aria-hidden />
      <div>
        <p>{t('opo.doneStatusTitle', { lead: leadNumber(done.card.id) })}</p>
        <p>{t('opo.doneStatusText')}</p>
      </div>
    </div>
  ) : null;

  const orderForm = (
    <OrderForm
      card={card}
      draft={order}
      original={original}
      originalWhere={originalWhere}
      price={price}
      initial={card.price}
      product={product.data}
      errors={fieldErrors}
      alert={alert}
      showRequired={Boolean(original) || Boolean(shownError)}
      now={now}
      busy={saving}
      onChange={updateOrder}
      lines={lines}
      upsellBlock={upsellState ? (
        <UpsellBlock state={upsellState} now={now} busy={saving || linesBusy} onOffer={() => setUpsellOpen(true)} onRetry={() => void upsell.refetch()} />
      ) : null}
      upsellWindow={upsell.data?.window}
      linesBusy={linesBusy}
      linesLocked={linesLocked}
      onLineQuantity={onLineQuantity}
      onRemoveLine={onRemoveLine}
    />
  );

  return (
    <div className={styles.page} data-remote={remote ?? undefined}>
      <div className={styles.workspace} data-active="lead">
        {lostAt !== null ? <LinkLostBanner stoppedAt={stoppedAt} /> : null}
        {remote ? (
          <div className={styles.remoteTop}>
            {top}
            {showCall ? <RemoteStageCard model={call} card={card} /> : null}
          </div>
        ) : null}
        {queue}
        <LeadCardView card={card} onProductInfo={() => onProductOpen(true)} onHelp={onHelp} call={showCall ? call : null} lost={softphone?.link === 'reconnecting'} remote={Boolean(remote)} onComplaint={() => setComplaintOpen(true)} complaints={sentComplaints} onChooseLinked={done || saving ? undefined : onChooseLinked} />
        <ResultPanel
          card={card}
          selected={selected}
          telephony={telephony}
          detected={detected}
          noAnswer={noAnswer}
          busy={saving}
          orderForm={orderForm}
          callSection={showCall && softphone && !done && !remote ? <CallSection model={call} softphone={softphone} now={now} /> : null}
          done={done ? <OrderDoneCard done={done} /> : null}
          onChoose={onChoose}
          onNoAnswerChange={(patch) => setNoAnswer((current) => ({ ...current, ...patch }))}
        />
      </div>

      {remote === 'PHONE' ? (
        <RemotePhoneFooter
          model={call}
          now={now}
          callable={showCall}
          total={price?.totalAmount ?? null}
          action={{ label: t(primaryLabel), enabled: primaryEnabled, saving, reason: reasonShort ?? reasonLong, onClick: primary }}
          done={doneStatus}
          onCall={f3}
        />
      ) : (
      <footer className={styles.footer} aria-label={t('opw.footerLabel')} data-call={showCall && softphone ? '' : undefined}>
        {showCall && softphone ? <CallControls model={call} softphone={softphone} now={now} onF3={f3} remote={Boolean(remote)} /> : null}
        {detected ? (
          <SystemResult card={card} outcome={detected} now={now} />
        ) : done ? (
          doneStatus
        ) : quoteFailed ? (
          <div className={styles.sumError} role="alert" data-testid="quote-error">
            <CircleX aria-hidden />
            <div>
              <p>{t('opo.quoteFailedTitle')}</p>
              <p>{t('opo.quoteFailedText')}</p>
            </div>
            <button type="button" className={styles.smallButton} disabled={quote.isFetching} onClick={() => void quote.refetch()}>
              <RefreshCw aria-hidden />
              {t('opo.requote')}
            </button>
          </div>
        ) : (
          <div className={styles.sum} role="group" aria-label={t('opw.sumTitle')} data-testid="order-sum" data-stale={quoteState === 'pending' || undefined} aria-busy={quoteState === 'pending' || undefined}>
            <span className={styles.sumTop}>
              <span>{t('opw.sumTitle')}</span>
              <span>{t('opw.payLabel')} <strong>{t('opw.payValue')}</strong></span>
            </span>
            {price ? (
              <span className={styles.sumBottom}>
                <span><span className={styles.sumLabel}>{multi ? t('opm.sumGoods', { count: card.items.length }) : t('opw.sumGoods')}</span> <strong>{sum(price.subtotal, t)}</strong></span>
                <span><span className={styles.sumLabel}>{deliveryLabel}</span> <strong>{price.deliveryFee === 0 ? t('opo.free') : sum(price.deliveryFee, t)}</strong></span>
                {card.blacklistRejections && price.prepayment ? <span><span className={styles.sumLabel}>{t('opo.prepay')}</span> <strong>{sum(price.prepayment.amount, t)}</strong></span> : null}
                <span className={styles.sumTotal}><span>{t('opw.sumTotal')}</span> <strong>{sum(price.totalAmount, t)}</strong></span>
              </span>
            ) : (
              <span className={styles.sumBottom}><span className={styles.sumLabel}>{quoteState === 'pending' ? t('opo.quoting') : t('opw.sumUnknown')}</span></span>
            )}
          </div>
        )}
        {done ? null : (
          <div className={styles.footerActions}>
          <button
            type="button"
            className={styles.footerAction}
            data-testid="footer-action"
            disabled={!primaryEnabled || saving}
            aria-busy={saving || undefined}
            aria-keyshortcuts="Control+Enter"
            aria-describedby={reason ? 'footer-reason' : undefined}
            title={detected ? t('osp.confirmSystemTitle') : t('opw.confirmOrderTitle')}
            onClick={primary}
          >
            {saving ? <LoaderCircle size={18} aria-hidden /> : null}
            {saving ? t('opw.saving') : t(primaryLabel)}
            {primaryEnabled && !saving ? <kbd className={`${styles.kbd} ${styles.kbdOnPrimary}`}>Ctrl+Enter</kbd> : null}
          </button>
          {reason ? (
            <p className={styles.footerReason} id="footer-reason" data-testid="footer-reason" data-short={reasonLong ? undefined : ''}>
              {reasonLong ? <span className={reasonShort ? styles.reasonLong : undefined}>{reasonLong}</span> : null}
              {reasonShort ? <span className={styles.reasonShort}>{reasonShort}</span> : null}
            </p>
          ) : null}
          </div>
        )}
      </footer>
      )}
      {remote ? (
        <CallResultSheet
          key={endedCallId ?? 'none'}
          open={sheetOpen}
          card={card}
          model={call}
          now={now}
          saving={saving}
          error={sheetOpen && !dialog ? error : null}
          initial={chosen === 'CONFIRMED' ? 'CONFIRMED' : null}
          onClose={closeSheet}
          onPick={pickFromSheet}
          onConfirmDetected={primary}
        />
      ) : null}

      <ResultDialog card={card} choice={dialog} saving={saving} error={dialog ? error : null} onSubmit={onSubmit} onClose={onCloseDialog} duplicateTarget={duplicateTarget} />
      <ProductDrawer card={card} open={productOpen} onClose={() => onProductOpen(false)} />
      {complaintOpen ? (
        <OperatorComplaint
          card={card}
          call={showCall ? call : null}
          onClose={() => setComplaintOpen(false)}
          onSent={(complaint) => {
            setComplaintOpen(false);
            notification.success({
              key: `complaint-${complaint.id}`,
              title: t('cmp.toast.sent'),
              description: t('cmp.toast.sentText', { time: clock(complaint.createdAt) }),
              placement: 'bottomRight',
              duration: 5,
            });
          }}
        />
      ) : null}
      {pair ? (
        <UpsellDialog
          card={card}
          pair={pair}
          window={upsell.data?.window}
          lines={lines}
          draftQuantity={order.quantity}
          whereDeliver={order.whereDeliver}
          current={price}
          now={now}
          onClose={() => setUpsellOpen(false)}
        />
      ) : null}
      {error && !dialog && selected ? <span className={styles.srOnly} role="alert">{error}</span> : null}
    </div>
  );
}
