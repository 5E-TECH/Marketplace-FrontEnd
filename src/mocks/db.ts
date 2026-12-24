import type { components } from '../generated/api-types';
import type { CreativeType, PriceDecision } from '../features/adminProducts/model/adminProductTypes';
import { mockAdminProducts, mockCategories, mockCategoryPolicies, mockCreatives, mockOfferContents, mockPolicyAudit, mockProductAudit } from './fixtures/adminProducts';
import { mockStaffAudit, mockTeams } from './fixtures/staff';
import { mockTwoFactor } from './fixtures/twoFactor';
import { mockFulfillment } from './fixtures/fulfillment';
import { mockReconciliation } from './fixtures/financeReconciliation';
import { mockInbound } from './fixtures/inbound';
import { resetMockAdminIntegrations } from './fixtures/adminIntegrations';
import { FIRST_STREAM_URL, mockApiKeys, mockCapiDeliveries, mockPostbacks, mockStreamSecrets, secondSellerStreams } from './fixtures/integrations';
import { mockNotifications } from './fixtures/notifications';
import { mockOffers } from './fixtures/offers';
import type { MockLayerChange, MockProductLayer } from './policyLayers';
import { resetRegisteredMockAccounts } from './fixtures/users';
import { resetMockNotifications } from './handlers/common';
import { resetMockFraud } from './handlers/fraud';
import { resetMockAcademy } from './handlers/sellerAcademy';
import { resetMockAdminAcademy } from './handlers/adminAcademy';
import { resetMockSiteContent } from './handlers/siteContent';
import { resetMockSellerRating } from './handlers/sellerRating';
import { resetMockComplaints } from './handlers/complaints';
import { resetMockAdminSellers } from './handlers/adminSellers';
import { resetMockDeliveryTests } from './handlers/deliveryTests';
import { resetMockElchiForecast } from './handlers/elchiForecast';
import { resetMockShifts } from './shiftStore';
import { resetMockInventoryCounts } from './handlers/inventoryCounts';
import { resetMockBroadcasts } from './handlers/broadcasts';
import { resetMockTelegram } from './handlers/telegramBot';
import { resetMockIntegrations } from './handlers/affiliateIntegrations';
import { resetMockWithdrawals } from './handlers/financeWithdrawals';
import { resetMockFinanceBonus } from './handlers/financeBonus';
import { resetMockReceipts } from './handlers/financeReceipts';
import { resetMockFraudSettings } from './handlers/fraudSettings';
import { resetMockMetrics } from './handlers/metrics';
import { resetMockModerationLists } from './handlers/moderationLists';
import { resetMockPaymentFailures } from './handlers/wholesalerPayments';
import { resetMockPayments } from './fixtures/wholesalerPayments';
import { resetMockWholesalerOrders } from './fixtures/wholesalerOrders';
import { resetMockClock } from './mockClock';
import { resetMockOperator } from './handlers/operator';
import { resetMockOperatorMarket } from './handlers/operatorMarket';
import { resetMockLeadDistribution } from './leadDistributionStore';
import { resetMockPlatformSettings } from './handlers/platformSettings';
import { resetMockSupervisor } from './handlers/supervisor';
import { resetMockTelephony } from './handlers/telephonyNumbers';
import { resetMockLiveMonitor } from './liveMonitorStore';
import { resetMockCallEvaluations } from './handlers/callEvaluations';
import { resetMockOperatorProfile } from './handlers/operatorProfile';
import { resetMockOperatorCalls } from './handlers/operatorCalls';
import { resetMockLegal } from './legalStore';
import { resetMockOrders } from './orderStore';
import { resetMockOtp } from './handlers/sellerAuth';
import { resetMockSettings } from './settingsStore';
import { resetMockSellerFinance } from './handlers/sellerFinance';
import { resetMockProfiles } from './handlers/sellerProfile';
import { addDays, seeded, tashkentDate } from './utils';

/**
 * Mock «baza»: dev sessiyasi davomida o'zgaradigan holat (operator holati, bronlar,
 * bildirishnomalar). Shakl generatsiya qilingan tiplardan — backend DTO o'zgarsa,
 * `tsc` shu yerda yiqiladi va mock jimgina eskirib qolmaydi.
 * Testlar har birida `resetMockDb()` bilan boshlang'ich holatga qaytaradi.
 */
type Schemas = components['schemas'];

export type { MockNotification } from './fixtures/notifications';

const minutesFromNow = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

const PRODUCTS = [
  { id: '501', name: 'Simsiz quloqchinlar', salePrice: 262_000 },
  { id: '502', name: 'Oshxona tarozisi', salePrice: 189_000 },
  { id: '503', name: 'Elektr choynak', salePrice: 245_000 },
] as const;

