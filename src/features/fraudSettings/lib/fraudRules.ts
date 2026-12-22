import type { TranslationKey } from '../../../shared/i18n/translations';
import type { FraudSettingKey, FraudSettingState, FraudSettingValue, FraudSettingsSnapshot } from '../model/fraudSettingsTypes';

/**
 * Firibgarlik qoidalari katalogi (superadmin-sozlama-firibgarlik): guruhlar, qatorlar, birliklar va chegaralar.
 * Backend BE-65 `FRAUD_SETTINGS` dagi 22 kalitning hammasi (BE-83 `quality_min_sale_percent` — sotilish % chegarasi, 0 = chegara yo'q): `codeDefault`, `min`, `max` — backend `defaultValue`,
 * `min`, `max` bilan bir xil; amaldagi qiymat serverdan (`value`). Raqam butun; `flag` — 0 yoki 1.
 */
export type FraudUnit = 'percent' | 'points' | 'leads' | 'days' | 'hours' | 'count' | 'minutes' | 'times' | 'flag';

export interface FraudRuleSpec {
  key: FraudSettingKey;
  label: TranslationKey;
  desc: TranslationKey;
  unit: FraudUnit;
  /** Ko'rinishda qiymat ostidagi izoh («sahifa bo‘yicha», «kamida»). */
  extra?: TranslationKey;
  min: number;
  max: number;
  codeDefault: number | null;
}

/** Raqami yo'q qator («avtomatik»): sozlanmaydi, faqat ko'rinadi. */
export interface FraudFixedRow {
  id: string;
  label: TranslationKey;
  desc: TranslationKey;
  text: TranslationKey;
  /** `auto` — oddiy matn 16/24; `missing` — kulrang izoh 14/24. */
  tone: 'auto' | 'missing';
}

export type FraudRow = { kind: 'value'; rule: FraudRuleSpec } | { kind: 'fixed'; row: FraudFixedRow };

export interface FraudGroup {
  id: string;
  title: TranslationKey;
  sub: TranslationKey;
  rows: FraudRow[];
}

const rule = (spec: FraudRuleSpec): FraudRow => ({ kind: 'value', rule: spec });
const fixed = (row: FraudFixedRow): FraudRow => ({ kind: 'fixed', row });

/**
 * Guruhlar — dizayn tartibida; dizayndagi «chegara TZ’da yo‘q» qatorlari (bir qurilma, bir manzil, rad foizi) endi
 * backend kalitlari bilan, har biri son va davr qatoriga bo'lingan (spam IP naqshi).
 */
