import { describe, expect, it } from 'vitest';
import type { AdminShipment } from '../model/integrationTypes';
import {
  actCode,
  canRefresh,
  canResend,
  collectNote,
  elchiStatusText,
  elchiTarget,
  errorParts,
  orderIdFromSearch,
  queueRow,
  sinceParts,
  tabQuery,
  webhookResult,
  webhookTransition,
} from './integrationView';

const shipment = (patch: Partial<AdminShipment> = {}): AdminShipment => ({
  id: '1', salesOrderId: '50', shopId: '1', elchiMarketId: null, shipmentId: null, trackingUrl: null, status: 'PENDING',
  subtotal: 185_000, deliveryFee: 25_000, codAmount: 210_000, orderStatus: 'CONFIRMED', paymentMethod: 'cod',
  buyerName: 'Aziz', deliveryAddress: 'Chilonzor', whereDeliver: 'ADDRESS', createdAt: '2027-01-14T09:00:00Z', updatedAt: '2027-01-14T09:00:00Z',
  ...patch,
});

describe('tabQuery', () => {
  it('maps tabs to backend shipmentState and the proposed view', () => {
    expect(tabQuery('elchi')).toEqual({ state: 'created', view: 'AT_ELCHI' });
    expect(tabQuery('delivered')).toEqual({ state: 'created', view: 'DELIVERED' });
    expect(tabQuery('problem')).toEqual({ state: 'all', view: 'PROBLEM' });
    expect(tabQuery('queue')).toEqual({ state: 'missing' });
    expect(tabQuery('all')).toEqual({ state: 'all' });
  });
});

describe('orderIdFromSearch (TC2: webhook search by order number)', () => {
  it('accepts L-number and bare digits', () => {
    expect(orderIdFromSearch('L-1166')).toBe('1166');
    expect(orderIdFromSearch(' l1166 ')).toBe('1166');
    expect(orderIdFromSearch('1166')).toBe('1166');
  });
  it('rejects text, zero-leading and empty values', () => {
    expect(orderIdFromSearch('Aziz')).toBeNull();
    expect(orderIdFromSearch('0123')).toBeNull();
    expect(orderIdFromSearch('')).toBeNull();
  });
});

describe('elchiTarget (backend targetOf)', () => {
  it('maps Elchi statuses forward', () => {
    expect(elchiTarget('on the road')).toBe('IN_TRANSIT');
    expect(elchiTarget('waiting_customer')).toBe('IN_TRANSIT');
    expect(elchiTarget('sold')).toBe('DELIVERED');
    expect(elchiTarget('partly_paid')).toBe('DELIVERED');
    expect(elchiTarget('paid')).toBe('REMITTED');
    expect(elchiTarget('returned_to_market')).toBe('RETURNING');
  });
  it('cancelled before handover is CANCELLED, after — REFUSED; created/received/closed have no effect', () => {
    expect(elchiTarget('cancelled', 'PACKED')).toBe('CANCELLED');
    expect(elchiTarget('cancelled (sent)', 'IN_TRANSIT')).toBe('REFUSED');
    expect(elchiTarget('received')).toBeNull();
    expect(elchiTarget('created')).toBeNull();
    expect(elchiTarget('closed')).toBeNull();
  });
  it('shows normalized names in raw form', () => {
    expect(elchiStatusText('on_the_road')).toBe('on the road');
    expect(elchiStatusText('shipment_created')).toBe('created');
    expect(elchiStatusText(null)).toBe('—');
  });
});

