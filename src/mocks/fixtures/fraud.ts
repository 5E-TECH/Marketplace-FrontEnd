import type { FeeHold, FraudAction, FraudIncident } from '../../features/adminFraud/model/fraudTypes';
import { addDays, tashkentDate } from '../utils';

/**
 * Firibgarlik markazi namunasi (dizayn admin-firibgarlik, «Namuna sana: 14.01.2027» → bugun): 5 ochiq, 3 yopilgan
 * hodisa 7 kun ichida, choralar tarixi va ushlab turilgan haqlar. Bugungi vaqtlar hozirgidan orqaga hisoblanadi.
 */

export const NODIRA = { id: 'U-0007', name: 'Nodira K.' };

/** Sotuvchilar, operator va sahifalar (id — `/admin/users` hisoblari, FE-22 ko'rsatkichlari bilan bir xil). */
export const FRAUD_PEOPLE: Record<string, string> = {
  'U-0107': 'Diyor S.',
  'U-0104': 'Firdavs O.',
  'U-0106': 'Ilhom B.',
  'U-0101': 'Sherzod A.',
  'U-0110': 'Bobur Y.',
  'U-1062': 'Temur K.',
  'U-0003': 'Dilnoza R.',
  'U-0007': 'Nodira K.',
  'U-0008': 'Akmal S.',
};

export const FRAUD_STREAMS: Record<string, { code: string; affiliateId: string; product: string }> = {
  '501': { code: 'm5t8kd', affiliateId: 'U-0107', product: 'Elektr choynak' },
  '502': { code: 'h2q7vz', affiliateId: 'U-0104', product: 'Simsiz quloqchinlar' },
  '503': { code: 'b6n3xs', affiliateId: 'U-0106', product: 'Bolalar termos shishasi' },
  '504': { code: 'd2h6va', affiliateId: 'U-0101', product: 'Oshxona tarozisi' },
  '505': { code: 'r4k8mn', affiliateId: 'U-0110', product: 'Massaj yostig‘i' },
};

/** Hodisa ochishda tekshiriladigan lidlar: lid → sahifa. */
export const FRAUD_LEADS: Record<string, string> = { '1242': '503', '1049': '501', '1187': '505', '1255': '502', '1284': '504' };

const MINUTE = 60_000;

export interface FraudSeed {
  incidents: FraudIncident[];
  actions: FraudAction[];
  holds: FeeHold[];
}

