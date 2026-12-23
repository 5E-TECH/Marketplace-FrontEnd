import {
  ArrowLeftRight,
  Award,
  AudioLines,
  Banknote,
  Building2,
  CalendarClock,
  CalendarRange,
  ChartColumn,
  ClockAlert,
  FolderTree,
  Gauge,
  GraduationCap,
  Headset,
  History,
  House,
  Inbox,
  Landmark,
  LayoutTemplate,
  Link,
  ListChecks,
  ListOrdered,
  MessageSquareText,
  Package,
  PackageCheck,
  PackagePlus,
  Percent,
  Phone,
  PhoneCall,
  Plug,
  ReceiptText,
  ScanBarcode,
  Settings,
  ShieldAlert,
  ShieldCheck,
  ShoppingBag,
  Split,
  Store,
  Tag,
  Truck,
  Undo2,
  UserRound,
  Users,
  Wallet,
  Warehouse,
  Webhook,
} from 'lucide-react';
import type { ComponentType, ReactNode } from 'react';
import { USER_ROLES, type UserRole } from '../../features/auth/model/authTypes';
import { useIndependentOperatorNav } from '../../features/operatorMarket/lib/useIndependentOperatorNav';
import { useQueueNavCount } from '../../features/supervisor/api/supervisorQueries';
import { SUPERVISOR_WORKSPACE } from '../../shared/config/features';
import type { TranslationKey } from '../../shared/i18n/translations';

/**
 * Yagona marshrut manifesti (FE-01). Router, menyu, sarlavha, preload va rol
 * tekshiruvi shu ro'yxatdan olinadi — yangi sahifa faqat shu yerga qo'shiladi.
 * Massiv tartibi menyu tartibi. Menyular — docs/dizayn/karkas-E.md 2-bo'lim:
 * faqat M1 bandlari; M2 va «?» bandlari M1 build'da chiqmaydi.
 */

type PageModule = { default: ComponentType };

export interface AppRoute {
  /** To'liq yo'l: `/admin/users/:userId`. */
  path: string;
  load: () => Promise<PageModule>;
  /** Kim ochadi (backend @Roles bilan mos) — boshqa rol 403 sahifani ko'radi. */
  roles: readonly UserRole[];
  /** Menyu bandi va yuqori qatordagi `h1`. */
  label: TranslationKey;
  /** Berilsa — band menyuda shu ikonka bilan chiqadi. */
  navIcon?: ReactNode;
  /** Menyuda kimga ko'rinadi (sukut — `roles`). Masalan Profil faqat sotuvchi menyusida. */
  navRoles?: readonly UserRole[];
  /** Admin menyusidagi guruh (karkas-E 1.4); guruhning birinchi bandi oldida sarlavha chiqadi. */
  navGroup?: TranslationKey;
  /** Ichki sahifa: menyuda shu bo'lim faol, yuqori qatorda «‹ Bo'lim» havolasi. */
  section?: string;
  /** Omborchi relsidagi qisqa yorliq (karkas-E 5.5). */
  railLabel?: TranslationKey;
  /**
   * Menyu bandidagi jonli son (nazoratchi «Navbat 14») — hook: son va bandning to'liq nomi («Navbat, 14 ta lid»);
   * son yo'q yoki 0 — null.
   */
  useNavCount?: () => { count: number; label: string } | null;
  /**
   * Faqat menyu bandi (FE-32): sahifa shu `path` dagi asosiy yozuvniki — bu yozuv boshqa rol menyusida o'z o'rni,
   * ikonkasi va yorlig'i bilan turadi. Router, sarlavha va rol tekshiruvi uni hisobga olmaydi.
   */
  navOnly?: boolean;
  /**
   * Menyu bandi rol ichida faqat bir guruhga (FE-57: YaTT operator «Kabinetim», shtatdagi operatorda yo'q) — hook
   * `false` bersa band chiqmaydi. Bunday band rol menyusi rejasiga (`roleMenuKeys`, rol paneli) kirmaydi.
   */
  useNavVisible?: () => boolean;
}

/**
 * `panel` — 260 px menyu + yuqori qator; `workspace` — operator: 1280 px dan tor
 * ekranda planshet karkasi, telefonda «Faqat kompyuterda»; `rail` — omborchi:
 * 768–1279 px da 96 px relsi (karkas-E 4.1, 5.4, 5.5).
 */
export type ShellVariant = 'panel' | 'workspace' | 'rail';

export interface RoleShell {
  home: string;
  variant: ShellVariant;
  /** `admin` — admin va superadmin menyusi (guruhlar bilan). */
  area: 'admin' | 'cabinet';
  /** Foydalanuvchi menyusidagi «Profil». */
  profilePath: string;
}

const ADMIN_ROLES: readonly UserRole[] = ['ADMIN', 'SUPERADMIN'];

export const roleShells: Record<UserRole, RoleShell> = {
  AFFILIATE: { home: '/affiliate', variant: 'panel', area: 'cabinet', profilePath: '/profile' },
  WHOLESALER: { home: '/wholesaler', variant: 'panel', area: 'cabinet', profilePath: '/wholesaler/profile' },
  OPERATOR_LEAD: { home: '/operator', variant: 'workspace', area: 'cabinet', profilePath: '/profile' },
  SUPERVISOR: { home: '/supervisor', variant: 'panel', area: 'cabinet', profilePath: '/profile' },
  WAREHOUSE: { home: '/warehouse', variant: 'rail', area: 'cabinet', profilePath: '/profile' },
  FINANCE: { home: '/finance', variant: 'panel', area: 'cabinet', profilePath: '/profile' },
  ADMIN: { home: '/admin/moderation', variant: 'panel', area: 'admin', profilePath: '/admin/profile' },
  SUPERADMIN: { home: '/admin/moderation', variant: 'panel', area: 'admin', profilePath: '/admin/profile' },
};

/**
 * Hujjatlar (A4, chop etish → PDF): karkassiz, lekin kirish va rol tekshiruvi bilan. Menyu va sarlavha yo'q —
 * sahifa o'z asboblar qatorini chizadi.
 */
export const documentRoutes: readonly AppRoute[] = [
  { path: '/inbound-acts/:shipmentId', load: () => import('../../pages/InboundActPage/InboundActPage'), roles: ['WAREHOUSE', 'ADMIN', 'SUPERADMIN'], label: 'inb.act.title' },
  { path: '/warehouse/pick-sheet', load: () => import('../../pages/PickSheetPage/PickSheetPage'), roles: ['WAREHOUSE', 'ADMIN', 'SUPERADMIN'], label: 'ful.sheet.title' },
];

/**
 * Optovik kabineti yopiq bo'lganda (FE-23, karkas-E 1.3 «karkassiz»): ro'yxatni yakunlash, shartnoma imzosi, tekshiruvda /
 * rad etildi / to'xtatilgan. Menyu yo'q — sahifa o'zi chizadi; kabinet darvozasi (`WholesalerGate`) shu yerga yo'naltiradi.
 */
