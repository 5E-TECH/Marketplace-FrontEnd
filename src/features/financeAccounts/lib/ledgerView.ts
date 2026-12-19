import { formatMoneyNbsp } from '../../../shared/ui/MoneyText/formatMoney';
import type { AwaitingDay } from '../../financeReconciliation/model/reconciliationTypes';
import type {
  AccountType,
  AgeBucket,
  BalanceCheck,
  EntryState,
  EntryView,
  LedgerEntry,
  TrailEntry,
} from '../model/accountTypes';

/**
 * Hisoblar ko'rinishi (FE-42) — sof funksiyalar. Backend qoidasi (BE-22, finance-service): yozuv HOLD → AVAILABLE;
 * qaytarishda asl yozuv REVERSED bo'ladi va yoniga teskari (−) ko'zgu yozuv qo'shiladi (u ham REVERSED). Keshdagi
 * balans asl yozuv qaysi ustunda turgan bo'lsa, o'sha ustundan ayiriladi — shuning uchun ekranda:
 *  - asl yozuv teskari qilinishidan oldingi holati bilan (`stateBeforeReversal`) ko'rinadi («Mavjud»da qoladi);
 *  - ko'zgu yozuv «Teskari yozildi», summasi o'sha ustunga kiradi.
 * Natija: «Ushlab turilgan» = Σ HOLD ustunidagi yozuvlar, «Mavjud» = Σ AVAILABLE ustunidagi yozuvlar — keshdagi
 * balans bilan bir xil (MOL-1), umumiy qoldiq = hamma yozuvlar yig'indisi (juftlar 0 beradi).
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

type EntryLike = Pick<LedgerEntry, 'state' | 'stateBeforeReversal' | 'reversesEntryId'>;

/** Ekrandagi holat: ko'zgu — «Teskari yozildi»; teskari qilingan asl yozuv — oldingi holati. */
export function entryView(entry: EntryLike): EntryView {
  if (entry.reversesEntryId) return 'REVERSED';
  if (entry.state === 'REVERSED') return entry.stateBeforeReversal ?? 'HOLD';
  return entry.state;
}

/** Balans ustuni: yozuv (va ko'zgu) qaysi ustunga kiradi. */
export function entryBucket(entry: EntryLike): 'HOLD' | 'AVAILABLE' {
  if (entry.state === 'REVERSED') return entry.stateBeforeReversal ?? 'HOLD';
  return entry.state;
}

/** Yozuvlar yig'indisi ustunlar bo'yicha — keshdagi balans bilan solishtirish uchun (MOL-1). */
export function bucketSums(entries: readonly (EntryLike & { amount: number })[]): { hold: number; available: number; total: number } {
  let hold = 0;
  let available = 0;
  for (const entry of entries) {
    if (entryBucket(entry) === 'HOLD') hold += entry.amount;
    else available += entry.amount;
  }
  return { hold, available, total: hold + available };
}

export interface BreakdownRow {
  bucket: 'HOLD' | 'AVAILABLE';
  amount: number;
  count: number;
}

/** Formula qo'shiluvchilari: musbatlar jami bo'yicha kamayib, keyin manfiylar (katta minus oldin). */
export function sortTerms(rows: readonly BreakdownRow[]): BreakdownRow[] {
  const total = (row: BreakdownRow) => Math.abs(row.amount * row.count);
  const positive = rows.filter((row) => row.amount > 0).sort((a, b) => total(b) - total(a) || b.amount - a.amount);
  const negative = rows.filter((row) => row.amount < 0).sort((a, b) => total(b) - total(a) || a.amount - b.amount);
  return [...positive, ...negative];
}

/** «4 × 65 000 − 260 000 − 65 000»; birinchi musbat qo'shiluvchi belgisiz. */
export function termsText(rows: readonly BreakdownRow[], leading = true): string {
  return rows
    .map((row, index) => {
      const value = row.count > 1 ? `${row.count} × ${formatMoneyNbsp(Math.abs(row.amount))}` : formatMoneyNbsp(Math.abs(row.amount));
      const sign = row.amount < 0 ? MINUS : '+';
      if (index === 0 && leading) return row.amount < 0 ? `${MINUS}${value}` : value;
      return `${sign} ${value}`;
    })
    .join(' ');
}

