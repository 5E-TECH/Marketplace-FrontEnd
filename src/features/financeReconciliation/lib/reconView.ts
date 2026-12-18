import { formatMoneyNbsp } from '../../../shared/ui/MoneyText/formatMoney';
import type {
  AwaitingDay,
  BoardDay,
  DayEntry,
  ElchiCheckItem,
  ElchiCheckReason,
  RemittanceDay,
  RemittanceItem,
  TariffNote,
} from '../model/reconciliationTypes';

/**
 * Elchi sverkasi ko'rinishi (FE-19, dizayn `moliya-sverka`): summa yozuvi, kun va qator holati, panel sarlavhasi
 * sababi, tekshiruv sabablari tartibi va tarif jumlasi. Sof funksiyalar — sahifa va testlar shu yerdan oladi.
 */

/** Tipografik minus (dizayn: «−4 000»). */
export const MINUS = '−';

/** «2 719 000»; manfiy — «−20 000». */
export function money(value: number): string {
  return value < 0 ? `${MINUS}${formatMoneyNbsp(Math.abs(value))}` : formatMoneyNbsp(value);
}

/** Summa yoki «—» (backend `null` — fakt yetishmaydi; `money(null)` «0» bo'lib chiqmasin). */
export function moneyOrDash(value: number | null | undefined): string {
  return value === null || value === undefined ? '—' : money(value);
}

/** Farq: «+4 000», «−4 000», «0». */
export function signed(value: number): string {
  return value > 0 ? `+${formatMoneyNbsp(value)}` : money(value);
}

/** «2027-01-13» → «13.01». */
export function shortDay(day: string): string {
  const [, month, date] = day.split('-');
  return `${date}.${month}`;
}

/** «2027-01-13» → «13.01.2027». */
export function fullDay(day: string): string {
  const [year, month, date] = day.split('-');
  return `${date}.${month}.${year}`;
}

/** Hafta kuni (0 — yakshanba) — `frc.weekday.N`. */
export function weekday(day: string): number {
  return new Date(`${day}T00:00:00Z`).getUTCDay();
}

/** Kunlar ustuni: o'tkazma kelgan kunlar va kutilayotgan kunlar (taklif §3), yangisi birinchi; bir kun — bir qator. */
export function dayEntries(days: readonly RemittanceDay[], awaiting: readonly AwaitingDay[] | null | undefined): DayEntry[] {
  const known = new Set(days.map((day) => day.day));
  const entries: DayEntry[] = days.map((data) => ({ kind: 'remittance', day: data.day, data }));
  for (const data of awaiting ?? []) if (!known.has(data.day)) entries.push({ kind: 'awaiting', day: data.day, data });
  return entries.sort((a, b) => (a.day < b.day ? 1 : a.day > b.day ? -1 : 0));
}

/** Sukut bo'yicha tanlangan kun: eng yangi o'tkazma kuni, bo'lmasa eng yangi kutilayotgan kun. */
export function defaultDay(entries: readonly DayEntry[]): string | null {
  return (entries.find((entry) => entry.kind === 'remittance') ?? entries[0])?.day ?? null;
}

export type DayChip = 'late' | 'diff' | 'partial' | 'pending' | 'resolved' | 'matched' | 'awaiting' | 'missed';

/**
 * Kun holati (dizayn tartibi): kechikkan > farq bor > qisman > kutilmoqda > hal qilindi > mos. Taklif maydonlari
 * kelmasa (`partialCount`, `lateCount`) — API holati: qisman qatorlar «Farq bor» ichida.
 */
export function dayChip(entry: DayEntry): DayChip {
  if (entry.kind === 'awaiting') return entry.data.missed ? 'missed' : 'awaiting';
  if ((entry.data.lateCount ?? 0) > 0) return 'late';
  return dayState(entry.data);
}

/** Kun holati kechikkanni hisobga olmasdan: farq bor > qisman > kutilmoqda > hal qilindi > mos. */
function dayState(day: RemittanceDay): Exclude<DayChip, 'late' | 'awaiting' | 'missed'> {
  if (day.diffCount > 0) return 'diff';
  if ((day.partialCount ?? 0) > 0) return 'partial';
  if (day.pendingCount > 0 || day.state === 'PENDING') return 'pending';
  if (day.resolvedCount > 0 || day.state === 'RESOLVED') return 'resolved';
  return 'matched';
}

