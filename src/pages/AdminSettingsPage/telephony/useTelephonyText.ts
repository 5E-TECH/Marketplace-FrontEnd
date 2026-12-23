import type { TranslationKey } from '../../../shared/i18n/translations';
import { useTranslation } from '../../../shared/i18n/useTranslation';
import { formatUzPhone } from '../../../shared/lib/phone';
import { useTelephonyAuditQuery } from '../../../features/telephony/api/telephonyQueries';
import { auditKind, auditNumber, auditSettingChange, auditUpdateChange, rateText, type SettingField } from '../../../features/telephony/lib/telephonyRules';
import type { TelephonyAuditEntry } from '../../../features/telephony/model/telephonyTypes';

/** Sozlama maydonlari nomi (tahrir, tasdiq oynasi va tarix). */
export const FIELD_LABEL: Record<SettingField | 'retentionDays', TranslationKey> = {
  minAnswerPercent: 'tlf.c.percent',
  windowDays: 'tlf.c.days',
  minCalls: 'tlf.c.calls',
  retentionDays: 'tlf.k.field',
};

/** Qiymat matni birligi bilan: «30%», «7 kun», «50 ta», «90 kun». */
export function useValueText() {
  const { t } = useTranslation();
  return (field: SettingField | 'retentionDays', value: number | null): string => {
    if (value === null) return '—';
    if (field === 'minAnswerPercent') return `${value}%`;
    if (field === 'windowDays') return t('tlf.c.daysValue', { n: value });
    if (field === 'minCalls') return t('tlf.c.callsValue', { n: value.toLocaleString('ru-RU').replace(/\u00a0/g, ' ') });
    return t('tlf.k.daysValue', { n: value });
  };
}

/** Tarix yozuvining sarlavhasi va izohi (audit amaliga qarab). */
export function useHistoryText() {
  const { t } = useTranslation();
  const valueText = useValueText();
  return (entry: TelephonyAuditEntry): { title: string; sub: string | null } => {
    const raw = auditNumber(entry);
    const number = raw ? formatUzPhone(raw) : '—';
    const text = (value: unknown) => (typeof value === 'string' && value ? value : null);
    switch (auditKind(entry)) {
      case 'add':
        return { title: t('tlf.h.add', { number }), sub: null };
      case 'delete':
        return { title: t('tlf.h.delete', { number }), sub: null };
      case 'update': {
        const change = auditUpdateChange(entry);
        const key: TranslationKey = change.spam === 'set' ? 'tlf.h.spamSet'
          : change.spam === 'cleared' ? 'tlf.h.spamCleared'
            : change.status === 'INACTIVE' ? 'tlf.h.disable'
              : change.status === 'ACTIVE' ? 'tlf.h.enable' : 'tlf.h.update';
        return { title: t(key, { number }), sub: change.reason };
      }
      case 'spam': {
        const rate = typeof entry.meta.answerRate === 'number' ? rateText(entry.meta.answerRate) : '—';
        const reached = typeof entry.meta.reached === 'number' ? entry.meta.reached : '—';
        return { title: t('tlf.h.spam', { number }), sub: t('tlf.h.spamSub', { rate, reached }) };
      }
      case 'replaced': {
        const next = text(entry.meta.newNumber);
        return { title: t('tlf.h.replaced', { number, next: next ? formatUzPhone(next) : '—' }), sub: text(entry.meta.reason) };
      }
      case 'replaceFailed':
        return { title: t('tlf.h.replaceFailed', { number }), sub: text(entry.meta.error) };
      case 'settings':
      case 'retention': {
        const changes = auditSettingChange(entry).map((change) => t('tlf.h.change', {
          field: t(FIELD_LABEL[change.field]),
          before: valueText(change.field, change.before),
          after: valueText(change.field, change.after),
        }));
        return { title: t(auditKind(entry) === 'settings' ? 'tlf.h.settings' : 'tlf.h.retention'), sub: changes.join(' · ') || null };
      }
      default:
        return { title: t('tlf.h.other', { action: entry.action }), sub: null };
    }
  };
}

/** «Bo‘lim haqida»: bo'limdagi oxirgi o'zgarish (audit jurnalidagi eng yangi yozuv). */
export function useTelephonyLastChange(): { at: string; name: string | null; comment: string | null } | null {
  const { t } = useTranslation();
  const describe = useHistoryText();
  const latest = useTelephonyAuditQuery().data?.[0];
  if (!latest) return null;
  return { at: latest.at, name: latest.actorId ? latest.actorName : t('tlf.h.system'), comment: describe(latest).title };
}
