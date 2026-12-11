import { unwrapApiData } from '../../../shared/api/apiResponse';
import { httpClient } from '../../../shared/api/httpClient';
import { asRecord, readItems, readNumber } from '../../../shared/api/responseFields';
import { parseLive } from '../../staff/api/operatorsApi';
import type { OperatorLive } from '../../staff/model/operatorTypes';

/**
 * «Hozir» bloki (admin-panel, nazoratchi-panel): davrga bog'liq emas, real vaqtda. Faqat jamlangan sonlar — BE-13
 * `GET /operator/queue-summary` (navbat, bron, operatorlar holati) va BE-35 `GET /supervisor/red-list` (navbat hajmi,
 * qizil ro'yxat). Lidlar ro'yxati so'ralmaydi.
 */
export interface LiveSummary {
  /** Navbatdagi yangi lidlar. */
  newLeads: number;
  /** Vaqti kelgan qayta qo'ng'iroqlar (navbatda). */
  dueCallbacks: number;
  /** Bronda. */
  booked: number;
  /**
   * Taklif `scheduledToday` — bugungi rejalashtirilgan qo'ng'iroqlar. Kelmasa — operatorlardagi `scheduledCalls`
   * yig'indisi (backend sanasiz beradi: egasi bor hamma qayta qo'ng'iroq).
   */
  scheduledToday: number;
  /** Taklif: rejalashtirilgan son bugun bo'yicha (true) yoki sanasiz (false). */
  scheduledIsToday: boolean;
  operators: OperatorLive[];
}

export async function getLiveSummary(signal?: AbortSignal): Promise<LiveSummary> {
  const { data } = await httpClient.get<unknown>('/operator/queue-summary', { signal });
  const record = asRecord(unwrapApiData(data));
  if (!('newLeads' in record) || !('booked' in record)) throw new Error('Navbat xulosasi kutilgan formatda emas');
  const operators = (readItems(record, 'operators') ?? []).map(parseLive).filter((item): item is OperatorLive => item !== null);
  const today = typeof record.scheduledToday === 'number' ? record.scheduledToday : null;
  return {
    newLeads: readNumber(record, ['newLeads']),
    dueCallbacks: readNumber(record, ['dueCallbacks']),
    booked: readNumber(record, ['booked']),
    scheduledToday: today ?? operators.reduce((sum, item) => sum + item.scheduledCalls, 0),
    scheduledIsToday: today !== null,
    operators,
  };
}
