import { readPolicyValues } from '../api/platformSettingsApi';
import type { PolicyScheduled, PolicyValues, SettingState, SettingValue, SettingsAuditRecord } from '../model/platformSettingsTypes';
import { MODE_CODE, type SettingSpec } from './settingsCatalog';

/**
 * Sozlama tarixi va rejalashtirilgan o'zgarishlar (FE-14). Tarix — audit jurnalidan (BE-27, ADM-2: «har o'zgarish
 * auditda»): kim, qachon, oldin → keyin, kuchga kirish vaqti, izoh. Bir odam bir paytda bir izoh bilan saqlagan
 * bir nechta qiymat (moliya sozlamasida har kalit alohida yozuv) — bitta tarix yozuvi.
 */
export interface SettingChange {
  spec: SettingSpec;
  before: number | null;
  after: number | null;
}

export interface SettingHistoryEntry {
  id: string;
  actorName: string | null;
  createdAt: string;
  effectiveFrom: string;
  comment: string | null;
  /** Kuchga kirish vaqti hali kelmagan (va bekor qilinmagan). */
  scheduled: boolean;
  /** Saqlangan zahoti kuchga kirgan. */
  immediate: boolean;
  /** Birinchi kiritilgan qiymatlar («Boshlang‘ich qiymatlar»). */
  initial: boolean;
  /** Bu yozuv — rejalashtirilganni bekor qilish. */
  cancellation: boolean;
  /** Rejalashtirilgan edi, keyin bekor qilingan. */
  revoked: boolean;
  changes: SettingChange[];
  /** Yetkazish sahifasi: yozuv darajasi (global sukut yoki Elchi tarifi) — tarixdagi filtr va nom uchun. */
  level?: 'global' | 'tariff';
}

const minute = (iso: string | null | undefined) => {
  const time = iso ? Date.parse(iso) : Number.NaN;
  return Number.isNaN(time) ? '' : String(Math.floor(time / 60_000));
};

