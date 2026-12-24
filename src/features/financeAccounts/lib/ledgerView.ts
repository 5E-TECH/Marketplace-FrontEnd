import { formatMoneyNbsp } from '../../../shared/ui/MoneyText/formatMoney';
import {
  ACCOUNT_TYPES,
  OWNER_TYPES,
  type AccountRef,
  type AccountType,
  type BalanceCheck,
  type EntryState,
  type EntryView,
  type LedgerEntry,
  type TrailEntry,
} from '../model/accountTypes';

/**
 * Hisoblar ko'rinishi (FE-42) — sof funksiyalar. Backend qoidasi (BE-22/BE-62, finance-service): yozuv HOLD →
 * AVAILABLE; qaytarishda asl yozuv REVERSED bo'ladi va yoniga teskari (−) ko'zgu yozuv qo'shiladi (u ham REVERSED).
 * Kesh: «Ushlab turilgan» = Σ HOLD yozuvlar, «Mavjud» = Σ AVAILABLE yozuvlar, Σ REVERSED (asl + ko'zgu) = 0 —
 * backend buni har so'rovda tekshiradi (`verification`, MOL-1).
 */

export const MINUS = '−';

/** «8 752 500»; manfiy — «−65 000». */
export function money(value: number): string {
  return value < 0 ? `${MINUS}${formatMoneyNbsp(Math.abs(value))}` : formatMoneyNbsp(value);
}

/** Yozuv summasi: «+65 000», «−260 000». */
export function signedMoney(value: number): string {
  return value > 0 ? `+${formatMoneyNbsp(value)}` : money(value);
}

/** Teskari qilingan asl yozuvning oldingi holati: `availableAt` bor — «Mavjud» edi, yo'q — «Ushlab turilgan». */
export function stateBefore(entry: Pick<LedgerEntry, 'availableAt'>): 'HOLD' | 'AVAILABLE' {
  return entry.availableAt ? 'AVAILABLE' : 'HOLD';
}

/** Hisob manzili kaliti (URL `?hisob=`): «AFFILIATE:42», tizim hisobi — «ELCHI:-». */
export function refKey(ref: AccountRef): string {
  return `${ref.type}:${ref.ownerId ?? '-'}`;
}

/** `?hisob=` qiymatini o'qish: tur noto'g'ri yoki ega ID si tur bilan mos emas — `null` (backend shu holatda 400). */
export function parseRefKey(value: string | null | undefined): AccountRef | null {
  if (!value) return null;
  const [type, owner = '-'] = value.split(':');
  if (!ACCOUNT_TYPES.includes(type as AccountType)) return null;
  const scoped = OWNER_TYPES.includes(type as AccountType);
  if (scoped) return isOwnerId(owner) ? { type: type as AccountType, ownerId: owner } : null;
  return owner === '-' ? { type: type as AccountType, ownerId: null } : null;
}

/**
 * Ega ID si: backend `^\d{1,19}$` (`ownerId` boshqasi — 400). Mock foydalanuvchilarining «U-0103» ko'rinishidagi ID lari
 * ham qabul qilinadi (namuna bazasi shunday ID beradi).
 */
export function isOwnerId(value: string | null | undefined): value is string {
  return typeof value === 'string' && (/^\d{1,19}$/.test(value) || /^U-\d{4}$/.test(value));
}

/** Hisob ro'yxatlaridagi ko'rinish: backend holati (asl va ko'zgu teskari yozuvlar — ikkalasi «Teskari»). */
export function entryView(entry: Pick<LedgerEntry, 'state'>): EntryView {
  return entry.state;
}

/** Holat bo'yicha yig'indi — keshdagi balans bilan solishtirish uchun (MOL-1). */
export function stateSums(entries: readonly Pick<LedgerEntry, 'state' | 'amount'>[]): Record<EntryState, number> & { total: number } {
  const sums = { HOLD: 0, AVAILABLE: 0, REVERSED: 0, total: 0 };
  for (const entry of entries) {
    sums[entry.state] += entry.amount;
    sums.total += entry.amount;
  }
  return sums;
}

/**
 * Kechki tekshiruv farqi hisob turi bo'yicha (`check.accountDiffs`): Σ (kesh − yozuvlar) ikkala ustunda — «+» kesh
 * ko'p, «−» kam. Ishorali yig'indi 0 bo'lib, farq bo'lsa (ustunlar orasida siljish) — mutlaq farq.
 */