function streams(): Schemas['AffiliateStreamDto'][] {
  return [
    { code: 'k7m2qa', product: PRODUCTS[0], salePrice: 262_000, clicks: 500, leads: 40, sales: 10 },
    { code: 'p3v9tx', product: PRODUCTS[0], salePrice: 287_000, clicks: 200, leads: 20, sales: 4 },
  ].map((stream, index) => ({
    id: `33${index + 1}`,
    code: stream.code,
    link: `https://elchi.example/${stream.code}`,
    productId: stream.product.id,
    productName: stream.product.name,
    template: 'STANDART',
    salePrice: stream.salePrice,
    status: 'ACTIVE',
    sub1: null, sub2: null, sub3: null, sub4: null, sub5: null,
    metaPixelId: index === 0 ? '784512093361245' : null,
    tiktokPixelId: null,
    postbackUrl: index === 0 ? FIRST_STREAM_URL : null,
    hasPostbackSecret: index === 0,
    hasCapiToken: index === 0,
    postbackSecretSetAt: null,
    capiTokenSetAt: null,
    hasTiktokToken: false,
    tiktokTokenSetAt: null,
    clicks: stream.clicks,
    leads: stream.leads,
    sales: stream.sales,
    createdAt: `${addDays(tashkentDate(), -7)}T09:00:00.000Z`,
  }));
}

/** Kunlik statistika qatori — sana bo'yicha barqaror sonlar. */
export function affiliateStatsRow(key: string): Schemas['AffiliateStatsRowDto'] {
  const clicks = seeded(`${key}:c`, 40, 130);
  const leads = Math.round(clicks / seeded(`${key}:r`, 9, 14));
  const validLeads = Math.max(0, leads - seeded(`${key}:i`, 0, 2));
  const confirmed = Math.min(validLeads, seeded(`${key}:t`, 1, 5));
  const delivered = seeded(`${key}:d`, 0, 4);
  const refused = seeded(`${key}:x`, 0, 2);
  const income = delivered * 65_000;
  const hold = seeded(`${key}:h`, 0, 1) ? income : 0;
  return { key, clicks, leads, validLeads, confirmed, delivered, refused, incomeHold: hold, incomeAvailable: income - hold };
}

function operatorLeads(): Schemas['OperatorLeadListItemDto'][] {
  return [
    { id: 'L-1284', status: 'BOOKED', customerName: 'Aziza', productName: PRODUCTS[0].name, bookedUntil: minutesFromNow(8), callbackAt: null, reminderDue: false, lastOutcome: null, lastComment: null, lastAttemptAt: null },
    { id: 'L-1255', status: 'CALLBACK', customerName: 'Muxlisa', productName: PRODUCTS[1].name, bookedUntil: null, callbackAt: minutesFromNow(4), reminderDue: true, lastOutcome: null, lastComment: null, lastAttemptAt: null },
    { id: 'L-1253', status: 'CALLBACK', customerName: 'Hilola', productName: PRODUCTS[2].name, bookedUntil: null, callbackAt: minutesFromNow(95), reminderDue: false, lastOutcome: null, lastComment: null, lastAttemptAt: null },
  ];
}

export const MOCK_PRODUCTS = PRODUCTS;

/** Kreativ yuklash (BE-08): policy berilgan, fayl omborga tushganda `uploaded`. */
export interface MockCabinetDocument {
  id: string;
  wholesalerId: string;
  kind: 'KYC' | 'CERTIFICATE';
  productId: string | null;
  fileName: string;
  contentType: 'application/pdf' | 'image/jpeg' | 'image/png';
  size: number;
  createdAt: string;
  /** Admin hujjatni ko'rgan vaqt (`WholesalerDocumentDto.reviewedAt`) — kartada «Admin ko'rgan». */
  reviewedAt?: string | null;
}

export interface MockUpload {
  productId: string;
  type: CreativeType;
  contentType: string;
  size: number;
  uploaded: boolean;
}