describe('webhookTransition (backend detail text)', () => {
  it('reads a rejected backwards transition (TC4: status unchanged)', () => {
    expect(webhookTransition({ result: 'REJECTED', detail: 'DELIVERED → IN_TRANSIT: faqat oldinga', status: 'on_the_road' })).toEqual({ kind: 'rejected', from: 'DELIVERED', to: 'IN_TRANSIT' });
  });
  it('reads a no-effect NOOP with the current status', () => {
    expect(webhookTransition({ result: 'NOOP', detail: 'holatga ta’siri yo‘q: received (HANDED_TO_ELCHI)', status: 'received' })).toEqual({ kind: 'unchanged', at: 'HANDED_TO_ELCHI' });
    expect(webhookTransition({ result: 'NOOP', detail: null, status: 'on_the_road' })).toEqual({ kind: 'unchanged', at: null });
  });
  it('reads a multi-step applied transition and a plain one', () => {
    expect(webhookTransition({ result: 'APPLIED', detail: 'oraliq: HANDED_TO_ELCHI → IN_TRANSIT → DELIVERED', status: 'sold' })).toEqual({ kind: 'changed', from: null, to: 'DELIVERED', via: ['HANDED_TO_ELCHI', 'IN_TRANSIT'] });
    expect(webhookTransition({ result: 'APPLIED', detail: null, status: 'on_the_road', fromStatus: 'HANDED_TO_ELCHI', toStatus: 'IN_TRANSIT' })).toEqual({ kind: 'changed', from: 'HANDED_TO_ELCHI', to: 'IN_TRANSIT', via: [] });
  });
  it('maps unknown results to IGNORED', () => {
    expect(webhookResult('DUPLICATE')).toBe('DUPLICATE');
    expect(webhookResult('SOMETHING')).toBe('IGNORED');
  });
});

describe('queue rows (criterion: queued parcel shown with its error)', () => {
  it('uses the order card parcel when the list has no queue fields', () => {
    const view = queueRow(shipment(), { orderId: '50', state: 'FAILED', error: 'ELCHI_REJECTED: Manzil topilmadi', track: null, productName: null, quantity: null, regionName: null, districtName: null, act: null, lastWebhookAt: null });
    expect(view.state).toBe('failed');
    expect(errorParts(view.error)).toEqual({ code: 'ELCHI_REJECTED', text: 'Manzil topilmadi' });
  });
  it('prefers the proposed queue fields (attempts, timeout)', () => {
    const view = queueRow(shipment({ queue: { status: 'PENDING', attempts: 4, lastError: 'vaqt tugadi (15 s)', lastErrorCode: 'TIMEOUT', lastAttemptAt: null, nextAttemptAt: null } }), null);
    expect(view).toMatchObject({ state: 'queued', attempts: 4, code: 'TIMEOUT', error: 'vaqt tugadi (15 s)' });
  });
  it('unknown state while the order card is not loaded', () => {
    expect(queueRow(shipment(), null).state).toBe('unknown');
    expect(queueRow(shipment({ shipmentId: '900050' }), null).state).toBe('created');
  });
  it('resend only for a rejected request before handover; refresh only while at Elchi', () => {
    expect(canResend('failed', 'PACKED')).toBe(true);
    expect(canResend('failed', 'IN_TRANSIT')).toBe(false);
    expect(canResend('queued', 'PACKED')).toBe(false);
    expect(canRefresh({ shipmentId: '900050', orderStatus: 'IN_TRANSIT' })).toBe(true);
    expect(canRefresh({ shipmentId: '900050', orderStatus: 'RETURNING' })).toBe(false);
    expect(canRefresh({ shipmentId: null, orderStatus: 'IN_TRANSIT' })).toBe(false);
  });
  it('plain error text without a code', () => {
    expect(errorParts('Elchi javob bermadi')).toEqual({ code: null, text: 'Elchi javob bermadi' });
    expect(errorParts('  ')).toBeNull();
  });
});

describe('small helpers', () => {
  it('collect note, act code and duration', () => {
    expect(collectNote({ orderStatus: 'REFUSED', whereDeliver: 'ADDRESS' })).toBe('notCollected');
    expect(collectNote({ orderStatus: 'IN_TRANSIT', whereDeliver: 'CENTER' })).toBe('center');
    expect(actCode('42')).toBe('T-0042');
    expect(sinceParts('2027-01-14T05:05:00Z', Date.parse('2027-01-14T09:37:00Z'))).toEqual({ hours: 4, minutes: 32 });
  });
});
