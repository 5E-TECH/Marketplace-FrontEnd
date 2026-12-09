import { callClock, isCallLive } from '../../features/operator/lib/callRules';
import type { LeadCall } from '../../features/operator/model/operatorTypes';
import type { LeadCallModel } from '../../features/operator/model/useLeadCall';
import type { TranslationKey } from '../../shared/i18n/translations';
import type { useTranslation } from '../../shared/i18n/useTranslation';

type T = ReturnType<typeof useTranslation>['t'];

/** Suhbat bo'lyapti va tizim ogohlantirishni eshittirmadi (TEL-5) — operator 1-gapni o'zi o'qiydi (11-kadr). */
export const noticeSkipped = (call: LeadCall | null | undefined) => call?.status === 'CONNECTED' && call.notice?.state === 'SKIPPED';

/**
 * Hali saqlanmagan urinish (lid kartasi «Urinishlar», operator-softfon): «1-urinish 14:36 Dilnoza R. suhbat boshlandi ·
 * yozilmoqda»; aloqa uzilganda — «suhbat davom etmoqda» (16-kadr), ulanmasa — «ulanmadi — urinish hisoblanmaydi» (18),
 * tugagach — «suhbat 01:48» va ▶ (operator-natija). Natija saqlangach backend urinishni o'zi qo'shadi — qator yo'qoladi.
 */
export function liveAttemptText(model: LeadCallModel, t: T, lost = false): string | null {
  const { call, phase } = model;
  if (!call) return null;
  if (model.detected) return t('osp.live.detected', { outcome: t(`osp.system.${model.detected}` as TranslationKey) });
  if (phase === 'failed' || phase === 'deskMissed') return t('osp.live.failed');
  if (phase === 'cancelled') return t('osp.live.cancelled');
  if (call.status === 'CONNECTED') return lost ? t('osp.live.talkLost') : call.recording === 'LIVE' ? t('osp.live.talk') : t('osp.live.talkNoRec');
  if (isCallLive(call)) return t('osp.live.dialing');
  return call.answeredAt ? t('osp.live.ended', { time: callClock(call.durationSeconds ?? 0) }) : t('osp.live.failed');
}

/** Lid tarixi (operator-softfon): «14:36 Qo'ng'iroq — tizim orqali, mijoz javob berdi». Backend tarixga yozmaydi. */
export function liveHistoryText(model: LeadCallModel, t: T): string | null {
  const { call } = model;
  if (!call) return null;
  if (call.answeredAt) return t('osp.history.answered');
  if (model.detected) return t('osp.history.detected', { outcome: t(`osp.historyOutcome.${model.detected}` as TranslationKey) });
  if (isCallLive(call)) return t('osp.history.call');
  return t('osp.history.failed');
}
