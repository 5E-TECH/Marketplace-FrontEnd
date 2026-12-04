import type { ShipmentCardView } from '../../../features/wholesalerCabinet/api/shipmentCardApi';
import type { ShipmentItem, ShipmentPerson } from '../../../features/inbound/model/inboundTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { shortPersonName } from '../../../shared/lib/personName';
import { addDays, tashkentDateTime, tashkentDay } from '../../../shared/lib/tashkentTime';

type Translate = (key: TranslationKey, params?: Record<string, string | number>) => string;

/**
 * Postavka kartasi (optovik-postavka-karta): holat, «Postavka yo'li» bosqichlari, holat qatori va akt farqi —
 * sof funksiyalar (sahifa va testlar uchun).
 */
export type ShipmentPhase = 'declared' | 'receiving' | 'inTransit' | 'received' | 'discrepancy' | 'cancelled';

export function shipmentPhase(shipment: ShipmentCardView): ShipmentPhase {
  if (shipment.status === 'CANCELLED') return 'cancelled';
  if (shipment.status === 'RECEIVED') return 'received';
  if (shipment.status === 'DISCREPANCY') return 'discrepancy';
  if (shipment.receivingStartedAt) return 'receiving';
  return shipment.status === 'IN_TRANSIT' ? 'inTransit' : 'declared';
}

export const hasActPhase = (phase: ShipmentPhase) => phase === 'received' || phase === 'discrepancy';
/** Qabulgacha — ombor kutyapti (farq akti xabari shu holatdan keyin chiqadi). */
export const awaitingPhase = (phase: ShipmentPhase) => phase === 'declared' || phase === 'inTransit' || phase === 'receiving';

/** `YYYY-MM-DD` → «15.01.2027». */
export const isoDay = (iso: string) => tashkentDay(`${iso}T12:00:00+05:00`);

/** «bugun, 14.01.2027» · «15.01.2027, ertaga» · «29.12.2026». */
export function arrivalText(t: Translate, expectedAt: string, today: string): string {
  const date = isoDay(expectedAt);
  if (expectedAt === today) return t('wc.shipCard.arrival.today', { date });
  if (expectedAt === addDays(today, 1)) return t('wc.shipCard.arrival.tomorrow', { date });
  return date;
}

/** Hafta kuni (0 — yakshanba) — «15.01.2027, juma». */
export const weekdayOf = (iso: string) => new Date(`${iso}T00:00:00Z`).getUTCDay();

const isYou = (person: ShipmentPerson | null) => person?.role === 'WHOLESALER';
const staffName = (person: ShipmentPerson | null) => (person?.name ? shortPersonName(person.name) : '—');

function authorText(t: Translate, shipment: ShipmentCardView): string {
  if (isYou(shipment.declaredBy)) return t('wc.shipCard.author.you');
  return t(shipment.declaredBy.role === 'WAREHOUSE' ? 'wc.shipCard.author.warehouse' : 'wc.shipCard.author.admin');
}

/** Telefondagi yo'lda qatori: «bugun» · «ertaga» · sana. */
function arrivalShort(t: Translate, expectedAt: string, today: string): string {
  if (expectedAt === today) return t('wc.shipCard.arrivalShort.today');
  if (expectedAt === addDays(today, 1)) return t('wc.shipCard.arrivalShort.tomorrow');
  return isoDay(expectedAt);
}

/**
 * Holat kartasidagi qator (holatlar 1–3): mahsulot, miqdor, kelish yoki qabul vaqti, kim kiritgan.
 * `compact` — telefon (mobil kadrlar): «e'lon» so'zisiz, yo'lda — faqat «kelish bugun», bekor — vaqt va sabab.
 */