export function typeCheckDiff(check: BalanceCheck | null | undefined, type: AccountType): number {
  if (!check) return 0;
  const rows = check.accountDiffs.filter((account) => account.type === type);
  const signed = rows.reduce((total, account) => total + (account.hold - account.holdSum) + (account.available - account.availableSum), 0);
  return signed || rows.reduce((total, account) => total + account.diff, 0);
}

/** Farqi bor hisob turlari (berilgan tartibda). */
export function diffTypes(check: BalanceCheck | null | undefined, types: readonly AccountType[]): Array<{ type: AccountType; diff: number }> {
  return types.map((type) => ({ type, diff: typeCheckDiff(check, type) })).filter((row) => row.diff !== 0);
}

const TASHKENT_OFFSET_MS = 5 * 60 * 60 * 1000;

/**
 * Tekshiruv kuni: kechki ish 03:00 (Toshkent) da boshlanadi — 06:00 gacha boshlangani oldingi kunning «kechasi».
 * Qaytadi: `{ day: 'YYYY-MM-DD', night }`.
 */
export function checkDay(startedAt: string): { day: string; night: boolean } {
  const local = new Date(Date.parse(startedAt) + TASHKENT_OFFSET_MS);
  const night = local.getUTCHours() < 6;
  if (night) local.setUTCDate(local.getUTCDate() - 1);
  return { day: local.toISOString().slice(0, 10), night };
}

/** Yozuv turi — sarlavha matni uchun («yetkazildi», «mijoz qaytardi», «rad etildi», …). */
export type EntryKind = 'delivered' | 'markup' | 'returned' | 'refused' | 'kept' | 'rounding' | 'withdrawal' | 'tax' | 'payout' | 'storage' | 'early' | 'other';

export function entryKind(entry: Pick<LedgerEntry, 'journalKind' | 'lineKind' | 'reversesEntryId'>): EntryKind {
  if (entry.reversesEntryId || entry.journalKind === 'ORDER_REVERSAL') return 'returned';
  if (entry.lineKind === 'WITHDRAWAL' || entry.lineKind === 'WITHDRAWAL_NET') return 'withdrawal';
  if (entry.lineKind === 'WITHDRAWAL_TAX') return 'tax';
  if (entry.lineKind === 'WHOLESALER_PAYOUT' || entry.journalKind === 'WHOLESALER_PAID') return 'payout';
  // BE-118 saqlash xizmati va BE-120 erta to'lov — buyurtmasiz jurnallar.
  if (entry.journalKind === 'STORAGE_FEE') return 'storage';
  if (entry.journalKind === 'EARLY_PAYMENT') return 'early';
  if (entry.lineKind === 'ELCHI_KEPT') return 'kept';
  if (entry.lineKind === 'DELIVERY_ROUNDING') return 'rounding';
  if (entry.journalKind === 'ORDER_REFUSED' || entry.lineKind === 'REFUSAL_FEE') return 'refused';
  if (entry.lineKind === 'AFFILIATE_MARKUP' || entry.lineKind === 'PLATFORM_MARKUP') return 'markup';
  if (entry.journalKind === 'ORDER_DELIVERED') return 'delivered';
  return 'other';
}

/** Hisob turi tartibi (jadval va pul izi). */
export const TYPE_ORDER: readonly AccountType[] = ['AFFILIATE', 'WHOLESALER', 'CALL_CENTER', 'ELCHI', 'TAX', 'PLATFORM_SERVICE'];
/** Pul izi jadvali tartibi — dizayn: optovik, sotuvchi, qo'ng'iroq markazi, Elchi, platforma. */
export const TRAIL_ORDER: readonly AccountType[] = ['WHOLESALER', 'AFFILIATE', 'CALL_CENTER', 'ELCHI', 'PLATFORM_SERVICE', 'TAX'];

/** Pul izi ko'rinishi: ko'zgu — «Teskari yozildi»; teskari qilingan asl yozuv — oldingi holati (taqsimot qatori). */
export function trailView(entry: Pick<TrailEntry, 'state' | 'reversesEntryId' | 'availableAt'>): EntryView {
  if (entry.reversesEntryId) return 'REVERSED';
  if (entry.state === 'REVERSED') return stateBefore(entry);
  return entry.state;
}

export interface TrailRow {
  key: string;
  account: AccountType;
  ownerId: string | null;
  ownerName: string | null;
  streamCode: string | null;
  amount: number;
  view: EntryView;
  mirror: boolean;
  lineKinds: string[];
  parts: number[];
  heldAt: string | null;
  availableAt: string | null;
  reversedAt: string | null;
  refusal: boolean;
}