export const FRAUD_GROUPS: readonly FraudGroup[] = [
  {
    id: 'quality',
    title: 'fs.group.quality',
    sub: 'fs.group.qualitySub',
    rows: [
      rule({ key: 'quality_min_valid_percent', label: 'fs.rule.validPercent', desc: 'fs.rule.validPercentDesc', unit: 'percent', extra: 'fs.extra.perPage', min: 0, max: 100, codeDefault: 60 }),
      rule({ key: 'quality_min_confirm_percent', label: 'fs.rule.confirmPercent', desc: 'fs.rule.confirmPercentDesc', unit: 'percent', extra: 'fs.extra.perPage', min: 0, max: 100, codeDefault: 25 }),
      rule({ key: 'quality_min_leads', label: 'fs.rule.minLeads', desc: 'fs.rule.minLeadsDesc', unit: 'leads', extra: 'fs.extra.atLeast', min: 1, max: 10_000, codeDefault: 50 }),
      rule({ key: 'quality_window_days', label: 'fs.rule.windowDays', desc: 'fs.rule.windowDaysDesc', unit: 'days', min: 1, max: 90, codeDefault: 7 }),
      rule({ key: 'quality_min_sale_percent', label: 'fs.rule.salePercent', desc: 'fs.rule.salePercentDesc', unit: 'percent', extra: 'fs.extra.perSeller', min: 0, max: 100, codeDefault: 0 }),
      rule({ key: 'check_interval_hours', label: 'fs.rule.interval', desc: 'fs.rule.intervalDesc', unit: 'hours', min: 1, max: 24, codeDefault: 1 }),
    ],
  },
  {
    id: 'self',
    title: 'fs.group.self',
    sub: 'fs.group.selfSub',
    rows: [
      fixed({ id: 'sellerPhone', label: 'fs.rule.sellerPhone', desc: 'fs.rule.sellerPhoneDesc', text: 'fs.auto', tone: 'auto' }),
      rule({ key: 'self_order_lookback_hours', label: 'fs.rule.selfLookback', desc: 'fs.rule.selfLookbackDesc', unit: 'hours', extra: 'fs.extra.lastLeads', min: 1, max: 168, codeDefault: 24 }),
      rule({ key: 'same_device_min_leads', label: 'fs.rule.device', desc: 'fs.rule.deviceDesc', unit: 'count', extra: 'fs.extra.numbers', min: 2, max: 100, codeDefault: 3 }),
      rule({ key: 'same_device_window_hours', label: 'fs.rule.deviceWindow', desc: 'fs.rule.deviceWindowDesc', unit: 'hours', min: 1, max: 720, codeDefault: 24 }),
      rule({ key: 'same_address_min_leads', label: 'fs.rule.address', desc: 'fs.rule.addressDesc', unit: 'count', extra: 'fs.extra.numbers', min: 2, max: 100, codeDefault: 3 }),
      rule({ key: 'same_address_window_days', label: 'fs.rule.addressWindow', desc: 'fs.rule.addressWindowDesc', unit: 'days', min: 1, max: 90, codeDefault: 7 }),
      rule({ key: 'fee_hold_max_days', label: 'fs.rule.feeHold', desc: 'fs.rule.feeHoldDesc', unit: 'days', extra: 'fs.extra.step2', min: 1, max: 365, codeDefault: 30 }),
      rule({ key: 'fee_hold_auto_release', label: 'fs.rule.feeAuto', desc: 'fs.rule.feeAutoDesc', unit: 'flag', min: 0, max: 1, codeDefault: 0 }),
    ],
  },
  {
    id: 'spam',
    title: 'fs.group.spam',
    sub: 'fs.group.spamSub',
    rows: [
      rule({ key: 'spam_ip_max_leads', label: 'fs.rule.ipLeads', desc: 'fs.rule.ipLeadsDesc', unit: 'count', extra: 'fs.extra.over', min: 1, max: 1000, codeDefault: 5 }),
      rule({ key: 'spam_ip_window_minutes', label: 'fs.rule.ipWindow', desc: 'fs.rule.ipWindowDesc', unit: 'minutes', min: 1, max: 1440, codeDefault: 10 }),
      rule({ key: 'spam_device_max_leads', label: 'fs.rule.spamDevice', desc: 'fs.rule.spamDeviceDesc', unit: 'count', extra: 'fs.extra.over', min: 1, max: 1000, codeDefault: 5 }),
      rule({ key: 'spam_device_window_minutes', label: 'fs.rule.spamDeviceWindow', desc: 'fs.rule.spamDeviceWindowDesc', unit: 'minutes', min: 1, max: 1440, codeDefault: 10 }),
    ],
  },
  {
    id: 'rejections',
    title: 'fs.group.rejections',
    sub: 'fs.group.rejectionsSub',
    rows: [rule({ key: 'blacklist_rejections', label: 'fs.rule.rejections', desc: 'fs.rule.rejectionsDesc', unit: 'times', min: 1, max: 20, codeDefault: 2 })],
  },
  {
    id: 'fakeConfirm',
    title: 'fs.group.fake',
    sub: 'fs.group.fakeSub',
    rows: [
      rule({ key: 'fake_confirm_ratio_percent', label: 'fs.rule.rejectRate', desc: 'fs.rule.rejectRateDesc', unit: 'percent', extra: 'fs.extra.ofAverage', min: 100, max: 1000, codeDefault: 150 }),
      rule({ key: 'fake_confirm_min_gap_points', label: 'fs.rule.rejectGap', desc: 'fs.rule.rejectGapDesc', unit: 'points', extra: 'fs.extra.atLeast', min: 0, max: 100, codeDefault: 10 }),
      rule({ key: 'fake_confirm_min_orders', label: 'fs.rule.fakeOrders', desc: 'fs.rule.fakeOrdersDesc', unit: 'count', extra: 'fs.extra.atLeast', min: 1, max: 10_000, codeDefault: 20 }),
      rule({ key: 'fake_confirm_window_days', label: 'fs.rule.fakeWindow', desc: 'fs.rule.fakeWindowDesc', unit: 'days', min: 1, max: 90, codeDefault: 30 }),
    ],
  },
];