export function fraudSeed(now = Date.now()): FraudSeed {
  const today = tashkentDate(now);
  const at = (days: number, clock: string) => new Date(`${addDays(today, days)}T${clock}:00+05:00`).toISOString();
  const ago = (minutes: number) => new Date(now - minutes * MINUTE).toISOString();

  const qualityAt = ago(17);
  const spamAt = ago(117);
  const selfAt = ago(236);
  const blacklistAt = ago(212);
  const warnAt = at(-3, '16:05');
  const blockAt = at(-2, '15:10');
  const spamOldAt = at(-4, '10:52');
  const dismissAt = at(-4, '11:20');

  const base = { leadId: null, operatorId: null, proposedAction: null, closedAt: null, closedBy: null, closedByName: null, detectedByName: null, decision: null, feeHeld: false, productName: null, operatorName: null };

  const incidents: FraudIncident[] = [
    {
      ...base, id: '12', rule: 'QUALITY', status: 'OPEN', summary: 'Sahifa m5t8kd: yaroqli lid 53%, tasdiq 21% (64 lid)',
      affiliateId: 'U-0107', affiliateName: 'Diyor S.', streamId: '501', streamCode: 'm5t8kd', productName: 'Elektr choynak',
      evidence: {
        from: warnAt, to: qualityAt, leads: 64, valid: 34, invalid: 24, duplicate: 6, confirmed: 7, rejected: 11, noContact: 6, callback: 10,
        validRate: 53, confirmRate: 21, thresholds: { minLeads: 50, validPercent: 60, confirmPercent: 25 },
      },
      proposedAction: 'STOP_STREAM', detectedBy: null, detectedAt: qualityAt,
    },
    {
      ...base, id: '11', rule: 'SPAM_IP', status: 'OPEN', summary: 'Bir IP dan 10 daqiqada 7 ta ariza',
      affiliateId: 'U-0104', affiliateName: 'Firdavs O.', streamId: '502', streamCode: 'h2q7vz', productName: 'Simsiz quloqchinlar',
      evidence: { ip: '203.0.113.47', windowMinutes: 10, leadsInWindow: 7, lastLeadId: '1255', firstAt: ago(126), lastAt: spamAt, devices: 2 },
      detectedBy: null, detectedAt: spamAt,
    },
    {
      ...base, id: '10', rule: 'SELF_ORDER', status: 'OPEN', summary: 'Lid #1242: mijoz raqami sotuvchi profilidagi raqam bilan bir xil',
      affiliateId: 'U-0106', affiliateName: 'Ilhom B.', streamId: '503', streamCode: 'b6n3xs', leadId: '1242', productName: 'Bolalar termos shishasi',
      evidence: { leadId: '1242', match: 'AFFILIATE_PHONE' }, proposedAction: 'HOLD_FEE', detectedBy: null, detectedAt: selfAt, feeHeld: true,
    },
    {
      ...base, id: '9', rule: 'FAKE_CONFIRM', status: 'OPEN',
      summary: '7 kunda Temur K. tasdiqlagan 19 posilkadan 8 tasini mijoz olmagan (42%), jamoada 30%. Yozuvlarni tinglash kerak.',
      affiliateId: null, streamId: null, operatorId: 'U-1062', operatorName: 'Temur K.',
      evidence: { note: '7 kunda Temur K. tasdiqlagan 19 posilkadan 8 tasini mijoz olmagan (42%), jamoada 30%. Yozuvlarni tinglash kerak.' },
      detectedBy: NODIRA.id, detectedByName: NODIRA.name, detectedAt: at(-1, '18:00'),
    },
    {
      ...base, id: '8', rule: 'COURIER_CASH', status: 'OPEN',
      summary: 'Elchi sverkasida L-1049 bo‘yicha 245 000 so‘m farq: kuryer naqd pulni topshirmagan.',
      affiliateId: 'U-0107', affiliateName: 'Diyor S.', streamId: '501', streamCode: 'm5t8kd', leadId: '1049', productName: 'Elektr choynak',
      evidence: { note: 'Elchi sverkasida L-1049 bo‘yicha 245 000 so‘m farq: kuryer naqd pulni topshirmagan.' },
      detectedBy: NODIRA.id, detectedByName: NODIRA.name, detectedAt: at(-1, '17:21'),
    },
    {
      ...base, id: '7', rule: 'QUALITY', status: 'RESOLVED', summary: 'Sahifa m5t8kd: yaroqli lid 55%, tasdiq 27% (51 lid)',
      affiliateId: 'U-0107', affiliateName: 'Diyor S.', streamId: '501', streamCode: 'm5t8kd', productName: 'Elektr choynak',
      evidence: {
        from: at(-10, '00:00'), to: at(-3, '15:00'), leads: 51, valid: 28, invalid: 18, duplicate: 5, confirmed: 8, rejected: 9, noContact: 5, callback: 6,
        validRate: 55, confirmRate: 29, thresholds: { minLeads: 50, validPercent: 60, confirmPercent: 25 },
      },
      proposedAction: 'WARN', detectedBy: null, detectedAt: at(-3, '15:00'), closedAt: warnAt, closedBy: NODIRA.id, closedByName: NODIRA.name,
      decision: { action: 'WARN', reason: '51 lid, yaroqli 55% (28 / 51) — chegara 60%', actorId: NODIRA.id, actorName: NODIRA.name, at: warnAt },
    },
    {
      ...base, id: '6', rule: 'MISLEADING_AD', status: 'RESOLVED', summary: 'Kreativda «100% kafolat, pulni qaytaramiz» — mahsulot kartasida bunday shart yo‘q.',
      affiliateId: 'U-0110', affiliateName: 'Bobur Y.', streamId: '505', streamCode: 'r4k8mn', leadId: '1187', productName: 'Massaj yostig‘i',
      evidence: { note: 'Kreativda «100% kafolat, pulni qaytaramiz» — mahsulot kartasida bunday shart yo‘q.' },
      detectedBy: NODIRA.id, detectedByName: NODIRA.name, detectedAt: at(-2, '14:30'), closedAt: blockAt, closedBy: NODIRA.id, closedByName: NODIRA.name,
      decision: { action: 'BLOCK_AFFILIATE', reason: 'Sabab: aldovli reklama', actorId: NODIRA.id, actorName: NODIRA.name, at: blockAt },
    },
    {
      ...base, id: '5', rule: 'SPAM_IP', status: 'DISMISSED', summary: 'Bir IP dan 10 daqiqada 6 ta ariza',
      affiliateId: 'U-0101', affiliateName: 'Sherzod A.', streamId: '504', streamCode: 'd2h6va', productName: 'Oshxona tarozisi',
      evidence: { ip: null, windowMinutes: 10, leadsInWindow: 6, lastLeadId: '1284', firstAt: at(-4, '10:41'), lastAt: at(-4, '10:50'), queued: 6, confirmed: 4 },
      detectedBy: null, detectedAt: spamOldAt, closedAt: dismissAt, closedBy: NODIRA.id, closedByName: NODIRA.name,
      decision: { action: 'DISMISS', reason: 'Ofis Wi-Fi: 6 ariza, 4 tasi tasdiqlandi — mijozlar haqiqiy', actorId: NODIRA.id, actorName: NODIRA.name, at: dismissAt },
    },
  ];

  const action = (value: Omit<FraudAction, 'affiliateName' | 'streamCode' | 'actorName'> & Partial<FraudAction>): FraudAction => ({
    affiliateName: value.affiliateId ? FRAUD_PEOPLE[value.affiliateId] ?? null : null,
    actorName: value.actorId ? FRAUD_PEOPLE[value.actorId] ?? null : null,
    ...value,
  });

  // Eng yangisi birinchi (backend `id DESC`).
  const actions: FraudAction[] = [
    action({ id: '9', incidentId: '11', action: 'REVIEW_HOLD', rule: 'SPAM_IP', targetType: 'IP', target: '203.0.113.47', affiliateId: 'U-0104', streamCode: 'h2q7vz', reason: 'Bir IP dan 10 daqiqada 7 ta ariza (chegara — 5 tadan ortiq)', evidence: { leads: 7 }, actorId: null, createdAt: spamAt }),
    action({ id: '8', incidentId: null, action: 'BLACKLIST', rule: 'BLACKLIST', targetType: 'PHONE', target: '****4567', targetName: 'Gulchehra', affiliateId: null, reason: '2-marta posilkani olmadi: L-0947 (12.01), L-1092 (14.01)', evidence: {}, actorId: null, createdAt: blacklistAt }),
    action({ id: '7', incidentId: '10', action: 'HOLD_FEE', rule: null, targetType: 'LEAD', target: '1242', affiliateId: 'U-0106', streamCode: 'b6n3xs', reason: 'Mijoz raqami sotuvchi profilidagi raqam bilan bir xil; haq tekshiruvgacha ushlanadi', evidence: {}, actorId: null, createdAt: selfAt }),
    action({ id: '6', incidentId: '6', action: 'BLOCK_AFFILIATE', rule: 'MISLEADING_AD', targetType: 'AFFILIATE', target: 'U-0110', affiliateId: 'U-0110', reason: 'Sabab: aldovli reklama', evidence: { streamsStopped: 1, cancelledLeadIds: ['1187'] }, actorId: NODIRA.id, createdAt: blockAt }),
    action({ id: '4', incidentId: '7', action: 'WARN', rule: 'QUALITY', targetType: 'STREAM', target: '501', affiliateId: 'U-0107', streamCode: 'm5t8kd', reason: '51 lid, yaroqli 55% (28 / 51) — chegara 60%', evidence: { leads: 51, validRate: 55 }, actorId: NODIRA.id, createdAt: warnAt }),
    action({ id: '3', incidentId: '5', action: 'DISMISS', rule: 'SPAM_IP', targetType: 'STREAM', target: '504', affiliateId: 'U-0101', streamCode: 'd2h6va', reason: 'Ofis Wi-Fi: 6 ariza, 4 tasi tasdiqlandi — mijozlar haqiqiy', evidence: {}, actorId: NODIRA.id, createdAt: dismissAt }),
    action({ id: '2', incidentId: '5', action: 'REVIEW_HOLD', rule: 'SPAM_IP', targetType: 'IP', target: '198.51.100.12', affiliateId: 'U-0101', streamCode: 'd2h6va', reason: 'Bir IP dan 10 daqiqada 6 ta ariza (chegara — 5 tadan ortiq)', evidence: { leads: 6 }, actorId: null, createdAt: spamOldAt }),
  ];

  const holds: FeeHold[] = [
    {
      leadId: '1242', affiliateId: 'U-0106', affiliateName: 'Ilhom B.', streamId: '503', streamCode: 'b6n3xs', productName: 'Bolalar termos shishasi',
      rule: 'SELF_ORDER', incidentId: '10', status: 'HELD', reason: 'L-1242 da mijoz raqami sotuvchi profilidagi raqam bilan bir xil.',
      heldAt: selfAt, heldBy: null, heldByName: null, decidedAt: null, decidedBy: null, decidedByName: null, decidedVia: null, decisionReason: null,
      amount: null, delivered: false,
    },
    {
      leadId: '1187', affiliateId: 'U-0110', affiliateName: 'Bobur Y.', streamId: null, streamCode: null, productName: 'Massaj yostig‘i',
      rule: 'MISLEADING_AD', incidentId: '6', status: 'CANCELLED', reason: 'Kreativda «100% kafolat» va’dasi — haq tekshiruvgacha ushlanadi.',
      heldAt: blockAt, heldBy: NODIRA.id, heldByName: NODIRA.name, decidedAt: blockAt, decidedBy: NODIRA.id, decidedByName: NODIRA.name,
      decidedVia: 'BLOCK_AFFILIATE', decisionReason: 'Sabab: aldovli reklama', amount: 58_000, delivered: true,
    },
  ];

  return { incidents, actions, holds };
}
