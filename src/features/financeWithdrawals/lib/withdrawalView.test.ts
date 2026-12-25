import { describe, expect, it } from 'vitest';
import type { SellerEntry } from '../../selfEmployedReview/model/selfEmployedTypes';
import type { Withdrawal } from '../model/withdrawalTypes';
import { dayClock, firstSentence, fullDayClock } from './withdrawalText';
import {
  approveBlock,
  bulkEligible,
  cardLabel,
  cardSystemOf,
  countByStatus,
  isOverdue,
  matchesFilters,
  median,
  money,
  payMedian,
  paidBlock,
  periodLabel,
  periodRange,
  periodShort,
  recentEvents,
  rowState,
  sameDayOthers,
  sellerFullName,
  sellerState,
  sortRows,
  splitDuration,
  staffName,
} from './withdrawalView';

const NBSP = ' ';
const NOW = Date.parse('2027-01-14T09:37:00Z');
const HOUR = 3_600_000;

const item = (patch: Partial<Withdrawal> = {}): Withdrawal => ({
  id: '1', ownerType: 'AFFILIATE', affiliateId: 'U-0101', amount: 1_000_000, taxAmount: 10_000, taxPercent: 1, netAmount: 990_000, status: 'REQUESTED',
  payeeName: null, payeeTin: null, requestedBy: null, comment: null,
  requiredApprovals: 1, approvals: [], rejectReason: null, createdAt: '2027-01-14T05:00:00Z', paidAt: null, paidBy: null,
  payoutMode: null, cardMask: null, payoutSentAt: null, failReason: null, failedAt: null, autoPayout: false, payoutConflict: null,
  rejectedAt: null, rejectedBy: null,
  ...patch,
});

const approval = (by: string, at = '2027-01-14T06:00:00Z') => ({ approvedBy: by, approvedAt: at });
const ok = { meId: 'U-0006', seller: 'VERIFIED' as const, available: 6_175_000 };

describe('rowState', () => {
  it('ikki tasdiqli so‘rov birinchi tasdiqdan keyin «Ikkinchi tasdiq kutilmoqda»', () => {
    const two = item({ amount: 6_000_000, requiredApprovals: 2 });
    expect(rowState(two)).toBe('requested');
    expect(rowState({ ...two, approvals: [approval('U-0006')] })).toBe('second');
  });

  it('qolgan holatlar o‘z nomida', () => {
    expect(rowState(item({ status: 'APPROVED', approvals: [approval('U-0006')] }))).toBe('approved');
    expect(rowState(item({ status: 'PAYING' }))).toBe('paying');
    expect(rowState(item({ status: 'PAID' }))).toBe('paid');
    expect(rowState(item({ status: 'REJECTED' }))).toBe('rejected');
    expect(rowState(item({ status: 'FAILED' }))).toBe('failed');
  });
});

describe('approveBlock', () => {
  it('tekshiruvdan o‘tgan so‘rovni tasdiqlash mumkin', () => {
    expect(approveBlock(item(), ok)).toBeNull();
  });

  it('birinchi tasdiqni bergan xodim ikkinchisini bera olmaydi (backend 409)', () => {
    const second = item({ amount: 6_000_000, requiredApprovals: 2, approvals: [approval('U-0006')] });
    expect(approveBlock(second, ok)).toBe('mine');
    expect(approveBlock(second, { ...ok, meId: 'U-0008' })).toBeNull();
  });

  it('JShShIR tasdiqlanmagan yoki kiritilmagan sotuvchi — tasdiq yopiq', () => {
    expect(approveBlock(item(), { ...ok, seller: 'PENDING' })).toBe('selfEmployed');
    expect(approveBlock(item(), { ...ok, seller: 'NONE' })).toBe('selfEmployed');
    // Maqom hali noma'lum — to'siq qo'yilmaydi, backend o'zi tekshiradi.
    expect(approveBlock(item(), { ...ok, seller: null })).toBeNull();
  });

  it('balans yetmasa yopiq, balans noma‘lum bo‘lsa — ochiq', () => {
    expect(approveBlock(item(), { ...ok, available: 999_999 })).toBe('balance');
    expect(approveBlock(item(), { ...ok, available: null })).toBeNull();
  });

  it('tasdiq kutmayotgan so‘rov — holat', () => {
    expect(approveBlock(item({ status: 'APPROVED' }), ok)).toBe('status');
  });
});

describe('paidBlock', () => {
  const approved = item({ status: 'APPROVED', approvals: [approval('U-0006')] });

  it('tasdiqlangan, qo‘lda, belgili sotuvchi — «To‘landi» ochiq', () => {
    expect(paidBlock(approved, ok)).toBeNull();
  });

  it('belgisiz sotuvchiga «To‘landi» qo‘yib bo‘lmaydi', () => {
    expect(paidBlock(approved, { ...ok, seller: 'NONE' })).toBe('selfEmployed');
    expect(paidBlock(approved, { ...ok, seller: 'REVOKED' })).toBe('selfEmployed');
  });

  it('holat, avtomatik to‘lov, tasdiqlar yetmasligi va balans', () => {
    expect(paidBlock(item(), ok)).toBe('status');
    expect(paidBlock({ ...approved, autoPayout: true }, ok)).toBe('auto');
    expect(paidBlock({ ...approved, requiredApprovals: 2 }, ok)).toBe('approvals');
    expect(paidBlock(approved, { ...ok, available: 10 })).toBe('balance');
  });
});