export const FRAUD_RULES: readonly FraudRuleSpec[] = FRAUD_GROUPS.flatMap((group) => group.rows.flatMap((row) => (row.kind === 'value' ? [row.rule] : [])));
export const FRAUD_KEYS: readonly FraudSettingKey[] = FRAUD_RULES.map((spec) => spec.key);

export const fraudRuleOf = (key: string): FraudRuleSpec | undefined => FRAUD_RULES.find((spec) => spec.key === key);

/** Ko'rinishdagi birlik («daqiqa»); tahrirda qisqasi («daq»). */
export const UNIT_LABEL: Record<FraudUnit, TranslationKey> = {
  percent: 'fs.unit.percent',
  points: 'fs.unit.points',
  leads: 'fs.unit.leads',
  days: 'fs.unit.days',
  hours: 'fs.unit.hours',
  count: 'fs.unit.count',
  minutes: 'fs.unit.minutes',
  times: 'fs.unit.times',
  flag: 'fs.unit.flag',
};

export const UNIT_SHORT: Record<FraudUnit, TranslationKey> = { ...UNIT_LABEL, minutes: 'fs.unit.minutesShort' };

/** Bayroq qiymati (`fee_hold_auto_release`): 1 — avtomatik qo'yib yuboriladi, 0 — admin qaror qiladi. */
export const FLAG_TEXT: Record<0 | 1, TranslationKey> = { 0: 'fs.flag.off', 1: 'fs.flag.on' };
export const flagText = (value: number): TranslationKey => FLAG_TEXT[value === 1 ? 1 : 0];

/** «60%», «50 lid» — oyna va tarix ro'yxatlarida (birlik matni tarjimadan; bayroqda — holat matni). */
export function formatRuleValue(spec: FraudRuleSpec, value: number | null, unit: string): string {
  if (value === null) return '—';
  if (spec.unit === 'flag') return unit;
  return spec.unit === 'percent' ? `${String(value)}${unit}` : `${String(value)} ${unit}`;
}

// ── Qiymatlar ──

export type FraudValues = Record<FraudSettingKey, number | null>;

/**
 * Amaldagi qiymatlar: server `value` (sozlama qatori bo'lmasa — server sukuti); API yo'q (`code`) yoki kalit
 * kelmasa — kod sukuti.
 */
export function currentValues(snapshot: FraudSettingsSnapshot | undefined): FraudValues {
  const byKey = new Map(snapshot?.states.map((state) => [state.key, state]));
  return Object.fromEntries(
    FRAUD_RULES.map((spec) => {
      const state = byKey.get(spec.key);
      return [spec.key, state ? state.value : spec.codeDefault];
    }),
  ) as FraudValues;
}

export type FraudFieldError = 'empty' | 'integer' | 'percent' | 'range';

/** Maydon matnini tekshiradi: bo'sh, butun emas yoki chegaradan tashqari — xato. */
export function parseRuleInput(spec: FraudRuleSpec, raw: string): { value: number; error: null } | { value: null; error: FraudFieldError } {
  const text = raw.trim().replace(/\s+/g, '');
  if (text === '') return { value: null, error: 'empty' };
  if (!/^-?\d+$/.test(text)) return { value: null, error: 'integer' };
  const value = Number(text);
  // «0 dan 100 gacha» — faqat 0–100 foizlarda; boshqa chegara (masalan 100–1000 %) — umumiy matn.
  if (value < spec.min || value > spec.max) return { value: null, error: spec.unit === 'percent' && spec.min === 0 && spec.max === 100 ? 'percent' : 'range' };
  return { value, error: null };
}