/**
 * «Kechikkan» tabi kunning hamma ochiq (qisman va kutilayotgan) posilkasini qamraydimi: `partialCount + pendingCount
 * === lateCount`. Shunda «Qisman» va «Kutilmoqda» tablari yashiriladi (dizayn holatlar №5); aks holda — ko'rinadi.
 */
export function lateCoversOpen(day: RemittanceDay): boolean {
  const late = day.lateCount ?? 0;
  return late > 0 && (day.partialCount ?? 0) + day.pendingCount === late;
}

/**
 * Hamma ochiq posilka kechikkan kun (dizayn holatlar №5): farq (MISMATCH) yo'q va kechikmagan qisman/kutilayotgan
 * posilka yo'q — panelda faqat kechikkan ogohlantirishi. Aralash kun (farq yoki kechikmagan posilka ham bor) — `false`.
 */
export function allOpenLate(day: RemittanceDay): boolean {
  return day.diffCount === 0 && lateCoversOpen(day);
}

/**
 * Kun paneli holati. Kunlar ustunidagi belgi (`dayChip`) kechikkan kunni «Kechikkan» deydi; panel esa faqat hamma
 * ochiq posilka kechikkan bo'lsa ogohlantirishning o'zini chiqaradi. Aralash kunda — kunning o'z holati (farq, qisman,
 * kutilmoqda…): «Kun jami», quti va «Kun eksporti» ko'rinadi, kechikkan ogohlantirishi ular bilan birga.
 */
export function panelKind(entry: DayEntry): DayChip {
  if (entry.kind === 'awaiting') return dayChip(entry);
  return allOpenLate(entry.data) ? 'late' : dayState(entry.data);
}

/** Aralash kunda kechikkan ogohlantirishi ham chiqadimi. */
export function lateWarning(entry: DayEntry): boolean {
  return entry.kind === 'remittance' && (entry.data.lateCount ?? 0) > 0 && !allOpenLate(entry.data);
}

/** O'tkazmaga kirmagan posilkalar (BE-25): soni, Σ COD, Σ Elchi tarifi (null — fakt yo'q), Σ kutilgan o'tkazma. */
export function notIncludedOf(day: BoardDay): { count: number; collected: number | null; elchiFee: number | null; expected: number } {
  return {
    count: day.notIncludedCount ?? 0,
    collected: day.notIncludedCollected === undefined ? 0 : day.notIncludedCollected,
    elchiFee: day.notIncludedElchiFee === undefined ? 0 : day.notIncludedElchiFee,
    expected: day.notIncludedExpected ?? 0,
  };
}

/** «Kun jami» qatori: Yig'ilgan, Elchi haqi, Rad to'lovi, O'tkazma (null — «—»). */
export type TotalsCells = [collected: number | null, fee: number | null, refusal: number | null, transfer: number | null];

export interface DayTotals {
  /** Tizim hisobi — faqat Elchi o'tkazmasidagi posilkalar: O'tkazma = `systemTotal − notIncludedExpected`. */
  system: TotalsCells;
  /** «O'tkazmaga kirmagan (N ta)» — N > 0 bo'lsa. Kunga faqat yetkazilganlar qo'shiladi — rad to'lovi 0. */
  notIncluded: { count: number; cells: TotalsCells } | null;
  elchi: TotalsCells;
  /** Farq = Elchi − o'tkazmadagi tizim (bir xil posilkalar); tizim katagi null bo'lsa — null. */
  diff: TotalsCells;
  /** O'tkazma farqi faqat kutilayotgan qismdan (qisman yoki o'tkazmadagi kutilmoqda), ochiq farq yo'q — «kutilmoqda». */
  transferPending: boolean;
}

/**
 * «Kun jami» (TC3, BE-25): har qator o'zi yig'iladi (Yig'ilgan − Elchi haqi − Rad to'lovi = O'tkazma), Farq — Elchi
 * hisobi minus o'tkazmadagi tizim hisobi. O'tkazmaga kirmaganlar farq emas: ular alohida qatorda.
 */
