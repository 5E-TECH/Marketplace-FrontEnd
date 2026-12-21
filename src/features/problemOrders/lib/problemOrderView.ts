import type { RegionGroup } from '../../address/model/regionTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { dayTime } from '../../../shared/lib/dayTime';
import { leadNumber } from '../../../shared/lib/leadNumber';
import { PROBLEM_REASONS, PROBLEM_RULES, type ProblemCounts, type ProblemCustomer, type ProblemOrder, type ProblemReason } from '../model/problemOrderTypes';

type T = (key: TranslationKey, params?: Record<string, string | number>) => string;

/** Nazoratchi «Buyurtmalar» → «Muammoli» tabi (karkas-E 3.2.4: `nazoratchi-muammoli` — Buyurtmalar bandi tabi). */
export const PROBLEM_ORDERS_PATH = '/supervisor/orders/problems';

/** URL dagi `?reason=` — faqat backend biladigan sabab; boshqasi — «Hammasi» (aks holda backend 400 beradi). */
export function parseProblemReason(value: string | null | undefined): ProblemReason | null {
  return (PROBLEM_REASONS as readonly string[]).includes(value ?? '') ? (value as ProblemReason) : null;
}

/** «Hammasi» tabi soni — qatorlar (buyurtma × sabab); `counts.orders` — buyurtmalar (bir marta). */
export const problemRows = (counts: ProblemCounts | null | undefined): number | null =>
  counts ? counts.STALE_STATUS + counts.ADDRESS_INVALID + counts.CUSTOMER_REASKED : null;

/**
 * «Hal qilindi» izohi — backend kabi bo'shliqlarsiz o'lchanadi: 3 dan qisqa — `short` (yozilmagan ham shu), 1000 dan
 * uzun — `long`. Xato bo'lmasa — null.
 */
export function noteProblem(text: string): 'short' | 'long' | null {
  const value = text.trim();
  if (value.length < PROBLEM_RULES.noteMin) return 'short';
  return value.length > PROBLEM_RULES.noteMax ? 'long' : null;
}

/**
 * Elchi xatosi: «DISTRICT_NOT_FOUND: Tuman topilmadi: SOATO 1726266» — ekranda kodsiz («Tuman topilmadi: SOATO 1726266»);
 * matn bo'lmasa — null (ekran o'z izohini yozadi).
 */
export function elchiErrorText(note: string | null | undefined): string | null {
  const text = (note ?? '').replace(/^[A-Z_]+:\s*/, '').trim();
  return text || null;
}

/** Mijoz joyi (SOATO → nomlar): «Toshkent shahri, Chilonzor tumani»; ma'lumotnoma yuklanmagan — null. */
export function customerPlace(customer: Pick<ProblemCustomer, 'regionSoato' | 'districtSoato'>, regions: readonly RegionGroup[]): string | null {
  const region = regions.find((item) => item.satoCode === customer.regionSoato) ?? regions.find((item) => item.districts.some((district) => district.satoCode === customer.districtSoato));
  const district = region?.districts.find((item) => item.satoCode === customer.districtSoato);
  return [region?.name, district?.name].filter(Boolean).join(', ') || null;
}

/**
 * Muammo tafsiloti (qatorda va «Hal qilindi» oynasida): «"Yetkazildi" holatida 12 kun», «Operator belgisi: «…»»,
 * «Elchi posilkani yaratmadi: Tuman topilmadi: …», «Yangi ariza L-1297 · bugun, 10:30».
 */
export function problemDetail(row: ProblemOrder, t: T, now = Date.now()): string {
  if (row.reason === 'STALE_STATUS') {
    return t('prb.stale.detail', { status: t(`status.order.${row.status}`), days: t('prb.stale.days', { count: row.daysInStatus }) });
  }
  if (row.reason === 'ADDRESS_INVALID') {
    if (row.signal.source === 'ELCHI') {
      const text = elchiErrorText(row.signal.note);
      return text ? t('prb.address.elchi', { text }) : t('prb.address.elchiNoText');
    }
    return row.signal.note ? t('prb.address.operator', { note: row.signal.note }) : t('prb.address.operatorNoNote');
  }
  return t('prb.reasked.detail', { lead: leadNumber(row.signal.leadId) || '—', when: dayTime(row.signal.at, t, now, true) });
}