export interface FraudChange {
  spec: FraudRuleSpec;
  before: number | null;
  after: number;
}

export interface FraudDraftCheck {
  changes: FraudChange[];
  errors: Partial<Record<FraudSettingKey, FraudFieldError>>;
}

/** Tahrir maydonlari: o'zgarganlar (tartib — katalogdagidek) va xatolar. */
export function checkDraft(values: FraudValues, draft: Partial<Record<FraudSettingKey, string>>): FraudDraftCheck {
  const changes: FraudChange[] = [];
  const errors: FraudDraftCheck['errors'] = {};
  for (const spec of FRAUD_RULES) {
    const raw = draft[spec.key];
    if (raw === undefined) continue;
    const parsed = parseRuleInput(spec, raw);
    if (parsed.error) errors[spec.key] = parsed.error;
    else if (parsed.value !== values[spec.key]) changes.push({ spec, before: values[spec.key], after: parsed.value });
  }
  return { changes, errors };
}

/** Tahrir boshlanishidagi maydon matnlari (qiymati yo'q kalit — bo'sh). */
export function draftOf(values: FraudValues): Record<FraudSettingKey, string> {
  return Object.fromEntries(FRAUD_RULES.map((spec) => [spec.key, values[spec.key] === null ? '' : String(values[spec.key])])) as Record<FraudSettingKey, string>;
}

/** Izoh — backend `UpdateFraudSettingDto` / `CancelFraudSettingDto`: majburiy, trim, 3–500 belgi. */
export const COMMENT_MIN = 3;
export const COMMENT_MAX = 500;
export const commentReady = (value: string) => value.trim().length >= COMMENT_MIN;

// ── Vaqt ──

/** Toshkent sanasi va vaqti → ISO (`2027-01-15T00:00:00+05:00`). */
export const tashkentIso = (date: string, time: string) => `${date}T${time}:00+05:00`;

const minuteOf = (iso: string | null | undefined) => {
  const time = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(time) ? '' : String(Math.floor(time / 60_000));
};

const createdOf = (entry: FraudSettingValue) => entry.createdAt ?? entry.effectiveFrom;

// ── Rejalashtirilgan o'zgarishlar ──

export interface FraudScheduledGroup {
  effectiveFrom: string;
  changedByName: string | null;
  createdAt: string;
  comment: string | null;
  changes: FraudChange[];
}

/**
 * Rejalashtirilganlar kuchga kirish vaqti bo'yicha guruhlanadi (eng yaqini birinchi). «Oldin» — shu paytgacha
 * amaldagi qiymat: joriy yoki shu kalitning oldingi rejalashtirilgani.
 */
export function scheduledGroups(snapshot: FraudSettingsSnapshot | undefined): FraudScheduledGroup[] {
  if (!snapshot || snapshot.source !== 'api') return [];
  const groups = new Map<string, FraudScheduledGroup>();
  for (const spec of FRAUD_RULES) {
    const state = snapshot.states.find((item) => item.key === spec.key);
    if (!state) continue;
    let before: number | null = state.value;
    const sorted = [...state.scheduled].sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom));
    for (const entry of sorted) {
      const id = minuteOf(entry.effectiveFrom);
      const group = groups.get(id) ?? { effectiveFrom: entry.effectiveFrom, changedByName: entry.changedByName ?? null, createdAt: createdOf(entry), comment: entry.comment ?? null, changes: [] };
      group.changes.push({ spec, before, after: entry.value });
      if (Date.parse(createdOf(entry)) > Date.parse(group.createdAt)) {
        group.createdAt = createdOf(entry);
        group.changedByName = entry.changedByName ?? group.changedByName;
        group.comment = entry.comment ?? group.comment;
      }
      groups.set(id, group);
      before = entry.value;
    }
  }
  return [...groups.values()].sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom));
}

// ── Tarix ──