function createMockDb() {
  const offers = mockOffers();
  return {
    offers,
    // Admin (FE-12): mahsulotlar — sotuvchi offerlari ko'rinishining manbai (`handlers/admin.ts` `sellerVisible`).
    adminProducts: mockAdminProducts(offers),
    creatives: mockCreatives(offers),
    offerContents: mockOfferContents(offers),
    // BE-90 (OPR-10): `OFFER_SCRIPTS_REQUIRED` — sukut o'chiq (backend `.env` kabi); e2e cookie bilan yoqadi.
    offerScriptsRequired: false,
    productAudit: mockProductAudit(),
    priceDecisions: {} as Record<string, PriceDecision[]>,
    uploads: new Map<string, MockUpload>(),
    categories: mockCategories(),
    categoryPolicies: mockCategoryPolicies(),
    policyAudit: mockPolicyAudit(),
    // FE-48: mahsulot darajasidagi ko'rinadigan summalar, rejalashtirilgan daraja o'zgarishlari (taklif), kim/qachon.
    productPolicies: {} as Record<string, MockProductLayer>,
    layerSchedule: [] as MockLayerChange[],
    layerMeta: {} as Record<string, { updatedBy: string; updatedAt: string }>,
    streams: streams(),
    // FE-28: ikkinchi sotuvchining (U-0010) sahifalari, postback / CAPI jurnali, sir va token, lid API kalitlari.
    otherStreams: secondSellerStreams(),
    postbacks: mockPostbacks(),
    capiDeliveries: mockCapiDeliveries(),
    streamSecrets: mockStreamSecrets(),
    apiKeys: mockApiKeys(),
    partnerIdempotency: new Map<string, string>(),
    operator: {
      state: 'OFFLINE' as Schemas['OperatorStateDto']['state'],
      maxBookings: 5,
      leads: operatorLeads(),
    },
    // BE-45 TC6: operatorning upsell bonusi (superadmin sozlamasi, OpenAPI misoli) — admin-offer juftlik oynasida;
    // BE-51: sotuv bonusi `saleBonus` (FE-44 oylik hisobotida `saleBonusSetting`).
    operatorBonus: { upsellBonus: 10_000, saleBonus: 5_000, updatedBy: 'U-0008', updatedAt: new Date(Date.now() - 20 * 86_400_000).toISOString() } as Schemas['OperatorBonusSettingsDto'],
    // Kabinet xabarlari (FE-30): har foydalanuvchiga o'zi (`userId`).
    notifications: mockNotifications(),
    // Ombor (FE-16): optoviklar, SKU lar, postavkalar va skan jurnali.
    inbound: mockInbound(),
    fulfillment: mockFulfillment(),
    // Xodim 2FA (FE-27, BE-26): `ADMIN_2FA` bayrog'i va ulangan ilovalar.
    twoFactor: mockTwoFactor(),
    // BE-140 `SMS_LOGIN` (`GET /auth/login-methods`): sukut — yoqiq (backend kabi); e2e o'chiradi. `attempts` — SMS o'chiq
    // rejimda raqam bo'yicha noto'g'ri parollar (10 → 15 daqiqa blok).
    loginMethods: { smsLogin: true },
    passwordAttempts: new Map<string, { failed: number; blockedUntil: number | null }>(),
    // Xodimlar (FE-15): operatorlar jamoasi (taklif) va foydalanuvchi audit jurnali (BE-27).
    teams: mockTeams(),
    userAudit: mockStaffAudit(),
    // Optovik kabineti (FE-23): yopiq hujjatlar — policy berilgan va tasdiqlangan fayllar.
    cabinetUploads: new Map<string, { contentType: string; size: number }>(),
    // Moliya (FE-19): Elchi o'tkazmalari, kutilayotgan kunlar va Elchi bilan tekshiruvlar.
    reconciliation: mockReconciliation(),
    cabinetDocuments: [{
      id: '8001', wholesalerId: '7', kind: 'CERTIFICATE', productId: '501', fileName: 'Muvofiqlik sertifikati.pdf', contentType: 'application/pdf',
      size: 312_000, createdAt: new Date(Date.now() - 52 * 86_400_000).toISOString(), reviewedAt: new Date(Date.now() - 51 * 86_400_000).toISOString(),
    }] as MockCabinetDocument[],
  };
}

export const db = createMockDb();

export function resetMockDb(): void {
  Object.assign(db, createMockDb());
  resetRegisteredMockAccounts();
  resetMockOtp();
  resetMockProfiles();
  resetMockOperator();
  resetMockOperatorMarket();
  resetMockLeadDistribution();
  resetMockSupervisor();
  resetMockTelephony();
  resetMockLiveMonitor();
  resetMockCallEvaluations();
  resetMockOperatorProfile();
  resetMockOperatorCalls();
  resetMockOrders();
  resetMockAdminIntegrations();
  resetMockWithdrawals();
  resetMockFinanceBonus();
  resetMockReceipts();
  resetMockFraudSettings();
  resetMockSettings();
  resetMockPlatformSettings();
  resetMockFraud();
  resetMockAcademy();
  resetMockAdminAcademy();
  resetMockSiteContent();
  resetMockSellerRating();
  resetMockComplaints();
  resetMockAdminSellers();
  resetMockDeliveryTests();
  resetMockElchiForecast();
  resetMockShifts();
  resetMockInventoryCounts();
  resetMockBroadcasts();
  resetMockTelegram();
  resetMockModerationLists();
  resetMockIntegrations();
  resetMockSellerFinance();
  resetMockNotifications(Date.now());
  resetMockMetrics();
  resetMockPayments();
  resetMockPaymentFailures();
  resetMockLegal();
  resetMockWholesalerOrders();
  resetMockClock();
}
