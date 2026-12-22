import type { CallRecord, CallRetention } from '../../../features/supervisor/model/supervisorTypes';

/** Belgi olingandan keyin yozuv holati: oddiy muddat o'tgan bo'lsa — backend kabi `EXPIRED` (tinglab bo'lmaydi). */
export function callAfterClear(call: CallRecord, retention: CallRetention, now = Date.now()): CallRecord {
  const keep = retention.keepUntil ? Date.parse(retention.keepUntil) : Number.NaN;
  const expired = call.recording === 'READY' && !Number.isNaN(keep) && keep <= now;
  return { ...call, retention, recording: expired ? 'EXPIRED' : call.recording };
}