export interface FraudHistoryEntry {
  id: string;
  changedByName: string | null;
  createdAt: string;
  effectiveFrom: string;
  comment: string | null;
  /** Kuchga kirish vaqti hali kelmagan. */
  scheduled: boolean;
  /** Kiritilgan zahoti kuchga kirgan (bir daqiqa ichida). */
  immediate: boolean;
  /** Hamma qiymat birinchi marta kiritilgan («Boshlang‘ich qiymatlar»). */
  initial: boolean;
  /** Tizim yozgan (migratsiya, `changedBy` yo'q) — «Tizim». */
  system: boolean;
  changes: FraudChange[];
}

/**
 * «O‘zgarishlar tarixi»: har kalitning tarixi, joriysi va rejalashtirilganlari bitta ro'yxatga; bir odam bir paytda
 * bir izoh bilan saqlaganlari — bitta yozuv. Yangisi birinchi.
 */
export function historyEntries(snapshot: FraudSettingsSnapshot | undefined, now = Date.now()): FraudHistoryEntry[] {
  if (!snapshot || snapshot.source !== 'api') return [];
  const entries = new Map<string, FraudHistoryEntry>();
  for (const spec of FRAUD_RULES) {
    const state: FraudSettingState | undefined = snapshot.states.find((item) => item.key === spec.key);
    if (!state) continue;
    const timeline = [...state.history, ...(state.current ? [state.current] : []), ...state.scheduled]
      .sort((a, b) => Date.parse(a.effectiveFrom) - Date.parse(b.effectiveFrom));
    let before: number | null = null;
    for (const value of timeline) {
      const created = createdOf(value);
      // Tizim yozgan qator (`changedBy` yo'q — migratsiya): izohi ichki belgili, foydalanuvchiga ko'rsatilmaydi —
      // yozuv nomi «Boshlang‘ich qiymatlar» o'zi yetadi. Shuning uchun bir paytdagi tizim qatorlari izohi farq qilsa
      // ham (BE-65 va BE-53 migratsiyalari) bitta yozuv.
      const comment = value.changedBy ? value.comment ?? null : null;
      const id = [value.changedBy ?? '', minuteOf(created), minuteOf(value.effectiveFrom), comment ?? ''].join('|');
      const entry = entries.get(id) ?? {
        id,
        changedByName: value.changedByName ?? null,
        createdAt: created,
        effectiveFrom: value.effectiveFrom,
        comment,
        scheduled: Date.parse(value.effectiveFrom) > now,
        immediate: minuteOf(created) === minuteOf(value.effectiveFrom) || Date.parse(value.effectiveFrom) <= Date.parse(created),
        initial: true,
        system: !value.changedBy,
        changes: [],
      };
      entry.changes.push({ spec, before, after: value.value });
      if (before !== null) entry.initial = false;
      entries.set(id, entry);
      before = value.value;
    }
  }
  return [...entries.values()].sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt));
}

/** «Bu bo‘limda oxirgi o‘zgarish» — eng oxirgi kiritilgan yozuv (rejalashtirilgani ham). */
export function lastChange(snapshot: FraudSettingsSnapshot | undefined): FraudHistoryEntry | null {
  return historyEntries(snapshot)[0] ?? null;
}

/** «Amalda: 28.12.2026 dan · Akmal S.» — kuchga kirgan qiymatlardan eng oxirgisi. */
export function inEffect(snapshot: FraudSettingsSnapshot | undefined): FraudSettingValue | null {
  if (!snapshot || snapshot.source !== 'api') return null;
  let latest: FraudSettingValue | null = null;
  for (const state of snapshot.states) {
    if (state.current && (!latest || Date.parse(state.current.effectiveFrom) > Date.parse(latest.effectiveFrom))) latest = state.current;
  }
  return latest;
}

/** Odam ismining bosh harflari: «Akmal Sobirov» → «AS». */
export function initialsOf(name: string | null): string {
  const parts = (name ?? '').trim().split(/\s+/).filter((part) => /^\p{L}/u.test(part));
  return parts.slice(0, 2).map((part) => part[0].toLocaleUpperCase()).join('') || '—';
}