export const cabinetGateRoutes: readonly AppRoute[] = [
  { path: '/wholesaler/register', load: () => import('../../pages/WholesalerRegisterPage/WholesalerRegisterPage'), roles: ['WHOLESALER'], label: 'wc.reg.title' },
  { path: '/wholesaler/contract', load: () => import('../../pages/WholesalerContractPage/WholesalerContractPage'), roles: ['WHOLESALER'], label: 'wc.sign.title' },
  { path: '/wholesaler/status', load: () => import('../../pages/WholesalerStatusPage/WholesalerStatusPage'), roles: ['WHOLESALER'], label: 'wc.closed.pendingTitle' },
  // YaTT operator (FE-57): ish joyi yopiq — ariza tekshiruvda, rad etilgan yoki shartnoma yangilangan (`OperatorGate`).
  { path: '/operator/application', load: () => import('../../pages/OperatorApplicationPage/OperatorApplicationPage'), roles: ['OPERATOR_LEAD'], label: 'omk.app.title' },
];

// Sahifasi hali qurilmagan bandlar: o'z kartasi kelganda shu yerda `load` almashtiriladi.
const pending = () => import('../../pages/PlaceholderPage/PlaceholderPage');
const wholesalerHandover = () => import('../../pages/WarehouseWholesalerPage/WarehouseWholesalerPage');
const fraud = () => import('../../pages/AdminFraudPage/AdminFraudPage');
const feeHolds = () => import('../../pages/AdminFeeHoldsPage/AdminFeeHoldsPage');
const complaints = () => import('../../pages/AdminComplaintsPage/AdminComplaintsPage');
const scorecard = () => import('../../pages/ScorecardPage/ScorecardPage');
const settings = () => import('../../pages/AdminSettingsPage/AdminSettingsPage');
const moderation = () => import('../../pages/AdminModerationPage/AdminModerationPage');
const reports = () => import('../../pages/AdminReportsPage/AdminReportsPage');
const categories = () => import('../../pages/AdminCategoriesPage/AdminCategoriesPage');
const profile = () => import('../../pages/ProfilePage/ProfilePage');
// Bildirishnoma sozlamalari va Telegram ulash (FE-59, umumiy-bildirishnoma-sozlama №51): sotuvchi va optovik profili ichida.
const notificationSettings = () => import('../../pages/NotificationSettingsPage/NotificationSettingsPage');
const integrations = () => import('../../pages/AdminIntegrationsPage/AdminIntegrationsPage');
// Admin va nazoratchi «Lidlar» — bitta sahifa, rolga qarab (FE-26).
const leads = () => import('../../pages/AdminLeadsPage/AdminLeadsPage');
const lead = () => import('../../pages/AdminLeadPage/AdminLeadPage');
const orders = () => import('../../pages/AdminOrdersPage/AdminOrdersPage');
const order = () => import('../../pages/AdminOrderPage/AdminOrderPage');
// Foydalanuvchilar ro'yxati, xodim kartasi va «Yangi xodim» — bitta sahifa (FE-15).
const users = () => import('../../pages/AdminUsersPage/AdminUsersPage');
// Pul yechish so'rovlari va JShShIR tekshiruvi (FE-20).
const withdrawals = () => import('../../pages/FinanceWithdrawalsPage/FinanceWithdrawalsPage');
const selfEmployed = () => import('../../pages/AdminSelfEmployedPage/AdminSelfEmployedPage');
// «Sayt kontenti · Takroriy xarid» (FE-83) — bo'lim manzili va tab manzili bitta sahifa.
const repeatCampaigns = () => import('../../pages/AdminRepeatCampaignsPage/AdminRepeatCampaignsPage');
const academyAdmin = () => import('../../pages/AdminAcademyPage/AdminAcademyPage');
// Optovik «Buyurtmalar» va «Sotuv hisoboti» (FE-41).
const wholesalerOrders = () => import('../../pages/WholesalerOrdersPage/WholesalerOrdersPage');
const wholesalerStock = () => import('../../pages/WholesalerStockPage/WholesalerStockPage');
// Operator ish joyi (FE-08) — nazoratchi ham shu sahifada lid oladi (FE-32; backend operator yo'llarini SUPERVISOR ga ochgan).
// Nazoratchiga: ish joyi va undan ochiladigan «Rejalashtirilgan qo'ng'iroqlar» (nazoratchi-ish-joyi). «Mening buyurtmalarim»
// — backend `GET /operator/orders` faqat OPERATOR_LEAD; qo'ng'iroqlar va statistika o'rnida nazoratchida «Qo'ng'iroq
// yozuvlari» va «Bugun — siz». Ega qarori «yo'q» bo'lsa (`VITE_SUPERVISOR_WORKSPACE=false`) — faqat operator.
const workspace = () => import('../../pages/OperatorHomePage/OperatorHomePage');
const WORKSPACE_ROLES: readonly UserRole[] = SUPERVISOR_WORKSPACE ? ['OPERATOR_LEAD', 'SUPERVISOR'] : ['OPERATOR_LEAD'];
// Nazoratchi menyusida «Ish joyi» (karkas-E 2.3: 2-band, `phone` — `headset` «Operatorlar» bandida).
const supervisorWorkspaceNav: AppRoute[] = SUPERVISOR_WORKSPACE
  ? [{ path: '/operator', load: workspace, roles: ['SUPERVISOR'], label: 'staff.menuItem.workspace', navIcon: <Phone />, navOnly: true }]
  : [];

