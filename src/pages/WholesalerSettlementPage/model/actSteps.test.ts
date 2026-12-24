import { describe, expect, it } from 'vitest';
import type { CabinetSettlementAct } from '../../../features/wholesalerCabinet/model/cabinetTypes';
import { actSteps } from './actSteps';

const t = (key: string, params?: Record<string, string | number>) => (params ? `${key}:${Object.values(params).join(',')}` : key);

function act(patch: Partial<CabinetSettlementAct['settlement']> = {}, response: Partial<Omit<CabinetSettlementAct, 'settlement'>> = {}): CabinetSettlementAct {
  return {
    settlement: {
      id: '1', number: 'AS-0001', wholesalerId: '7', periodStart: '2027-01-04', periodEnd: '2027-01-10', returnWindowDays: 10, status: 'READY',
      totalAmount: 400_000, storageAmount: 0, storage: [], earlyPaymentAmount: 0, earlyPayments: [], payoutAmount: 400_000, exportedTotal: null,
      debtDeducted: 0, carriedDebt: 0, exportedAt: null, itemsCount: 0, items: [], createdAt: '2027-01-11T04:00:00.000Z', paidAt: null, paidBy: null, ...patch,
    },
    acceptedAt: null, acceptedBy: null, acceptedAmount: null, disputes: [], ...response,
  };
}

const states = (value: CabinetSettlementAct) => actSteps(t, value).map((step) => step.state);

describe('actSteps — «Akt yo‘li»', () => {
  it('tayyor akt: javob kutilmoqda — hozir', () => {
    expect(states(act())).toEqual(['done', 'current', 'todo', 'todo']);
    expect(actSteps(t, act())[0].sub).toBe('11.01.2027, 09:00');
  });

  it('qabul qilingan: bank fayli — hozir', () => {
    const steps = actSteps(t, act({}, { acceptedAt: '2027-01-12T05:00:00.000Z', acceptedAmount: 400_000 }));
    expect(steps.map((step) => step.state)).toEqual(['done', 'done', 'current', 'todo']);
    expect(steps[1].title).toBe('wp.card.step.responseAccepted');
  });

  it('ochiq e’tiroz: javob bosqichi «E’tiroz», bank fayli kutadi', () => {
    const dispute = { id: '1', settlementId: '1', settlementNumber: 'AS-0001', wholesalerId: '7', comment: 'Nega 0?', createdBy: 'U-2', createdAt: '2027-01-12T05:00:00.000Z', status: 'OPEN' as const, answer: null, answeredBy: null, answeredAt: null };
    const steps = actSteps(t, act({}, { disputes: [dispute] }));
    expect(steps[1]).toMatchObject({ title: 'wp.card.step.responseDisputed', state: 'current' });
  });

  it('to‘langan: javobsiz ham yopiladi — o‘tkazma qabulni kutmaydi', () => {
    const value = act({ status: 'PAID', exportedAt: '2027-01-18T04:00:00.000Z', exportedTotal: 400_000, paidAt: '2027-01-20T07:00:00.000Z' });
    expect(states(value)).toEqual(['done', 'todo', 'done', 'done']);
    expect(actSteps(t, value)[1].sub).toBe('wp.card.step.notRequired');
  });

  it('qarzga ushlangan va bekor (VOID): o‘tkazma yo‘q', () => {
    expect(states(act({ status: 'NETTED' }))).toEqual(['done', 'cancelled', 'done', 'cancelled']);
    expect(states(act({ status: 'VOID' }))).toEqual(['done', 'cancelled', 'cancelled', 'cancelled']);
  });
});