const numberOf = (value: unknown): number | null => {
  if (value === null || value === undefined || value === '') return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

/** Narx sozlamasi qiymati son sifatida; rejim — `MODE_CODE` (tarixda oldin → keyin bir xil ko'rinsin). */
function policyNumber(values: Partial<PolicyValues>, key: keyof PolicyValues): number | null {
  if (key === 'deliveryMode') return values.deliveryMode ? MODE_CODE[values.deliveryMode] : null;
  return numberOf(values[key]);
}

const text = (value: unknown) => (typeof value === 'string' && value.trim() ? value.trim() : null);

interface AuditChange {
  changes: SettingChange[];
  effectiveFrom: string;
  comment: string | null;
  cancellation: boolean;
}

/**
 * Bitta audit yozuvidan bo'lim kalitlari bo'yicha o'zgarishlar:
 * - `pricing.policy.update` — `meta.before`/`meta.after` (narx sozlamasi ko'rinishi), `pricing.policy.cancel` —
 *   `meta.cancelled` (bekor qilingan `values` va `effectiveFrom`);
 * - `finance.setting.update` / `lead.setting.update` — `entityId` = kalit, `meta.before`/`meta.after` (son);
 * - `finance.setting.cancel` — `meta.cancelled` (bekor qilingan qiymat); `lead.setting.cancel` (BE-48) —
 *   `meta.before` (bekor qilingan qiymat), `meta.after` (qaytgan qiymat), `meta.effectiveFrom`.
 */
export function auditChanges(record: SettingsAuditRecord, specs: readonly SettingSpec[]): AuditChange | null {
  const meta = record.meta;
  const comment = text(meta.comment);
  const cancellation = record.action.endsWith('.cancel');
  if (record.entityType === 'PricePolicy') {
    if (record.entityId && record.entityId !== 'GLOBAL') return null;
    if (cancellation) {
      const cancelled = (meta.cancelled ?? {}) as Record<string, unknown>;
      const values = readPolicyValues(cancelled.values);
      const changes = specs.filter((spec) => spec.source === 'policy' && spec.key in values)
        .map((spec) => ({ spec, before: policyNumber(values, spec.key as keyof typeof values), after: null }));
      return changes.length ? { changes, effectiveFrom: text(cancelled.effectiveFrom) ?? record.createdAt, comment, cancellation } : null;
    }
    const before = meta.before ? readPolicyValues(meta.before) : null;
    const after = readPolicyValues(meta.after);
    const changes = specs.filter((spec) => spec.source === 'policy').flatMap((spec) => {
      const key = spec.key as keyof typeof after;
      const next = policyNumber(after, key);
      const prev = before ? policyNumber(before, key) : null;
      return next !== null && next !== prev ? [{ spec, before: prev, after: next }] : [];
    });
    return changes.length ? { changes, effectiveFrom: text(meta.effectiveFrom) ?? record.createdAt, comment, cancellation } : null;
  }
  const spec = specs.find((item) => item.key === record.entityId && item.source !== 'policy');
  if (!spec) return null;
  if (cancellation) {
    const cancelled = meta.cancelled && typeof meta.cancelled === 'object' ? (meta.cancelled as Record<string, unknown>) : null;
    const value = cancelled ? numberOf(cancelled.value) : numberOf(meta.before);
    const effectiveFrom = (cancelled ? text(cancelled.effectiveFrom) : null) ?? text(meta.effectiveFrom) ?? record.createdAt;
    return { changes: [{ spec, before: value, after: null }], effectiveFrom, comment, cancellation };
  }
  const after = numberOf(meta.after);
  if (after === null) return null;
  return { changes: [{ spec, before: numberOf(meta.before), after }], effectiveFrom: text(meta.effectiveFrom) ?? record.createdAt, comment, cancellation };
}

/**
 * Bo'lim tarixi: audit yozuvlari bitta ro'yxatga, guruhlab (kim + yozilgan daqiqa + kuchga kirish + izoh), yangisi
 * birinchi. Keyin bekor qilingan rejalashtirilgan yozuv `revoked` bilan belgilanadi.
 */
export function historyFromAudit(records: readonly SettingsAuditRecord[], specs: readonly SettingSpec[], now = Date.now()): SettingHistoryEntry[] {
  const entries = new Map<string, SettingHistoryEntry>();
  const cancelled = new Set<string>();
  for (const record of records) {
    const parsed = auditChanges(record, specs);
    if (!parsed) continue;
    if (parsed.cancellation) for (const change of parsed.changes) cancelled.add(`${change.spec.key}|${minute(parsed.effectiveFrom)}`);
    const id = [record.actorId ?? '', minute(record.createdAt), minute(parsed.effectiveFrom), parsed.comment ?? '', parsed.cancellation ? 'x' : ''].join('|');
    const entry = entries.get(id) ?? {
      id,
      actorName: record.actorName,
      createdAt: record.createdAt,
      effectiveFrom: parsed.effectiveFrom,
      comment: parsed.comment,
      scheduled: !parsed.cancellation && Date.parse(parsed.effectiveFrom) > now,
      immediate: !parsed.cancellation && Date.parse(parsed.effectiveFrom) - Date.parse(record.createdAt) < 60_000,
      initial: true,
      cancellation: parsed.cancellation,
      revoked: false,
      changes: [],
    };
    for (const change of parsed.changes) {
      if (!entry.changes.some((item) => item.spec.key === change.spec.key)) entry.changes.push(change);
      if (change.before !== null || parsed.cancellation) entry.initial = false;
    }
    entries.set(id, entry);
  }
  const list = [...entries.values()];
  for (const entry of list) {
    if (entry.cancellation || !entry.scheduled) continue;
    if (entry.changes.every((change) => cancelled.has(`${change.spec.key}|${minute(entry.effectiveFrom)}`))) {
      entry.revoked = true;
      entry.scheduled = false;
    }
  }
  return list.sort((a, b) => Date.parse(b.createdAt) - Date.parse(a.createdAt) || b.id.localeCompare(a.id));
}

/** «Amalda: 28.12.2026 dan · Akmal S.» — kuchga kirgan eng oxirgi o'zgarish. */
export function inEffectEntry(entries: readonly SettingHistoryEntry[], now = Date.now()): SettingHistoryEntry | null {
  return entries
    .filter((entry) => !entry.cancellation && !entry.revoked && Date.parse(entry.effectiveFrom) <= now)
    .sort((a, b) => Date.parse(b.effectiveFrom) - Date.parse(a.effectiveFrom))[0] ?? null;
}

// ── Rejalashtirilgan o'zgarishlar ──

export interface ScheduledChange {
  spec: SettingSpec;
  before: number | null;
  after: number;
  /** Shu kalitning serverdagi aniq vaqti — bekor qilish so'rovi shu bilan. */
  effectiveFrom: string;
}

export interface ScheduledGroup {
  effectiveFrom: string;
  actorName: string | null;
  createdAt: string | null;
  comment: string | null;
  changes: ScheduledChange[];
}

/** Kelajakdagi qiymat (moliya yoki lid kaliti): API dagi `scheduled`. */
interface PendingValue {
  spec: SettingSpec;
  value: SettingValue;
}

/**
 * Rejalashtirilganlar kuchga kirish vaqti bo'yicha guruhlanadi (eng yaqini birinchi). «Oldin» — shu paytgacha
 * amaldagi qiymat: joriy yoki shu kalitning oldingi rejalashtirilgani. Ism va izoh API da bo'lmasa — auditdagi
 * shu kalit va shu vaqtdagi yozuvdan.
 */
export function scheduledGroups(input: {
  specs: readonly SettingSpec[];
  current: (spec: SettingSpec) => number | null;
  states: readonly SettingState[];
  policy: readonly PolicyScheduled[] | null;
  history: readonly SettingHistoryEntry[];
}): ScheduledGroup[] {
  const pending: PendingValue[] = [];
  for (const spec of input.specs) {
    if (spec.source === 'policy') {
      for (const item of input.policy ?? []) {
        const value = policyNumber(item.values, spec.key as keyof PolicyValues);
        if (value !== null) pending.push({ spec, value: { value, effectiveFrom: item.effectiveFrom, changedBy: item.changedBy, changedByName: item.changedByName, comment: item.comment, createdAt: item.createdAt } });
      }
      continue;
    }
    const state = input.states.find((item) => item.key === spec.key);
    for (const value of state?.scheduled ?? []) pending.push({ spec, value });
  }
  const groups = new Map<string, ScheduledGroup>();
  const lastValue = new Map<string, number | null>();
  for (const item of pending.sort((a, b) => Date.parse(a.value.effectiveFrom) - Date.parse(b.value.effectiveFrom))) {
    const id = minute(item.value.effectiveFrom);
    const audit = input.history.find((entry) => entry.scheduled && minute(entry.effectiveFrom) === id && entry.changes.some((change) => change.spec.key === item.spec.key));
    const group = groups.get(id) ?? {
      effectiveFrom: item.value.effectiveFrom,
      actorName: item.value.changedByName ?? audit?.actorName ?? null,
      createdAt: item.value.createdAt ?? audit?.createdAt ?? null,
      comment: item.value.comment ?? audit?.comment ?? null,
      changes: [],
    };
    const before = lastValue.has(item.spec.key) ? (lastValue.get(item.spec.key) ?? null) : input.current(item.spec);
    group.changes.push({ spec: item.spec, before, after: item.value.value, effectiveFrom: item.value.effectiveFrom });
    lastValue.set(item.spec.key, item.value.value);
    groups.set(id, group);
  }
  return [...groups.values()];
}
