import { describe, expect, it } from 'vitest';
import type { FraudAction, FraudIncident } from '../model/fraudTypes';
import {
  conflictIncidentId,
  decisionOptions,
  defaultOption,
  displayStatus,
  hasActiveHold,
  holdCounts,
  holdsFromActions,
  isApplicable,
  ladderStep,
  needsConfirm,
  readQuality,
  streamCodeOf,
  summaryText,
} from './fraudLogic';

const NOW = Date.parse('2027-01-14T09:37:00Z');

function incident(patch: Partial<FraudIncident>): FraudIncident {
  return {
    id: '1', rule: 'QUALITY', status: 'OPEN', affiliateId: '1101', streamId: '501', leadId: null, operatorId: null,
    summary: 'Sahifa m5t8kd: yaroqli lid 53%, tasdiq 21% (64 lid)', evidence: {}, proposedAction: null, detectedBy: null,
    detectedAt: '2027-01-14T09:20:00Z', closedAt: null, closedBy: null,
    ...patch,
  };
}

function action(patch: Partial<FraudAction>): FraudAction {
  return {
    id: '1', incidentId: null, action: 'WARN', rule: 'QUALITY', targetType: 'STREAM', target: '501', affiliateId: '1101',
    reason: 'sabab', evidence: {}, actorId: '7', createdAt: '2027-01-11T11:05:00Z',
    ...patch,
  };
}

describe('firibgarlik: hodisa holati (dizayn №174, 5 ← 3)', () => {
  it('tizim ochgan — «Qaror kutilmoqda», admin ochgan — «Ko‘rib chiqilmoqda», yopilganlar o‘z holatida', () => {
    expect(displayStatus(incident({}))).toBe('AWAITING');
    expect(displayStatus(incident({ detectedBy: '7', rule: 'FAKE_CONFIRM' }))).toBe('REVIEW');
    expect(displayStatus(incident({ status: 'RESOLVED' }))).toBe('RESOLVED');
    expect(displayStatus(incident({ status: 'DISMISSED' }))).toBe('DISMISSED');
  });

  it('haq ushlangan: taklif `feeHeld`, kelmasa — oxirgi HOLD_FEE/RELEASE_FEE, ro‘yxatda — tizimning SELF_ORDER', () => {
    const self = incident({ id: '10', rule: 'SELF_ORDER', leadId: '1242' });
    expect(displayStatus(self)).toBe('FEE_HELD');
    expect(hasActiveHold({ ...self, feeHeld: false })).toBe(false);
    expect(hasActiveHold(self, [action({ incidentId: '10', action: 'RELEASE_FEE' }), action({ incidentId: '10', action: 'HOLD_FEE' })])).toBe(false);
    expect(hasActiveHold(self, [action({ incidentId: '10', action: 'HOLD_FEE' })])).toBe(true);
    expect(hasActiveHold({ ...self, status: 'RESOLVED' })).toBe(false);
  });
});

describe('firibgarlik: qaror variantlari (400 FRAUD_ACTION_NOT_APPLICABLE ga yo‘l qo‘ymaslik)', () => {
  it('Sifatsiz trafik: taklif to‘xtatish bo‘lsa — u birinchi va tanlangan', () => {
    const quality = incident({ proposedAction: 'STOP_STREAM' });
    const options = decisionOptions(quality, false, true);
    expect(options.map((option) => option.action)).toEqual(['STOP_STREAM', 'WARN', 'BLOCK_AFFILIATE']);
    expect(defaultOption(options, quality)).toBe('STOP_STREAM');
  });

  it('Spam: sotuvchiga birinchi chora — ogohlantirish', () => {
    const spam = incident({ rule: 'SPAM_IP' });
    const options = decisionOptions(spam, false, false);
    expect(options.map((option) => option.action)).toEqual(['WARN', 'STOP_STREAM', 'BLOCK_AFFILIATE']);
    expect(defaultOption(options, spam)).toBe('WARN');
  });

  it('O‘z buyurtmasi: haq ushlangan — qo‘yib yuborish bor, ushlash yo‘q; sukut — bloklash (zinaning 3-qadami)', () => {
    const self = incident({ rule: 'SELF_ORDER', leadId: '1242', streamId: '503', proposedAction: 'HOLD_FEE' });
    const held = decisionOptions(self, true, false);
    expect(held.map((option) => option.action)).toEqual(['RELEASE_FEE', 'WARN', 'BLOCK_AFFILIATE']);
    expect(defaultOption(held, self)).toBe('BLOCK_AFFILIATE');
    const free = decisionOptions(self, false, false);
    expect(free.map((option) => option.action)).toEqual(['HOLD_FEE', 'WARN', 'BLOCK_AFFILIATE']);
    expect(defaultOption(free, self)).toBe('HOLD_FEE');
  });

  it('Soxta tasdiq: faqat bonus; sotuvchisiz hodisaga sotuvchi choralari yo‘q', () => {
    const fake = incident({ rule: 'FAKE_CONFIRM', affiliateId: null, streamId: null, operatorId: '201', detectedBy: '7' });
    expect(decisionOptions(fake, false, false).map((option) => option.action)).toEqual(['REVOKE_BONUS']);
    expect(isApplicable('WARN', fake, false)).toBe(false);
    expect(isApplicable('DISMISS', fake, false)).toBe(true);
  });

  it('tasdiq oynasi faqat xavfli amalda: to‘xtatish va bloklash', () => {
    expect(needsConfirm('STOP_STREAM')).toBe(true);
    expect(needsConfirm('BLOCK_AFFILIATE')).toBe(true);
    expect(needsConfirm('WARN')).toBe(false);
    expect(needsConfirm('RELEASE_FEE')).toBe(false);
  });

  it('jazo zinasi: ogohlantirish 1, boshqa hodisadagi ushlov 2, bloklash 3', () => {
    expect(ladderStep([])).toBe(0);
    expect(ladderStep([action({ action: 'WARN' })])).toBe(1);
    expect(ladderStep([action({ action: 'HOLD_FEE', incidentId: '10', actorId: null })], '10')).toBe(0);
    expect(ladderStep([action({ action: 'HOLD_FEE', incidentId: '3', actorId: null })], '10')).toBe(2);
    expect(ladderStep([action({ action: 'BLOCK_AFFILIATE' })])).toBe(3);
    expect(ladderStep([action({ action: 'REVIEW_HOLD', actorId: null })])).toBe(0);
  });
});

