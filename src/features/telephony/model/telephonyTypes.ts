import type { components, operations } from '../../../generated/api-types';

type Schemas = components['schemas'];

/**
 * Telefoniya: hisobot va chiquvchi raqamlar to'plami (FE-68; backend BE-93, TZ TEL-15, TEL-1). Tiplar — backend DTO
 * lari (generatsiya qilingan sxemadan, `contract/openapi.json`); taklif maydonlari ixtiyoriy
 * (docs/api-taklif/fe-68-telefoniya.md) — real server bermasa ekran ularsiz ishlaydi.
 */

/** Qo'ng'iroqlar ko'rsatkichlari: soni, mijozgacha yetgan, javob, javobsiz, band, o'chiq, yetmagan, ochiq, foiz, o'rtacha davomiylik. */
export type CallStats = Schemas['CallStatsDto'];
export type CallReportGroup = Schemas['CallReportDto']['groupBy'];
export const CALL_REPORT_GROUPS: readonly CallReportGroup[] = ['NUMBER', 'DAY', 'OPERATOR', 'CHANNEL'];
export type CallReportQuery = NonNullable<operations['CallReportController_report']['parameters']['query']>;

export type PhoneNumberStatus = Schemas['PhoneNumberDto']['status'];
export type PhoneNumberSpam = Schemas['PhoneNumberSpamDto'];
export type PhoneNumber = Schemas['PhoneNumberDto'];
export type PhoneNumberList = Schemas['PhoneNumberListDto'];
export type PhoneNumberSetting = Schemas['PhoneNumberSettingDto'];
export type PhoneNumberSettingInput = Schemas['UpdatePhoneNumberSettingDto'];
export type AddPhoneNumberInput = Schemas['AddPhoneNumberDto'];
export type UpdatePhoneNumberInput = Schemas['UpdatePhoneNumberDto'];

/**
 * Taklif (fe-68 §1): hisobotdagi raqamning to'plamdagi holati — `groupBy=NUMBER` qatorida. Raqam to'plamda hech qachon
 * bo'lmagan (`TELEPHONY_CALLER_ID` yoki provayder tanlagan) — `null`.
 */
export interface ReportNumberState {
  status: PhoneNumberStatus;
  /** To'plamdan olib tashlangan (`deleted_at`). */
  deleted: boolean;
  spam: Pick<PhoneNumberSpam, 'source' | 'at'> | null;
  /** Almashtirilgan yangi raqam (REPLACED). */
  replacedBy: string | null;
}

/** Taklif (fe-68 §1): kunlik tekshiruv chegarasi — hisobotda «javob foizi tushgan» raqamni ajratish uchun. */
export type ReportNumberCheck = Pick<PhoneNumberSetting, 'minAnswerPercent' | 'windowDays' | 'minCalls'>;

export type CallReportRow = Schemas['CallReportRowDto'] & { numberState?: ReportNumberState | null };
export type CallReport = Omit<Schemas['CallReportDto'], 'rows'> & { rows: CallReportRow[]; numberCheck?: ReportNumberCheck | null };

/** Javob foizi chegarasi va davr chegaralari — backend `PHONE_NUMBER_SETTING_LIMITS` aynan (BE-93). */
export const PHONE_NUMBER_SETTING_LIMITS = {
  minAnswerPercent: { min: 0, max: 90 },
  windowDays: { min: 1, max: 90 },
  minCalls: { min: 1, max: 10_000 },
} as const satisfies Record<keyof PhoneNumberSettingInput, { min: number; max: number }>;

/** Yozuv saqlash muddati chegarasi, kun — backend `RECORDING_RETENTION_MIN_DAYS` / `MAX_DAYS` (BE-52). */
export const RECORDING_RETENTION_LIMITS = { min: 1, max: 3650 } as const;

/** Spam sababi 3–300 belgi (`UpdatePhoneNumberDto.reason`, bo'shliqlar kesilgandan keyin). */
export const SPAM_REASON_MIN = 3;
export const SPAM_REASON_MAX = 300;

/** Telefoniya bo'limi tarixidagi yozuv (audit jurnalidan: `PhoneNumber` va `Call/retention`). */
export interface TelephonyAuditEntry {
  id: string;
  at: string;
  action: string;
  actorId: string | null;
  actorName: string | null;
  entityId: string | null;
  meta: Record<string, unknown>;
}
