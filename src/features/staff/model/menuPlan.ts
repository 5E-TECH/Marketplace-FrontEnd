import {
  CreditCard, LayoutTemplate, Phone,
  Stamp, type LucideIcon,
} from 'lucide-react';
import type { UserRole } from '../../auth/model/authTypes';
import { SUPERVISOR_WORKSPACE } from '../../../shared/config/features';
import type { TranslationKey } from '../../../shared/i18n/translations';

/** Band qaysi buildda chiqadi (karkas-E §2 «Bosqich»): M1 — hozir menyuda; M2 — 2-bosqich; «?» — qaror kutilmoqda. */
export type MenuStage = 'M1' | 'M2' | 'TBD';

export interface MenuPlanItem {
  label: TranslationKey;
  stage: MenuStage;
  /** M1 bandi ikonkasi marshrut manifestidan olinadi; keyingi bosqich bandlari menyuda yo'q — ikonka shu yerda. */
  icon?: LucideIcon;
}

const m1 = (label: TranslationKey): MenuPlanItem => ({ label, stage: 'M1' });
const later = (label: TranslationKey, icon: LucideIcon, stage: MenuStage = 'M2'): MenuPlanItem => ({ label, stage, icon });

const ADMIN_TAIL: readonly MenuPlanItem[] = [
  m1('nav.moderation'), m1('nav.leads'), m1('nav.orders'), m1('nav.products'), m1('adminNav.categories'), m1('nav.stock'),
  later('staff.menuItem.siteContent', LayoutTemplate), m1('adminNav.sellerList'), m1('nav.wholesalers'),
  m1('staff.menuItem.fraud'), m1('nav.callRecordings'), m1('staff.menuItem.tickets'),
  m1('nav.auditJournal'), m1('adminNav.users'), m1('nav.integrations'), m1('nav.settings'),
];

/**
 * Har rol menyusi to'liq (karkas-E §2, v2): rol panelidagi «Menyu · N band» va «Sakkiz rol» jadvalidagi «19 band · M1 da
 * 13». M1 bandlari marshrut manifesti bilan bir xil bo'lishi unit testda tekshiriladi (`menuPlan.test.ts`).
 */
export const MENU_PLAN: Record<UserRole, readonly MenuPlanItem[]> = {
  AFFILIATE: [
    m1('nav.home'), m1('nav.offers'), m1('nav.myPages'), m1('nav.statistics'), m1('nav.leads'), m1('nav.balance'),
    m1('nav.postbackApi'), m1('ld.nav'), m1('staff.menuItem.quality'), m1('acad.title'), m1('nav.profileShort'),
  ],
  // FE-23: kabinet ochildi — hamma band menyuda; «To‘lovlar va aktlar» — FE-24, «Buyurtmalar» va «Qaytganlar va brak» — FE-41.
  WHOLESALER: [
    m1('nav.home'), m1('nav.products'), m1('staff.menuItem.supplies'), m1('nav.stock'), m1('nav.orders'), m1('staff.menuItem.returns'),
    m1('staff.menuItem.payments'), m1('nav.profileShort'),
  ],
  // FE-63: «Smenam» — «Statistikam» dan oldin (karkas-E).
  OPERATOR_LEAD: [m1('nav.operatorWorkspace'), m1('nav.scheduledCalls'), m1('nav.myCalls'), m1('nav.myOrders'), m1('nav.myShift'), m1('nav.myStatistics')],
  SUPERVISOR: [
    m1('staff.menuItem.dashboard'),
    // «Ish joyi» (FE-32): 14-qaror «ha» bo'lsa menyuda; «yo'q» bo'lsa (`VITE_SUPERVISOR_WORKSPACE=false`) — qaror kutilmoqda.
    SUPERVISOR_WORKSPACE ? m1('staff.menuItem.workspace') : later('staff.menuItem.workspace', Phone, 'TBD'),
    m1('nav.queue'), m1('nav.leads'),
    m1('nav.orders'), m1('nav.operators'), m1('nav.callRecordings'), m1('tlf.nav'), m1('staff.menuItem.redList'),
  ],
  WAREHOUSE: [
    m1('nav.today'), m1('nav.inbound'), m1('nav.skuCells'), m1('nav.stock'), m1('nav.pickPack'),
    m1('nav.handover'), m1('nav.returnsSorting'), m1('nav.toWholesaler'),
  ],
  // FE-82: «Moliya paneli» — birinchi band (karkas-E «Moliya: Moliya paneli (birinchi)»).
  FINANCE: [
    m1('nav.financePanel'), m1('nav.elchiReconciliation'), m1('nav.accounts'), m1('nav.withdrawals'), m1('nav.receipts'), m1('nav.taxReports'),
    m1('staff.menuItem.wholesalerAccounts'), later('staff.menuItem.onlinePayments', CreditCard, 'TBD'),
    m1('staff.menuItem.operatorBonuses'),
  ],
  ADMIN: [m1('staff.menuItem.dashboard'), m1('staff.menuItem.reports'), ...ADMIN_TAIL],
  SUPERADMIN: [
    m1('staff.menuItem.dashboard'), later('staff.menuItem.approvals', Stamp, 'TBD'), m1('staff.menuItem.reports'),
    ...ADMIN_TAIL,
  ],
};

/** «19 band · M1 da 13». */
export function menuStats(role: UserRole): { total: number; current: number } {
  const plan = MENU_PLAN[role];
  return { total: plan.length, current: plan.filter((item) => item.stage === 'M1').length };
}
