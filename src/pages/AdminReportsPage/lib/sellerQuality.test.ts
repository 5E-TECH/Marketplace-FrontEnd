import { describe, expect, it } from 'vitest';
import type { MetricsRow } from '../../../features/adminMetrics/model/metricsTypes';
import { QUALITY_MIN_LEADS, lowApprove, lowValid, sellersWithLeads } from './sellerQuality';

/** FE-22: sotuvchi sifati qizil belgisi — FE-21 «Sifat» qoidasi chegaralari (≥ 50 lid, yaroqli < 60%, tasdiq < 25%). */
const row = (leads: number, validLeadRate: number | null, approveRate: number | null) => ({ key: 'U-0107', leads, validLeadRate, approveRate }) as MetricsRow;

describe('sotuvchi sifati', () => {
  it('kamida 50 lid bo‘lsa — chegaradan past qizil', () => {
    expect(lowValid(row(64, 53, 21))).toBe(true);
    expect(lowApprove(row(64, 53, 21))).toBe(true);
    expect(lowValid(row(80, 85, 50))).toBe(false);
    expect(lowApprove(row(80, 85, 50))).toBe(false);
  });

  it('kam lid yoki foiz yo‘q — belgisiz', () => {
    expect(lowValid(row(QUALITY_MIN_LEADS - 1, 10, 5))).toBe(false);
    expect(lowApprove(row(QUALITY_MIN_LEADS - 1, 10, 5))).toBe(false);
    expect(lowValid(row(60, null, null))).toBe(false);
  });

  it('sotuvchilar soni — faqat davrda lidi borlar', () => {
    expect(sellersWithLeads([row(80, 85, 50), row(0, null, null), row(8, 88, 43)])).toBe(2);
    expect(sellersWithLeads([])).toBe(0);
  });
});
