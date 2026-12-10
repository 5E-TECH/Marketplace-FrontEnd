import type { DeliveryMode } from '../../adminProducts/model/adminProductTypes';
import type { ElchiTariffRow, SettingsAuditRecord } from '../model/platformSettingsTypes';
import { TARIFF_SPECS } from './settingsCatalog';
import type { SettingHistoryEntry } from './settingsHistory';

/**
 * Yetkazish ko'rinishi qoidalari (TZ 2.4, NRX-7, NRX-8) — maydon tekshiruvi uchun; yakuniy tekshiruv serverda
 * (BE-09 `assertVisibleWithinTariff`, 400). Tarif — bazaviy og'irlikgacha (3 kg) bo'lgan tovar uchun.
 */

/** Amaldagi tarif — kuchga kirgan eng yangisi; kelgusi — hali kuchga kirmaganlar (eng yaqini birinchi). */
export function splitTariffs(rows: readonly ElchiTariffRow[], now = Date.now()): { current: ElchiTariffRow | null; upcoming: ElchiTariffRow[]; past: ElchiTariffRow[] } {
  const sorted = [...rows].sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom));
  const started = sorted.filter((row) => Date.parse(row.effectiveFrom) <= now);
  return {
    current: started[0] ?? null,
    upcoming: sorted.filter((row) => Date.parse(row.effectiveFrom) > now).reverse(),
    past: started.slice(1),
  };
}

/** Elchi tarifi og'irlik bo'yicha: 3 kg gacha — markazgacha asos; har boshlangan ortiqcha kg — +4 000; eshikkacha +20 000. */
export function tariffFor(tariff: Pick<ElchiTariffRow, 'centerBase' | 'baseWeightGrams' | 'perExtraKg' | 'addressExtra'>, weightGrams: number, address: boolean): number {
  const extraKg = Math.max(0, Math.ceil((weightGrams - tariff.baseWeightGrams) / 1000));
  return tariff.centerBase + extraKg * tariff.perExtraKg + (address ? tariff.addressExtra : 0);
}

export type VisibleError = 'empty' | 'overCenter' | 'overAddress' | 'partialAddress';

export interface VisibleCheck {
  center: VisibleError | null;
  address: VisibleError | null;
  /** Qisman rejimda eshikkacha bo'lishi kerak bo'lgan summa (markazgacha + eshik qo'shimchasi). */
  expectedAddress: number | null;
}

/**
 * NRX-8: ko'rinadigan summa Elchi tarifidan oshmaydi — har rejimda (backend saqlangan qiymatlarni rejimdan qat'i
 * nazar tekshiradi). Qisman rejimda tovar narxidagi yashirilgan qism bitta (markazgacha bo'yicha) — eshikkacha =
 * markazgacha + eshik qo'shimchasi (backend shu bilan tekshiradi, sukut 30 000 → 50 000).
 */
export function checkVisible(mode: DeliveryMode, center: number | null, address: number | null, tariff: Pick<ElchiTariffRow, 'centerBase' | 'baseWeightGrams' | 'perExtraKg' | 'addressExtra'>): VisibleCheck {
  const tariffCenter = tariffFor(tariff, tariff.baseWeightGrams, false);
  const tariffAddress = tariffFor(tariff, tariff.baseWeightGrams, true);
  const centerError: VisibleError | null = center === null ? 'empty' : center > tariffCenter ? 'overCenter' : null;
  const expectedAddress = mode === 'PARTIAL' && center !== null && !centerError ? center + (tariffAddress - tariffCenter) : null;
  let addressError: VisibleError | null = null;
  if (address === null) addressError = 'empty';
  else if (address > tariffAddress) addressError = 'overAddress';
  else if (expectedAddress !== null && address !== expectedAddress) addressError = 'partialAddress';
  return { center: centerError, address: addressError, expectedAddress };
}

const TARIFF_KEYS = ['centerBase', 'perExtraKg', 'addressExtra'] as const;

/**
 * Elchi tarifi tarixi (NRX-7): har qator — yangi tarif (oldingisi → shu), kim va izoh — auditdan
 * (`pricing.elchi-tariff.add`, entityId = qator id). Bekor qilingan kelgusi tarif (taklif) — audit yozuvidan.
 */
export function tariffHistory(rows: readonly ElchiTariffRow[], audit: readonly SettingsAuditRecord[], now = Date.now()): SettingHistoryEntry[] {
  const sorted = [...rows].sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom) || Number(a.id) - Number(b.id));
  const added = new Map(audit.filter((record) => record.action === 'pricing.elchi-tariff.add').map((record) => [record.entityId, record]));
  const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value : null);
  const entries: SettingHistoryEntry[] = sorted.map((row, index) => {
    const previous = index > 0 ? sorted[index - 1] : null;
    const record = added.get(row.id);
    const createdAt = row.createdAt ?? record?.createdAt ?? row.effectiveFrom;
    return {
      id: `tariff-${row.id}`,
      actorName: record?.actorName ?? null,
      createdAt,
      effectiveFrom: row.effectiveFrom,
      comment: text(record?.meta.comment),
      scheduled: Date.parse(row.effectiveFrom) > now,
      immediate: Math.abs(Date.parse(row.effectiveFrom) - Date.parse(createdAt)) < 60_000,
      initial: previous === null,
      cancellation: false,
      revoked: false,
      changes: TARIFF_SPECS.map((spec, position) => ({ spec, before: previous ? previous[TARIFF_KEYS[position]] : null, after: row[TARIFF_KEYS[position]] })),
      level: 'tariff',
    };
  });
  for (const record of audit) {
    if (record.action !== 'pricing.elchi-tariff.cancel') continue;
    const effectiveFrom = text(record.meta.effectiveFrom);
    if (!effectiveFrom) continue;
    const value = (key: string) => (typeof record.meta[key] === 'number' ? record.meta[key] : null);
    entries.push({
      id: `tariff-cancel-${record.id}`,
      actorName: record.actorName,
      createdAt: record.createdAt,
      effectiveFrom,
      comment: text(record.meta.comment),
      scheduled: false,
      immediate: false,
      initial: false,
      cancellation: true,
      revoked: false,
      changes: TARIFF_SPECS.map((spec, position) => ({ spec, before: value(TARIFF_KEYS[position]), after: null })),
      level: 'tariff',
    });
  }
  return entries.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
}