export function dayTotals(day: BoardDay): DayTotals {
  const extra = notIncludedOf(day);
  const system: TotalsCells = [day.systemCollected ?? null, day.systemElchiFee ?? null, day.systemRefusalFee ?? null, day.systemTotal - extra.expected];
  const elchi: TotalsCells = [day.collected, day.elchiFee, day.refusalFee, day.elchiTotal];
  const minus = (a: number | null, b: number | null) => (a === null || b === null ? null : a - b);
  const pendingInTransfer = (day.partialCount ?? 0) > 0 || day.pendingCount - extra.count > 0;
  return {
    system,
    notIncluded: extra.count > 0 ? { count: extra.count, cells: [extra.collected, extra.elchiFee, 0, extra.expected] } : null,
    elchi,
    diff: [minus(elchi[0], system[0]), minus(elchi[1], system[1]), minus(elchi[2], system[2]), minus(elchi[3], system[3])],
    transferPending: pendingInTransfer && day.diffCount === 0,
  };
}

/**
 * «Ochiq farq» formulasi (BE-25: `openDiff` — faqat ochiq MISMATCH): shu qatorlarning Elchi va tizim o'tkazmalari
 * yig'indisi. Ro'yxat to'liq kelmagan (sahifadan ko'p) yoki `Elchi − tizim ≠ openDiff` bo'lsa — `null`: formula
 * ko'rsatilmaydi (summaga teng bo'lmagan formula chiqmasin).
 */
export function openDiffFormula(day: RemittanceDay, items: readonly RemittanceItem[]): { elchi: number; system: number } | null {
  const rows = items.filter((item) => item.state === 'DIFF' && item.matchState === 'MISMATCH');
  if (!rows.length || rows.length !== day.diffCount) return null;
  let elchi = 0;
  let system = 0;
  for (const row of rows) {
    const sent = itemTransfer(row);
    const expected = itemExpected(row);
    if (sent === null || expected === null) return null;
    elchi += sent;
    system += expected;
  }
  return elchi - system === day.openDiff ? { elchi, system } : null;
}

/**
 * «Keyingi o'tkazmada» formulasi: kun tizim hisobi − Elchi o'tkazmasi; faqat qoldiqqa teng bo'lsa (mos posilkadagi
 * ortiqcha to'lov yoki hal qilingan farq aralashsa — formula chiqmaydi).
 */
export function waitingFormula(day: RemittanceDay, amount: number): { system: number; elchi: number } | null {
  return day.systemTotal - day.elchiTotal === amount ? { system: day.systemTotal, elchi: day.elchiTotal } : null;
}

/** «a − b»; ayiriluvchi manfiy bo'lsa qavsda: «−24 000 − (−20 000)». */
export function minusFormula(a: number, b: number): string {
  return `${money(a)} ${MINUS} ${b < 0 ? `(${money(b)})` : money(b)}`;
}

export type ItemSverka = 'diff' | 'partial' | 'pending' | 'late' | 'resolved' | 'matched';

/** Posilka qatori holati: kechikkan (taklif `lateDays`), qisman (`matchState=PARTIAL`), farq, kutilmoqda, hal qilindi, mos. */
export function itemSverka(item: RemittanceItem): ItemSverka {
  if ((item.lateDays ?? 0) > 0) return 'late';
  if (item.state === 'RESOLVED') return 'resolved';
  if (item.state === 'MATCHED') return 'matched';
  if (item.state === 'PENDING') return 'pending';
  return item.matchState === 'PARTIAL' ? 'partial' : 'diff';
}

/** Qatorni «Hal qilindi deb yopish» mumkinmi — API `DIFF` holatini yopadi (qisman ham). */
export const canResolveItem = (item: RemittanceItem) => item.state === 'DIFF';

/** O'tkazma ustuni: rad etilgan — `−rad to'lovi`, yetkazilgan — Elchi o'tkazgan summa. */
export function itemTransfer(item: RemittanceItem): number | null {
  if (item.kind === 'REFUSED') return item.refusalFee === null ? null : -item.refusalFee;
  return item.marketPaidAmount;
}

