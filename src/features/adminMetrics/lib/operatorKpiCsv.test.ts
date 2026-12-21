import { describe, expect, it } from 'vitest';
import type { MetricsRow } from '../model/metricsTypes';
import { csvCell, OPERATOR_KPI_COLUMNS, operatorKpiCsv, operatorKpiFileName } from './operatorKpiCsv';

/**
 * FE-54: nazoratchi KPI fayli backend BE-79 operatorlar eksporti bilan bir xil formatda (`metrics-report.ts`
 * `operatorKpiTable` + `report-file.ts` `reportCsv`). Kutilgan satrlar real backenddan (b0e9ab7) olingan fayldan.
 */
const row = (key: string, values: Partial<MetricsRow>): MetricsRow => ({
  key, clicks: null, leads: null, invalid: null, duplicates: null, validLeads: null, noContact: null, attempts: 0, worked: 0,
  confirmed: 0, delivered: 0, refused: 0, validLeadRate: null, approveRate: null, saleRate: null, lostLeadRate: null,
  firstCallMedianMinutes: null, averageCheck: null, affiliateIncome: null, epc: null, ...values,
});

/** Real backend: `GET /admin/metrics/operators/export?from=2026-12-15&to=2026-12-21` (bo'sh davr) — sarlavha va jami. */
const BACKEND_HEADER = 'Operator ID si;Operator;Urinishlar;Ishlagan yaroqli lidlar;Tasdiqlangan;Sotuv (mijoz oldi);Rad etilgan;Tasdiq, %;Sotilish, %;Birinchi qo‘ng‘iroq (median), daq;Upsell, %;Upsell bonusi, so‘m;Upsell bonusi, dona';
const BACKEND_EMPTY_TOTAL = 'Jami;;0;0;0;0;0;;;;;0;0';

describe('operatorKpiCsv (BE-79 formati)', () => {
  it('sarlavha, BOM, «;» va CRLF — real backend fayli bilan bayt-ba-bayt (upsell ma’lumoti bor, bo‘sh davr)', () => {
    const { csv, fileName } = operatorKpiCsv({ from: '2026-12-15', to: '2026-12-21', rows: [], totals: row('TOTAL', {}), upsell: new Map() });
    expect(csv).toBe(`\uFEFF${BACKEND_HEADER}\r\n${BACKEND_EMPTY_TOTAL}\r\n`);
    expect(fileName).toBe('operatorlar-kpi_2026-12-15_2026-12-21.csv');
    expect(OPERATOR_KPI_COLUMNS.join(';')).toBe(BACKEND_HEADER);
  });

  it('qator: ID, to‘liq ism, 8 ko‘rsatkich tartibda; kasr — vergul; null — bo‘sh; upsell — backend qoidasi', () => {
    const rows = [
      row('22', { name: 'Dilnoza Rahimova', attempts: 115, worked: 70, confirmed: 41, delivered: 8, refused: 0, approveRate: 59, saleRate: 100, firstCallMedianMinutes: 0 }),
      row('29', { name: null, attempts: 3, worked: 2, confirmed: 0, approveRate: 0, firstCallMedianMinutes: 4.5 }),
    ];
    const totals = row('TOTAL', { attempts: 118, worked: 72, confirmed: 41, delivered: 8, refused: 0, approveRate: 57, saleRate: 100, firstCallMedianMinutes: 1 });
    const upsell = new Map([['22', { upsellRate: 12, upsellBonus: 30_000, upsellBonusCount: 3 }], ['29', { upsellRate: null, upsellBonus: 0, upsellBonusCount: 0 }]]);
    const lines = operatorKpiCsv({ from: '2026-11-22', to: '2026-12-21', rows, totals, upsell }).csv.slice(1).split('\r\n');
    expect(lines).toEqual([
      BACKEND_HEADER,
      '22;Dilnoza Rahimova;115;70;41;8;0;59;100;0;12;30000;3',
      // ism topilmasa — `#ID` (backend `nameOf`); median kasr — «4,5»; sotilish maxraji 0 — bo‘sh.
      '29;#29;3;2;0;0;0;0;;4,5;;0;0',
      'Jami;;118;72;41;8;0;57;100;1;;30000;3',
      '',
    ]);
  });

  it('nazoratchi: upsell ma’lumoti yo‘q — upsell kataklari va jamidagi yig‘indilar bo‘sh (taxminiy nol yozilmaydi)', () => {
    const rows = [row('U-1062', { name: 'Temur Komilov', attempts: 31, worked: 17, confirmed: 8, approveRate: 47, firstCallMedianMinutes: 4 })];
    const totals = row('TOTAL', { attempts: 31, worked: 17, confirmed: 8, approveRate: 47, firstCallMedianMinutes: 4 });
    const lines = operatorKpiCsv({ from: '2027-01-14', to: '2027-01-14', rows, totals, upsell: null }).csv.slice(1).split('\r\n');
    expect(lines.slice(1, 3)).toEqual(['U-1062;Temur Komilov;31;17;8;0;0;47;;4;;;', 'Jami;;31;17;8;0;0;47;;4;;;']);
    expect(lines[1]?.split(';')).toHaveLength(OPERATOR_KPI_COLUMNS.length);
  });

  it('matn katagi formula bo‘lib ochilmaydi, «;» va qo‘shtirnoq — qo‘shtirnoqda (backend csvCell)', () => {
    expect(csvCell('=SUM(A1)')).toBe("'=SUM(A1)");
    expect(csvCell('Ali; "Vali"')).toBe('"Ali; ""Vali"""');
    expect(csvCell('Ali, -1')).toBe("Ali, '-1");
    expect(csvCell('\tTab')).toBe("'\tTab");
    expect(csvCell('Tasdiq, %')).toBe('Tasdiq, %');
    const { csv } = operatorKpiCsv({ from: '2027-01-14', to: '2027-01-14', rows: [row('5', { name: '+Hacker' })], totals: row('TOTAL', {}), upsell: null });
    expect(csv.split('\r\n')[1]?.startsWith("5;'+Hacker;")).toBe(true);
  });

  it('fayl nomi — backend `Content-Disposition` bilan bir xil', () => {
    expect(operatorKpiFileName('2027-01-08', '2027-01-14')).toBe('operatorlar-kpi_2027-01-08_2027-01-14.csv');
  });
});