describe('firibgarlik: dalil va matnlar', () => {
  it('QUALITY dalili: hisob va chegaralar', () => {
    const quality = readQuality({ leads: 64, valid: 34, invalid: 24, duplicates: 6, confirmed: 7, validRate: 53, confirmRate: 21, thresholds: { minLeads: 50, validPercent: 60, confirmPercent: 25 } });
    expect(quality).toMatchObject({ leads: 64, valid: 34, validRate: 53, confirmRate: 21 });
    expect(quality?.thresholds).toEqual({ minLeads: 50, validPercent: 60, confirmPercent: 25 });
  });

  it('sahifa kodi: taklif, xulosa, oxiri #id', () => {
    expect(streamCodeOf({ streamCode: 'b6n3xs', summary: '', streamId: '503' })).toBe('b6n3xs');
    expect(streamCodeOf({ streamCode: null, summary: 'Sahifa m5t8kd: yaroqli lid 53%', streamId: '501' })).toBe('m5t8kd');
    expect(streamCodeOf({ streamCode: null, summary: 'Bir IP dan', streamId: '504' })).toBe('#504');
  });

  it('lid raqami va 409 dagi hodisa raqami', () => {
    expect(summaryText('Lid #1242: mijoz raqami')).toBe('Lid L-1242: mijoz raqami');
    expect(conflictIncidentId('Bu qoida bo‘yicha ochiq hodisa bor (#8)')).toBe('8');
    expect(conflictIncidentId(null)).toBeNull();
  });
});

describe('ushlab turilgan haqlar: choralar tarixidan (taklif endpointi yo‘q)', () => {
  const actions = [
    action({ id: '9', action: 'BLOCK_AFFILIATE', targetType: 'AFFILIATE', target: '1932', affiliateId: '1932', createdAt: '2027-01-12T10:10:00Z' }),
    action({ id: '7', incidentId: '10', action: 'HOLD_FEE', targetType: 'LEAD', target: '1242', affiliateId: '1103', actorId: null, createdAt: '2027-01-14T05:41:00Z' }),
    action({ id: '5', incidentId: '4', action: 'HOLD_FEE', targetType: 'LEAD', target: '1187', affiliateId: '1932', createdAt: '2027-01-10T08:00:00Z' }),
    action({ id: '3', incidentId: '2', action: 'HOLD_FEE', targetType: 'LEAD', target: '1100', affiliateId: '1104', createdAt: '2027-01-09T08:00:00Z' }),
    action({ id: '4', incidentId: '2', action: 'RELEASE_FEE', targetType: 'LEAD', target: '1100', affiliateId: '1104', reason: 'Asossiz: ofis', createdAt: '2027-01-13T08:00:00Z' }),
  ];

  it('HOLD_FEE → ushlangan; keyingi RELEASE_FEE → qo‘yib yuborildi; bloklash → bekor qilindi', () => {
    const holds = holdsFromActions(actions);
    expect(holds.map((hold) => [hold.leadId, hold.status, hold.decidedVia])).toEqual([
      ['1242', 'HELD', null],
      ['1187', 'CANCELLED', 'BLOCK_AFFILIATE'],
      ['1100', 'RELEASED', 'DISMISS'],
    ]);
    expect(holds[0].amount).toBeNull();
  });

  it('KPI: ushlangan, 7 kunda qo‘yib yuborilgan, bekor qilingan, 30 kundan oshgan', () => {
    const holds = holdsFromActions(actions);
    expect(holdCounts(holds, NOW)).toMatchObject({ held: 1, heldAmount: null, releasedWeek: 1, cancelled: 1, overdue: 0 });
    expect(holdCounts(holds, Date.parse('2027-02-14T09:00:00Z')).overdue).toBe(1);
    expect(holdCounts(holds, NOW).lastCancelled).toMatchObject({ affiliateId: '1932', decidedVia: 'BLOCK_AFFILIATE' });
  });
});