/** Tizim kutgan o'tkazma: rad etilgan — `−kutilgan rad to'lovi`. */
export function itemExpected(item: RemittanceItem): number | null {
  if (item.expectedAmount === null) return null;
  return item.kind === 'REFUSED' ? -item.expectedAmount : item.expectedAmount;
}

/** O'tkazmaga kirmagan posilka qatori (BE-25: `id` = `awaiting-<orderId>`, Elchi ustunlari null). */
export const isNotIncludedItem = (item: RemittanceItem) => item.id.startsWith('awaiting-');

/**
 * Yig'ilgan va Elchi haqi ustunlari: Elchi xabari; o'tkazmaga kirmagan posilkada Elchi hali hech narsa yubormagan —
 * tizim kutgani (dizayn: «210 000 · 40 000 · … kutilgan 170 000», backend kutilayotgan kun qatori kabi).
 */
export function itemCollected(item: RemittanceItem): number | null {
  return item.collectedFromCustomer ?? (isNotIncludedItem(item) ? item.systemCollected ?? null : null);
}

export function itemFee(item: RemittanceItem): number | null {
  return item.elchiFee ?? (isNotIncludedItem(item) ? item.systemElchiFee ?? null : null);
}

/** Qisman qatorning qoldig'i — «qoldi 129 000». */
export function itemLeft(item: RemittanceItem): number {
  return Math.max(0, (item.expectedAmount ?? 0) - (item.marketPaidAmount ?? 0));
}

/** Elchi haqi tizimdagidan farq qiladimi (taklif `systemElchiFee`). */
export const feeDiffers = (item: RemittanceItem) =>
  item.systemElchiFee !== undefined && item.systemElchiFee !== null && item.elchiFee !== null && item.elchiFee !== item.systemElchiFee;

export type PanelReason = 'fee' | 'less' | 'more';

/**
 * Sarlavha sababi: farq to'liq Elchi haqidan bo'lsa — «ortiqcha haq ushlagan» (taklif `systemElchiFee`), aks holda
 * o'tkazma kam yoki ko'p.
 */
export function panelReason(day: RemittanceDay): PanelReason {
  const { systemElchiFee } = day;
  if (systemElchiFee !== undefined && systemElchiFee !== null && day.openDiff < 0 && day.elchiFee - systemElchiFee === -day.openDiff) return 'fee';
  return day.openDiff < 0 ? 'less' : 'more';
}

/** Posilkalar sahifasi hajmi (kompyuter jadvali va telefondagi «Yana 10 ta posilka»). Backend `limit` ≤ 100. */
export const ITEMS_PAGE = 10;

/**
 * Telefon «Yana 10 ta posilka»: keyingi sahifa raqami (`page`, `limit` = `ITEMS_PAGE` o'zgarmaydi — 100 dan oshmaydi).
 * Yuklanganlar jamiga yetgan yoki oxirgi sahifa bo'sh kelgan bo'lsa — `undefined` (tugma yo'q).
 */
export function nextItemsPage(pages: ReadonlyArray<{ items: readonly unknown[]; total: number }>): number | undefined {
  const last = pages.at(-1);
  if (!last || !last.items.length) return undefined;
  const loaded = pages.reduce((sum, page) => sum + page.items.length, 0);
  return loaded < last.total ? pages.length + 1 : undefined;
}

/** Kunning ishlatilgan o'tkazma vaqti: taklif `transferAt`, bo'lmasa posilkalarning eng kech `receivedAt` i. */
export function transferTime(day: RemittanceDay, items: readonly RemittanceItem[]): string | null {
  if (day.transferAt) return day.transferAt;
  return latest(items.map((item) => item.receivedAt));
}

/** Eng kech vaqt («yopildi 14:38»). */
export function latest(values: ReadonlyArray<string | null | undefined>): string | null {
  let best: string | null = null;
  for (const value of values) if (value && (!best || Date.parse(value) > Date.parse(best))) best = value;
  return best;
}

/** Tekshiruv sabablari dizayn tartibida (backend alifbo bo'yicha beradi). */
export const REASON_ORDER: readonly ElchiCheckReason[] = [
  'NOT_FOUND',
  'ORDER_REF',
  'STATUS',
  'UNKNOWN_STATUS',
  'NO_REMITTANCE',
  'COLLECTED',
  'FEE',
  'MARKET_PAID',
  'EXTRA_COST',
  'REFUSAL_FEE',
];

