import { describe, expect, it } from 'vitest';
import { translations, type TranslationKey } from '../../../shared/i18n/translations';
import type { ProblemOrder } from '../model/problemOrderTypes';
import { customerPlace, elchiErrorText, noteProblem, parseProblemReason, problemDetail, problemRows } from './problemOrderView';

const t = (key: TranslationKey, params: Record<string, string | number> = {}) =>
  Object.entries(params).reduce<string>((text, [name, value]) => text.replaceAll(`{${name}}`, String(value)), translations.uz[key]);

const NOW = Date.parse('2026-12-16T12:00:00+05:00');

const row = (patch: Partial<ProblemOrder> = {}): ProblemOrder => ({
  orderId: '1017', orderNumber: 'L-1017', reason: 'STALE_STATUS', status: 'DELIVERED', statusSince: '2026-12-04T07:00:00.000Z', daysInStatus: 12,
  problemSince: '2026-12-11T07:00:00.000Z', signal: { source: 'STATUS_HISTORY', at: '2026-12-04T07:00:00.000Z', note: null, leadId: null, actorId: null },
  signalCount: 1, customer: { name: 'Dilfuza', phoneMasked: '****4421', regionSoato: '1703', districtSoato: '1703202', addressLine: null },
  leadId: 'L-1017', source: 'LANDING', confirmedById: 'U-0003', createdAt: '2026-12-03T07:00:00.000Z', ...patch,
});

describe('FE-74 muammoli buyurtmalar — ko‘rinish', () => {
  it('URL dagi sabab: faqat backend biladigani, boshqasi — «Hammasi»', () => {
    expect(parseProblemReason('ADDRESS_INVALID')).toBe('ADDRESS_INVALID');
    expect(parseProblemReason('address_invalid')).toBeNull();
    expect(parseProblemReason('')).toBeNull();
    expect(parseProblemReason(null)).toBeNull();
  });

  it('«Hammasi» — qatorlar yig‘indisi (bir buyurtma bir nechta sabab bilan ikki marta)', () => {
    expect(problemRows({ STALE_STATUS: 1, ADDRESS_INVALID: 1, CUSTOMER_REASKED: 2, orders: 3 })).toBe(4);
    expect(problemRows(null)).toBeNull();
  });

  it('izoh: bo‘shliqlarsiz 3–1000 belgi (backend kabi)', () => {
    expect(noteProblem('')).toBe('short');
    expect(noteProblem('  ab  ')).toBe('short');
    expect(noteProblem(' abc ')).toBeNull();
    expect(noteProblem('a'.repeat(1000))).toBeNull();
    expect(noteProblem('a'.repeat(1001))).toBe('long');
  });

  it('Elchi xatosi kodsiz; matn bo‘lmasa — null', () => {
    expect(elchiErrorText('DISTRICT_NOT_FOUND: Tuman topilmadi: SOATO 1726266')).toBe('Tuman topilmadi: SOATO 1726266');
    expect(elchiErrorText('DISTRICT_NOT_FOUND:')).toBeNull();
    expect(elchiErrorText(null)).toBeNull();
  });

  it('mijoz joyi SOATO dan; ma’lumotnoma yo‘q — null', () => {
    const regions = [{ satoCode: '1703', name: 'Andijon viloyati', districts: [{ satoCode: '1703202', name: 'Asaka tumani' }] }];
    expect(customerPlace({ regionSoato: '1703', districtSoato: '1703202' }, regions)).toBe('Andijon viloyati, Asaka tumani');
    expect(customerPlace({ regionSoato: null, districtSoato: '1703202' }, regions)).toBe('Andijon viloyati, Asaka tumani');
    expect(customerPlace({ regionSoato: '1703', districtSoato: '1703202' }, [])).toBeNull();
  });

  it('muammo tafsiloti har sabab uchun', () => {
    expect(problemDetail(row(), t, NOW)).toBe('«Yetkazildi» holatida 12 kun');
    expect(problemDetail(row({ reason: 'ADDRESS_INVALID', signal: { source: 'OPERATOR', at: '2026-12-16T06:40:00.000Z', note: 'Mo‘ljal yo‘q', leadId: null, actorId: '22' } }), t, NOW))
      .toBe('Operator belgisi: «Mo‘ljal yo‘q»');
    expect(problemDetail(row({ reason: 'ADDRESS_INVALID', signal: { source: 'OPERATOR', at: '2026-12-16T06:40:00.000Z', note: null, leadId: null, actorId: '22' } }), t, NOW))
      .toBe('Operator manzilni noto‘g‘ri deb belgiladi');
    expect(problemDetail(row({ reason: 'ADDRESS_INVALID', signal: { source: 'ELCHI', at: '2026-12-16T06:40:00.000Z', note: 'DISTRICT_NOT_FOUND: Tuman topilmadi: SOATO 1726266', leadId: null, actorId: null } }), t, NOW))
      .toBe('Elchi posilkani yaratmadi: Tuman topilmadi: SOATO 1726266');
    expect(problemDetail(row({ reason: 'CUSTOMER_REASKED', signal: { source: 'LEAD', at: '2026-12-16T05:30:00.000Z', note: null, leadId: '9120', actorId: null } }), t, NOW))
      .toBe('Yangi ariza L-9120 · bugun, 10:30');
  });
});