describe('bulkEligible', () => {
  it('faqat bitta tasdiqli, tasdiqsiz va tekshiruvdan o‘tgan so‘rov', () => {
    expect(bulkEligible(item(), ok)).toBe(true);
    expect(bulkEligible(item({ amount: 6_000_000, requiredApprovals: 2 }), ok)).toBe(false);
    expect(bulkEligible(item(), { ...ok, seller: 'PENDING' })).toBe(false);
    expect(bulkEligible(item({ status: 'APPROVED' }), ok)).toBe(false);
  });
});

describe('muddat va tartib', () => {
  it('ochiq so‘rov 24 soatdan keyin muddati o‘tgan; yopilgani — yo‘q', () => {
    const old = item({ createdAt: new Date(NOW - 25 * HOUR).toISOString() });
    expect(isOverdue(old, NOW)).toBe(true);
    expect(isOverdue({ ...old, status: 'PAID' }, NOW)).toBe(false);
    expect(isOverdue(item(), NOW)).toBe(false);
  });

  it('muddati o‘tganlar tepada (eskisi birinchi), qolgani o‘z tartibida', () => {
    const fresh = item({ id: 'a' });
    const late1 = item({ id: 'b', createdAt: new Date(NOW - 26 * HOUR).toISOString() });
    const late2 = item({ id: 'c', createdAt: new Date(NOW - 30 * HOUR).toISOString() });
    const other = item({ id: 'd', status: 'PAID' });
    expect(sortRows([fresh, late1, other, late2], NOW).map((row) => row.id)).toEqual(['c', 'b', 'a', 'd']);
  });

  it('splitDuration daqiqani pastga yaxlitlaydi', () => {
    expect(splitDuration(19 * HOUR + 3 * 60_000 + 59_000)).toEqual({ hours: 19, minutes: 3 });
    expect(splitDuration(-35 * 60_000)).toEqual({ hours: 0, minutes: 35 });
  });
});

describe('median', () => {
  it('toq, juft va bo‘sh ro‘yxat', () => {
    expect(median([5, 1, 3])).toBe(3);
    expect(median([1, 2, 3, 4])).toBe(3);
    expect(median([])).toBeNull();
  });

  it('payMedian — faqat to‘langanlar, so‘rovdan «To‘landi» gacha', () => {
    const rows = [
      item({ status: 'PAID', createdAt: '2027-01-14T00:00:00Z', paidAt: '2027-01-14T02:00:00Z' }),
      item({ status: 'PAID', createdAt: '2027-01-14T00:00:00Z', paidAt: '2027-01-14T04:00:00Z' }),
      item({ status: 'APPROVED', paidAt: '2027-01-14T09:00:00Z' }),
    ];
    expect(payMedian(rows)).toBe(3 * HOUR);
    expect(payMedian([item()])).toBeNull();
  });
});

describe('karta', () => {
  it('Uzcard va Humo raqam boshidan, taklif `cardSystem` ustun', () => {
    expect(cardSystemOf(item({ cardMask: '8600 **** **** 1459' }))).toBe('UZCARD');
    expect(cardSystemOf(item({ affiliateCardMask: '9860 12** **** 0071' }))).toBe('HUMO');
    expect(cardSystemOf(item({ cardMask: '4444 **** **** 0001', cardSystem: 'HUMO' }))).toBe('HUMO');
    expect(cardSystemOf(item())).toBeNull();
  });

  it('cardLabel', () => {
    expect(cardLabel(item({ cardMask: '8600 **** **** 1459' }))).toBe('Uzcard ···· 1459');
    expect(cardLabel(item({ cardMask: '4444 **** **** 0001' }))).toBe('···· 0001');
    expect(cardLabel(item())).toBeNull();
  });
});

