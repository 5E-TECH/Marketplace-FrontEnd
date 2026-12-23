import { describe, expect, it } from 'vitest';
import { roleMenuKeys } from '../lib/roleMenu';
import { MENU_PLAN, menuStats } from './menuPlan';
import { SUPERVISOR_WORKSPACE } from '../../../shared/config/features';
import { grantOf, MATRIX_ROLES, PERMISSIONS, rolePermissions } from './permissions';

describe('rol menyusi rejasi (karkas-E §2) va ruxsatlar (admin-rollar)', () => {
  it('M1 bandlari marshrut manifestidagi menyu bilan bir xil va bir tartibda — rol berilsa xodim aynan shuni ko‘radi', () => {
    for (const role of MATRIX_ROLES) {
      expect(MENU_PLAN[role].filter((item) => item.stage === 'M1').map((item) => item.label), role).toEqual(roleMenuKeys(role));
    }
  });

  it('«Sakkiz rol» jadvalidagi menyu sonlari dizayn bilan bir xil', () => {
    const stats = Object.fromEntries(MATRIX_ROLES.map((role) => [role, menuStats(role)]));
    expect(stats).toEqual({
      AFFILIATE: { total: 11, current: 11 },
      WHOLESALER: { total: 8, current: 8 },
      OPERATOR_LEAD: { total: 6, current: 6 },
      // «Ish joyi» (FE-32) qaror «ha» bo'lsa M1 da.
      SUPERVISOR: { total: 9, current: SUPERVISOR_WORKSPACE ? 9 : 8 },
      WAREHOUSE: { total: 8, current: 8 },
      FINANCE: { total: 9, current: 8 },
      ADMIN: { total: 18, current: 18 },
      SUPERADMIN: { total: 19, current: 18 },
    });
  });

  it('ruxsatlar: superadmin hammasi, nazoratchi 3 ta, operator yozuvni faqat o‘zinikini; sozlamalar faqat superadmin', () => {
    expect(rolePermissions('SUPERADMIN')).toHaveLength(PERMISSIONS.length);
    expect(rolePermissions('SUPERVISOR').map((item) => item.id)).toEqual(['leadWork', 'leadTransfer', 'recordings']);
    const recordings = PERMISSIONS.find((item) => item.id === 'recordings');
    expect(recordings && grantOf(recordings, 'OPERATOR_LEAD')).toBe('own');
    const settings = PERMISSIONS.find((item) => item.id === 'settings');
    expect(settings && MATRIX_ROLES.filter((role) => grantOf(settings, role))).toEqual(['SUPERADMIN']);
  });
});
