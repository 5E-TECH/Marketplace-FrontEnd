import { describe, expect, it } from 'vitest';
import { readDto, readDtoPage } from './readDto';

interface Row { id: number; leadId: number | null; status: string }
interface Page { items: Row[]; total: number }

describe('readDto / readDtoPage — kutilmagan javob shakli (audit N1)', () => {
  it('to‘g‘ri sahifa — o‘zini qaytaradi', () => {
    const page = { items: [{ id: 1, leadId: null, status: 'NEW' }], total: 1 };
    expect(readDtoPage<Page>(page, ['items', 'total'], ['id', 'leadId', 'status'])).toBe(page);
  });

  it('eski qator shakli (leadId yo‘q) — tushunarli format xatosi', () => {
    const old = { items: [{ id: 1, status: 'PAID' }], total: 1 };
    expect(() => readDtoPage<Page>(old, ['items', 'total'], ['id', 'leadId', 'status'])).toThrow('Server javobi kutilgan formatda emas');
  });

  it('items massiv emas yoki obyekt yo‘q — format xatosi', () => {
    expect(() => readDtoPage<Page>({ items: null, total: 0 }, ['items', 'total'], ['id'])).toThrow('Server javobi kutilgan formatda emas');
    expect(() => readDto<Row>(null, ['id'])).toThrow('Server javobi kutilgan formatda emas');
  });
});