export function summaryLine(t: Translate, shipment: ShipmentCardView, product: string, today: string, editTo: number | null = null, compact = false): string {
  const phase = shipmentPhase(shipment);
  const arrival = arrivalText(t, shipment.expectedAt, today);
  const count = shipment.declared;
  const author = authorText(t, shipment);
  if (editTo !== null) return t('wc.shipCard.line.editing', { product, from: count, to: editTo, arrival, author });
  const cancelledAt = shipment.cancelledAt ? tashkentDateTime(shipment.cancelledAt) : '—';
  if (compact && phase === 'declared') return t('wc.shipCard.lineShort.declared', { product, count, arrival, author });
  if (compact && phase === 'inTransit') return t('wc.shipCard.lineShort.inTransit', { product, count, arrival: arrivalShort(t, shipment.expectedAt, today) });
  if (compact && phase === 'cancelled') return t('wc.shipCard.lineShort.cancelled', { product, count, time: cancelledAt, reason: shipment.cancelReason ?? '—' });
  switch (phase) {
    case 'cancelled':
      return t('wc.shipCard.line.cancelled', { product, count, time: cancelledAt, reason: shipment.cancelReason ?? '—' });
    case 'received':
      return t('wc.shipCard.line.received', { product, count, time: shipment.receivedAt ? tashkentDateTime(shipment.receivedAt) : '—' });
    case 'receiving':
      return t('wc.shipCard.line.receiving', { product, count, date: tashkentDay(shipment.receivingStartedAt ?? '') });
    case 'inTransit':
      return t('wc.shipCard.line.inTransit', { product, count, arrival, author });
    default:
      return t('wc.shipCard.line.declared', { product, count, arrival, author });
  }
}

export type StepState = 'done' | 'current' | 'todo' | 'cancelled';

export interface CardStep {
  key: 'request' | 'transit' | 'receive' | 'act';
  state: StepState;
  title: string;
  sub: string;
}

function requestSub(t: Translate, shipment: ShipmentCardView): string {
  const time = tashkentDateTime(shipment.createdAt);
  if (isYou(shipment.declaredBy)) return t('wc.shipCard.step.byYou', { time });
  return t(shipment.declaredBy.role === 'WAREHOUSE' ? 'wc.shipCard.step.byWarehouse' : 'wc.shipCard.step.byAdmin', { time });
}

/** «Yo'lda» bosqichi: «Jo'natdim» vaqti (taklif); bosilmasdan kelgan bo'lsa — «Omborga keldi». */
function transitStep(t: Translate, shipment: ShipmentCardView, phase: ShipmentPhase): CardStep {
  const title = t('wc.shipCard.step.transit');
  if (phase === 'cancelled') {
    return {
      key: 'transit', state: 'cancelled', title: t('wc.shipCard.step.cancelled'),
      sub: t('wc.shipCard.step.cancelledBy', { time: shipment.cancelledAt ? tashkentDateTime(shipment.cancelledAt) : '—', reason: shipment.cancelReason ?? '—' }),
    };
  }
  if (phase === 'declared') return { key: 'transit', state: 'current', title, sub: t('wc.shipCard.step.whenSent') };
  if (shipment.inTransitAt) {
    const time = tashkentDateTime(shipment.inTransitAt);
    return { key: 'transit', state: 'done', title, sub: isYou(shipment.inTransitBy) ? t('wc.shipCard.step.sentByYou', { time }) : time };
  }
  if (shipment.status === 'IN_TRANSIT') return { key: 'transit', state: 'done', title, sub: t('wc.shipCard.step.sentNoTime') };
  // «Jo'natdim» bosilmagan, tovar omborga kelgan (qabul boshlangan yoki yakunlangan).
  const arrived = shipment.receivingStartedAt ?? shipment.receivedAt;
  const date = arrived ? tashkentDay(arrived) : isoDay(shipment.expectedAt);
  return {
    key: 'transit', state: 'done', title: t('wc.shipCard.step.arrived'),
    sub: phase === 'receiving' ? t('wc.shipCard.step.notSent', { date }) : date,
  };
}

