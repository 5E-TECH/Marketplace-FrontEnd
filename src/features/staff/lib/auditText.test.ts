import { describe, expect, it } from 'vitest';
import type { TranslationKey } from '../../../shared/i18n/translations';
import { operatorPhoneTranslations } from '../../../shared/i18n/operatorPhoneTranslations';
import { remoteWorkTranslations } from '../../../shared/i18n/remoteWorkTranslations';
import { staffTranslations } from '../../../shared/i18n/staffTranslations';
import type { AuditEntry } from '../model/staffTypes';
import { auditText } from './auditText';

const t = (key: TranslationKey, params: Record<string, string | number> = {}) => Object.entries(params)
  .reduce((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), ({ ...staffTranslations.uz, ...operatorPhoneTranslations.uz, ...remoteWorkTranslations.uz } as Record<string, string>)[key] ?? key);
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

  it('operator telefoni (FE-105) — oldingi → yangi raqam; olib tashlanganda oldingi raqam', () => {
    const set = auditText(entry({ action: 'operator.phone.set', entityType: 'Operator', entityId: 'U-1055', meta: { before: { kind: 'EXTENSION', value: '201' }, after: { kind: 'MOBILE', value: '+998901234567' } } }), t);
    expect(set).toEqual({ title: 'Operator telefoni · U-1055', detail: '201 → +998901234567' });
    expect(auditText(entry({ action: 'operator.phone.set', entityType: 'Operator', meta: { before: null, after: { kind: 'EXTENSION', value: '201' } } }), t).detail).toBe('201');
    expect(auditText(entry({ action: 'operator.phone.delete', entityType: 'Operator', meta: { before: { kind: 'EXTENSION', value: '201' } } }), t).detail).toBe('201');
  });

  it('masofadan ishlash (FE-50): yoqildi, o‘chirildi (rejim va izoh), telefonda yopildi (lid)', () => {
    expect(auditText(entry({ action: 'user.remote_work.grant', entityId: 'U-1055', meta: { before: { allowed: false }, after: { allowed: true } } }), t))
      .toEqual({ title: 'Masofadan ishlash: o‘chiq → yoqilgan · U-1055', detail: '' });
    expect(auditText(entry({ action: 'user.remote_work.revoke', entityId: 'U-1051', meta: { before: { allowed: true }, after: { allowed: false }, mode: 'AFTER_CALL' } }), t))
      .toEqual({ title: 'Masofadan ishlash: yoqilgan → o‘chiq · U-1051', detail: '«Suhbatdan keyin»; izoh yo‘q' });
    expect(auditText(entry({ action: 'user.remote_work.revoke', meta: { mode: 'NOW', comment: 'Ofisga qaytdi' } }), t).detail).toBe('«Hozir»; Ofisga qaytdi');
    expect(auditText(entry({ action: 'user.remote_work.close', actorName: 'Tizim', meta: { mode: 'AFTER_CALL', leadId: '1284' } }), t))
      .toEqual({ title: 'Telefondagi ish joyi yopildi · U-1059', detail: 'L-1284 natijasi saqlangach' });
    expect(auditText(entry({ action: 'user.remote_work.close', meta: { mode: 'NOW', leadId: null } }), t).detail).toBe('ochiq lid yo‘q edi');
  });
});