export const appRoutes: readonly AppRoute[] = [
  // ── Sotuvchi (karkas-E 2.1) ────────────────────────────────────────────────
  { path: '/affiliate', load: () => import('../../pages/AffiliateHomePage/AffiliateHomePage'), roles: ['AFFILIATE'], label: 'nav.home', navIcon: <House /> },
  { path: '/affiliate/offers', load: () => import('../../pages/AffiliateOffersPage/AffiliateOffersPage'), roles: ['AFFILIATE'], label: 'nav.offers', navIcon: <Tag /> },
  // Reklama qoidalari (FE-45, sotuvchi-reklama-qoidalari) — `:productId` dan oldin.
  { path: '/affiliate/offers/rules', load: () => import('../../pages/AffiliateRulesPage/AffiliateRulesPage'), roles: ['AFFILIATE'], label: 'sr.title', section: '/affiliate/offers' },
  { path: '/affiliate/offers/:productId', load: () => import('../../pages/AffiliateOfferPage/AffiliateOfferPage'), roles: ['AFFILIATE'], label: 'nav.offers', section: '/affiliate/offers' },
  { path: '/affiliate/pages', load: () => import('../../pages/AffiliatePagesPage/AffiliatePagesPage'), roles: ['AFFILIATE'], label: 'nav.myPages', navIcon: <Link /> },
  { path: '/affiliate/pages/:id', load: () => import('../../pages/AffiliatePageSettingsPage/AffiliatePageSettingsPage'), roles: ['AFFILIATE'], label: 'settings.title', section: '/affiliate/pages' },
  { path: '/affiliate/stats', load: () => import('../../pages/AffiliateStatsPage/AffiliateStatsPage'), roles: ['AFFILIATE'], label: 'nav.statistics', navIcon: <ChartColumn /> },
  { path: '/affiliate/leads', load: () => import('../../pages/AffiliateLeadsPage/AffiliateLeadsPage'), roles: ['AFFILIATE'], label: 'nav.leads', navIcon: <Inbox /> },
  { path: '/affiliate/leads/:leadId', load: () => import('../../pages/AffiliateLeadsPage/AffiliateLeadsPage'), roles: ['AFFILIATE'], label: 'nav.leads', section: '/affiliate/leads' },
  { path: '/affiliate/balance', load: () => import('../../pages/AffiliateBalancePage/AffiliateBalancePage'), roles: ['AFFILIATE'], label: 'nav.balance', navIcon: <Wallet /> },
  // FE-83: «Balans · Takroriy xarid» (sotuvchi-takroriy-ulush №94; karkas-E: «Balans» ichidagi tab) — takroriy xarid ulushi.
  { path: '/affiliate/balance/repeat-share', load: () => import('../../pages/AffiliateRepeatSharePage/AffiliateRepeatSharePage'), roles: ['AFFILIATE'], label: 'nav.balance', section: '/affiliate/balance' },
  { path: '/affiliate/postback', load: () => import('../../pages/AffiliatePostbackPage/AffiliatePostbackPage'), roles: ['AFFILIATE'], label: 'nav.postbackApi', navIcon: <Webhook /> },
  { path: '/affiliate/postback/log', load: () => import('../../pages/AffiliateDeliveryLogPage/AffiliateDeliveryLogPage'), roles: ['AFFILIATE'], label: 'nav.postbackApi', section: '/affiliate/postback' },
  { path: '/affiliate/postback/keys', load: () => import('../../pages/AffiliateApiKeysPage/AffiliateApiKeysPage'), roles: ['AFFILIATE'], label: 'nav.postbackApi', section: '/affiliate/postback' },
  { path: '/affiliate/postback/docs', load: () => import('../../pages/AffiliateApiDocsPage/AffiliateApiDocsPage'), roles: ['AFFILIATE'], label: 'pb.docs.title', section: '/affiliate/postback' },
  // FE-56: «Lid taqsimoti» — sahifa lidiga kim qo'ng'iroq qiladi, o'z operatorlari, operatorlar katalogi (№93 `sotuvchi-lid-taqsimoti`).
  { path: '/affiliate/distribution', load: () => import('../../pages/AffiliateDistributionPage/AffiliateDistributionPage'), roles: ['AFFILIATE'], label: 'ld.nav', navIcon: <Split /> },
  // FE-46: «Sifat va choralar» — sifat tekshiruvi, choralar va ushlab turilgan haq (sotuvchi-sifat-choralar №87).
  { path: '/affiliate/quality', load: () => import('../../pages/AffiliateQualityPage/AffiliateQualityPage'), roles: ['AFFILIATE'], label: 'staff.menuItem.quality', navIcon: <ShieldCheck /> },
  // «Sifat va choralar · Reyting» (FE-58, sotuvchi-reyting; karkas-E: bo'lim ichidagi tab) — kunlik sifat reytingi va ta'siri.
  { path: '/affiliate/quality/rating', load: () => import('../../pages/AffiliateRatingPage/AffiliateRatingPage'), roles: ['AFFILIATE'], label: 'staff.menuItem.quality', section: '/affiliate/quality' },
  // FE-60: «Akademiya» — kurslar, video dars, test va belgi (sotuvchi-akademiya №89, sotuvchi-dars №90; karkas-E 2.9:
  // «Profil» dan oldin). Kurs sahifasida sarlavha — kurs nomi, yuqorida «‹ Akademiya».
  { path: '/affiliate/academy', load: () => import('../../pages/AffiliateAcademyPage/AffiliateAcademyPage'), roles: ['AFFILIATE'], label: 'acad.title', navIcon: <GraduationCap /> },
  { path: '/affiliate/academy/:courseId', load: () => import('../../pages/AffiliateAcademyPage/AffiliateCoursePage'), roles: ['AFFILIATE'], label: 'acad.title', section: '/affiliate/academy' },
  { path: '/profile', load: profile, roles: USER_ROLES, label: 'nav.profileShort', navIcon: <UserRound />, navRoles: ['AFFILIATE'] },
  { path: '/profile/self-employed', load: () => import('../../pages/SellerProfilePage/SelfEmployedPage'), roles: ['AFFILIATE'], label: 'selfEmployed.title', section: '/profile' },
  { path: '/profile/offer', load: () => import('../../pages/SellerProfilePage/AgreementsPage'), roles: ['AFFILIATE'], label: 'sellerProfile.agreementsTitle', section: '/profile' },
  { path: '/profile/notifications', load: notificationSettings, roles: ['AFFILIATE'], label: 'tg.page.title', section: '/profile' },

  // ── Operator (2.2) ─────────────────────────────────────────────────────────
  { path: '/operator', load: workspace, roles: WORKSPACE_ROLES, navRoles: ['OPERATOR_LEAD'], label: 'nav.operatorWorkspace', navIcon: <Headset /> },
  { path: '/operator/callbacks', load: () => import('../../pages/OperatorCallbacksPage/OperatorCallbacksPage'), roles: WORKSPACE_ROLES, navRoles: ['OPERATOR_LEAD'], label: 'nav.scheduledCalls', navIcon: <CalendarClock /> },
  { path: '/operator/calls', load: () => import('../../pages/OperatorCallsPage/OperatorCallsPage'), roles: ['OPERATOR_LEAD'], label: 'nav.myCalls', navIcon: <AudioLines /> },
  { path: '/operator/orders', load: () => import('../../pages/OperatorOrdersPage/OperatorOrdersPage'), roles: ['OPERATOR_LEAD'], label: 'nav.myOrders', navIcon: <ShoppingBag /> },
  // FE-63 (karkas-E: «Smenam» — «Statistikam» dan oldin): smena jadvali, kechikish va tanaffus hisobi.
  { path: '/operator/shift', load: () => import('../../pages/OperatorShiftPage/OperatorShiftPage'), roles: ['OPERATOR_LEAD'], label: 'nav.myShift', navIcon: <CalendarRange /> },
  { path: '/operator/stats', load: () => import('../../pages/OperatorStatsPage/OperatorStatsPage'), roles: ['OPERATOR_LEAD'], label: 'nav.myStatistics', navIcon: <ChartColumn /> },
  // «Sifat baholarim» (FE-64, karkas-E `operator-baholarim` №112): Statistikam ichidagi tab, menyu bandi yo'q.
  { path: '/operator/stats/evaluations', load: () => import('../../pages/OperatorEvaluationsPage/OperatorEvaluationsPage'), roles: ['OPERATOR_LEAD'], label: 'nav.myStatistics', section: '/operator/stats' },
  // FE-57: YaTT operator kabineti (holat, shartnoma, haq balansi, pul yechish) — menyuda faqat YaTT operatorga.
  { path: '/operator/cabinet', load: () => import('../../pages/OperatorCabinetPage/OperatorCabinetPage'), roles: ['OPERATOR_LEAD'], label: 'omk.nav.cabinet', navIcon: <Wallet />, useNavVisible: useIndependentOperatorNav },

  // ── Nazoratchi (2.3) ───────────────────────────────────────────────────────
  // Boshqaruv paneli (FE-22, nazoratchi-panel): menyuda birinchi; bosh sahifa o'zgarmaydi (Navbat).
  { path: '/supervisor/dashboard', load: () => import('../../pages/SupervisorDashboardPage/SupervisorDashboardPage'), roles: ['SUPERVISOR'], label: 'staff.menuItem.dashboard', navIcon: <Gauge /> },
  ...supervisorWorkspaceNav,
  { path: '/supervisor', load: () => import('../../pages/SupervisorQueuePage/SupervisorQueuePage'), roles: ['SUPERVISOR'], label: 'nav.queue', navIcon: <ListOrdered />, useNavCount: useQueueNavCount },
  // «Taqsimot» (FE-56, karkas-E `nazoratchi-taqsimot` №132): «Navbat» ichidagi yorliq — lid taqsimlash rejimlari va guruhlar.
  { path: '/supervisor/distribution', load: () => import('../../pages/SupervisorDistributionPage/SupervisorDistributionPage'), roles: ['SUPERVISOR'], label: 'ld.svTitle', section: '/supervisor' },
  { path: '/supervisor/leads', load: leads, roles: ['SUPERVISOR'], label: 'nav.leads', navIcon: <Inbox /> },
  { path: '/supervisor/leads/:leadId', load: lead, roles: ['SUPERVISOR'], label: 'nav.leads', section: '/supervisor/leads' },
  { path: '/supervisor/orders', load: orders, roles: ['SUPERVISOR'], label: 'nav.orders', navIcon: <ShoppingBag /> },
  // «Muammoli» tabi (FE-74, karkas-E 3.2.4 `nazoratchi-muammoli`): Buyurtmalar sahifasi, sabab bo'yicha ro'yxat (`?reason=`).
  { path: '/supervisor/orders/problems', load: orders, roles: ['SUPERVISOR'], label: 'nav.orders', section: '/supervisor/orders' },
  { path: '/supervisor/orders/:orderId', load: order, roles: ['SUPERVISOR'], label: 'nav.orders', section: '/supervisor/orders' },
  { path: '/supervisor/operators', load: () => import('../../pages/SupervisorOperatorsPage/SupervisorOperatorsPage'), roles: ['SUPERVISOR'], label: 'nav.operators', navIcon: <Headset /> },
  // Operator profili (FE-21, nazoratchi-operator-profili): «Operatorlar» ichki sahifasi.
  { path: '/supervisor/operators/:operatorId', load: () => import('../../pages/SupervisorOperatorProfilePage/SupervisorOperatorProfilePage'), roles: ['SUPERVISOR'], label: 'nav.operators', section: '/supervisor/operators' },
  { path: '/supervisor/recordings', load: () => import('../../pages/SupervisorRecordingsPage/SupervisorRecordingsPage'), roles: ['SUPERVISOR'], label: 'nav.callRecordings', navIcon: <AudioLines /> },
  // «Baholash varaqasi» (FE-64, karkas-E `nazoratchi-varaqa` №130): «‹ Qo‘ng‘iroq yozuvlari» ichki sahifasi; nazoratchi ko'radi.
  // «Jonli» (FE-67, karkas-E `nazoratchi-jonli` №128): «Qo‘ng‘iroq yozuvlari» ichidagi yorliq — faol qo'ng'iroqlar, tinglash.
  { path: '/supervisor/recordings/live', load: () => import('../../pages/SupervisorLiveCallsPage/SupervisorLiveCallsPage'), roles: ['SUPERVISOR'], label: 'nav.callRecordings', section: '/supervisor/recordings' },
  { path: '/supervisor/recordings/scorecard', load: scorecard, roles: ['SUPERVISOR'], label: 'cev.scorecard.title', section: '/supervisor/recordings' },
  // «Telefoniya hisoboti» (FE-68, `nazoratchi-telefoniya-hisoboti` №133): qo'ng'iroqlar, javob foizi, raqamlar kesimi.
  { path: '/supervisor/telephony', load: () => import('../../pages/SupervisorTelephonyPage/SupervisorTelephonyPage'), roles: ['SUPERVISOR'], label: 'tlf.nav', navIcon: <PhoneCall /> },
  // Qizil ro'yxat va qayta taqsimlash (FE-21, nazoratchi-qizil).
  { path: '/supervisor/red-list', load: () => import('../../pages/SupervisorRedListPage/SupervisorRedListPage'), roles: ['SUPERVISOR'], label: 'staff.menuItem.redList', navIcon: <ClockAlert /> },

  // ── Omborchi (2.6) ─────────────────────────────────────────────────────────
  // «Bugun» (ombor-bugun, karkas: yangi band, bosqich «? [taklif]») — menyuda birinchi; bosh sahifa o'zgarmaydi (Qabul).
  { path: '/warehouse/today', load: () => import('../../pages/WarehouseTodayPage/WarehouseTodayPage'), roles: ['WAREHOUSE'], label: 'nav.today', navIcon: <House />, railLabel: 'rail.today' },
  { path: '/warehouse', load: () => import('../../pages/WarehouseInboundPage/WarehouseInboundPage'), roles: ['WAREHOUSE'], label: 'nav.inbound', navIcon: <PackagePlus />, railLabel: 'rail.inbound' },
  // «SKU va yacheykalar» (FE-39, ombor-sku + ombor-yacheykalar): yacheykalar — shu sahifadagi tab (`?tab=cells`).
  { path: '/warehouse/sku', load: () => import('../../pages/WarehouseSkuPage/WarehouseSkuPage'), roles: ['WAREHOUSE'], label: 'nav.skuCells', navIcon: <ScanBarcode />, railLabel: 'rail.sku' },
  { path: '/warehouse/stock', load: () => import('../../pages/WarehouseStockPage/WarehouseStockPage'), roles: ['WAREHOUSE'], label: 'nav.stock', navIcon: <Warehouse />, railLabel: 'rail.stock' },
  // Inventarizatsiya vazifasi (FE-75, ombor-inventarizatsiya): «Qoldiq → Inventarizatsiya» ichidan; menyuda «Qoldiq» faol.
  { path: '/warehouse/stock/inventory/:countId', load: () => import('../../pages/WarehouseCountPage/WarehouseCountPage'), roles: ['WAREHOUSE'], label: 'nav.stock', section: '/warehouse/stock' },
  { path: '/warehouse/picking', load: () => import('../../pages/WarehousePickingPage/WarehousePickingPage'), roles: ['WAREHOUSE'], label: 'nav.pickPack', navIcon: <PackageCheck />, railLabel: 'rail.pick' },
  { path: '/warehouse/handover', load: () => import('../../pages/WarehouseHandoverPage/WarehouseHandoverPage'), roles: ['WAREHOUSE'], label: 'nav.handover', navIcon: <Truck />, railLabel: 'rail.handover' },
  { path: '/warehouse/returns', load: () => import('../../pages/WarehouseReturnsPage/WarehouseReturnsPage'), roles: ['WAREHOUSE'], label: 'nav.returnsSorting', navIcon: <Undo2 />, railLabel: 'rail.returns' },
  // «Optovikka topshirish» (FE-18 ekrani, FE-38 — BE-57); admin va superadmin — «Qoldiq» ichidagi yo'l orqali.
  { path: '/warehouse/wholesaler-handover', load: wholesalerHandover, roles: ['WAREHOUSE'], label: 'nav.toWholesaler', navIcon: <Building2 />, railLabel: 'rail.toWholesaler' },

  // ── Moliya (2.7) ───────────────────────────────────────────────────────────
  // Moliya paneli (FE-82, sahifa №230, karkas-E: moliya menyusining birinchi bandi): kunlik pul oqimi, qoldiqlar, Elchi
  // bilan hisob. Bosh sahifa o'zgarmaydi (Elchi sverkasi); superadmin ham ochadi (qoldiqlar va Elchi hisobi API si —
  // FINANCE va SUPERADMIN), menyuda faqat moliya.
  { path: '/finance/panel', load: () => import('../../pages/FinancePanelPage/FinancePanelPage'), roles: ['FINANCE', 'SUPERADMIN'], navRoles: ['FINANCE'], label: 'nav.financePanel', navIcon: <Gauge /> },
  // Elchi sverkasi (FE-19): superadmin ham — TZ 3: superadmin hamma amalni bajaradi (backend: ko'rish va farqni yopish
  // FINANCE va SUPERADMIN); menyuda faqat moliya (pul yechish sahifasi kabi).
  { path: '/finance', load: () => import('../../pages/FinanceReconciliationPage/FinanceReconciliationPage'), roles: ['FINANCE', 'SUPERADMIN'], navRoles: ['FINANCE'], label: 'nav.elchiReconciliation', navIcon: <ArrowLeftRight /> },
  // «Hisob-kitob» tabi (moliya-elchi-hisobi №220, FE-42): Elchi'dagi pul, yoshi bo'yicha, ELCHI hisobi, o'tkazmalar tarixi.
  { path: '/finance/elchi-account', load: () => import('../../pages/FinanceElchiAccountPage/FinanceElchiAccountPage'), roles: ['FINANCE', 'SUPERADMIN'], label: 'nav.elchiReconciliation', section: '/finance' },
  // Hisoblar va pul izi (moliya-hisoblar №221, moliya-pul-izi №222, FE-42): superadmin ham (TZ 3), menyuda — faqat moliya.
  { path: '/finance/accounts', load: () => import('../../pages/FinanceAccountsPage/FinanceAccountsPage'), roles: ['FINANCE', 'SUPERADMIN'], navRoles: ['FINANCE'], label: 'nav.accounts', navIcon: <Landmark /> },
  // Pul yechish so'rovlari (FE-20): superadmin ham — 5 mln dan katta so'rovning ikkinchi tasdig'i (menyuda faqat moliya).
  { path: '/finance/withdrawals', load: withdrawals, roles: ['FINANCE', 'SUPERADMIN'], navRoles: ['FINANCE'], label: 'nav.withdrawals', navIcon: <Banknote /> },
  // Telefonda so'rov tafsiloti — alohida sahifa («Orqaga», R8).
  { path: '/finance/withdrawals/:withdrawalId', load: withdrawals, roles: ['FINANCE', 'SUPERADMIN'], label: 'nav.withdrawals', section: '/finance/withdrawals' },
  // Cheklar (FE-44): faqat o'qish — chekni Elchi kuryeri chiqaradi; superadmin ham ko'radi (menyuda faqat moliya).
  { path: '/finance/receipts', load: () => import('../../pages/FinanceReceiptsPage/FinanceReceiptsPage'), roles: ['FINANCE', 'SUPERADMIN'], navRoles: ['FINANCE'], label: 'nav.receipts', navIcon: <ReceiptText /> },
  // Soliq hisobotlari (FE-43, karkas-E §2.9 «Cheklar» dan keyin): 1% reestri — superadmin ham (JShShIR ochish backendda
  // FINANCE va SUPERADMIN), menyuda faqat moliya.
  { path: '/finance/tax', load: () => import('../../pages/FinanceTaxPage/FinanceTaxPage'), roles: ['FINANCE', 'SUPERADMIN'], navRoles: ['FINANCE'], label: 'nav.taxReports', navIcon: <Percent /> },
  // Optoviklar bilan haftalik hisob-kitob (FE-51, MOL-7): aktlar, bank fayli, «To'landi», e'tirozga javob. Superadmin ham
  // (backend amallari FINANCE va SUPERADMIN); menyuda faqat moliya.
  { path: '/finance/wholesaler-settlements', load: () => import('../../pages/FinanceSettlementsPage/FinanceSettlementsPage'), roles: ['FINANCE', 'SUPERADMIN'], navRoles: ['FINANCE'], label: 'staff.menuItem.wholesalerAccounts', navIcon: <Building2 /> },
  { path: '/finance/wholesaler-settlements/:settlementId', load: () => import('../../pages/FinanceSettlementPage/FinanceSettlementPage'), roles: ['FINANCE', 'SUPERADMIN'], label: 'staff.menuItem.wholesalerAccounts', section: '/finance/wholesaler-settlements' },
  // Operator bonuslari (FE-44): oylik hisob, CSV va vedomost — moliya va superadmin; operator kirmaydi (403).
  { path: '/finance/operator-bonuses', load: () => import('../../pages/FinanceOperatorBonusesPage/FinanceOperatorBonusesPage'), roles: ['FINANCE', 'SUPERADMIN'], navRoles: ['FINANCE'], label: 'staff.menuItem.operatorBonuses', navIcon: <Award /> },

  // ── Optovik (2.8, FE-23) — «Buyurtmalar» va «Qaytganlar va brak» — FE-41, «To‘lovlar va aktlar» — FE-24 ──
  { path: '/wholesaler', load: () => import('../../pages/WholesalerHomePage/WholesalerHomePage'), roles: ['WHOLESALER'], label: 'nav.home', navIcon: <House /> },
  { path: '/wholesaler/products', load: () => import('../../pages/WholesalerProductsPage/WholesalerProductsPage'), roles: ['WHOLESALER'], label: 'nav.products', navIcon: <Package /> },
  { path: '/wholesaler/products/new', load: () => import('../../pages/WholesalerProposalPage/WholesalerProposalPage'), roles: ['WHOLESALER'], label: 'wc.offer.title', section: '/wholesaler/products' },
  { path: '/wholesaler/products/:productId', load: () => import('../../pages/WholesalerProductPage/WholesalerProductPage'), roles: ['WHOLESALER'], label: 'nav.products', section: '/wholesaler/products' },
  { path: '/wholesaler/shipments', load: () => import('../../pages/WholesalerShipmentsPage/WholesalerShipmentsPage'), roles: ['WHOLESALER'], label: 'staff.menuItem.supplies', navIcon: <PackagePlus /> },
  { path: '/wholesaler/shipments/new', load: () => import('../../pages/WholesalerShipmentFormPage/WholesalerShipmentFormPage'), roles: ['WHOLESALER'], label: 'wc.shipNew.title', section: '/wholesaler/shipments' },
  { path: '/wholesaler/shipments/:shipmentId', load: () => import('../../pages/WholesalerShipmentPage/WholesalerShipmentPage'), roles: ['WHOLESALER'], label: 'staff.menuItem.supplies', section: '/wholesaler/shipments' },
  { path: '/wholesaler/stock', load: wholesalerStock, roles: ['WHOLESALER'], label: 'nav.stock', navIcon: <Warehouse /> },
  // «Sekin sotilayotgan» (FE-76, optovik-sekin) — «Qoldiq» ichida tab; manzil backend haftalik xabaridagi `listPath`.
  { path: '/wholesaler/stock/stale-lots', load: wholesalerStock, roles: ['WHOLESALER'], label: 'nav.stock', section: '/wholesaler/stock' },
  // «Buyurtmalar», «Sotuv hisoboti» (FE-41) va «Tahlil» (FE-76) — bitta sahifa, bo'lim tablari alohida manzil; telefonda
  // buyurtma — sahifa (R8).
  { path: '/wholesaler/orders', load: wholesalerOrders, roles: ['WHOLESALER'], label: 'nav.orders', navIcon: <ShoppingBag /> },
  { path: '/wholesaler/orders/report', load: wholesalerOrders, roles: ['WHOLESALER'], label: 'nav.orders', section: '/wholesaler/orders' },
  { path: '/wholesaler/orders/analytics', load: wholesalerOrders, roles: ['WHOLESALER'], label: 'nav.orders', section: '/wholesaler/orders' },
  { path: '/wholesaler/orders/:orderId', load: () => import('../../pages/WholesalerOrderPage/WholesalerOrderPage'), roles: ['WHOLESALER'], label: 'nav.orders', section: '/wholesaler/orders' },
  { path: '/wholesaler/returns', load: () => import('../../pages/WholesalerReturnsPage/WholesalerReturnsPage'), roles: ['WHOLESALER'], label: 'staff.menuItem.returns', navIcon: <Undo2 /> },
  { path: '/wholesaler/payments', load: () => import('../../pages/WholesalerPaymentsPage/WholesalerPaymentsPage'), roles: ['WHOLESALER'], label: 'staff.menuItem.payments', navIcon: <ReceiptText /> },
  { path: '/wholesaler/payments/acts', load: () => import('../../pages/WholesalerPaymentsPage/WholesalerPaymentsPage'), roles: ['WHOLESALER'], label: 'staff.menuItem.payments', section: '/wholesaler/payments' },
  { path: '/wholesaler/payments/transfers', load: () => import('../../pages/WholesalerPaymentsPage/WholesalerPaymentsPage'), roles: ['WHOLESALER'], label: 'staff.menuItem.payments', section: '/wholesaler/payments' },
  { path: '/wholesaler/payments/acts/:settlementId', load: () => import('../../pages/WholesalerSettlementPage/WholesalerSettlementPage'), roles: ['WHOLESALER'], label: 'wp.tab.acts', section: '/wholesaler/payments' },
  { path: '/wholesaler/profile', load: () => import('../../pages/WholesalerProfilePage/WholesalerProfilePage'), roles: ['WHOLESALER'], label: 'nav.profileShort', navIcon: <UserRound /> },
  { path: '/wholesaler/profile/notifications', load: notificationSettings, roles: ['WHOLESALER'], label: 'tg.page.title', section: '/wholesaler/profile' },

  // ── Admin va superadmin (2.4, 2.5) ─────────────────────────────────────────
  // Boshqaruv paneli va hisobotlar (FE-22; admin-panel, admin-hisobot-*): «Ish» guruhida birinchi; bosh sahifa o'zgarmaydi.
  { path: '/admin/dashboard', load: () => import('../../pages/AdminDashboardPage/AdminDashboardPage'), roles: ADMIN_ROLES, label: 'staff.menuItem.dashboard', navIcon: <Gauge />, navGroup: 'navGroup.work' },
  { path: '/admin/reports', load: reports, roles: ADMIN_ROLES, label: 'staff.menuItem.reports', navIcon: <ChartColumn />, navGroup: 'navGroup.work' },
  { path: '/admin/reports/:tab', load: reports, roles: ADMIN_ROLES, label: 'staff.menuItem.reports', section: '/admin/reports' },
  { path: '/admin/moderation', load: moderation, roles: ADMIN_ROLES, label: 'nav.moderation', navIcon: <ListChecks />, navGroup: 'navGroup.work' },
  // Telefonda navbatdagi mahsulot alohida sahifa (admin-moderatsiya.mobil); «Taqiqlangan tovarlar» — admin-taqiqlangan.
  // Taqiqlangan tovarlar va reklama qoidalari (FE-45, admin-taqiqlangan).
  { path: '/admin/moderation/banned', load: () => import('../../pages/AdminBannedPage/AdminBannedPage'), roles: ADMIN_ROLES, label: 'moderation.banned', section: '/admin/moderation' },
  { path: '/admin/moderation/:productId', load: moderation, roles: ADMIN_ROLES, label: 'nav.moderation', section: '/admin/moderation' },
  { path: '/admin/leads', load: leads, roles: ADMIN_ROLES, label: 'nav.leads', navIcon: <Inbox />, navGroup: 'navGroup.work' },
  // Lid kartasi — FE-26 (admin-lid-karta).
  { path: '/admin/leads/:leadId', load: lead, roles: ADMIN_ROLES, label: 'nav.leads', section: '/admin/leads' },
  // Buyurtmalar ro'yxati — FE-26 (admin-buyurtmalar); «Rad va qaytarishlar» — FE-18 (admin-qaytarishlar).
  { path: '/admin/orders', load: orders, roles: ADMIN_ROLES, label: 'nav.orders', navIcon: <ShoppingBag />, navGroup: 'navGroup.work' },
  { path: '/admin/orders/returns', load: () => import('../../pages/AdminReturnsPage/AdminReturnsPage'), roles: ADMIN_ROLES, label: 'nav.orders', section: '/admin/orders' },
  // Buyurtma kartasi — FE-26 (admin-buyurtma-karta).
  { path: '/admin/orders/:orderId', load: order, roles: ADMIN_ROLES, label: 'nav.orders', section: '/admin/orders' },
  { path: '/admin/products', load: () => import('../../pages/AdminProductsPage/AdminProductsPage'), roles: ADMIN_ROLES, label: 'nav.products', navIcon: <Package />, navGroup: 'navGroup.catalog' },
  // Mahsulot qo'shish (optovik nomidan) — FE-25; mahsulot kartasi — FE-12 (admin-mahsulot-karta).
  { path: '/admin/products/new', load: () => import('../../pages/AdminProductNewPage/AdminProductNewPage'), roles: ADMIN_ROLES, label: 'apf.newTitle', section: '/admin/products' },
  { path: '/admin/products/:productId', load: () => import('../../pages/AdminProductDetailPage/AdminProductDetailPage'), roles: ADMIN_ROLES, label: 'nav.products', section: '/admin/products' },
  { path: '/admin/categories', load: categories, roles: ADMIN_ROLES, label: 'adminNav.categories', navIcon: <FolderTree />, navGroup: 'navGroup.catalog' },
  // Telefonda kategoriya tafsiloti — alohida sahifa («Orqaga»; admin-kategoriyalar holatlar Ph1).
  { path: '/admin/categories/:categoryId', load: categories, roles: ADMIN_ROLES, label: 'adminNav.categories', section: '/admin/categories' },
  { path: '/admin/inventory', load: () => import('../../pages/AdminInventoryPage/AdminInventoryPage'), roles: ADMIN_ROLES, label: 'nav.stock', navIcon: <Warehouse />, navGroup: 'navGroup.catalog' },
  // FE-38: admin brakni optovikka akt bilan qaytaradi (BE-57 — akt tuzish, bekor qilish, PDF; vakilga topshirish — omborda).
  { path: '/admin/inventory/wholesaler-returns', load: wholesalerHandover, roles: ADMIN_ROLES, label: 'nav.toWholesaler', section: '/admin/inventory' },
  // FE-75: inventarizatsiya natijasi va farqni tasdiqlash (OMB-7) — «Qoldiq → Inventarizatsiya» qatoridan.
  { path: '/admin/inventory/counts/:countId', load: () => import('../../pages/AdminInventoryCountPage/AdminInventoryCountPage'), roles: ADMIN_ROLES, label: 'nav.stock', section: '/admin/inventory' },
  // FE-83: «Sayt kontenti» (karkas-E: Katalog guruhi, «Qoldiq» dan keyin) — hozircha bitta tab «Takroriy xarid»
  // (admin-takroriy-xarid №189): kampaniyalar, ulush foizi, mijoz roziligi. Bo'lim manzili shu sahifani ochadi.
  { path: '/admin/site-content', load: repeatCampaigns, roles: ADMIN_ROLES, label: 'staff.menuItem.siteContent', navIcon: <LayoutTemplate />, navGroup: 'navGroup.catalog' },
  { path: '/admin/site-content/repeat-purchase', load: repeatCampaigns, roles: ADMIN_ROLES, label: 'staff.menuItem.siteContent', section: '/admin/site-content' },
  // «Sotuvchilar» (FE-35, admin-sotuvchilar), sotuvchi kartasi (admin-sotuvchi-karta) va «Sahifalar» (admin-sahifalar).
  { path: '/admin/sellers', load: () => import('../../pages/AdminSellersPage/AdminSellersPage'), roles: ADMIN_ROLES, label: 'adminNav.sellerList', navIcon: <Store />, navGroup: 'navGroup.partners' },
  // «Sotuvchilar» yorliqlari: «JShShIR tekshiruvi» (FE-20, admin-jshshir) — admin ko'radi, moliya qaror qiladi; «Sahifalar» — o'z kartasi bilan.
  { path: '/admin/sellers/self-employed', load: selfEmployed, roles: ['ADMIN', 'SUPERADMIN', 'FINANCE'], label: 'jsh.title', section: '/admin/sellers' },
  { path: '/admin/sellers/self-employed/:applicationId', load: selfEmployed, roles: ['ADMIN', 'SUPERADMIN', 'FINANCE'], label: 'jsh.title', section: '/admin/sellers' },
  { path: '/admin/sellers/pages', load: () => import('../../pages/AdminSellerPagesPage/AdminSellerPagesPage'), roles: ADMIN_ROLES, label: 'jsh.tab.pages', section: '/admin/sellers' },
  // «Ommaviy xabarlar» (FE-62, admin-ommaviy-xabarlar; karkas-E: «Sotuvchilar» tabi): tarix — admin va superadmin, yuborish — superadmin.
  { path: '/admin/sellers/broadcasts', load: () => import('../../pages/AdminBroadcastsPage/AdminBroadcastsPage'), roles: ADMIN_ROLES, label: 'sel.tab.broadcasts', section: '/admin/sellers' },
  // «Akademiya» (FE-61, admin-akademiya №187; karkas-E: «Sotuvchilar» tabi): kurslar, darslar (video), test, e’lon.
  { path: '/admin/sellers/academy', load: academyAdmin, roles: ADMIN_ROLES, label: 'sel.tab.academy', section: '/admin/sellers' },
  { path: '/admin/sellers/academy/:courseId', load: () => import('../../pages/AdminAcademyPage/AdminAcademyCoursePage'), roles: ADMIN_ROLES, label: 'sel.tab.academy', section: '/admin/sellers' },
  // «Sotuvchi sifat reytingi» (FE-58, admin-sifat-reytingi; karkas-E: «Sotuvchilar» tabi): kunlik reyting ro'yxati va chegaralar.
  { path: '/admin/sellers/rating', load: () => import('../../pages/AdminSellerRatingPage/AdminSellerRatingPage'), roles: ADMIN_ROLES, label: 'srt.admin.title', section: '/admin/sellers' },
  { path: '/admin/sellers/:sellerId', load: () => import('../../pages/AdminSellerPage/AdminSellerPage'), roles: ADMIN_ROLES, label: 'sel.card.title', section: '/admin/sellers' },
  // «Optoviklar»: yorliqlar — «Optoviklar» (FE-25, sukut), «Postavkalar» (FE-16, admin-postavka), «Yangi arizalar» (M2); postavka tafsiloti — ichki sahifa.
  { path: '/admin/wholesalers', load: () => import('../../pages/AdminWholesalersPage/AdminWholesalersPage'), roles: ADMIN_ROLES, label: 'nav.wholesalers', navIcon: <Building2 />, navGroup: 'navGroup.partners' },
  // Yangi optovik va optovik kartasi (FE-25, admin-optovik-karta).
  { path: '/admin/wholesalers/new', load: () => import('../../pages/AdminWholesalerFormPage/AdminWholesalerFormPage'), roles: ADMIN_ROLES, label: 'whf.newTitle', section: '/admin/wholesalers' },
  { path: '/admin/wholesalers/:wholesalerId', load: () => import('../../pages/AdminWholesalerPage/AdminWholesalerPage'), roles: ADMIN_ROLES, label: 'nav.wholesalers', section: '/admin/wholesalers' },
  { path: '/admin/wholesalers/:wholesalerId/edit', load: () => import('../../pages/AdminWholesalerFormPage/AdminWholesalerFormPage'), roles: ADMIN_ROLES, label: 'whf.editTitle', section: '/admin/wholesalers' },
  { path: '/admin/wholesalers/shipments/:shipmentId', load: () => import('../../pages/AdminShipmentPage/AdminShipmentPage'), roles: ADMIN_ROLES, label: 'nav.wholesalers', section: '/admin/wholesalers' },
  // Firibgarlik markazi (FE-21, admin-firibgarlik): hodisalar, dalil, qaror, choralar tarixi; telefonda hodisa — ichki sahifa.
  { path: '/admin/fraud', load: fraud, roles: ADMIN_ROLES, label: 'staff.menuItem.fraud', navIcon: <ShieldAlert />, navGroup: 'navGroup.control' },
  { path: '/admin/fraud/incidents/:incidentId', load: fraud, roles: ADMIN_ROLES, label: 'staff.menuItem.fraud', section: '/admin/fraud' },
  // Qora ro'yxat (FE-45; №175 chizilmagan — firibgarlik taxtalari naqshida).
  { path: '/admin/fraud/blacklist', load: () => import('../../pages/AdminBlacklistPage/AdminBlacklistPage'), roles: ADMIN_ROLES, label: 'staff.menuItem.fraud', section: '/admin/fraud' },
  // Ushlab turilgan haqlar (FE-21, admin-ushlangan-haqlar); telefonda tafsilot — ichki sahifa.
  { path: '/admin/fraud/fees', load: feeHolds, roles: ADMIN_ROLES, label: 'staff.menuItem.fraud', section: '/admin/fraud' },
  { path: '/admin/fraud/fees/:leadId', load: feeHolds, roles: ADMIN_ROLES, label: 'staff.menuItem.fraud', section: '/admin/fraud' },
  { path: '/admin/recordings', load: () => import('../../pages/AdminRecordingsPage/AdminRecordingsPage'), roles: ADMIN_ROLES, label: 'nav.callRecordings', navIcon: <AudioLines />, navGroup: 'navGroup.control' },
  // «Baholash varaqasi» (FE-64): mezon va ballarni admin kiritadi va o'zgartiradi (ega qarori 2026-12-22).
  { path: '/admin/recordings/scorecard', load: scorecard, roles: ADMIN_ROLES, label: 'cev.scorecard.title', section: '/admin/recordings' },
  // FE-47: «Murojaatlar» bandi (karkas-E «Nazorat · Murojaatlar») — mijoz shikoyatlari; telefonda shikoyat alohida sahifada.
  { path: '/admin/complaints', load: complaints, roles: ADMIN_ROLES, label: 'staff.menuItem.tickets', navIcon: <MessageSquareText />, navGroup: 'navGroup.control' },
  { path: '/admin/complaints/:complaintId', load: complaints, roles: ADMIN_ROLES, label: 'staff.menuItem.tickets', section: '/admin/complaints' },
  { path: '/admin/audit-logs', load: () => import('../../pages/AdminAuditPage/AdminAuditPage'), roles: ADMIN_ROLES, label: 'nav.auditJournal', navIcon: <History />, navGroup: 'navGroup.control' },
  { path: '/admin/users', load: users, roles: ADMIN_ROLES, label: 'adminNav.users', navIcon: <Users />, navGroup: 'navGroup.system' },
  // «Yangi xodim» va xodim kartasi (FE-15, admin-foydalanuvchi-karta): ro'yxat yonida panel, telefonda ichki sahifa.
  { path: '/admin/users/new', load: users, roles: ADMIN_ROLES, label: 'adminNav.users', section: '/admin/users' },
  { path: '/admin/users/:userId', load: users, roles: ADMIN_ROLES, label: 'adminNav.users', section: '/admin/users' },
  // Integratsiyalar (FE-37): Elchi posilkalari va webhooklar, «Jurnal», «Tizim holati»; telefonda webhook tanasi va
  // «So‘rov va javob» — alohida sahifa.
  { path: '/admin/integrations', load: integrations, roles: ADMIN_ROLES, label: 'nav.integrations', navIcon: <Plug />, navGroup: 'navGroup.system' },
  { path: '/admin/integrations/forecast', load: integrations, roles: ADMIN_ROLES, label: 'nav.integrations', section: '/admin/integrations' },
  { path: '/admin/integrations/journal', load: integrations, roles: ADMIN_ROLES, label: 'nav.integrations', section: '/admin/integrations' },
  { path: '/admin/integrations/system', load: integrations, roles: ADMIN_ROLES, label: 'nav.integrations', section: '/admin/integrations' },
  { path: '/admin/integrations/webhooks/:eventId', load: integrations, roles: ADMIN_ROLES, label: 'nav.integrations', section: '/admin/integrations' },
  { path: '/admin/integrations/journal/:deliveryId', load: integrations, roles: ADMIN_ROLES, label: 'nav.integrations', section: '/admin/integrations' },
  // Sozlamalar (FE-21: «Firibgarlik qoidalari» bo'limi, superadmin-sozlama-firibgarlik; admin — faqat o'qish).
  { path: '/admin/settings', load: settings, roles: ADMIN_ROLES, label: 'nav.settings', navIcon: <Settings />, navGroup: 'navGroup.system' },
  { path: '/admin/settings/:section', load: settings, roles: ADMIN_ROLES, label: 'nav.settings', section: '/admin/settings' },
  // Ofertalar (FE-49): yangi versiya muharriri — faqat superadmin e'lon qiladi; admin «Ofertalar»ni faqat ko'radi.
  { path: '/admin/settings/offers/:type/new', load: () => import('../../pages/AdminSettingsPage/legal/LegalEditorPage'), roles: ['SUPERADMIN'], label: 'lgd.title', section: '/admin/settings' },
  { path: '/admin/profile', load: profile, roles: ADMIN_ROLES, label: 'nav.profile' },

  // ── Hamma rol: akkaunt sozlamalari (menyuda yo'q) ──────────────────────────
  { path: '/settings', load: () => import('../../pages/SettingsPage/SettingsPage'), roles: USER_ROLES, label: 'nav.accountSettings' },
  // Bildirishnomalar paneli → «Hammasini ko‘rish» (umumiy-bildirishnomalar-hammasi №50, bosqich «?»): sahifa o'z kartasida.
  { path: '/notifications', load: pending, roles: USER_ROLES, label: 'notifications.allTitle' },
];