/** «Postavka yo'li» (komponentlar-E §16): ariza → yo'lda → qabul → akt; bekor — 2-bosqich qizil. */
export function cardSteps(t: Translate, shipment: ShipmentCardView, today: string): CardStep[] {
  const phase = shipmentPhase(shipment);
  const received = hasActPhase(phase);
  const receivedTime = shipment.receivedAt ? tashkentDateTime(shipment.receivedAt) : '—';
  const actTime = shipment.actAt ? tashkentDateTime(shipment.actAt) : receivedTime;
  const receive: CardStep = phase === 'cancelled'
    ? { key: 'receive', state: 'todo', title: t('wc.shipCard.step.receive'), sub: t('wc.shipCard.step.notExpected') }
    : received
      ? { key: 'receive', state: 'done', title: t('wc.shipCard.step.received'), sub: t('wc.shipCard.step.receivedBy', { time: receivedTime, name: staffName(shipment.receivedBy) }) }
      : phase === 'receiving'
        ? { key: 'receive', state: 'current', title: t('wc.shipCard.step.receiving'), sub: t('wc.shipCard.step.counting', { name: staffName(shipment.receivingBy) }) }
        : {
          key: 'receive', state: phase === 'inTransit' ? 'current' : 'todo', title: t('wc.shipCard.step.receive'),
          sub: t('wc.shipCard.step.expected', { arrival: arrivalText(t, shipment.expectedAt, today) }),
        };
  const act: CardStep = phase === 'cancelled'
    ? { key: 'act', state: 'todo', title: t('wc.shipCard.step.act'), sub: '—' }
    : phase === 'discrepancy'
      ? { key: 'act', state: 'done', title: t('wc.shipCard.step.actSent'), sub: t('wc.shipCard.step.toCabinet', { time: actTime }) }
      : phase === 'received'
        ? { key: 'act', state: 'done', title: t('wc.shipCard.step.act'), sub: t('wc.shipCard.step.clean', { time: actTime }) }
        : { key: 'act', state: 'todo', title: t('wc.shipCard.step.act'), sub: t(phase === 'receiving' ? 'wc.shipCard.step.whenDone' : 'wc.shipCard.step.afterReceive') };
  return [
    { key: 'request', state: 'done', title: t('wc.shipCard.step.request'), sub: requestSub(t, shipment) },
    transitStep(t, shipment, phase),
    receive,
    act,
  ];
}

/** Akt sonlari: e'lon, qabul (yaroqli), brak, kam kelgan va ortiqcha. `diff` — qabul − e'lon (−2). */
export interface ActCounts {
  declared: number;
  accepted: number;
  defect: number;
  counted: number;
  missing: number;
  excess: number;
  diff: number;
}

export function actCounts(item: Pick<ShipmentItem, 'declared' | 'accepted' | 'defect'>): ActCounts {
  const counted = item.accepted + item.defect;
  return {
    declared: item.declared,
    accepted: item.accepted,
    defect: item.defect,
    counted,
    missing: Math.max(0, item.declared - counted),
    excess: Math.max(0, counted - item.declared),
    diff: item.accepted - item.declared,
  };
}

/** Manfiy son «−2» (minus belgisi), musbat — «+1». */
export const signed = (value: number) => (value < 0 ? `−${Math.abs(value)}` : value > 0 ? `+${value}` : '0');

/** «Farq: −2 dona — hammasi brak · sanaldi 63 / 63 …» — sarlavha (qalin) va izoh. */
export function differenceText(t: Translate, counts: ActCounts): { title: string; text: string; tone: 'danger' | 'neutral' } {
  const params = { ...counts, count: counts.excess };
  if (counts.excess > 0) return { title: t('wc.shipCard.diff.title', { diff: signed(counts.excess) }), text: t('wc.shipCard.diff.excess', params), tone: 'danger' };
  if (counts.diff === 0) return { title: t('wc.shipCard.diff.none'), text: t('wc.shipCard.diff.clean', params), tone: 'neutral' };
  const title = t('wc.shipCard.diff.title', { diff: signed(counts.diff) });
  if (counts.missing === 0) return { title, text: t('wc.shipCard.diff.allDefect', params), tone: 'danger' };
  if (counts.defect === 0) return { title, text: t('wc.shipCard.diff.missing', params), tone: 'danger' };
  return { title, text: t('wc.shipCard.diff.mixed', params), tone: 'danger' };
}

