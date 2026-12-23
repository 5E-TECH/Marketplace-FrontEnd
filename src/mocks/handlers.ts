import { http } from 'msw';
import { adminHandlers } from './handlers/admin';
import { adminIntegrationHandlers } from './handlers/adminIntegrations';
import { adminSellersHandlers } from './handlers/adminSellers';
import { affiliateHandlers } from './handlers/affiliate';
import { affiliateIntegrationHandlers } from './handlers/affiliateIntegrations';
import { authHandlers } from './handlers/auth';
import { broadcastHandlers } from './handlers/broadcasts';
import { repeatPurchaseHandlers } from './handlers/repeatPurchase';
import { callEvaluationHandlers } from './handlers/callEvaluations';
import { commonHandlers } from './handlers/common';
import { deliveryTestsHandlers } from './handlers/deliveryTests';
import { elchiForecastHandlers } from './handlers/elchiForecast';
import { shiftsHandlers } from './handlers/shifts';
import { financeAccountsHandlers } from './handlers/financeAccounts';
import { financePanelHandlers } from './handlers/financePanel';
import { financeBonusHandlers } from './handlers/financeBonus';
import { financeReceiptHandlers } from './handlers/financeReceipts';
import { financeReconciliationHandlers } from './handlers/financeReconciliation';
import { financeTaxHandlers } from './handlers/financeTax';
import { financeSettlementHandlers } from './handlers/financeSettlements';
import { financeWithdrawalsHandlers } from './handlers/financeWithdrawals';
import { fulfillmentHandlers } from './handlers/fulfillment';
import { inventoryCountHandlers } from './handlers/inventoryCounts';
import { leadOrdersHandlers } from './handlers/leadOrders';
import { legalDocumentsHandlers } from './handlers/legalDocuments';
import { metricsHandlers } from './handlers/metrics';
import { moderationListHandlers } from './handlers/moderationLists';
import { operatorHandlers } from './handlers/operator';
import { operatorMarketHandlers } from './handlers/operatorMarket';
import { leadDistributionHandlers } from './handlers/leadDistribution';
import { liveCallsHandlers } from './handlers/liveCalls';
import { sellerAuthHandlers } from './handlers/sellerAuth';
import { sellerFinanceHandlers } from './handlers/sellerFinance';
import { sellerProfileHandlers } from './handlers/sellerProfile';
import { staffHandlers } from './handlers/staff';
import { supervisorHandlers } from './handlers/supervisor';
import { telephonyNumbersHandlers } from './handlers/telephonyNumbers';
import { fraudHandlers } from './handlers/fraud';
import { complaintHandlers } from './handlers/complaints';
import { fraudSettingsHandlers } from './handlers/fraudSettings';
import { sellerQualityHandlers } from './handlers/sellerQuality';
import { sellerAcademyHandlers } from './handlers/sellerAcademy';
import { adminAcademyHandlers } from './handlers/adminAcademy';
import { sellerRatingHandlers, sellerRatingJobHandlers } from './handlers/sellerRating';
import { telegramBotHandlers } from './handlers/telegramBot';
import { operatorProfileHandlers } from './handlers/operatorProfile';
import { operatorCallsHandlers } from './handlers/operatorCalls';
import { platformSettingsHandlers } from './handlers/platformSettings';
import { priceLevelsHandlers } from './handlers/priceLevels';
import { problemOrdersHandlers } from './handlers/problemOrders';
import { returnsHandlers } from './handlers/returns';
import { supervisorTeamHandlers } from './handlers/supervisorTeam';
import { skuCellsHandlers } from './handlers/skuCells';
import { warehouseHandlers } from './handlers/warehouse';
import { wholesalerHandlers } from './handlers/wholesalers';
import { wholesalerAnalyticsHandlers } from './handlers/wholesalerAnalytics';
import { wholesalerCabinetHandlers } from './handlers/wholesalerCabinet';
import { wholesalerPaymentHandlers } from './handlers/wholesalerPayments';
import { wholesalerProfileHandlers } from './handlers/wholesalerProfile';
import { wholesalerShipmentCardHandlers } from './handlers/wholesalerShipmentCard';
import { wholesalerStockHandlers } from './handlers/wholesalerStock';
import { wholesalerOrdersHandlers } from './handlers/wholesalerOrders';
import { API, fail } from './utils';

/**
 * Ishga tushishga (M1) kiradigan endpointlar uchun mock'lar — dev rejimi (`npm run dev`),
 * Vitest (`msw/node`) va Playwright (`tests/e2e/support/mockApi.ts`) bitta ro'yxatdan
 * foydalanadi. M2 bo'limlari (balans, sverka, softfon…) o'z kartasi bilan qo'shiladi.
 */