export function sortReasons(reasons: readonly ElchiCheckReason[]): ElchiCheckReason[] {
  return [...reasons].sort((a, b) => REASON_ORDER.indexOf(a) - REASON_ORDER.indexOf(b));
}

/** Elchi holati so'zi kaliti: «on the road» → `on_the_road`, «cancelled (sent)» → `cancelled_sent`. */
export function elchiStatusKey(status: string | null | undefined): string | null {
  if (!status) return null;
  const key = status.trim().toLowerCase().replace(/[()]/g, '').replace(/[\s-]+/g, '_');
  return key || null;
}

export type SideText = { key: string; amount?: number } | null;

/** «Bizda» ustunining pastki yozuvi (dizayn tartibi). */
export function oursSub(item: ElchiCheckItem): SideText {
  if (item.state === 'FAILED') return null;
  if (item.reasons.includes('REFUSAL_FEE')) {
    return item.recordedRefusalFee === null ? { key: 'frc.side.refusalNone' } : { key: 'frc.side.refusal', amount: item.recordedRefusalFee };
  }
  if (item.reasons.includes('NO_REMITTANCE')) return { key: 'frc.side.noRecord' };
  if (item.recordedMarketPaid !== null) return { key: 'frc.side.transfer', amount: item.recordedMarketPaid };
  return { key: 'frc.side.transferNone' };
}

/** «Elchi’da» ustunining pastki yozuvi. */
export function elchiSub(item: ElchiCheckItem): SideText {
  if (item.state === 'FAILED') return { key: 'frc.side.noAnswer' };
  if (item.reasons.includes('REFUSAL_FEE')) return item.elchiExtraCost === null ? null : { key: 'frc.side.refusal', amount: item.elchiExtraCost };
  if (item.reasons.includes('EXTRA_COST') && item.elchiExtraCost !== null) return { key: 'frc.side.extra', amount: item.elchiExtraCost };
  if (item.elchiMarketPaid !== null) return { key: 'frc.side.paid', amount: item.elchiMarketPaid };
  if (item.elchiCollected !== null) return { key: 'frc.side.collected', amount: item.elchiCollected };
  return null;
}

/** Sabab ostidagi izoh qiymatlari: Elchi va moliyadagi summa («Elchi 20 000 · moliyada yozilmagan»). */
export function reasonValues(item: ElchiCheckItem, reason: ElchiCheckReason): { elchi: number | null; ours: number | null } | null {
  switch (reason) {
    case 'COLLECTED':
      return { elchi: item.elchiCollected, ours: item.codAmount };
    case 'FEE':
      return { elchi: item.elchiFee, ours: item.recordedFee };
    case 'MARKET_PAID':
      return { elchi: item.elchiMarketPaid, ours: item.recordedMarketPaid };
    case 'REFUSAL_FEE':
      return { elchi: item.elchiExtraCost, ours: item.recordedRefusalFee };
    default:
      return null;
  }
}

/** Tarif jumlasi uchun: buyurtma og'irligi bo'yicha qo'shimcha haq (har boshlangan ortiqcha kg). */
export function tariffExtra(tariff: TariffNote, weightGrams: number): number | null {
  if (tariff.baseWeightGrams === null || tariff.perExtraKg === null) return null;
  const over = weightGrams - tariff.baseWeightGrams;
  return over > 0 ? Math.ceil(over / 1000) * tariff.perExtraKg : 0;
}

/** «0.3» — kg, bitta kasr bilan (butun bo'lsa kasrsiz). */
export function kilograms(grams: number): string {
  const kg = Math.round(grams / 100) / 10;
  return Number.isInteger(kg) ? String(kg) : kg.toFixed(1);
}

/** Kim yopgani: taklif `byName` → «Gulnora S.», o'zi → o'z ismi, aks holda `null` («Xodim #ID»). */
export function resolverName(resolution: { by: string; byName?: string | null }, me: { id: string; name: string } | null | undefined): string | null {
  return resolution.byName ?? (me && me.id === resolution.by ? me.name : null);
}