/** Hisob formulasi: avval «mavjud», keyin «ushlab turilgan» qo'shiluvchilari (hisob kartasi pastidagi blok). */
export function accountFormula(rows: readonly BreakdownRow[]): { text: string; hold: number; available: number; total: number } {
  const available = sortTerms(rows.filter((row) => row.bucket === 'AVAILABLE'));
  const hold = sortTerms(rows.filter((row) => row.bucket === 'HOLD'));
  const sum = (list: readonly BreakdownRow[]) => list.reduce((total, row) => total + row.amount * row.count, 0);
  const text = [termsText(available), termsText(hold, available.length === 0)].filter(Boolean).join(' ');
  return { text, hold: sum(hold), available: sum(available), total: sum(hold) + sum(available) };
}

/** Bitta ustun formulasi (yozuvlar paneli): «16 × 140 000 + 3 × 60 000 = 2 420 000». */
export function bucketFormula(rows: readonly BreakdownRow[], bucket: 'HOLD' | 'AVAILABLE'): { text: string; total: number } | null {
  const list = sortTerms(rows.filter((row) => row.bucket === bucket));
  if (!list.length) return null;
  return { text: termsText(list), total: list.reduce((total, row) => total + row.amount * row.count, 0) };
}

/** Kechki tekshiruv farqi hisob turi bo'yicha: Σ (kesh − yozuvlar) ikkala ustunda. */
export function typeCheckDiff(check: BalanceCheck | null | undefined, type: AccountType): number {
  if (!check) return 0;
  return check.details.accounts
    .filter((account) => account.type === type)
    .reduce((total, account) => total + (account.hold - account.holdSum) + (account.available - account.availableSum), 0);
}

/** Farqi bor hisob turlari (COD_CLEARING texnik hisob — ekranga chiqmaydi). */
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
export type EntryKind = 'delivered' | 'markup' | 'returned' | 'refused' | 'kept' | 'withdrawal' | 'tax' | 'payout' | 'other';

export function entryKind(entry: Pick<LedgerEntry, 'journalKind' | 'lineKind' | 'reversesEntryId'>): EntryKind {
  if (entry.reversesEntryId || entry.journalKind === 'ORDER_REVERSAL') return 'returned';
  if (entry.lineKind === 'WITHDRAWAL' || entry.lineKind === 'WITHDRAWAL_NET') return 'withdrawal';
  if (entry.lineKind === 'WITHDRAWAL_TAX') return 'tax';
  if (entry.lineKind === 'WHOLESALER_PAYOUT' || entry.journalKind === 'WHOLESALER_PAID') return 'payout';
  if (entry.lineKind === 'ELCHI_KEPT') return 'kept';
  if (entry.journalKind === 'ORDER_REFUSED' || entry.lineKind === 'REFUSAL_FEE') return 'refused';
  if (entry.lineKind === 'AFFILIATE_MARKUP' || entry.lineKind === 'PLATFORM_MARKUP') return 'markup';
  if (entry.journalKind === 'ORDER_DELIVERED') return 'delivered';
  return 'other';
}

/** Hisob turi tartibi (jadval va pul izi). */
export const TYPE_ORDER: readonly AccountType[] = ['AFFILIATE', 'WHOLESALER', 'CALL_CENTER', 'ELCHI', 'TAX', 'PLATFORM_SERVICE'];
/** Pul izi jadvali tartibi — dizayn: optovik, sotuvchi, qo'ng'iroq markazi, Elchi, platforma. */
export const TRAIL_ORDER: readonly AccountType[] = ['WHOLESALER', 'AFFILIATE', 'CALL_CENTER', 'ELCHI', 'PLATFORM_SERVICE', 'TAX'];

