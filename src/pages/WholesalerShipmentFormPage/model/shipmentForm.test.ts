import { describe, expect, it } from 'vitest';
import { buildRequest, checkForm, emptyRow, expiryWindow, formTotals, parseQuantity, productState, rowOfProduct, type FormRow } from './shipmentForm';

const row = (productId: string, quantity: string, extra: Partial<FormRow> = {}): FormRow => ({ ...emptyRow(productId), quantity, ...extra });
const today = '2027-01-14';
const approved = new Set(['501', '503', '504', '514']);
const base = { today, deliverable: (id: string) => approved.has(id), tracked: (id: string) => id === '514' };

describe('shipmentForm', () => {
  it('maps product status to picker state', () => {
    expect(productState({ status: 'ACTIVE', isBlocked: false })).toBe('approved');
    expect(productState({ status: 'OUT_OF_STOCK', isBlocked: false })).toBe('approved');
    expect(productState({ status: 'ACTIVE', isBlocked: true })).toBe('blocked');
    expect(productState({ status: 'PENDING_REVIEW', isBlocked: false })).toBe('review');
    expect(productState({ status: 'REJECTED', isBlocked: false })).toBe('rejected');
    expect(productState({ status: 'DRAFT', isBlocked: false })).toBe('draft');
    expect(productState({ status: 'ARCHIVED', isBlocked: false })).toBeNull();
  });

  it('accepts whole quantities from 1 to 1 000 000', () => {
    expect(parseQuantity(' 200 ')).toBe(200);
    expect(parseQuantity('1000000')).toBe(1_000_000);
    expect(parseQuantity('1000001')).toBeNull();
    expect(parseQuantity('0')).toBeNull();
    expect(parseQuantity('2.5')).toBeNull();
    expect(parseQuantity('')).toBeNull();
  });

  it('flags an empty form: product, quantity and arrival date (3 fields)', () => {
    const check = checkForm({ ...base, rows: [emptyRow()], expectedAt: null });
    expect(check.rows[0]).toEqual({ product: 'product', duplicateOf: null, quantity: true, expiry: null });
    expect(check.date).toBe('required');
    expect(check.count).toBe(3);
  });

  it('rejects a past date, a duplicate row and a product that is not approved', () => {
    const check = checkForm({ ...base, rows: [row('501', '200'), row('506', '40'), row('501', '10')], expectedAt: '2027-01-13' });
    expect(check.date).toBe('past');
    expect(check.rows[1].product).toBe('unavailable');
    expect(check.rows[2]).toMatchObject({ product: 'duplicate', duplicateOf: 1, quantity: false });
    expect(check.count).toBe(3);
    expect(checkForm({ ...base, rows: [row('501', '200')], expectedAt: today }).count).toBe(0);
  });

  it('requires an expiry date after arrival only for expiry-tracked categories', () => {
    expect(checkForm({ ...base, rows: [row('514', '200')], expectedAt: '2027-01-21' }).rows[0].expiry).toBe('required');
    expect(checkForm({ ...base, rows: [row('514', '200', { expiryDate: '2027-01-21' })], expectedAt: '2027-01-21' }).rows[0].expiry).toBe('past');
    expect(checkForm({ ...base, rows: [row('514', '200', { expiryDate: '2027-03-05' })], expectedAt: '2027-01-21' }).count).toBe(0);
    expect(checkForm({ ...base, rows: [row('501', '200')], expectedAt: '2027-01-21' }).rows[0].expiry).toBeNull();
  });

  it('warns when fewer than 60 days are left on arrival', () => {
    expect(expiryWindow('2027-03-05', '2027-01-21')).toEqual({ daysLeft: 43, short: true, saleFrom: '2027-03-22' });
    expect(expiryWindow('2027-03-22', '2027-01-21').short).toBe(false);
  });

  it('totals selected products and valid quantities', () => {
    expect(formTotals([emptyRow()])).toEqual({ count: 0, quantity: 0 });
    expect(formTotals([row('501', '200'), row('504', '100'), row('503', '30'), emptyRow()])).toEqual({ count: 3, quantity: 330 });
    expect(formTotals([row('501', 'x')])).toEqual({ count: 1, quantity: 0 });
  });

  it('sends batch and expiry only for tracked rows and trims the note', () => {
    const rows = [row('501', '200', { batch: 'B-1', expiryDate: '2027-06-01' }), row('514', '50', { batch: ' L-77 ', expiryDate: '2027-06-01' })];
    expect(buildRequest(rows, '2027-01-21', '  Kamaz  ', base.tracked)).toEqual({
      expectedAt: '2027-01-21',
      note: 'Kamaz',
      items: [{ productId: '501', quantity: 200 }, { productId: '514', quantity: 50, batch: 'L-77', expiryDate: '2027-06-01' }],
    });
    expect(buildRequest([row('501', '5')], '2027-01-21', ' ', base.tracked)).toEqual({ expectedAt: '2027-01-21', items: [{ productId: '501', quantity: 5 }] });
  });

  it('finds the row that already holds a product', () => {
    const rows = [row('501', '1'), row('504', '1'), emptyRow()];
    expect(rowOfProduct(rows, '504', rows[2].key)).toBe(2);
    expect(rowOfProduct(rows, '504', rows[1].key)).toBeNull();
    expect(rowOfProduct(rows, '503', rows[2].key)).toBeNull();
  });
});
