import { useMemo, useState } from 'react';
import { settingsWriters, useSettingsMutation } from '../../../features/platformSettings/api/platformSettingsQueries';
import { inputOf, parseSettingInput, type SettingFieldError, type SettingSpec } from '../../../features/platformSettings/lib/settingsCatalog';
import type { ScheduledGroup } from '../../../features/platformSettings/lib/settingsHistory';
import type { FinanceSettingKey, PolicyUpdate } from '../../../features/platformSettings/model/platformSettingsTypes';
import type { TranslationKey } from '../../../shared/i18n/translations';
import type { PlatformSettings } from './usePlatformSettings';

/** Maydon xatosi: katalogdagi tur yoki karta qoidasi (masalan, «K 100% ≤ K 70%») — tayyor matn kaliti va qiymatlari. */
export interface FieldError {
  key: TranslationKey;
  values?: Record<string, string | number>;
}

export interface EditorChange {
  spec: SettingSpec;
  before: number | null;
  after: number;
}

export interface SaveInput {
  effectiveFrom?: string;
  comment: string;
}

const FIELD_ERROR: Record<SettingFieldError, TranslationKey> = {
  empty: 'pst.err.empty',
  number: 'pst.err.number',
  decimals: 'pst.err.decimals',
  range: 'pst.err.range',
  clock: 'pst.err.clock',
};

/** Karta qoidalari: to'g'ri o'qilgan qiymatlar bo'yicha qo'shimcha xatolar (kalit → xato). */
export type CrossCheck = (values: Record<string, number>) => Record<string, FieldError>;

/**
 * Bitta karta tahriri (dizayn: «Bitta bo‘lim tahrirlanadi; qolgan kartalar ko‘rish holatida qoladi»): maydon
 * matnlari, xatolar, o'zgarishlar va saqlash. Saqlash manbalar bo'yicha: narx sozlamasi — bitta `PUT`, moliya va
 * lid kalitlari — har biri alohida (BE-27 naqshi); biri yiqilsa qolgani yuborilmaydi, ro'yxat qayta so'raladi.
 * Izoh har yozuvda yuboriladi — backend uni narx, moliya va lid sozlamasida talab qiladi (BE-27 QA, 0f38b17).
 */
export function useSettingsEditor(specs: readonly SettingSpec[], data: PlatformSettings, cross?: CrossCheck) {
  const [draft, setDraft] = useState<Record<string, string> | null>(null);
  const editableSpecs = useMemo(() => specs.filter((spec) => data.editable(spec)), [specs, data]);
  const save = useSettingsMutation(async ({ changes, effectiveFrom, comment }: SaveInput & { changes: EditorChange[] }) => {
    const policy = changes.filter((change) => change.spec.source === 'policy');
    if (policy.length > 0) {
      const body: PolicyUpdate = { ...Object.fromEntries(policy.map((change) => [change.spec.key, change.after])), comment };
      if (effectiveFrom) body.effectiveFrom = effectiveFrom;
      await settingsWriters.savePricingPolicy(body);
    }
    for (const change of changes.filter((item) => item.spec.source === 'finance')) {
      await settingsWriters.saveFinanceSetting(change.spec.key as FinanceSettingKey, { value: change.after, comment, ...(effectiveFrom ? { effectiveFrom } : {}) });
    }
    for (const change of changes.filter((item) => item.spec.source === 'lead')) {
      await settingsWriters.saveLeadSetting(change.spec.key, { value: change.after, comment, ...(effectiveFrom ? { effectiveFrom } : {}) });
    }
  });
  const cancel = useSettingsMutation(async ({ group, comment }: { group: ScheduledGroup; comment: string }) => {
    const policy = group.changes.find((change) => change.spec.source === 'policy');
    if (policy) await settingsWriters.cancelPolicySchedule({ effectiveFrom: policy.effectiveFrom, comment });
    for (const change of group.changes.filter((item) => item.spec.source === 'finance')) {
      await settingsWriters.cancelFinanceSetting(change.spec.key as FinanceSettingKey, { effectiveFrom: change.effectiveFrom, comment });
    }
    for (const change of group.changes.filter((item) => item.spec.source === 'lead')) {
      await settingsWriters.cancelLeadSetting(change.spec.key, { effectiveFrom: change.effectiveFrom, comment });
    }
  });

  const check = useMemo(() => {
    if (!draft) return null;
    const errors: Record<string, FieldError> = {};
    const values: Record<string, number> = {};
    for (const spec of editableSpecs) {
      // Chegara — API dagi `min`/`max` (lid qoidalari, BE-48), bo'lmasa katalogdagi.
      const limited = data.limitsOf(spec);
      const parsed = parseSettingInput(limited, draft[spec.key] ?? '');
      if (parsed.error) errors[spec.key] = { key: FIELD_ERROR[parsed.error], values: { min: limited.min, max: limited.max } };
      else values[spec.key] = parsed.value;
    }
    if (cross) {
      for (const [key, error] of Object.entries(cross(values))) errors[key] ??= error;
    }
    const changes: EditorChange[] = editableSpecs.flatMap((spec) => {
      const after = values[spec.key];
      const before = data.valueOf(spec);
      return after !== undefined && !errors[spec.key] && after !== before ? [{ spec, before, after }] : [];
    });
    return { errors, values, changes };
  }, [draft, editableSpecs, cross, data]);

  return {
    editing: draft !== null,
    draft,
    check,
    editableSpecs,
    start: () => {
      save.reset();
      setDraft(Object.fromEntries(editableSpecs.map((spec) => [spec.key, inputOf(spec, data.valueOf(spec))])));
    },
    stop: () => setDraft(null),
    setValue: (key: string, value: string) => setDraft((current) => (current ? { ...current, [key]: value } : current)),
    save,
    cancel,
    /** Tanlangan o'zgarishlardan birortasi kelajak vaqtga saqlanmaydi (masalan, narx sozlamasi rejalashtirilmaydi). */
    canSchedule: (changes: readonly EditorChange[]) => changes.every((change) => data.canSchedule(change.spec)),
    /** BE-27 QA (backend 0f38b17): narx, moliya va lid sozlamasida izoh majburiy (3–500) — har o'zgarishda. */
    commentRequired: (changes: readonly EditorChange[]) => changes.length > 0,
  };
}

export type SettingsEditor = ReturnType<typeof useSettingsEditor>;
