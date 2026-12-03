import { describe, expect, it } from 'vitest';
import { RETURNABLE } from './orderStatus';
import { orderNumber } from './orderView';

describe('orderNumber', () => {
  it('backend buyurtma ID si — «L-<buyurtma ID>» (SMS, yorliq va akt bilan bir xil), lid raqami emas', () => {
    expect(orderNumber({ id: '8', leadId: '47' })).toBe('L-8');
  });

  it('mock ID lari tayyor ko‘rinishda — lid raqami bilan', () => {
    expect(orderNumber({ id: 'O-1183', leadId: 'L-1183' })).toBe('L-1183');
    expect(orderNumber({ id: 'O-1183', leadId: null })).toBe('O-1183');
  });
});

describe('RETURNABLE', () => {
  it('backend `LEAD_RETURNABLE` bilan bir xil: «Yetkazildi» va «Pul o‘tkazildi»', () => {
    expect(RETURNABLE).toEqual(['DELIVERED', 'REMITTED']);
  });
});
