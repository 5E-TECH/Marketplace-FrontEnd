import type { components } from '../../../generated/api-types';

/**
 * Elchi sverkasi (FE-19, BE-46): kunlar, posilkalar, Elchi bilan avtomatik tekshiruv. Asos — backend DTO lari
 * (`generated/api-types`); ixtiyoriy maydonlar — taklif (docs/api-taklif/fe-19-moliya-sverka.md): backendda hali yo'q,
 * kelmasa tegishli qism yashiriladi yoki «—».
 */
type Schemas = components['schemas'];
type DayDto = Schemas['RemittanceDayDto'];
type ResolutionDto = Schemas['RemittanceResolutionDto'];
type CheckItemDto = Schemas['ElchiCheckItemDto'];

export type DayState = Schemas['RemittanceDayDto']['state'];
export type DeliveryMode = 'CENTER' | 'DOOR';
/** O'tkazma qatorining Elchi bilan mosligi (BE-22): PARTIAL — qisman o'tkazildi, MISMATCH — summa boshqa. */
export type MatchState = 'PENDING' | 'MATCHED' | 'PARTIAL' | 'MISMATCH';
/** Posilkalar tabi. `PARTIAL`, `LATE` — taklif §2 (kunda `partialCount`, `lateCount` kelganda chiqadi). */
export type ItemFilter = DayState | 'PARTIAL' | 'LATE';

/** Kun qatori: API maydonlari + taklif §2. */
export interface RemittanceDay extends DayDto {
  /** Taklif: Elchi o'tkazmasi kelgan vaqt (kunning oxirgi o'tkazmasi). Bo'lmasa — posilkalardagi `receivedAt` dan. */
  transferAt?: string | null;
  /** Taklif: tizim hisobining bo'linishi (buyurtmaga muhrlangan narx va tarif). Kelmasa — «Tizim hisobi» faqat o'tkazma. */
  systemCollected?: number | null;
  systemElchiFee?: number | null;
  systemRefusalFee?: number | null;
  /** Taklif: qisman o'tkazilgan posilkalar (Elchi `partly_paid`) va ularning qoldig'i. API ularni `diffCount` ga qo'shadi. */
  partialCount?: number;
  partialRemaining?: number;
  /** Taklif: yetkazilganiga 2 kundan oshgan, puli kelmagan posilkalar. */
  lateCount?: number;
  lateAmount?: number;
  /** Taklif: o'tkazma kelib, ulushi «ushlab turilgan»dan «mavjud»ga o'tgan buyurtmalar. */
  releasedCount?: number;
}

/**
 * BE-25 14-tur: kunga qo'shilgan, lekin Elchi o'tkazmasiga kirmagan yetkazilgan posilkalar (`awaiting-<id>` qatorlari).
 * Shu kundan `system*` faqat o'tkazmadagi posilkalar bo'yicha; `systemTotal` = o'tkazmadagi tizim + `notIncludedExpected`.
 * Kontrakt yangilangach `RemittanceDayDto` ning o'zida keladi; ungacha ixtiyoriy (kelmasa — 0).
 */
export interface DayNotIncluded {
  notIncludedCount?: number;
  /** Σ COD; biror posilkada fakt bo'lmasa — null. */
  notIncludedCollected?: number | null;
  /** Σ Elchi tarifi; fakt yetishmasa — null. */
  notIncludedElchiFee?: number | null;
  /** Σ kutilgan o'tkazma (`systemTotal` ga kiradi). */
  notIncludedExpected?: number;
}

/** Kunlar ustunidagi o'tkazma kuni: API kuni + o'tkazmaga kirmaganlar. */
export type BoardDay = RemittanceDay & DayNotIncluded;

export interface RemittanceResolution extends ResolutionDto {
  /** Taklif: kim yopgani — ism (API `by` — foydalanuvchi ID si). */
  byName?: string | null;
}

/** Posilka qatori: API maydonlari + taklif §2. */
export interface RemittanceItem extends Omit<Schemas['RemittanceItemDto'], 'resolution' | 'kind' | 'receivedAt'> {
  kind: 'DELIVERED' | 'REFUSED' | null;
  /** Kutilayotgan kunning qatorida (taklif §3) — `null`: o'tkazma hali kelmagan. */
  receivedAt: string | null;
  resolution: RemittanceResolution | null;
  /** Taklif: «Simsiz quloqchinlar · markazgacha». */
  productName?: string | null;
  deliveryMode?: DeliveryMode | null;
  /** Taklif: Elchi «Yetkazildi» yoki «Rad etildi» xabari vaqti. */
  finishedAt?: string | null;
  /** Taklif: tizim hisobi — «tizimda 40 000» va «Nima farq qildi». */
  systemCollected?: number | null;
  systemElchiFee?: number | null;
  systemRefusalFee?: number | null;
  /** Taklif: buyurtmadagi og'irlik (gramm) — tarif izohi. */
  weightGrams?: number | null;
  /** Taklif: kechikkan posilka — yetkazilganidan beri kun. */
  lateDays?: number | null;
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

/** Taklif §3: o'tkazma kutilayotgan kun — posilkalar yakunlangan, Elchi puli hali kelmagan. */
export interface AwaitingDay {
  /** O'tkazma kutilgan kun. */
  day: string;
  /** Posilkalar yakunlangan kun. */
  finishedOn: string;
  orders: number;
  delivered: number;
  refused: number;
  /** Σ COD (yetkazilganlar); biror buyurtmada fakt bo'lmasa — null («—»). */
  collected: number | null;
  /** Σ Elchi tarifi; fakt yetishmasa — null («—»). */
  elchiFee: number | null;
  refusalFee: number;
  expectedTotal: number;
  /** Kun o'tdi, o'tkazma kelmadi. */
  missed: boolean;
}

/** Taklif §4: kechikkan posilkalar jami («Kechikkan: N posilka»). */
export interface LateSummary {
  count: number;
  amount: number;
}

/** Kunlar ustunidagi bitta qator: o'tkazma kelgan kun yoki kutilayotgan kun. */
export type DayEntry = { kind: 'remittance'; day: string; data: BoardDay } | { kind: 'awaiting'; day: string; data: AwaitingDay };

export type ElchiCheckRun = Schemas['ElchiCheckRunDto'];
export type ElchiCheckReason = Schemas['ElchiCheckItemDto']['reasons'][number];
export type ElchiCheckItemState = Schemas['ElchiCheckItemDto']['state'];

export interface ElchiCheckItem extends CheckItemDto {
  /** Taklif §5: mahsulot nomi. */
  productName?: string | null;
  resolution: (Schemas['ElchiCheckResolutionDto'] & { byName?: string | null }) | null;
}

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
}

/** Taklif §6: kun eksporti. */
export type ExportFormat = 'csv' | 'pdf';
export type ExportPart = 'items' | 'totals' | 'diffs';