export interface TrailRow {
  key: string;
  account: AccountType;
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
    const key = `${mirror ? 'r' : 'o'}:${entry.account}:${entry.ownerName ?? ''}`;
    const view = entryView(entry);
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
    const key = `${entry.journalKind}:${entry.account}:${entry.ownerName ?? ''}:${entry.lineKind}`;
    if (seen.has(key)) duplicates += 1;
    seen.add(key);
  }
  return duplicates;
}

/**
 * «Yoshi bo'yicha» haqiqiy ma'lumotdan (FE-19 `GET …/reconciliation/awaiting`): o'tkazma kutilayotgan kunlar
 * yakunlangan kuni bo'yicha. Backend bugun yakunlanganlarni bermaydi (kun = yakunlangan + 1, `day ≤ bugun`) — shuning
 * uchun «bugun» qatori bu yerda bo'lmaydi (ekran uni «server hali bermaydi» deb ko'rsatadi).
 */
export function ageFromAwaiting(days: readonly AwaitingDay[] | null | undefined, today: string): AgeBucket[] {
  const yesterday = addDaysIso(today, -1);
  const buckets: AgeBucket[] = [];
  const older: AgeBucket = { bucket: 2, finishedOn: addDaysIso(today, -2), delivered: 0, refused: 0, collected: 0, elchiFee: 0, refusalFee: 0, expected: 0 };
  for (const day of days ?? []) {
    if (day.finishedOn > yesterday) continue;
    const row: AgeBucket = {
      bucket: day.finishedOn === yesterday ? 1 : 2,
      finishedOn: day.finishedOn,
      delivered: day.delivered,
      refused: day.refused,
      collected: day.collected ?? null,
      elchiFee: day.elchiFee ?? null,
      refusalFee: day.refusalFee,
      expected: day.expectedTotal,
    };
    if (row.bucket === 1) buckets.push(row);
    else {
      older.delivered += row.delivered;
      older.refused += row.refused;
      older.collected = addKnown(older.collected, row.collected);
      older.elchiFee = addKnown(older.elchiFee, row.elchiFee);
      older.refusalFee += row.refusalFee;
      older.expected += row.expected;
    }
  }
  return [...buckets, older];
}

/** Fakt noma'lum (`null`) bo'lsa yig'indi ham noma'lum — «0» deb ko'rsatilmaydi. */
export function addKnown(a: number | null, b: number | null): number | null {
  return a == null || b == null ? null : a + b;
}

/** Summa yoki «—» (fakt hali yo'q). */
export function moneyOrDash(value: number | null): string {
  return value == null ? '—' : money(value);
}

function addDaysIso(day: string, delta: number): string {
  const date = new Date(`${day}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + delta);
  return date.toISOString().slice(0, 10);
}

/** Yoshi bo'yicha jami. */
export function ageTotal(rows: readonly AgeBucket[]): Omit<AgeBucket, 'bucket' | 'finishedOn'> {
  const start: Omit<AgeBucket, 'bucket' | 'finishedOn'> = { delivered: 0, refused: 0, collected: 0, elchiFee: 0, refusalFee: 0, expected: 0 };
  return rows.reduce(
    (total, row) => ({
      delivered: total.delivered + row.delivered,
      refused: total.refused + row.refused,
      collected: addKnown(total.collected, row.collected),
      elchiFee: addKnown(total.elchiFee, row.elchiFee),
      refusalFee: total.refusalFee + row.refusalFee,
      expected: total.expected + row.expected,
    }),
    start,
  );
}

/** Holat nishoni ohangi — FE-26 buyurtma kartasi «Pul yozuvlari» bilan bir xil (HELD/AVAILABLE/REVERSED). */
export const VIEW_TONE: Record<EntryView, 'warning' | 'success' | 'danger'> = { HOLD: 'warning', AVAILABLE: 'success', REVERSED: 'danger' };

export const isEntryState = (value: unknown): value is EntryState => value === 'HOLD' || value === 'AVAILABLE' || value === 'REVERSED';
