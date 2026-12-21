import type { components } from '../../../generated/api-types';

/**
 * Elchi sverkasi (FE-19, BE-46): kunlar, posilkalar, kutilayotgan kunlar, kechikkanlar va Elchi bilan avtomatik
 * tekshiruv. Asos — backend DTO lari (`generated/api-types`, backend dev be908a7): tipi shu DTO ning o'zi, faqat
 * `kind` frontendda torroq. Backendda `null` bo'la oladigan maydon UI da «—» bo'lib chiqadi.
 */
type Schemas = components['schemas'];
type DayDto = Schemas['RemittanceDayDto'];
type ItemDto = Schemas['RemittanceItemDto'];

export type DayState = Schemas['RemittanceDayDto']['state'];
export type DeliveryMode = NonNullable<ItemDto['deliveryMode']>;
/** O'tkazma qatorining Elchi bilan mosligi (BE-22): PARTIAL — qisman o'tkazildi, MISMATCH — summa boshqa. */
export type MatchState = 'PENDING' | 'MATCHED' | 'PARTIAL' | 'MISMATCH';
/** Posilkalar tabi — `GET /admin/finance/reconciliation/items?state=` (PARTIAL, LATE ham). */
export type ItemFilter = DayState | 'PARTIAL' | 'LATE';

/**
 * Kun qatori (`RemittanceDayDto`): Elchi va tizim hisobi, qisman/kechikkan sonlari, o'tkazmaga kirmagan
 * yetkazilganlar (`notIncluded*`). `transferAt`, `systemCollected`, `systemElchiFee` — `null` bo'lishi mumkin.
 */
export type RemittanceDay = DayDto;

/** Farqni kim yopgani: `by` — foydalanuvchi ID si, `byName` — ism (backend bersa). */
export type RemittanceResolution = Schemas['RemittanceResolutionDto'];

/**
 * Posilka qatori (`RemittanceItemDto`). O'tkazmaga kirmagan (kutilayotgan) posilkada `id` — `awaiting-<orderId>`,
 * `elchiStatus`, `receivedAt`, `marketPaidAmount`, `diff` — `null`.
 */
export interface RemittanceItem extends Omit<ItemDto, 'kind'> {
  kind: 'DELIVERED' | 'REFUSED' | null;
}

export interface RemittanceItemPage {
  items: RemittanceItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface RemittanceItemQuery {
  day: string;
  state?: ItemFilter;
  search?: string;
  page: number;
  limit: number;
}

/**
 * O'tkazma kutilayotgan kun (`AwaitingDayDto`) — posilkalar yakunlangan, Elchi puli hali kelmagan. `collected` va
 * `elchiFee` — biror yetkazilganda fakt bo'lmasa `null`.
 */
export type AwaitingDay = Schemas['AwaitingDayDto'];

/** Kechikkan posilkalar jami («Kechikkan: N posilka») — `LateSummaryDto`. */
export type LateSummary = Schemas['LateSummaryDto'];

/** Kunlar ustunidagi bitta qator: o'tkazma kelgan kun yoki kutilayotgan kun. */
export type DayEntry = { kind: 'remittance'; day: string; data: RemittanceDay } | { kind: 'awaiting'; day: string; data: AwaitingDay };

export type ElchiCheckRun = Schemas['ElchiCheckRunDto'];
export type ElchiCheckReason = Schemas['ElchiCheckItemDto']['reasons'][number];
export type ElchiCheckItemState = Schemas['ElchiCheckItemDto']['state'];

/** Tekshiruv qatori (`ElchiCheckItemDto`): mahsulot nomi va farqni yopgan xodim ismi bilan. */
export type ElchiCheckItem = Schemas['ElchiCheckItemDto'];

export interface ElchiCheckItemPage {
  run: ElchiCheckRun | null;
  items: ElchiCheckItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ElchiCheckItemQuery {
  state?: ElchiCheckItemState;
  search?: string;
  page: number;
  limit: number;
}

/** BE-21 kunlik COD sverkasi — kun metasidagi «farq haqida ogohlantirish 17:21». */
export type CodDailyCheck = Schemas['CodDailyCheckDto'];

/** Tarif izohi: Elchi tarifi (NRX-7) va rad to'lovi (moliya sozlamasi). */
export interface TariffNote {
  center: number | null;
  door: number | null;
  baseWeightGrams: number | null;
  perExtraKg: number | null;
  refusalFee: number | null;
  /** Amaldagi tarif qachondan (FE-42 «Elchi tarifi, 14.08.2026»); kelmasa — yo'q. */
  effectiveFrom?: string | null;
}

/** Kun eksporti (`GET /admin/finance/reconciliation/days/{day}/export`). */
export type ExportFormat = 'csv' | 'pdf';
export type ExportPart = 'items' | 'totals' | 'diffs';
