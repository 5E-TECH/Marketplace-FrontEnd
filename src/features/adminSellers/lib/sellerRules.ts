import type { MetricsRow } from '../../adminMetrics/model/metricsTypes';
import type { FraudAction } from '../../adminFraud/model/fraudTypes';
import type {
  SelfEmployedFilter,
  SelfEmployedState,
  SellerCounts,
  SellerRow,
  SellerSanction,
  SellerSort,
  SellerStats,
  SellerStatus,
} from '../model/sellerTypes';

/**
 * Sotuvchilar bo'limi qoidalari (FE-35). Sonlar serverdan — bu yerda faqat ko'rinish, holat va (server ro'yxatni
 * bermaganda) yig'ilgan ro'yxatni filtrlash/saralash/sahifalash. Foizlar qayta hisoblanmaydi: BE-46 qatoridagi qiymat.
 */

/**
 * Telefon niqobi (savol 25 javobigacha, mezon 5): operator kodi va oxirgi 4 raqam — «+998 97 *** 22 86». To'liq raqam
 * ekranda hech qayerda chiqmaydi; boshqa shakldagi qiymat ham faqat oxirgi 4 raqam bilan. BE-55 raqamni o'zi niqoblab
 * beradi (`****2286` — faqat oxirgi 4 raqam): shu shaklda — «+998 ** *** 22 86».
 */
export function maskSellerPhone(phone: string | null | undefined): string {
  const masked = /^\*+(\d{4})$/.exec((phone ?? '').trim());
  if (masked) return `+998 ** *** ${masked[1].slice(0, 2)} ${masked[1].slice(2)}`;
  const digits = (phone ?? '').replace(/\D/g, '');
  const local = digits.length >= 12 && digits.startsWith('998') ? digits.slice(3, 12) : digits.length === 9 ? digits : '';
  if (local) return `+998 ${local.slice(0, 2)} *** ${local.slice(5, 7)} ${local.slice(7, 9)}`;
  return digits.length >= 4 ? `****${digits.slice(-4)}` : '—';
}

/** Qidiruv matni raqammi: «97 315» yoki «+998…» — telefon bo'yicha (bo'shliqsiz raqamlar). */
export const searchDigits = (search: string) => search.replace(/[\s+()-]/g, '');

const SANCTION_ACTIONS = new Set(['WARN', 'HOLD_FEE', 'RELEASE_FEE']);

/**
 * Choralar tarixidan (FE-21 `GET /admin/fraud/actions`, TZ 7 zinasi) hozirgi jazo: qo'yib yuborilmagan «haqni ushlab
 * turish» (HOLD_FEE, keyin shu nishonga RELEASE_FEE yo'q) — «Haqi ushlangan» (eng oxirgisi sanasi bilan); bo'lmasa
 * oxirgi ogohlantirish (WARN) — «Ogohlantirilgan». Bloklash — hisob holatidan (`isBlocked`). Server `status` bersa
 * (taklif `GET /admin/sellers`) shu ishlatiladi — bu faqat server bermaganda.
 */
export function sanctionFromActions(actions: readonly FraudAction[]): SellerSanction | null {
  const items = actions
    .filter((item) => SANCTION_ACTIONS.has(item.action))
    .sort((a, b) => String(a.createdAt).localeCompare(String(b.createdAt)));
  const holds = new Map<string, FraudAction>();
  let warn: FraudAction | null = null;
  for (const item of items) {
    const key = `${item.targetType}:${item.target}`;
    if (item.action === 'HOLD_FEE') holds.set(key, item);
    else if (item.action === 'RELEASE_FEE') holds.delete(key);
    else warn = item;
  }
  const hold = [...holds.values()].sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))[0];
  const source = hold ?? warn;
  if (!source) return null;
  return {
    kind: hold ? 'HOLD' : 'WARNING',
    since: String(source.createdAt),
    until: null,
    by: source.actorName ?? (source.actorId ? null : 'SYSTEM'),
    reason: source.reason || null,
  };
}

/** Holat: blok ustun, keyin jazo; jazo yo'q — «Faol». */
export function sellerStatusOf(blocked: boolean, sanction: Pick<SellerSanction, 'kind'> | null | undefined): SellerStatus {
  if (blocked) return 'BLOCKED';
  return sanction?.kind ?? 'ACTIVE';
}