/** Telefondagi qisqa farq: «−2 — brak». */
export function differenceShort(t: Translate, counts: ActCounts): string {
  if (counts.excess > 0) return t('wc.shipCard.diffShort.excess', { count: counts.excess });
  if (counts.diff === 0) return '0';
  const diff = signed(counts.diff);
  if (counts.missing === 0) return t('wc.shipCard.diffShort.defect', { diff });
  if (counts.defect === 0) return t('wc.shipCard.diffShort.missing', { diff });
  return t('wc.shipCard.diffShort.mixed', { diff, defect: counts.defect, missing: counts.missing });
}

/** Farq akti xabari: oldingi so'rovda ombor kutayotgan edi, endi «Farq bor». */
export function becameDiscrepancy(previous: ShipmentPhase | null, next: ShipmentPhase): boolean {
  return previous !== null && awaitingPhase(previous) && next === 'discrepancy';
}

/** Tahrir formasi qatori. */
export interface EditLine {
  productId: string;
  quantity: string;
}

export interface EditDraft {
  lines: EditLine[];
  expectedAt: string | null;
  note: string;
}

export interface EditErrors {
  lines: (string | null)[];
  expectedAt: string | null;
}

export const editDraftOf = (shipment: ShipmentCardView): EditDraft => ({
  lines: shipment.items.map((item) => ({ productId: item.productId, quantity: String(item.declared) })),
  expectedAt: shipment.expectedAt,
  note: shipment.note ?? '',
});

const QUANTITY = /^\d{1,7}$/;

/** Taklif §6 PATCH qoidalari: miqdor ≥ 1 butun, mahsulot takrorlanmaydi, sana bugundan oldin emas. */
export function validateEdit(t: Translate, draft: EditDraft, today: string): EditErrors {
  const seen = new Set<string>();
  const lines = draft.lines.map((line) => {
    const duplicate = seen.has(line.productId);
    seen.add(line.productId);
    if (duplicate) return t('wc.shipCard.edit.duplicate');
    return QUANTITY.test(line.quantity.trim()) && Number(line.quantity) >= 1 ? null : t('wc.shipCard.edit.qtyError');
  });
  const expectedAt = !draft.expectedAt ? t('wc.shipCard.edit.dateError') : draft.expectedAt < today ? t('wc.shipCard.edit.datePast') : null;
  return { lines, expectedAt };
}

export const editValid = (errors: EditErrors) => !errors.expectedAt && errors.lines.every((error) => error === null);

/** Tahrirdagi jami miqdor (holat qatori «50 → 60 dona»); son noto'g'ri bo'lsa — `null`. */
export function draftTotal(draft: EditDraft): number | null {
  let total = 0;
  for (const line of draft.lines) {
    if (!QUANTITY.test(line.quantity.trim())) return null;
    total += Number(line.quantity);
  }
  return total;
}

/** E'tiroz fayllari: JPG, PNG, PDF, 10 MB gacha, 5 tagacha. */
export const DISPUTE_FILE_TYPES = ['image/jpeg', 'image/png', 'application/pdf'] as const;
export const DISPUTE_FILE_MAX = 10 * 1024 * 1024;
export const DISPUTE_FILES_MAX = 5;

export function acceptDisputeFiles(current: readonly File[], incoming: readonly File[]): { files: File[]; rejected: boolean } {
  const ok = incoming.filter((file) => (DISPUTE_FILE_TYPES as readonly string[]).includes(file.type) && file.size <= DISPUTE_FILE_MAX);
  const room = Math.max(0, DISPUTE_FILES_MAX - current.length);
  const added = ok.slice(0, room);
  return { files: [...current, ...added], rejected: added.length < incoming.length };
}