describe('sotuvchi', () => {
  const directory = new Map<string, SellerEntry>([
    ['U-0101', { applicationId: '7', fullName: 'Sherzod Aliyev', status: 'VERIFIED' }],
    ['U-0102', { applicationId: '8', fullName: 'Dilnoza Karimova', status: 'SUPERSEDED' }],
  ]);

  it('maqom: taklif maydoni → ariza → ro‘yxatda yo‘q bo‘lsa «NONE», ro‘yxat yuklanmagan — null', () => {
    expect(sellerState(item({ selfEmployedStatus: 'REVOKED' }), directory)).toBe('REVOKED');
    expect(sellerState(item(), directory)).toBe('VERIFIED');
    expect(sellerState(item({ affiliateId: 'U-0102' }), directory)).toBe('PENDING');
    expect(sellerState(item({ affiliateId: 'U-0999' }), directory)).toBe('NONE');
    expect(sellerState(item(), null)).toBeNull();
  });

  it('ism: taklif maydoni → arizadagi F.I.Sh. → null', () => {
    expect(sellerFullName(item({ affiliateName: 'Sherzod A.' }), directory)).toBe('Sherzod A.');
    expect(sellerFullName(item(), directory)).toBe('Sherzod Aliyev');
    expect(sellerFullName(item({ affiliateId: 'U-0999' }), directory)).toBeNull();
  });

  it('staffName: o‘zim — profil ismi, boshqasi — taklif ismi, noma‘lum — null', () => {
    const me = { id: 'U-0006', name: 'Kamola Nurmatova' };
    expect(staffName('U-0006', null, me)).toBe('Kamola N.');
    expect(staffName('U-0008', 'Bobur Toshmatov', me)).toBe('Bobur T.');
    expect(staffName('U-0008', null, me)).toBeNull();
  });

  it('kuniga 1 ta: shu sotuvchining shu kundagi rad etilmagan boshqa so‘rovlari', () => {
    const main = item({ id: 'a' });
    const rows = [main, item({ id: 'b' }), item({ id: 'c', status: 'REJECTED' }), item({ id: 'd', createdAt: '2027-01-12T05:00:00Z' }), item({ id: 'e', affiliateId: 'U-0102' })];
    expect(sameDayOthers(main, rows).map((row) => row.id)).toEqual(['b']);
  });
});

describe('filtr va davr', () => {
  it('davr — bugun bilan 7 kun (Toshkent), «Hammasi» — null', () => {
    const range = periodRange('7', NOW);
    expect(range).toEqual({ from: '2027-01-08', to: '2027-01-14' });
    expect(periodLabel(range!)).toBe('08.01–14.01.2027');
    expect(periodLabel({ from: '2026-12-28', to: '2027-01-03' })).toBe('28.12.2026–03.01.2027');
    expect(periodShort(range!)).toBe('08.01–14.01');
    expect(periodRange('all', NOW)).toBeNull();
  });

  it('brauzerdagi qidiruv: ism, karta raqami, sotuvchi ID si; davr — so‘rov kuni', () => {
    const row = item({ cardMask: '8600 **** **** 1459' });
    expect(matchesFilters(row, { search: 'sherzod' }, 'Sherzod Aliyev')).toBe(true);
    expect(matchesFilters(row, { search: '1459' }, null)).toBe(true);
    expect(matchesFilters(row, { search: 'u-0101' }, null)).toBe(true);
    expect(matchesFilters(row, { search: 'U-0102' }, null)).toBe(false);
    expect(matchesFilters(row, { search: 'dilnoza' }, 'Sherzod Aliyev')).toBe(false);
    expect(matchesFilters(row, { from: '2027-01-14', to: '2027-01-14' }, null)).toBe(true);
    expect(matchesFilters(row, { from: '2027-01-15' }, null)).toBe(false);
  });

  it('countByStatus', () => {
    const counts = countByStatus([item(), item({ status: 'PAID' }), item({ status: 'PAID' })]);
    expect(counts).toMatchObject({ ALL: 3, REQUESTED: 1, PAID: 2, FAILED: 0 });
  });
});

describe('recentEvents', () => {
  it('birinchi tasdiq, to‘lov, rad — yangisi birinchi', () => {
    const two = item({
      id: '105', amount: 6_000_000, requiredApprovals: 2, status: 'APPROVED',
      approvals: [approval('U-0006', '2027-01-14T06:00:00Z'), approval('U-0008', '2027-01-14T07:00:00Z')],
    });
    const paid = item({ id: '106', status: 'PAID', approvals: [approval('U-0006', '2027-01-14T05:30:00Z')], paidAt: '2027-01-14T08:00:00Z', paidBy: 'U-0006' });
    const rejected = item({ id: '103', status: 'REJECTED', rejectReason: 'JShShIR tasdiqlanmagan', rejectedAt: '2027-01-14T09:00:00Z' });
    const events = recentEvents([two, paid, rejected]);
    expect(events.map((event) => `${event.item.id}:${event.kind}`)).toEqual(['103:rejected', '106:paid', '105:approved', '105:firstApproval', '106:approved']);
  });

  it('`rejectedAt` bo‘sh bo‘lsa rad yozuvi yo‘q', () => {
    expect(recentEvents([item({ status: 'REJECTED' })])).toEqual([]);
  });
});

describe('matn', () => {
  it('pul — bo‘shliq NBSP, manfiy — U+2212', () => {
    expect(money(185_000)).toBe(`185${NBSP}000`);
    expect(money(-3_900)).toBe(`−3${NBSP}900`);
  });

  it('vaqt Toshkentda', () => {
    expect(dayClock('2027-01-14T08:52:00Z')).toBe('14.01, 13:52');
    expect(fullDayClock('2027-01-14T04:40:00Z')).toBe('14.01.2027, 09:40');
    expect(dayClock('yo‘q')).toBe('—');
  });

  it('rad sababining birinchi gapi', () => {
    expect(firstSentence('JShShIR tasdiqlanmagan. Sotuvchi ariza yuborsin.')).toBe('JShShIR tasdiqlanmagan');
    expect(firstSentence('Karta bloklangan')).toBe('Karta bloklangan');
    expect(firstSentence(null)).toBe('');
  });
});