/** BE-46 qatori → karta va ro'yxat statistikasi (foizlar serverdan). */
export function statsFromMetrics(row: MetricsRow | null | undefined): SellerStats | null {
  if (!row) return null;
  return {
    clicks: row.clicks ?? null,
    leads: row.leads ?? 0,
    invalid: row.invalid ?? 0,
    duplicates: row.duplicates ?? 0,
    validLeads: row.validLeads ?? 0,
    validLeadRate: row.validLeadRate ?? null,
    confirmed: row.confirmed ?? 0,
    approveRate: row.approveRate ?? null,
    delivered: row.delivered ?? 0,
    refused: row.refused ?? 0,
    saleRate: row.saleRate ?? null,
    inTransit: row.inTransit ?? null,
    inReview: row.inReview ?? null,
    income: row.affiliateIncome ?? 0,
    epc: row.epc ?? null,
  };
}

/** TZ 7 chegarasi (FE-21 «Sifat», FE-22 hisobot): kamida 50 lid bo'lsa yaroqli < 60% yoki tasdiq < 25% — qizil. */
export const QUALITY_MIN_LEADS = 50;
export const lowValidRate = (stats: SellerStats | null) => Boolean(stats && stats.leads >= QUALITY_MIN_LEADS && stats.validLeadRate !== null && stats.validLeadRate < 60);
export const lowApproveRate = (stats: SellerStats | null) => Boolean(stats && stats.leads >= QUALITY_MIN_LEADS && stats.approveRate !== null && stats.approveRate < 25);

export const isVerified = (state: SelfEmployedState | undefined) => state === 'VERIFIED';

export function matchesSelfEmployed(row: SellerRow, filter: SelfEmployedFilter | undefined): boolean {
  if (!filter) return true;
  const state = row.selfEmployed?.status ?? 'NONE';
  return filter === 'VERIFIED' ? state === 'VERIFIED' : state !== 'VERIFIED';
}

/** Qidiruv: ism, telefon (raqamlar) yoki ID. */
export function matchesSearch(row: SellerRow, search: string | undefined): boolean {
  const needle = (search ?? '').trim().toLocaleLowerCase('uz');
  if (!needle) return true;
  const digits = searchDigits(needle);
  if (/^\d{3,}$/.test(digits) && row.phone.replace(/\D/g, '').includes(digits)) return true;
  return row.name.toLocaleLowerCase('uz').includes(needle) || row.id.toLowerCase() === needle;
}

const rateAsc = (value: number | null | undefined) => (typeof value === 'number' ? value : 101);

const SORTERS: Record<SellerSort, (a: SellerRow, b: SellerRow) => number> = {
  leads: (a, b) => (b.stats?.leads ?? 0) - (a.stats?.leads ?? 0),
  validRate: (a, b) => rateAsc(a.stats?.validLeadRate) - rateAsc(b.stats?.validLeadRate),
  approveRate: (a, b) => rateAsc(a.stats?.approveRate) - rateAsc(b.stats?.approveRate),
  saleRate: (a, b) => rateAsc(a.stats?.saleRate) - rateAsc(b.stats?.saleRate),
  balance: (a, b) => (b.balance?.available ?? Number.NEGATIVE_INFINITY) - (a.balance?.available ?? Number.NEGATIVE_INFINITY),
};

/** Barqaror saralash: teng bo'lsa — ism bo'yicha. */
export function sortSellers(rows: readonly SellerRow[], sort: SellerSort): SellerRow[] {
  return [...rows].sort((a, b) => SORTERS[sort](a, b) || a.name.localeCompare(b.name, 'uz'));
}

export function countSellers(rows: readonly SellerRow[]): SellerCounts {
  const counts: SellerCounts = { ALL: rows.length, ACTIVE: 0, WARNING: 0, HOLD: 0, BLOCKED: 0 };
  for (const row of rows) counts[row.status] += 1;
  return counts;
}

export function notVerifiedParts(rows: readonly SellerRow[]): { NONE: number; PENDING: number; REJECTED: number } {
  const parts = { NONE: 0, PENDING: 0, REJECTED: 0 };
  for (const row of rows) {
    const state = row.selfEmployed?.status ?? 'NONE';
    if (state === 'PENDING') parts.PENDING += 1;
    else if (state === 'REJECTED' || state === 'REVOKED') parts.REJECTED += 1;
    else if (state !== 'VERIFIED') parts.NONE += 1;
  }
  return parts;
}
