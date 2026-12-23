import { parseDeviceInfo, type DeviceInfo } from '../../auth/lib/boundDevice';

/**
 * Operator bog'langan qurilma (FE-69, TEL-10; taklif BE-94 `OperatorDeviceDto` — docs/api-taklif/fe-69-qurilma-boglash.md
 * §3): qaysi operator, qaysi qurilma (ilova modeli yoki brauzer), qachon bog'langan va oxirgi faollik.
 */
export interface OperatorDevice extends DeviceInfo {
  operatorId: string;
  boundAt: string | null;
  lastSeenAt: string | null;
}

const isoDate = (value: unknown) => (typeof value === 'string' && !Number.isNaN(Date.parse(value)) ? value : null);

/** Server qatori; operatorsiz qator — null (ro'yxatdan tashlanadi). */
export function parseOperatorDevice(value: unknown): OperatorDevice | null {
  const row = typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : {};
  const operatorId = typeof row.operatorId === 'string' || typeof row.operatorId === 'number' ? String(row.operatorId) : '';
  if (!operatorId) return null;
  return { operatorId, ...parseDeviceInfo(row), boundAt: isoDate(row.boundAt), lastSeenAt: isoDate(row.lastSeenAt) };
}

/** «Qurilmani ajratish» sababi: bo'shliqlarsiz 3–500 belgi (taklif `UnbindOperatorDeviceDto`). */
export const UNBIND_REASON_MIN = 3;
export const UNBIND_REASON_MAX = 500;
export const unbindReasonValid = (reason: string) => reason.trim().length >= UNBIND_REASON_MIN && reason.trim().length <= UNBIND_REASON_MAX;
