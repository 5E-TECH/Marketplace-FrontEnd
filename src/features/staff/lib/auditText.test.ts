import { describe, expect, it } from 'vitest';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { staffTranslations } from '../../../shared/i18n/staffTranslations';
import type { AuditEntry } from '../model/staffTypes';
import { auditText } from './auditText';

const t = (key: TranslationKey, params: Record<string, string | number> = {}) => Object.entries(params)
  .reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), (staffTranslations.uz as Record<string, string>)[key] ?? key);
const entry = (patch: Partial<AuditEntry>): AuditEntry => ({
  id: 'A-1', createdAt: '2027-01-14T09:37:00.000Z', actorId: 'U-0004', actorName: 'Rustam Q.', action: 'user.block', entityType: 'User', entityId: 'U-1059', meta: {}, ...patch,
});

describe('audit yozuvi matni (xodim kartasi «Oxirgi amallari»)', () => {
  it('yozuvni tinglash va yuklab olish urinishi — lid raqami bilan (TEL-7)', () => {
    expect(auditText(entry({ action: 'call.recording.listen', entityType: 'Call', entityId: '9011', meta: { leadId: 'L-1276' } }), t).title).toBe('Yozuv tinglandi · L-1276');
    expect(auditText(entry({ action: 'call.recording.denied', entityType: 'Call', entityId: '9011', meta: { leadId: 'L-1276' } }), t).title).toBe('Yuklab olish rad etildi · L-1276');
  });

  it('operator holati — oldin → keyin va sabab', () => {
    const text = auditText(entry({ action: 'operator.state.update', meta: { targetName: 'Shohruh Murodov', before: 'ONLINE', after: 'BREAK', reason: 'Tushlik' } }), t);
    expect(text.title).toBe('Operator holati · Shohruh M.');
    expect(text.detail).toBe(`${t('staff.ops.state.ONLINE')} → ${t('staff.ops.state.BREAK')} · Tushlik`);
  });
});