/**
 * Pul izi jadvali: buyurtma jurnallari (yetkazildi, rad etildi, qaytarish) yozuvlari hisob bo'yicha bitta qatorga
 * (sotuvchi haqi + ustama ulushi — bitta qator, qismlari `parts` da). Elchi o'tkazmasidagi «Elchi ushlab qoldi»
 * yozuvlari (`ELCHI_KEPT`) jadvalga kirmaydi — ular alohida izoh (`kept`). Asl qatorlar avval, teskarilari keyin.
 */
export function trailRows(entries: readonly TrailEntry[]): { rows: TrailRow[]; kept: TrailEntry[] } {
  const kept = entries.filter((entry) => entry.lineKind === 'ELCHI_KEPT');
  const groups = new Map<string, TrailRow>();
  for (const entry of entries) {
    if (entry.lineKind === 'ELCHI_KEPT') continue;
    const mirror = Boolean(entry.reversesEntryId) || entry.journalKind === 'ORDER_REVERSAL';
    const key = `${mirror ? 'r' : 'o'}:${entry.account}:${entry.ownerId ?? ''}`;
    const view = trailView(entry);
    const existing = groups.get(key);
    if (existing) {
      existing.amount += entry.amount;
      existing.parts.push(entry.amount);
      existing.lineKinds.push(String(entry.lineKind));
      continue;
    }
    groups.set(key, {
      key,
      account: entry.account,
      ownerId: entry.ownerId,
      ownerName: entry.ownerName,
      streamCode: entry.streamCode,
      amount: entry.amount,
      view,
      mirror,
      lineKinds: [String(entry.lineKind)],
      parts: [entry.amount],
      heldAt: mirror ? null : entry.createdAt,
      availableAt: mirror ? null : entry.availableAt,
      reversedAt: mirror ? entry.createdAt : null,
      refusal: entry.lineKind === 'REFUSAL_FEE',
    });
  }
  const rank = (row: TrailRow) => (row.mirror ? 100 : 0) + TRAIL_ORDER.indexOf(row.account);
  return { rows: [...groups.values()].sort((a, b) => rank(a) - rank(b)), kept };
}

/** Pul izi belgisi: «5 / 5 mavjud», «5 / 5 ushlab turilgan», «5 teskari». */
export function trailSummary(rows: readonly TrailRow[]): { kind: 'available' | 'hold' | 'mixed' | 'reversed' | 'single' | 'none'; done: number; total: number } {
  const originals = rows.filter((row) => !row.mirror);
  const mirrors = rows.filter((row) => row.mirror);
  if (!rows.length) return { kind: 'none', done: 0, total: 0 };
  if (mirrors.length) return { kind: 'reversed', done: mirrors.length, total: originals.length };
  if (originals.length === 1) return { kind: 'single', done: 1, total: 1 };
  const available = originals.filter((row) => row.view === 'AVAILABLE').length;
  if (available === originals.length) return { kind: 'available', done: available, total: originals.length };
  if (available === 0) return { kind: 'hold', done: originals.length, total: originals.length };
  return { kind: 'mixed', done: available, total: originals.length };
}

/** Takroriy yozuv yo'qligi (MOL-2): bitta hisob, bitta yozuv turi, bitta buyurtma uchun bitta asl yozuv. */
export function duplicateLines(entries: readonly TrailEntry[]): number {
  const seen = new Set<string>();
  let duplicates = 0;
  for (const entry of entries) {
    if (entry.reversesEntryId || entry.journalKind === 'ORDER_REVERSAL') continue;
    const key = `${entry.journalKind}:${entry.account}:${entry.ownerId ?? ''}:${entry.lineKind}`;
    if (seen.has(key)) duplicates += 1;
    seen.add(key);
  }
  return duplicates;
}

/** Summa yoki «—» (fakt hali yo'q). */
export function moneyOrDash(value: number | null): string {
  return value == null ? '—' : money(value);
}

/** Holat nishoni ohangi — FE-26 buyurtma kartasi «Pul yozuvlari» bilan bir xil (HELD/AVAILABLE/REVERSED). */
export const VIEW_TONE: Record<EntryView, 'warning' | 'success' | 'danger'> = { HOLD: 'warning', AVAILABLE: 'success', REVERSED: 'danger' };

export const isEntryState = (value: unknown): value is EntryState => value === 'HOLD' || value === 'AVAILABLE' || value === 'REVERSED';