// Ombor (FE-16) admin'dan oldin: `admin/inventory/shipments|lots` umumiy `admin/inventory/:kind` dan ustun.
// Integratsiyalar (FE-37) ombordan oldin: ssenariy cookie bo'lsa `warehouse/handover-acts` dizayndagi aktlar; boshqa so'rov o'tib ketadi.
// Sozlamalar (FE-14) admin'dan oldin: global narx sozlamasi, tariflar va sozlamalar auditi shu yerda.
// Taqiqlar, reklama qoidalari va qora ro'yxat (FE-45) admin'dan oldin: `admin/audit?entityType=ModerationList|Blacklist` shu yerda.
// Ommaviy xabarlar (FE-62, BE-87): `admin/broadcast/preview`, `admin/broadcast`, `admin/broadcasts`.
// Sifat reytingi (FE-58, BE-83): kunlik jarayon `admin/fraud/incidents?rule=QUALITY` dan oldin (past reyting hodisalari
// ochilsin, javob — firibgarlik handleri), taklif `admin/seller-ratings` admin yo'llaridan oldin; sotuvchi reytingi —
// `affiliate/quality` (sifat handleri).
// Takroriy xarid (FE-83): `affiliate/stats/repeat-share*` (BE-110 + taklif), `admin/marketing-consents*` (BE-108) va taklif
// `admin/repeat-campaigns*` (BE-109) — sotuvchi va admin yo'llaridan oldin (`settings` — `:id` dan oldin, o'z faylida).
// Admin akademiyasi (FE-61, BE-85): `admin/academy/*` — sotuvchi akademiyasi bilan bitta holat, admin yo'llaridan oldin.
// Elchi prognozi va yetkazish rejimi A/B sinovi (FE-79) — o'z yo'llari, integratsiyalar yonida.
// YaTT operator bozori (FE-57) huquqiy hujjatlardan va operator handlerlaridan oldin: `legal/documents/operator-contract`
// shu yerda; tasdiqlanmagan YaTT operatorning `operator/*` so'rovi — 403, boshqalarniki keyingi handlerlarga o'tadi.
// Optovik tahlili va sotilmayotgan partiyalar (FE-76) ombordan oldin: `admin/inventory/stale-lots/notify` umumiy ombor yo'llaridan ustun.
// Inventarizatsiya (FE-75, taklif): `admin/inventory/counts…` — ombor va umumiy `admin/inventory/:kind` dan oldin.
// Qo'ng'iroq baholash (FE-64): `calls/:id/evaluation`, `operator/evaluations` — nazoratchi va operator yo'llaridan oldin.
// Telefoniya (FE-68, BE-93): `calls/report`, `admin/phone-numbers`, `admin/settings/phone-numbers` — nazoratchidan oldin.
// Lid taqsimoti (FE-56): `affiliate/distribution-operators`, `affiliate/streams/:id/distribution` (BE-82) va taklif
// `supervisor/distribution`, `supervisor/operator-groups` — sotuvchi va nazoratchi yo'llaridan oldin.
// Jonli qo'ng'iroqlar (FE-67 taklifi): `supervisor/live-calls`, `supervisor/live-calls/:callId/monitor` — nazoratchi yo'llaridan oldin.
// Telegram bot (FE-59, BE-84): `notifications/telegram*` — umumiy `notifications` yo'llaridan oldin.
export const handlers = [...authHandlers, ...sellerAuthHandlers, ...operatorMarketHandlers, ...leadDistributionHandlers, ...liveCallsHandlers, ...legalDocumentsHandlers, ...adminIntegrationHandlers, ...elchiForecastHandlers, ...deliveryTestsHandlers, ...wholesalerAnalyticsHandlers, ...inventoryCountHandlers, ...warehouseHandlers, ...wholesalerHandlers, ...wholesalerStockHandlers, ...wholesalerProfileHandlers, ...wholesalerShipmentCardHandlers, ...wholesalerCabinetHandlers, ...wholesalerPaymentHandlers, ...wholesalerOrdersHandlers, ...skuCellsHandlers, ...returnsHandlers, ...fulfillmentHandlers, ...platformSettingsHandlers, ...financeReconciliationHandlers, ...financeAccountsHandlers, ...financePanelHandlers, ...financeWithdrawalsHandlers, ...financeSettlementHandlers, ...financeBonusHandlers, ...financeReceiptHandlers, ...financeTaxHandlers, ...staffHandlers, ...supervisorTeamHandlers, ...shiftsHandlers, ...problemOrdersHandlers, ...callEvaluationHandlers, ...telephonyNumbersHandlers, ...supervisorHandlers, ...operatorProfileHandlers, ...operatorCallsHandlers, ...metricsHandlers, ...adminSellersHandlers, ...moderationListHandlers, ...sellerRatingJobHandlers, ...fraudHandlers, ...complaintHandlers, ...fraudSettingsHandlers, ...sellerRatingHandlers, ...sellerQualityHandlers, ...sellerAcademyHandlers, ...adminAcademyHandlers, ...priceLevelsHandlers, ...broadcastHandlers, ...repeatPurchaseHandlers, ...adminHandlers, ...telegramBotHandlers, ...commonHandlers, ...sellerFinanceHandlers, ...affiliateHandlers, ...affiliateIntegrationHandlers, ...sellerProfileHandlers, ...leadOrdersHandlers, ...operatorHandlers];

/**
 * Dev rejimida mock'i yo'q API so'rovi jimgina haqiqiy serverga ketmasin: aniq 501
 * va konsolda ogohlantirish. (E2E bunga ega emas — u yerda test o'z mock'ini qo'shadi.)
 */
export const unmockedApiHandler = http.all(`${API}/*`, ({ request }) => {
  console.warn(`[mock] ${request.method} ${new URL(request.url).pathname} uchun mock yo‘q`);
  return fail(501, 'NOT_IMPLEMENTED', 'Bu bo‘lim mock rejimida hali yo‘q');
});
